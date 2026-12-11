#!/usr/bin/env python3
"""Restore only historical local person_payments from a pre-v5 backup.
No writes unless --apply; never overwrites a current record.
Requires Python 3 standard library and a stopped application.
"""
import argparse
import datetime
from pathlib import Path
import sqlite3
import sys
import tempfile
from zipfile import ZipFile

BACKUP_ENTRY = 'files/data/app.db'
PAYMENT_FIELDS = ('id', 'user_id', 'person_id', 'month', 'year', 'paid_cents', 'created_at', 'updated_at')


def table_present(conn, table):
    return bool(conn.execute('SELECT 1 FROM sqlite_master WHERE type = ? AND name = ?', ('table', table)).fetchone())


def assert_integrity(conn, label):
    status = conn.execute('PRAGMA integrity_check').fetchone()[0]
    if status != 'ok':
        raise RuntimeError(f'{label}: integrity_check returned {status}')


def prepare_source(zip_path, temp_dir):
    with ZipFile(zip_path) as archive:
        if BACKUP_ENTRY not in archive.namelist():
            raise RuntimeError(f'ZIP is missing {BACKUP_ENTRY}')
        source_path = Path(temp_dir) / 'backup.app.db'
        with archive.open(BACKUP_ENTRY) as file_in, source_path.open('wb') as file_out:
            while block := file_in.read(1024 * 1024):
                file_out.write(block)
    return source_path


def main():
    parser = argparse.ArgumentParser(description='Restore historical local person payments without changing purchases')
    parser.add_argument('--backup', type=Path, required=True, help='Original AcerttaPay pre-upgrade backup ZIP')
    parser.add_argument('--db', type=Path, default=Path('data/app.db'), help='Current SQLite path')
    parser.add_argument('--apply', action='store_true', help='Actually insert missing records; default is dry-run')
    args = parser.parse_args()
    if not args.backup.is_file():
        parser.error(f'Backup not found: {args.backup}')
    if not args.db.is_file():
        parser.error(f'Database not found: {args.db}')
    with tempfile.TemporaryDirectory(prefix='acerttapay-payments-') as directory:
        source_path = prepare_source(args.backup, directory)
        with sqlite3.connect(f'file:{source_path}?mode=ro', uri=True) as source:
            assert_integrity(source, 'Original backup')
            if not table_present(source, 'person_payments'):
                raise RuntimeError('The backup does not contain person_payments')
            source.row_factory = sqlite3.Row
            payments = source.execute('SELECT ' + ', '.join(PAYMENT_FIELDS) + ' FROM person_payments ORDER BY id').fetchall()
            if not payments:
                print('Original backup contains no local payment records. Nothing to restore.')
                return 0
            with sqlite3.connect(args.db, timeout=20) as target:
                assert_integrity(target, 'Current database')
                if not table_present(target, 'person_payments'):
                    raise RuntimeError('Current database lacks person_payments. Run node scripts/migrate.js after installing 5.0.3 first.')
                target_people = { (r[0],r[1]): r[2] for r in target.execute('SELECT id,user_id,name FROM people') }
                missing_people = [ (r['user_id'],r['person_id']) for r in payments if (r['person_id'],r['user_id']) not in target_people ]
                if missing_people:
                    raise RuntimeError(f'{len(missing_people)} backed-up payment records refer to persons absent from current database; no recovery performed')
                # Require same underlying application dataset before moving any money figures.
                probe = source.execute('SELECT id, user_id, amount_cents FROM transactions ORDER BY id LIMIT 25').fetchall()
                probe += source.execute('SELECT id, user_id, amount_cents FROM transactions ORDER BY id DESC LIMIT 25').fetchall()
                for row in probe:
                    got = target.execute('SELECT user_id, amount_cents FROM transactions WHERE id = ?', (row['id'],)).fetchone()
                    if not got or (got[0],got[1]) != (row['user_id'],row['amount_cents']):
                        raise RuntimeError('Backup and current DB have different transactions; recovery halted for safety')
                current = {(r[0],r[1],r[2],r[3]) for r in target.execute('SELECT user_id, person_id, month, year FROM person_payments')}
                to_insert = [r for r in payments if (r['user_id'],r['person_id'],r['month'],r['year']) not in current]
                print(f'Original payment entries: {len(payments)}; already present: {len(payments)-len(to_insert)}; missing: {len(to_insert)}')
                print(f'Unrestored amount: {sum(int(r["paid_cents"] or 0) for r in to_insert)/100:.2f} BRL')
                if not args.apply:
                    print('DRY RUN: no records were changed. Pass --apply to restore.')
                    return 0
                if not to_insert:
                    print('Nothing to restore. Current records were preserved; no snapshot needed.')
                    return 0
                # Read-only protection and rollback-friendly snapshot, created before any INSERT.
                timestamp = datetime.datetime.now().strftime('%Y%m%d-%H%M%S')
                pre_restore_path = args.db.with_name(f'{args.db.name}.pre-restore-5.0.3-{timestamp}.bak')
                with sqlite3.connect(pre_restore_path) as snapshot:
                    target.backup(snapshot)
                try:
                    target.execute('BEGIN IMMEDIATE')
                    target.executemany('''
                      INSERT INTO person_payments(user_id, person_id, month, year, paid_cents, created_at, updated_at)
                      VALUES (?, ?, ?, ?, ?, ?, ?)
                    ''',[(r['user_id'],r['person_id'],r['month'],r['year'],r['paid_cents'],r['created_at'],r['updated_at']) for r in to_insert])
                    if target.execute('PRAGMA foreign_key_check').fetchall():
                        raise RuntimeError('Foreign key check failed; transaction will roll back')
                    target.commit()
                except Exception:
                    target.rollback()
                    raise
                assert_integrity(target,'Recovered database')
                print(f'RESTORED: {len(to_insert)} historical payments. Existing entries were preserved.')
                print(f'Safety copy of current database: {pre_restore_path}')
    return 0

if __name__ == '__main__':
    try:
        sys.exit(main())
    except Exception as exc:
        print(f'RECOVERY ABORTED: {exc}', file=sys.stderr)
        sys.exit(1)
