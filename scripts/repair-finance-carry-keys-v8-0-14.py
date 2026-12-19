#!/usr/bin/env python3
"""AcerttaPay 8.0.14: reparo controlado de chaves legadas (somente UPDATE).

Modo padrao: somente leitura. O manifesto incorpora somente identidades/competencias
informadas pelo usuario, sem valores financeiros. Nao e um reparo generico por nome.
"""
from __future__ import annotations

import argparse
import datetime as dt
import hashlib
import json
import sqlite3
import sys
import uuid
from pathlib import Path

MANIFEST = Path(__file__).with_name('repair-finance-carry-keys-v8-0-14-manifest.json')
CONFIRM = 'REGULARIZAR_49_CHAVES_SEM_APAGAR'

class PlanError(Exception):
    pass


def connect(path: Path, readonly: bool):
    if not path.is_file():
        raise PlanError(f'Banco inexistente: {path}')
    if readonly:
        db = sqlite3.connect(path.resolve().as_uri() + '?mode=ro', uri=True, timeout=10)
        db.execute('PRAGMA query_only=ON')
    else:
        db = sqlite3.connect(str(path), timeout=10, isolation_level=None)
        db.execute('PRAGMA foreign_keys=ON')
    db.row_factory = sqlite3.Row
    return db


def fetchone_dict(db, sql, params=()):
    row = db.execute(sql, params).fetchone()
    return dict(row) if row else None


def snapshot(db, manifest, academy_mode):
    required = {'monthly_finances', 'monthly_finance_carry_exceptions', 'closed_months', 'monthly_finance_items'}
    tables = {x[0] for x in db.execute("SELECT name FROM sqlite_master WHERE type='table'")}
    missing = required - tables
    if missing:
        raise PlanError(f'Tabelas obrigatorias nao encontradas: {sorted(missing)}')
    if academy_mode not in ('review', 'historical'):
        raise PlanError('Modo Academia invalido.')
    if len(manifest['rows']) != 49:
        raise PlanError('O manifesto nao possui os 49 registros aprovados.')

    by_group = {}
    records = []
    expected_ids = set()
    for expected in manifest['rows']:
        ident, user = expected['id'], expected['user_id']
        key = (user, ident)
        if key in expected_ids:
            raise PlanError(f'ID repetido no manifesto: {key}')
        expected_ids.add(key)
        current = fetchone_dict(db, 'SELECT * FROM monthly_finances WHERE id=? AND user_id=?', (ident, user))
        if not current:
            raise PlanError(f'Registro ausente: usuario {user}, id {ident}. Plano desatualizado.')
        for field in ('user_id', 'id', 'year', 'month', 'type', 'amount_mode', 'description', 'category_id'):
            if current[field] != expected[field]:
                raise PlanError(f'Registro alterado: usuario {user}, id {ident}, campo {field}. Refaca o diagnostico.')
        if str(current.get('carry_key') or '').strip():
            raise PlanError(f'O registro {ident} do usuario {user} ja possui chave; plano desatualizado.')
        locked = bool(fetchone_dict(db, 'SELECT 1 AS yes FROM closed_months WHERE user_id=? AND year=? AND month=? LIMIT 1',
                                    (user, expected['year'], expected['month'])))
        if locked:
            raise PlanError(f'Competencia fechada na linha id={ident} do usuario {user}; exige revisao antes de alterar o vinculo.')
        child_count = db.execute('SELECT COUNT(*) FROM monthly_finance_items WHERE user_id=? AND finance_id=?', (user, ident)).fetchone()[0]
        group = expected['group']
        by_group.setdefault(group, []).append(current)
        # O checksum inclui todos os dados atuais do registro; nao ha logica que muda valores.
        records.append({'row': current, 'items_count': child_count, 'locked': locked, 'group': group})

    actual_unkeyed = {(row['user_id'], row['id']) for row in db.execute("""
      SELECT id,user_id FROM monthly_finances
      WHERE carry_key IS NULL OR TRIM(carry_key) = ''
    """)}
    if actual_unkeyed != expected_ids:
        missing = sorted(expected_ids - actual_unkeyed)
        unexpected = sorted(actual_unkeyed - expected_ids)
        raise PlanError(f'Conjunto sem chave divergiu do relatorio de 49 linhas: ausentes={missing[:12]}, adicionais={unexpected[:12]}. Nao aplicar sem novo diagnostico.')

    anchors = {}
    for info in manifest['key_anchors']:
        row = fetchone_dict(db, 'SELECT * FROM monthly_finances WHERE id=? AND user_id=?', (info['id'], info['user_id']))
        if not row:
            raise PlanError(f'Ancora nao encontrada: {info}')
        for field in ('user_id', 'type', 'description'):
            if row[field] != info[field]:
                raise PlanError(f'Ancora alterada: id {info["id"]}, {field}.')
        if row['amount_mode'] != 'fixed':
            raise PlanError(f'Ancora id={info["id"]} mudou de modo financeiro.')
        carry = str(row['carry_key'] or '').strip()
        if not carry:
            raise PlanError(f'Ancora id={info["id"]} perdeu a chave.')
        anchors[info['group']] = carry
        records.append({'anchor': row, 'group': info['group']})

    for group, group_rows in by_group.items():
        user = group_rows[0]['user_id']
        target = anchors.get(group)
        # A chave reutilizada precisa ser livre nas competencias a regularizar.
        if target:
            for row in group_rows:
                collision = fetchone_dict(db, '''
                  SELECT id FROM monthly_finances
                  WHERE user_id=? AND year=? AND month=? AND carry_key=? LIMIT 1
                ''', (user, row['year'], row['month'], target))
                if collision:
                    raise PlanError(f'Conflito de unicidade: grupo {group}, competencia {row["month"]}/{row["year"]}, id {collision["id"]}.')
            interruption = fetchone_dict(db, '''
              SELECT year,month FROM monthly_finance_carry_exceptions
              WHERE user_id=? AND carry_key=?
              ORDER BY year, month LIMIT 1
            ''', (user, target))
            if interruption:
                stop = (int(interruption['year']), int(interruption['month']))
                if any((int(row['year']), int(row['month'])) >= stop for row in group_rows):
                    raise PlanError(f'Chave do grupo {group} foi interrompida antes de uma competencia que seria vinculada.')
        # Verifica chaves atuais que possam competir com novos grupos de mesmo nome.
        else:
            for row in group_rows:
                existing = db.execute('''
                  SELECT id, carry_key FROM monthly_finances
                  WHERE user_id=? AND type=? AND amount_mode=?
                    AND TRIM(COALESCE(description,''))=TRIM(?)
                    AND year=? AND month=? AND carry_key IS NOT NULL AND TRIM(carry_key)<>''
                ''', (user, row['type'], row['amount_mode'], row['description'], row['year'], row['month'])).fetchone()
                if existing:
                    raise PlanError(f'Outra recorrencia ocupa o mesmo nome/mes do grupo {group}, id {existing["id"]}.')

    planned_exceptions = []
    historical_tim_group = '1:expense:Conta Tim:historico-2026-10'
    future_tim_group = '1:expense:Conta Tim:desde-2027-08'
    # Nunca reativar o registro historico de outubro/2026 ao consultar novembro.
    # A cadeia de agosto/2027 e posterior recebe OUTRA chave, sem interrupcao.
    if historical_tim_group in by_group:
        historical = by_group[historical_tim_group]
        if (len(historical) != 1 or int(historical[0]['id']) != 21
                or int(historical[0]['year']) != 2026 or int(historical[0]['month']) != 10
                or future_tim_group not in by_group or len(by_group[future_tim_group]) != 8):
            raise PlanError('Separacao historica da Conta Tim divergente. Nao aplicar.')
        planned_exceptions.append({
            'user_id': 1, 'group': historical_tim_group, 'year': 2026, 'month': 11,
            'explanation': 'Bloquear propagacao do registro historico de 10/2026 a partir de 11/2026; preservar recorrencia futura iniciada em 08/2027.'
        })
    if '3:expense:Academia' in by_group:
        if academy_mode == 'historical':
            planned_exceptions.append({'user_id': 3, 'group': '3:expense:Academia', 'year': 2026, 'month': 5,
                                       'explanation': 'Interrupcao historica confirmada pelo operador; nao propagar a partir de maio/2026.'})
        elif academy_mode == 'review':
            print('ATENCAO: Academia (usuario 3, abril/2026) e historica. Refaca a previa com --academy-mode historical antes do apply.')

    # A assinatura inclui valores/pagamentos para detectar mudancas entre dry-run e apply,
    # mas esses dados nunca entram no manifesto entregue ao usuario.
    all_exceptions = [dict(row) for row in db.execute('SELECT user_id,carry_key,year,month FROM monthly_finance_carry_exceptions ORDER BY user_id,carry_key,year,month')]
    lock_rows = [dict(row) for row in db.execute('SELECT user_id,year,month FROM closed_months ORDER BY user_id,year,month')]
    digest_content = {
        'manifest': manifest,
        'academy_mode': academy_mode,
        'records': records,
        'all_exceptions': all_exceptions,
        'closed_months': lock_rows,
        'planned_exceptions': planned_exceptions
    }
    fingerprint = hashlib.sha256(json.dumps(digest_content, ensure_ascii=False, sort_keys=True, default=str).encode()).hexdigest()
    return {'by_group': by_group, 'anchors': anchors, 'exceptions': planned_exceptions, 'hash': fingerprint,
            'count': len(manifest['rows']), 'academy_mode': academy_mode,
            'blocked': academy_mode == 'review' and '3:expense:Academia' in by_group}


def show_plan(plan, manifest):
    print('=== AcerttaPay 8.0.14 - SIMULACAO DE REGULARIZACAO (SEM DELETE) ===')
    for group in sorted(plan['by_group']):
        items = plan['by_group'][group]
        months = [f"{i['month']:02d}/{i['year']}" for i in items]
        target = 'REUTILIZAR_CHAVE_EXISTENTE' if group in plan['anchors'] else 'GERAR_UUID_NOVO'
        print(f'  {group}: {len(items)} registro(s) | {target} | {months[0]} ... {months[-1]} | IDs={",".join(str(i["id"]) for i in items)}')
    print(f'Registros sem chave: {plan["count"]}; usuarios: {sorted({r["user_id"] for r in manifest["rows"]})}')
    print('Mudancas financeiras planejadas: ZERO (nenhum valor, pagamento, descricao, data ou item sera modificado).')
    print('Excluir registros: ZERO.')
    for exception in plan['exceptions']:
        print(f'Interrupcao de propagacao adicional (somente se escolhida): {exception}')
    if plan['blocked']:
        print('STATUS: PENDENTE. Necessaria escolha explicita para Academia; --apply sera recusado.')
    else:
        print('STATUS: PREVIA GERADA. A aplicacao ainda exige hash, contagem, backup e confirmacao.')
    print(f'EXPECTED_COUNT={plan["count"]}')
    print(f'EXPECTED_HASH={plan["hash"]}')


def apply(db, plan, manifest):
    target_keys = dict(plan['anchors'])
    for group in plan['by_group']:
        if group not in target_keys:
            target_keys[group] = str(uuid.uuid4())
    updated = 0
    for row in manifest['rows']:
        result = db.execute('''
          UPDATE monthly_finances SET carry_key=?
          WHERE user_id=? AND id=? AND (carry_key IS NULL OR TRIM(carry_key)='')
        ''', (target_keys[row['group']], row['user_id'], row['id']))
        if result.rowcount != 1:
            raise PlanError(f'Falha na atribuicao da chave do id {row["id"]} / usuario {row["user_id"]}.')
        updated += 1
    for item in plan['exceptions']:
        db.execute('''
          INSERT OR IGNORE INTO monthly_finance_carry_exceptions(user_id,carry_key,year,month,created_at)
          VALUES (?,?,?,?,?)
        ''', (item['user_id'], target_keys[item['group']], item['year'], item['month'], dt.datetime.now(dt.timezone.utc).isoformat()))
    errors = db.execute('PRAGMA foreign_key_check').fetchmany(5)
    if errors:
        raise PlanError(f'Integridade referencial invalida: {errors}')
    if db.execute('PRAGMA quick_check').fetchone()[0] != 'ok':
        raise PlanError('PRAGMA quick_check nao retornou ok.')
    if db.execute("SELECT COUNT(*) FROM monthly_finances WHERE carry_key IS NULL OR TRIM(carry_key)=''").fetchone()[0] != 0:
        raise PlanError('Persistem registros sem chave apos a atualizacao.')
    return updated, target_keys


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--db', required=True, type=Path)
    ap.add_argument('--academy-mode', choices=['review', 'historical'], default='review',
                    help='review = diagnostico bloqueado; historical = preservar 04/2026 e interromper a partir de 05/2026 (decisao confirmada)')
    ap.add_argument('--apply', action='store_true', help='Executar o reparo depois da validacao do dry-run.')
    ap.add_argument('--expected-count', type=int)
    ap.add_argument('--expected-hash')
    ap.add_argument('--confirm')
    ap.add_argument('--backup-dir', type=Path)
    args = ap.parse_args()
    manifest = json.loads(MANIFEST.read_text(encoding='utf8'))
    if not args.apply:
        with connect(args.db, True) as db:
            show_plan(snapshot(db, manifest, args.academy_mode), manifest)
        return 0
    if args.academy_mode == 'review':
        raise PlanError('Academia foi confirmada historica: use --academy-mode historical para aplicar.')
    if args.expected_count != 49 or not args.expected_hash or args.confirm != CONFIRM or args.backup_dir is None:
        raise PlanError('Aplicacao bloqueada: exige --expected-count 49, --expected-hash da previa, --confirm e --backup-dir.')
    if not args.backup_dir.exists() or not args.backup_dir.is_dir():
        raise PlanError('Diretorio de backup inexistente. Crie-o fora da pasta do aplicativo e tente novamente.')
    db = connect(args.db, False)
    try:
        current = snapshot(db, manifest, args.academy_mode)
        show_plan(current, manifest)
        if current['blocked'] or current['hash'] != args.expected_hash or current['count'] != args.expected_count:
            raise PlanError('Conjunto de dados mudou desde a previa, ou assinatura/contagem divergente. Nada sera alterado.')
        # Online SQLite backup API: copia snapshot consistente inclusive no modo WAL.
        backup_name = 'acerttapay-before-carry-repair-' + dt.datetime.now(dt.timezone.utc).strftime('%Y%m%dT%H%M%SZ') + '-' + uuid.uuid4().hex[:8] + '.sqlite3'
        backup_path = args.backup_dir / backup_name
        with sqlite3.connect(backup_path) as backup:
            db.backup(backup)
            if backup.execute('PRAGMA integrity_check').fetchone()[0] != 'ok':
                raise PlanError('Backup nao passou no integrity_check. Nenhuma alteracao executada.')
        print(f'BACKUP_CRIADO={backup_path}')
        db.execute('BEGIN IMMEDIATE')
        try:
            inside = snapshot(db, manifest, args.academy_mode)
            if inside['hash'] != args.expected_hash:
                raise PlanError('Alteracoes detectadas antes da transacao. Rollback acionado.')
            updated, keys = apply(db, inside, manifest)
            db.execute('COMMIT')
        except BaseException:
            db.execute('ROLLBACK')
            raise
        print(f'APLICADO: {updated} linhas receberam carry_key; {len(inside["exceptions"])} interrupcao(oes); 0 exclusoes.')
        print('MAPA_DE_CHAVES_GERADAS_E_REUTILIZADAS:')
        for group, carry in sorted(keys.items()):
            print(f'  {group} -> {carry}')
        return 0
    finally:
        db.close()


if __name__ == '__main__':
    try:
        sys.exit(main())
    except (PlanError, sqlite3.DatabaseError, OSError, ValueError, KeyError) as error:
        print(f'ERRO_SEGURO: {error}', file=sys.stderr)
        sys.exit(2)
