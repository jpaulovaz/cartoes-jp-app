#!/usr/bin/env python3
"""AcerttaPay 8.3.8 - PREVIEW SOMENTE LEITURA do encerramento da projecao 168.

Nao tem modo de escrita. Nao atualiza/insere/remove dados. O banco SQLite
real e quaisquer arquivos WAL/SHM devem permanecer sob operacao normal.

O fechamento efetivo exige script independente, revisao do dry-run, aprovacao
especifica e backup SQLite consistente antes de transacao de alteracao.
"""
import argparse
import json
import sqlite3
import sys
from pathlib import Path
from urllib.parse import quote

CASE = {
    'projection': 168,
    'owner': 1,
    'origin': 3779,
    'recipient': 10,
    'missing': 3351,
    'expected_cents': 29213,
}


def obj(value):
    try:
        data = json.loads(value or 'null')
        return data if isinstance(data, dict) else {}
    except (TypeError, ValueError):
        return {}


def main():
    parser = argparse.ArgumentParser(description='Somente leitura: plano de desligamento da projecao 168')
    parser.add_argument('--db', required=True, help='Caminho absoluto do SQLite da PRE-PRODUCAO')
    parser.add_argument('--projection', type=int, required=True, help='Exclusivamente 168')
    args = parser.parse_args()
    if args.projection != CASE['projection']:
        parser.error('BLOQUEADO: este diagnostico esta limitado a projecao 168')
    path = Path(args.db).expanduser().resolve()
    if not path.is_file():
        parser.error('BLOQUEADO: banco SQLite nao encontrado')
    errors = []
    reviews = []

    def check(condition, label):
        status = '[OK]' if condition else '[BLOCK]'
        print(f'  {status} {label}')
        if not condition:
            errors.append(label)

    try:
        uri = 'file:' + quote(str(path), safe='/') + '?mode=ro'
        with sqlite3.connect(uri, uri=True, timeout=5) as db:
            db.row_factory = sqlite3.Row
            db.execute('PRAGMA query_only=ON')
            db.execute('PRAGMA foreign_keys=ON')
            db.execute('BEGIN')
            print('ACERTTAPAY 8.3.8 - DRY-RUN DE ENCERRAMENTO - SOMENTE LEITURA')
            print('Escopo unico: projecao=168, compra origem=3779, destino inexistente=3351')
            p = db.execute('SELECT * FROM purchase_share_projections WHERE id=?', (args.projection,)).fetchone()
            if p is None:
                print('[BLOCK] Projecao nao encontrada; nenhuma acao proposta')
                return 2
            check((p['owner_user_id'], p['owner_txn_id'], p['recipient_user_id'], p['recipient_txn_id']) ==
                  (CASE['owner'], CASE['origin'], CASE['recipient'], CASE['missing']),
                  'identidades e IDs correspondem exatamente ao incidente aprovado')
            check(p['state'] == 'active' and p['duplicate_decision'] == 'replace_manual'
                  and p['recipient_created'] == 0,
                  'projecao ativa, decisao replace_manual e compra nao criada pelo compartilhamento')
            check(p['shared_amount_cents'] == CASE['expected_cents'],
                  'valor da projecao preservado em 29213 centavos')
            check(bool(obj(p['manual_snapshot_json']).get('transaction')),
                  'snapshot da compra manual continua preservado')

            origin = db.execute('SELECT id,user_id,amount_cents,card_id FROM transactions WHERE id=? AND user_id=?',
                                (CASE['origin'], CASE['owner'])).fetchone()
            check(origin is not None, 'compra 3779 continua pertencendo ao titular')
            occupied = db.execute('SELECT COUNT(*) FROM transactions WHERE id=?', (CASE['missing'],)).fetchone()[0]
            check(occupied == 0, 'ID 3351 nao foi reutilizado por nenhum usuario')
            other = db.execute('SELECT COUNT(*) FROM purchase_share_projections WHERE id<>? AND recipient_txn_id=?',
                               (CASE['projection'], CASE['missing'])).fetchone()[0]
            check(other == 0, 'nenhuma outra projecao referencia a compra 3351')
            bad_allocs = db.execute('SELECT COUNT(*) FROM allocations WHERE transaction_id=?', (CASE['missing'],)).fetchone()[0]
            check(bad_allocs == 0, 'nenhum rateio da compra ausente permanece no banco')
            financial_link = db.execute('SELECT COUNT(*) FROM pluggy_financial_links WHERE local_txn_id=?',
                                        (CASE['missing'],)).fetchone()[0]
            check(financial_link == 0, 'nenhum vinculo financeiro Pluggy aponta para o ID 3351')
            owner_alloc = db.execute('''SELECT COUNT(*) AS n, COALESCE(SUM(share_cents),0) AS cents FROM allocations
                         WHERE user_id=? AND transaction_id=? AND person_id=?''',
                         (CASE['owner'], CASE['origin'], p['owner_person_id'])).fetchone()
            check(owner_alloc['n'] == 1 and owner_alloc['cents'] == CASE['expected_cents'],
                  'rateio original do titular ainda e 29213 centavos (NAO SERA ALTERADO)')
            link = db.execute('''SELECT linked_user_id FROM person_app_links WHERE owner_user_id=? AND person_id=?''',
                              (CASE['owner'], p['owner_person_id'])).fetchone()
            check(link is not None and link['linked_user_id'] == CASE['recipient'],
                  'destinatario corresponde ao vinculo da pessoa no rateio original')
            manual = obj(p['manual_snapshot_json']).get('transaction', {})
            parent = manual.get('parent_txn_id')
            if parent:
                parent_exists = db.execute('SELECT 1 FROM transactions WHERE id=? AND user_id=?',
                                           (parent, CASE['recipient'])).fetchone() is not None
                check(parent_exists, 'parcela-pai do historico ainda existe e sera preservada')
                family_count = db.execute('''SELECT COUNT(*) FROM transactions
                     WHERE user_id=? AND (id=? OR parent_txn_id=?)''',
                     (CASE['recipient'], parent, parent)).fetchone()[0]
                print(f'  familia_legada={parent}; compras_atualmente_existentes={family_count}; nenhuma sera modificada')
            else:
                reviews.append('Nao foi encontrado parent_txn_id no snapshot; conferir historico antes de autorizar')
                print('  [REVIEW] snapshot manual sem parcela-pai')

            # Divergencia de cartao historico -> local e prevista: 25 sintetico,
            # 23 mapeado. O encerramento NAO precisa modificar os cartoes.
            mapping = db.execute('''SELECT recipient_card_id FROM purchase_share_card_mappings
                WHERE recipient_user_id=? AND owner_user_id=? AND owner_card_id=? AND active=1 LIMIT 1''',
                (CASE['recipient'], CASE['owner'], p['owner_card_id'])).fetchone()
            if mapping and mapping['recipient_card_id'] is not None:
                check(mapping['recipient_card_id'] == p['recipient_card_id'],
                      'cartao atual da projecao coincide com mapeamento ativo')
            else:
                print('  [INFO] sem mapeamento local ativo; nenhum mapeamento sera alterado')
            if p['recipient_card_id'] is not None:
                card = db.execute('SELECT id FROM cards WHERE id=? AND user_id=?',
                                  (p['recipient_card_id'], CASE['recipient'])).fetchone()
                check(card is not None, 'cartao destino registrado pertence ao destinatario')

            history = db.execute('SELECT COUNT(*) FROM purchase_share_events WHERE projection_id=?',
                                 (CASE['projection'],)).fetchone()[0]
            check(history > 0, 'historico existente preservado; novo evento auditavel previsto')
            violations = db.execute('PRAGMA foreign_key_check').fetchall()
            check(len(violations) == 0, 'PRAGMA foreign_key_check sem violacoes persistidas')
            items = db.execute('''SELECT COUNT(*) AS total,
                 COALESCE(SUM(CASE WHEN auto_sync_enabled=0 THEN 1 ELSE 0 END),0) AS paused,
                 COALESCE(SUM(CASE WHEN next_sync_at IS NOT NULL THEN 1 ELSE 0 END),0) AS scheduled
                 FROM pluggy_items''').fetchone()
            print(f'  Pluggy: conexoes={items["total"]}, pausadas={items["paused"]}, agendadas={items["scheduled"]}')
            check(items['total'] > 0 and items['paused'] == items['total'] and items['scheduled'] == 0,
                  'todas as consultas automaticas Pluggy estao pausadas')
            print('--- PLANO PROPOSTO (ESTE SCRIPT NAO O EXECUTA) ---')
            print('  1) Projecao 168: state=detached_legacy, recipient_txn_id=NULL, recipient_card_id=NULL,')
            print('     pending_json=NULL, resend_status=NULL, detached_at e updated_at atualizados.')
            print('     Preservar campos owner*, shared_amount_cents, duplicate_decision, manual_snapshot_json,')
            print('     recipient_snapshot_json e synthetic_card_id para auditoria.')
            print('  2) Acrescentar 1 evento purchase_share_events com motivo de desligamento administrativo.')
            print('  3) INSERT/UPDATE/DELETE em transactions, allocations, cards, card_mappings, Pluggy = ZERO.')
            print('  4) Reconciliador passara a ignorar essa projecao terminal; o rateio de Joao permanece.')
            print('  5) Nao restaurar 3351; nao recriar segunda parcela; nao tocar nas outras 18 projecoes.')
            print('  Antes da execucao real: obter aprovacao sobre este relatorio; backup SQLite consistente WAL,')
            print('  revalidacao de todos os predicados numa transacao, rollback/integridade e relatorio final.')
            print(f'RESULTADO: bloqueios={len(errors)} revisoes={len(reviews)}')
            print('STATUS=' + ('BLOQUEADO' if errors else ('REVISAO_MANUAL' if reviews else 'ELEGIVEL_PARA_APROVACAO')))
            print('OPERACAO=READ_ONLY; nenhuma alteracao no SQLite; nao e autorizacao para execucao')
            db.rollback()
            return 2 if errors else 0
    except sqlite3.Error as exc:
        print(f'BLOQUEADO: erro SQLite (somente leitura): {exc}', file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
