#!/usr/bin/env python3
"""E07-A: preflight SQLite *strictly read-only*, no row export or MariaDB connectivity.

Outputs aggregate metadata and counts only. Does not assert migration readiness.
"""
from __future__ import annotations

import argparse
import json
import os
from pathlib import Path
import re
import sqlite3
import sys
from urllib.parse import quote

IDENTIFIER = re.compile(r'^[A-Za-z_][A-Za-z0-9_]*$')
EXPECTED_SNAPSHOT = (Path(__file__).resolve().parent.parent /
                     'src/persistence/mariadb/schema-snapshot.json')


def quote_identifier(identifier: str) -> str:
    if not isinstance(identifier, str) or not IDENTIFIER.fullmatch(identifier):
        raise ValueError('Unsupported table/column identifier in SQLite schema.')
    return '"' + identifier + '"'


def sqlite_readonly(source: Path) -> sqlite3.Connection:
    if not source.is_absolute() or not source.is_file():
        raise ValueError('Select an existing, absolute SQLite source file using --source.')
    # URI read-only mode prohibits writes to SQLite; never use immutable=1 because
    # the source may be in WAL mode and recent committed changes must remain visible.
    uri = 'file:' + quote(str(source), safe='/') + '?mode=ro'
    connection = sqlite3.connect(uri, uri=True, timeout=5)
    connection.row_factory = sqlite3.Row
    connection.execute('PRAGMA query_only=ON')
    connection.execute('PRAGMA busy_timeout=5000')
    if connection.execute('PRAGMA query_only').fetchone()[0] != 1:
        connection.close()
        raise RuntimeError('Unable to enforce SQLite query_only mode.')
    return connection


def inspect(source: Path, reference: Path = EXPECTED_SNAPSHOT) -> dict:
    with reference.open('r', encoding='utf-8') as file:
        snapshot = json.load(file)
    expected_tables = snapshot.get('tables')
    if not isinstance(expected_tables, list) or not expected_tables:
        raise ValueError('Schema reference is absent or invalid.')
    expected = {table['name']: table for table in expected_tables}
    if len(expected) != len(expected_tables):
        raise ValueError('Duplicate reference table names.')
    for name in expected:
        quote_identifier(name)

    connection = sqlite_readonly(source)
    try:
        # Single SQLite read transaction gives a consistent, point-in-time picture
        # of metadata and counts even while the WAL-mode app is active.
        connection.execute('BEGIN')
        names = sorted(row['name'] for row in connection.execute(
            "SELECT name FROM sqlite_master WHERE type='table' "
            "AND name NOT LIKE 'sqlite_%' ORDER BY name"))
        observed = set(names)
        missing = sorted(set(expected) - observed)
        extra = sorted(observed - set(expected))
        missing_triggers = []
        expected_triggers = sorted(snapshot.get('triggers_not_converted') or [])
        actual_triggers = sorted(row['name'] for row in connection.execute(
            "SELECT name FROM sqlite_master WHERE type='trigger' ORDER BY name"))
        for name in expected_triggers:
            if name not in actual_triggers:
                missing_triggers.append(name)

        structural_drift = []
        table_rows = []
        integer_cents_problems = []
        total_rows = 0
        column_count = 0
        foreign_key_entries = 0
        index_count = 0
        for name in names:
            try:
                table = quote_identifier(name)
            except ValueError:
                structural_drift.append({'table': '<unsupported>', 'issue': 'unsafe_identifier'})
                continue
            rows = connection.execute('SELECT COUNT(*) FROM ' + table).fetchone()[0]
            total_rows += int(rows)
            table_rows.append({'table': name, 'count': int(rows)})
            cols = list(connection.execute('PRAGMA table_xinfo(' + table + ')'))
            # Hidden/generated columns are distinguished from original SQLite columns.
            regular_cols = [c for c in cols if c['hidden'] == 0]
            column_count += len(regular_cols)
            fks = list(connection.execute('PRAGMA foreign_key_list(' + table + ')'))
            foreign_key_entries += len(fks)
            indices = list(connection.execute('PRAGMA index_list(' + table + ')'))
            index_count += len(indices)
            if name not in expected:
                continue
            exp = expected[name]
            exp_cols = {c['name']: c for c in exp['columns']}
            act_cols = {c['name']: c for c in regular_cols}
            if set(exp_cols) != set(act_cols):
                structural_drift.append({
                    'table': name, 'issue': 'columns',
                    'missing': sorted(set(exp_cols) - set(act_cols)),
                    'extra': sorted(set(act_cols) - set(exp_cols))
                })
            for col_name in sorted(set(exp_cols) & set(act_cols)):
                ref_col = exp_cols[col_name]
                cur_col = act_cols[col_name]
                if (str(cur_col['type']).strip().upper() !=
                        str(ref_col.get('declared_type') or '').strip().upper() or
                        bool(cur_col['notnull']) != bool(ref_col['not_null']) or
                        int(cur_col['pk']) != int(ref_col['pk_order']) or
                        (cur_col['dflt_value'] is not None) != bool(ref_col['has_default'])):
                    structural_drift.append({'table': name, 'column': col_name,
                                             'issue': 'column_definition'})
            if len(fks) != len(exp.get('foreign_keys', [])):
                structural_drift.append({'table': name, 'issue': 'foreign_key_count',
                                         'expected': len(exp.get('foreign_keys', [])),
                                         'actual': len(fks)})
            # Check index names, uniqueness and partial flags. The SQLite catalog
            # alone is not proof of semantic equivalence to MariaDB constraints.
            exp_idx = {i['name']: (bool(i['unique']), bool(i['partial']))
                       for i in exp.get('indexes', [])}
            act_idx = {i['name']: (bool(i['unique']), bool(i['partial'])) for i in indices}
            if exp_idx != act_idx:
                structural_drift.append({'table': name, 'issue': 'indexes'})
            for col in regular_cols:
                col_name = col['name']
                if col_name.endswith('_cents'):
                    invalid = connection.execute(
                        'SELECT COUNT(*) FROM ' + table + ' WHERE ' +
                        quote_identifier(col_name) +
                        " IS NOT NULL AND typeof(" + quote_identifier(col_name) +
                        ") != 'integer'").fetchone()[0]
                    if invalid:
                        integer_cents_problems.append({'table': name, 'column': col_name,
                                                       'non_integer_count': int(invalid)})

        fk_violation_count = 0
        fk_affected = set()
        for row in connection.execute('PRAGMA foreign_key_check'):
            fk_violation_count += 1
            # Never include row IDs, parent identifiers or values in the report.
            fk_affected.add(row[0])
        quick_rows = [row[0] for row in connection.execute('PRAGMA quick_check(1)')]
        quick_ok = quick_rows == ['ok']
        blockers = []
        if missing or extra:
            blockers.append('source_table_set_differs_from_E04_snapshot')
        if missing_triggers or sorted(set(actual_triggers)-set(expected_triggers)):
            blockers.append('source_trigger_set_differs_from_E04_snapshot')
        if structural_drift:
            blockers.append('source_schema_metadata_drift')
        if fk_violation_count:
            blockers.append('sqlite_foreign_key_integrity_errors')
        if not quick_ok:
            blockers.append('sqlite_quick_check_failed')
        if integer_cents_problems:
            blockers.append('non_integer_financial_cents')

        report = {
            'phase': 'E07-A',
            'mode': 'SQLITE_READ_ONLY_AGGREGATES_ONLY',
            'no_sql_writes': True,
            'no_mariadb_connection': True,
            'source_filename': source.name,
            'sqlite_version': sqlite3.sqlite_version,
            'reference': {'snapshot_version': snapshot.get('snapshot_version'),
                          'tables_expected': len(expected),
                          'custom_reference': reference.resolve() != EXPECTED_SNAPSHOT.resolve()},
            'counts': {'tables': len(names), 'columns': column_count,
                       'foreign_key_entries': foreign_key_entries,
                       'indexes': index_count, 'triggers': len(actual_triggers),
                       'total_rows': total_rows},
            'integrity': {'quick_check': 'ok' if quick_ok else 'FAILED',
                          'foreign_key_violation_count': fk_violation_count,
                          'foreign_key_affected_tables': sorted(fk_affected),
                          'integer_cents_problems': integer_cents_problems},
            'schema_drift': {'missing_tables': missing, 'extra_tables': extra,
                             'missing_triggers': missing_triggers,
                             'unexpected_triggers': sorted(set(actual_triggers)-set(expected_triggers)),
                             'structural_differences': structural_drift},
            'table_counts': table_rows,
            'blockers': blockers,
            'result': 'BLOCKED_FOR_MIGRATION_PLANNING' if blockers else
                      'SOURCE_INVENTORY_READY_FOR_RECONCILIATION_DESIGN',
            'caveats': [
                'No user data, financial values, secrets or row identifiers were exported.',
                'Passing this read-only inventory is NOT approval to migrate or activate MariaDB.',
                'MariaDB destination, required permissions, collations and parity NOT checked.',
                'A consistent SQLite backup including WAL, maintenance, full data copy and reconciliation remain pending.',
                'Multiple instances, shared sessions, jobs, backups and rollback after cutover are not implemented.'
            ]
        }
        return report
    finally:
        try:
            connection.rollback()
        finally:
            connection.close()


def render_markdown(r: dict) -> str:
    c, i, d = r['counts'], r['integrity'], r['schema_drift']
    lines = [
        '# AcerttaPay E07-A — Preflight SQLite (somente leitura)', '',
        '**Estado:** ' + r['result'], '',
        '| Medida | Resultado |', '|---|---:|',
        '| Tabelas | ' + str(c['tables']) + ' |',
        '| Colunas | ' + str(c['columns']) + ' |',
        '| Chaves estrangeiras declaradas | ' + str(c['foreign_key_entries']) + ' |',
        '| Índices SQLite | ' + str(c['indexes']) + ' |',
        '| Triggers | ' + str(c['triggers']) + ' |',
        '| Linhas totais | ' + str(c['total_rows']) + ' |',
        '| quick_check | ' + i['quick_check'] + ' |',
        '| Violações de FK | ' + str(i['foreign_key_violation_count']) + ' |',
        '| Valores `_cents` não inteiros | ' + str(sum(v['non_integer_count'] for v in i['integer_cents_problems'])) + ' |',
        '', '## Desvios e bloqueios', '',
        *(['- ' + item for item in r['blockers']] if r['blockers'] else ['- Nenhum bloqueio neste inventário limitado.']),
        '', '## Tabelas e contagens (sem registros)', '',
        '| Tabela | Linhas |', '|---|---:|',
        *['| `' + row['table'] + '` | ' + str(row['count']) + ' |' for row in r['table_counts']],
        '', '## Limites', '',
        *['- ' + item for item in r['caveats']], ''
    ]
    if d['missing_tables'] or d['extra_tables'] or d['structural_differences']:
        lines.extend(['## Divergências estruturais', ''])
        lines.extend(['- Tabelas ausentes: ' + ', '.join(d['missing_tables'])] if d['missing_tables'] else [])
        lines.extend(['- Tabelas extras: ' + ', '.join(d['extra_tables'])] if d['extra_tables'] else [])
        lines.extend(['- ' + json.dumps(x, ensure_ascii=False, sort_keys=True) for x in d['structural_differences']])
    return '\n'.join(lines) + '\n'


def save_report(output_dir: Path, report: dict) -> None:
    if output_dir.exists() and output_dir.is_symlink():
        raise ValueError('Output directory must not be a symlink.')
    output_dir.mkdir(parents=True, exist_ok=True, mode=0o700)
    for filename, text in (
        ('E07A_Inventario_Readonly.json', json.dumps(report, indent=2, ensure_ascii=False) + '\n'),
        ('E07A_Resumo.md', render_markdown(report))
    ):
        dest = output_dir / filename
        if dest.is_symlink():
            raise ValueError('Existing output files must not be symlinks.')
        fd = os.open(dest, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | getattr(os, 'O_NOFOLLOW', 0), 0o600)
        try:
            with os.fdopen(fd, 'w', encoding='utf-8') as f:
                f.write(text)
        except Exception:
            raise
        os.chmod(dest, 0o600)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description='AcerttaPay E07-A: somente leitura do SQLite; sem acesso MariaDB.')
    parser.add_argument('--source', required=True, type=Path, help='Caminho absoluto do app.db do LAB.')
    parser.add_argument('--output', type=Path, required=True, help='Diretorio privado para relatorios agregados.')
    args = parser.parse_args(argv)
    if not args.source.is_absolute() or not args.output.is_absolute():
        parser.error('--source e --output devem ser absolutos.')
    try:
        report = inspect(args.source)
        save_report(args.output, report)
    except (OSError, sqlite3.Error, ValueError, RuntimeError, KeyError) as exc:
        print('E07A_FAIL: leitura/validacao nao concluida. ' + str(exc), file=sys.stderr)
        return 2
    c = report['counts']
    print('E07A_' + ('PASS' if not report['blockers'] else 'BLOCKED') +
          f' tables={c["tables"]} columns={c["columns"]} rows={c["total_rows"]}' +
          f' FK_violations={report["integrity"]["foreign_key_violation_count"]}' +
          f' drift={len(report["schema_drift"]["structural_differences"])}' +
          ' MariaDB_connections=0 SQL_writes=0')
    print('Reports: ' + str(args.output / 'E07A_Inventario_Readonly.json') +
          ' ; ' + str(args.output / 'E07A_Resumo.md'))
    # Non-zero when a migration precondition is unsafe, even though read-only scan succeeded.
    return 0 if not report['blockers'] else 3


if __name__ == '__main__':
    raise SystemExit(main())
