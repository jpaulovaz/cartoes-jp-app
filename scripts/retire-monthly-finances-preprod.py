#!/usr/bin/env python3
"""Retire the legacy monthly-finance data in PRE-PRODUCTION only.

Dry-run by default. This intentionally does NOT drop tables, touch card data,
change closed_months or scratchpad, or execute as part of migrations/startup.
"""
import argparse
import datetime as dt
import hashlib
import json
import os
from pathlib import Path
import sqlite3
import sys
import uuid

VERSION = '8.1.5'
CONFIRMATION = 'RETIRE_PREPROD_MONTHLY_FINANCES_8_1_5'
LEGACY_TABLES = (
    'monthly_finance_items', 'monthly_finances',
    'monthly_finance_carry_exceptions', 'monthly_finance_alert_logs',
    'finance_categories'
)
PRESERVED_TABLES = ('closed_months', 'scratchpad', 'transactions', 'allocations',
                    'cards', 'card_statements', 'purchase_categories',
                    'pluggy_accounts', 'pluggy_transactions')


def quote_ident(value):
    if not value.replace('_', '').isalnum():
        raise ValueError('Invalid SQL identifier')
    return '"' + value + '"'


def table_exists(db, name):
    return db.execute('SELECT 1 FROM sqlite_master WHERE type=\'table\' AND name=?', (name,)).fetchone() is not None


def count(db, table, where='', parameters=()):
    if not table_exists(db, table):
        return 0
    return int(db.execute(f'SELECT COUNT(*) FROM {quote_ident(table)} {where}', parameters).fetchone()[0])


def foreign_key_sources(db):
    found = []
    for row in db.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'"):
        source = row[0]
        if source in LEGACY_TABLES:
            continue
        for fk in db.execute(f'PRAGMA foreign_key_list({quote_ident(source)})'):
            if fk[2] in LEGACY_TABLES:
                found.append({'source': source, 'target': fk[2]})
    return found


def stats(db):
    available = [name for name in LEGACY_TABLES if table_exists(db, name)]
    if 'monthly_finances' not in available:
        raise ValueError('monthly_finances does not exist: wrong database or migration missing')
    outside_refs = foreign_key_sources(db)
    if outside_refs:
        raise ValueError(f'External foreign keys into retired tables; manual audit needed: {outside_refs}')
    totals = {name: count(db, name) for name in LEGACY_TABLES}
    notification_where = "WHERE type = 'monthly_finance_date' OR related_type = 'monthly_finance'"
    notifications = count(db, 'notifications', notification_where)
    settings = count(db, 'app_settings', "WHERE key = 'MONTHLY_FINANCE_DATE_ALERT_ENABLED'")
    push_logs = 0
    if table_exists(db, 'scheduled_push_logs'):
        push_logs = count(db, 'scheduled_push_logs', "WHERE event_type = 'monthly_finance_date'")
    by_user = []
    if table_exists(db, 'monthly_finances'):
        by_user = [dict(user_id=r[0], type=r[1], count=r[2]) for r in db.execute(
            'SELECT user_id, type, COUNT(*) FROM monthly_finances GROUP BY user_id, type ORDER BY user_id, type')]
    return {
        'legacy_tables': totals,
        'legacy_notifications': notifications,
        'legacy_push_logs': push_logs,
        'legacy_runtime_settings': settings,
        'finances_by_user_and_type': by_user,
        'preserved_table_counts': {t: count(db, t) for t in PRESERVED_TABLES if table_exists(db, t)}
    }


def ensure_integrity(db):
    integrity = db.execute('PRAGMA integrity_check').fetchone()
    if integrity is None or integrity[0] != 'ok':
        raise ValueError(f'SQLite integrity_check failed: {integrity}')
    foreign_keys = db.execute('PRAGMA foreign_key_check').fetchall()
    if foreign_keys:
        raise ValueError(f'Foreign key inconsistencies found (first 5): {foreign_keys[:5]}')


def sha256_file(path):
    h = hashlib.sha256()
    with path.open('rb') as f:
        for block in iter(lambda: f.read(1024 * 1024), b''):
            h.update(block)
    return h.hexdigest()


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument('--db', required=True, help='Absolute path of the PRE-PRODUCTION SQLite database')
    parser.add_argument('--environment', required=True, choices=['preprod'], help='Mandatory environment guard')
    parser.add_argument('--execute', action='store_true', help='Apply deletion after successful backup')
    parser.add_argument('--scope', choices=['all-users'], help='Explicit deletion scope, required with --execute')
    parser.add_argument('--confirm', default='', help=f'Exact string required with --execute: {CONFIRMATION}')
    parser.add_argument('--backup-dir', help='Directory to receive SQLite backup and JSON report')
    args = parser.parse_args()

    project_root = Path(__file__).resolve().parent.parent
    metadata = json.loads((project_root / 'package.json').read_text())
    if metadata.get('version') != VERSION:
        parser.error(f'App version must be {VERSION}; detected {metadata.get("version")}')
    raw_source = Path(args.db).expanduser()
    if not raw_source.is_absolute():
        parser.error('SQLite database path must be absolute')
    source = raw_source.resolve()
    if not source.is_file():
        parser.error('SQLite database must already exist; never create a new empty one')
    if source.suffix.lower() not in ('.db', '.sqlite', '.sqlite3'):
        parser.error('Unexpected SQLite file extension')
    if args.execute and (args.scope != 'all-users' or args.confirm != CONFIRMATION):
        parser.error('Destructive operation requires --scope all-users and the exact --confirm value')
    if not args.execute and (args.scope or args.confirm):
        parser.error('--scope and --confirm are reserved for explicit execution; omit for dry-run')

    db_mode = 'rw' if args.execute else 'ro'
    db = sqlite3.connect(f'file:{source}?mode={db_mode}', uri=True, isolation_level=None, timeout=15)
    db.execute('PRAGMA busy_timeout=15000')
    if not args.execute:
        db.execute('PRAGMA query_only=ON')
    db.execute('PRAGMA foreign_keys=ON')
    backup_path = None
    try:
        ensure_integrity(db)
        before = stats(db)
        print(json.dumps({'mode': 'execute' if args.execute else 'dry-run',
                          'environment': args.environment,
                          'database': str(source), 'counts': before}, ensure_ascii=False, indent=2))
        if not args.execute:
            print('DRY-RUN: no data was modified. To execute, first install 8.1.5 and follow the release document.')
            return 0

        backup_folder = Path(args.backup_dir).expanduser().resolve() if args.backup_dir else source.parent / 'retired-finance-backups'
        if backup_folder == source or backup_folder.is_file():
            raise ValueError('Invalid backup destination')
        backup_folder.mkdir(parents=True, exist_ok=True)
        try:
            os.chmod(backup_folder, 0o700)
        except OSError:
            pass
        backup_path = backup_folder / (f'{source.stem}-before-finance-retirement-{dt.datetime.now(dt.timezone.utc).strftime("%Y%m%dT%H%M%SZ")}-{uuid.uuid4().hex[:8]}.sqlite')
        backup_db = sqlite3.connect(str(backup_path))
        try:
            db.backup(backup_db, pages=256, sleep=0.05)
            ensure_integrity(backup_db)
        finally:
            backup_db.close()
        os.chmod(backup_path, 0o600)
        backup_hash = sha256_file(backup_path)

        # Atomic transaction and rollback on any failure. Verify the same counts under the lock.
        db.execute('BEGIN IMMEDIATE')
        try:
            if stats(db) != before:
                raise ValueError('Database changed since the preflight counts; no deletion performed')
            if table_exists(db, 'notifications'):
                db.execute("DELETE FROM notifications WHERE type = 'monthly_finance_date' OR related_type = 'monthly_finance'")
            if table_exists(db, 'scheduled_push_logs'):
                db.execute("DELETE FROM scheduled_push_logs WHERE event_type = 'monthly_finance_date'")
            for table in LEGACY_TABLES:
                if table_exists(db, table):
                    db.execute(f'DELETE FROM {quote_ident(table)}')
            if table_exists(db, 'app_settings'):
                db.execute("DELETE FROM app_settings WHERE key = 'MONTHLY_FINANCE_DATE_ALERT_ENABLED'")
            after = stats(db)
            if any(after['legacy_tables'].values()) or after['legacy_notifications'] or after['legacy_push_logs'] or after['legacy_runtime_settings']:
                raise ValueError('Legacy rows remain after the deletion; rolling back')
            if after['preserved_table_counts'] != before['preserved_table_counts']:
                raise ValueError('Unexpected changes to preserved tables; rolling back')
            ensure_integrity(db)
            db.execute('COMMIT')
        except Exception:
            db.execute('ROLLBACK')
            raise

        report = {
            'version': VERSION, 'environment': args.environment, 'database': str(source),
            'executed_utc': dt.datetime.now(dt.timezone.utc).isoformat(),
            'before': before, 'after': after,
            'backup': str(backup_path), 'backup_sha256': backup_hash,
            'sqlite_integrity': 'ok', 'foreign_keys': 'ok',
            'scope': args.scope
        }
        report_file = backup_path.with_suffix('.report.json')
        report_file.write_text(json.dumps(report, ensure_ascii=False, indent=2))
        os.chmod(report_file, 0o600)
        print(json.dumps({'result': 'executed', 'backup': str(backup_path), 'backup_sha256': backup_hash,
                          'report': str(report_file), 'remaining': after}, ensure_ascii=False, indent=2))
        return 0
    finally:
        db.close()

if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as error:
        print(f'ERROR: {error}', file=sys.stderr)
        sys.exit(1)
