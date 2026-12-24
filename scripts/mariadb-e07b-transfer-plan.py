#!/usr/bin/env python3
"""E07-B: deterministic, aggregate-only import ordering. Never opens any database."""
from __future__ import annotations

import argparse
import heapq
import json
import os
from pathlib import Path
import re
import sys

REFERENCE = Path(__file__).resolve().parent.parent / 'src/persistence/mariadb/schema-snapshot.json'
IDENTIFIER = re.compile(r'^[A-Za-z_][A-Za-z_0-9]*$')
# All entries are references to table names, not credentials or row content.
SENSITIVE_TABLES = frozenset({
    'pluggy_credentials', 'pluggy_webhook_configs', 'user_passkeys',
    'user_security_settings', 'push_subscriptions'
})


def build_plan(inventory: dict, reference: dict) -> dict:
    if not isinstance(inventory, dict) or not isinstance(reference, dict):
        raise ValueError('Invalid inventory/reference format.')
    if inventory.get('phase') != 'E07-A' or inventory.get('mode') != 'SQLITE_READ_ONLY_AGGREGATES_ONLY':
        raise ValueError('Only E07-A aggregate-only inventories are accepted.')
    if inventory.get('no_sql_writes') is not True or inventory.get('no_mariadb_connection') is not True:
        raise ValueError('Unsafe inventory provenance.')
    if inventory.get('result') != 'SOURCE_INVENTORY_READY_FOR_RECONCILIATION_DESIGN' or inventory.get('blockers') != []:
        raise ValueError('E07-A source inventory has unresolved blockers.')
    if inventory.get('schema_drift', {}).get('structural_differences') != []:
        raise ValueError('E07-A source schema has structural differences.')
    if inventory.get('integrity', {}).get('quick_check') != 'ok' or \
       inventory.get('integrity', {}).get('foreign_key_violation_count') != 0 or \
       inventory.get('integrity', {}).get('integer_cents_problems') != []:
        raise ValueError('E07-A source failed an integrity gate.')
    expected = reference.get('tables')
    if reference.get('snapshot_version') != 1 or not isinstance(expected, list) or not expected:
        raise ValueError('Unexpected schema reference.')
    tables = {}
    for entry in expected:
        name = entry.get('name')
        if not isinstance(name, str) or not IDENTIFIER.fullmatch(name) or name in tables:
            raise ValueError('Invalid or duplicate reference table name.')
        tables[name] = entry
    count_rows = inventory.get('table_counts')
    if not isinstance(count_rows, list):
        raise ValueError('E07-A table count detail is missing.')
    rows = {}
    for entry in count_rows:
        name = entry.get('table')
        count = entry.get('count')
        if not isinstance(name, str) or not IDENTIFIER.fullmatch(name) or name in rows or \
           type(count) is not int or count < 0:
            raise ValueError('Invalid or duplicate E07-A table count.')
        rows[name] = count
    if set(rows) != set(tables):
        raise ValueError('Reference/inventory table names disagree.')
    counts = inventory.get('counts', {})
    if any(type(counts.get(k)) is not int for k in ('tables', 'columns', 'foreign_key_entries', 'indexes', 'triggers', 'total_rows')):
        raise ValueError('Invalid E07-A aggregate metadata.')
    cols = sum(len(t['columns']) for t in tables.values())
    fks = sum(len(t.get('foreign_keys', [])) for t in tables.values())
    indices = sum(len(t.get('indexes', [])) for t in tables.values())
    if counts['tables'] != len(tables) or counts['columns'] != cols or counts['foreign_key_entries'] != fks or \
       counts['indexes'] != indices or counts['triggers'] != len(reference.get('triggers_not_converted', [])) or \
       counts['total_rows'] != sum(rows.values()):
        raise ValueError('E07-A summary totals disagree with the actual reference.')

    dependencies: dict[str, set[str]] = {n: set() for n in tables}
    dependents: dict[str, set[str]] = {n: set() for n in tables}
    self_references = []
    for name, info in tables.items():
        for fk in info.get('foreign_keys', []):
            parent = fk.get('table')
            if parent not in tables:
                raise ValueError('Reference has a foreign key to an unknown table.')
            if parent == name:
                self_references.append(name)
            else:
                dependencies[name].add(parent)
                dependents[parent].add(name)
    # Stable topological sort; referenced (parent) tables come before children.
    degree = {name: len(parents) for name, parents in dependencies.items()}
    ready = [name for name, n in degree.items() if n == 0]
    heapq.heapify(ready)
    order = []
    while ready:
        name = heapq.heappop(ready)
        order.append(name)
        for child in sorted(dependents[name]):
            degree[child] -= 1
            if degree[child] == 0:
                heapq.heappush(ready, child)
    cycles = sorted(name for name, count in degree.items() if count > 0)
    blockers = []
    if cycles:
        blockers.append('foreign_key_dependency_cycle_requires_separate_load_strategy')
    if self_references:
        blockers.append('self_referencing_foreign_keys_require_row_level_strategy')
    sensitive = [{'table': name, 'rows': rows[name]} for name in sorted(SENSITIVE_TABLES & set(rows)) if rows[name] > 0]
    batch_size = 500
    plan = {
        'phase': 'E07-B',
        'mode': 'AGGREGATES_ONLY_PLAN',
        'no_sqlite_connection': True,
        'no_mariadb_connection': True,
        'no_data_copy': True,
        'source_report_result': inventory['result'],
        'snapshot_reference_version': reference['snapshot_version'],
        'counts': {
            'tables': len(tables), 'columns': cols, 'foreign_key_entries': fks,
            'indexes': indices, 'triggers': counts['triggers'], 'total_rows': sum(rows.values()),
        },
        'dependency_order_complete': not bool(cycles or self_references),
        'cycle_tables': cycles,
        'self_reference_tables': sorted(set(self_references)),
        'table_load_plan': [
            {'order': i + 1, 'table': name, 'rows': rows[name],
             'depends_on': sorted(dependencies[name]),
             'estimated_batches_at_500_rows': (rows[name] + batch_size - 1) // batch_size,
             'auto_increment': bool(tables[name].get('auto_increment'))}
            for i, name in enumerate(order)
        ],
        'sensitive_content_tables_present': sensitive,
        'indexes_requiring_semantic_comparison': [
            {'table': t['name'], 'index': idx['name']}
            for t in expected for idx in t.get('indexes', []) if idx.get('partial')
        ],
        'blockers': blockers,
        'result': 'SOURCE_LOAD_PLAN_BLOCKED' if blockers else 'SOURCE_LOAD_ORDER_READY_FOR_LOADER_DESIGN',
        'mandatory_future_gates': [
            'Freeze all application writes and background integrations before final snapshot/cutover.',
            'Obtain a consistent SQLite backup including committed WAL using sqlite3 backup API.',
            'Keep source file and independent recovery copy; never overwrite either.',
            'Assess credential, passkey, webhook and push token handling before any row transfer.',
            'Preserve primary keys, parent links, autoincrement sequences, cents and closed periods.',
            'Reconcile all table counts, IDs, dependent rows, checksums and security boundaries.',
            'Verify target schema and privileges with a separate approved procedure.',
            'Coordinate sessions, uploads and exactly-once jobs before multiple app instances.',
            'Do not enable MariaDB engine, change data or copy records during E07-B.'
        ]
    }
    return plan


def write_private(output: Path, plan: dict) -> None:
    if not output.is_absolute() or output.is_symlink():
        raise ValueError('Output must be an absolute, non-symlink private directory.')
    output.mkdir(parents=True, exist_ok=True, mode=0o700)
    if output.stat().st_mode & 0o077:
        raise ValueError('Output directory must have permissions 0700 (or stricter).')
    lines = [
        '# AcerttaPay E07-B — Plano de transferência (sem executar a migração)', '',
        '**Estado:** ' + plan['result'], '',
        f"**Estrutura:** {plan['counts']['tables']} tabelas, {plan['counts']['foreign_key_entries']} FKs, "+
        f"{plan['counts']['total_rows']} registros agregados.", '',
        '**Sequência calculada:** ' + str(len(plan['table_load_plan'])) + ' tabelas.', '',
        '## Dependências e exceções', '',
        '- Ciclos: ' + (', '.join(plan['cycle_tables']) or 'nenhum'),
        '- Autorrelacionamentos: ' + (', '.join(plan['self_reference_tables']) or 'nenhum'),
        '- Tabelas com conteúdo sensível: ' + (', '.join(x['table'] for x in plan['sensitive_content_tables_present']) or 'nenhuma contagem positiva'),
        '', '## Ordem de carga proposta (somente metadados)', '',
        '| Ordem | Tabela | Linhas | Dependências |', '|---:|---|---:|---|',
        *[f"| {t['order']} | `{t['table']}` | {t['rows']} | {', '.join(t['depends_on']) or '-'} |" for t in plan['table_load_plan']],
        '', '## Barreiras para qualquer migração efetiva', '',
        *['- ' + x for x in plan['mandatory_future_gates']], ''
    ]
    for name, content in (
        ('E07B_Planejamento_Readonly.json', json.dumps(plan, ensure_ascii=False, indent=2) + '\n'),
        ('E07B_Resumo.md', '\n'.join(lines))
    ):
        dst = output / name
        if dst.is_symlink():
            raise ValueError('Output file must not be a symlink.')
        fd = os.open(dst, os.O_WRONLY | os.O_CREAT | os.O_TRUNC | getattr(os, 'O_NOFOLLOW', 0), 0o600)
        with os.fdopen(fd, 'w', encoding='utf-8') as stream:
            stream.write(content)
        dst.chmod(0o600)


def main(argv=None) -> int:
    parser = argparse.ArgumentParser(description='E07-B: aggregate-only load plan; never opens SQLite or MariaDB.')
    parser.add_argument('--inventory', required=True, type=Path)
    parser.add_argument('--output', required=True, type=Path)
    opts = parser.parse_args(argv)
    if not opts.inventory.is_absolute() or not opts.output.is_absolute():
        parser.error('Inventory and output paths must be absolute.')
    try:
        with opts.inventory.open(encoding='utf-8') as stream:
            inventory = json.load(stream)
        with REFERENCE.open(encoding='utf-8') as stream:
            reference = json.load(stream)
        result = build_plan(inventory, reference)
        write_private(opts.output, result)
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print('E07B_PLAN_FAIL: ' + str(exc), file=sys.stderr)
        return 2
    print('E07B_PLAN_' + ('PASS' if not result['blockers'] else 'BLOCKED') +
          f" tables={result['counts']['tables']} rows={result['counts']['total_rows']}" +
          f" ordered={len(result['table_load_plan'])} cycles={len(result['cycle_tables'])}" +
          ' SQLite_connections=0 MariaDB_connections=0 SQL_writes=0')
    print('Reports: ' + str(opts.output/'E07B_Planejamento_Readonly.json') +
          ' ; ' + str(opts.output/'E07B_Resumo.md'))
    return 3 if result['blockers'] else 0


if __name__ == '__main__':
    raise SystemExit(main())
