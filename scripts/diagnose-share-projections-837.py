#!/usr/bin/env python3
"""AcerttaPay 8.3.7: read-only preflight of shared purchases with missing recipients.

This script NEVER changes the database, even when the operator supplies a case ID.
Run on an SQLite backup or on Pre-Production: python3 scripts/diagnose-share-projections-837.py --db /absolute/path/app.db
"""
import argparse
import json
import sqlite3
import sys
from pathlib import Path
from urllib.parse import quote


def snapshot(value):
    try:
        obj = json.loads(value or 'null')
        return obj if isinstance(obj, dict) else {}
    except (ValueError, TypeError):
        return {}


def check(conn, projection):
    p = projection
    source = conn.execute('SELECT id,card_id,due_month,due_year,amount_cents FROM transactions WHERE user_id=? AND id=?',
                          (p['owner_user_id'], p['owner_txn_id'])).fetchone()
    legacy = snapshot(p['manual_snapshot_json']).get('transaction')
    events = conn.execute('''SELECT created_at,after_json FROM purchase_share_events
      WHERE projection_id=? AND event_type IN ('updated','materialized')
      ORDER BY id DESC LIMIT 50''', (p['id'],)).fetchall()
    last_valid = next((e for e in events if snapshot(e['after_json']).get('transaction', {}).get('id') == p['recipient_txn_id']), None)
    original = snapshot(last_valid['after_json']) if last_valid else {}
    after_txn = original.get('transaction') or {}
    after_allocs = original.get('allocations') or []
    card_ok = bool(after_txn.get('card_id') and conn.execute('SELECT 1 FROM cards WHERE user_id=? AND id=?',
                         (p['recipient_user_id'], after_txn['card_id'])).fetchone())
    people_ok = all(conn.execute('SELECT 1 FROM people WHERE user_id=? AND id=?',
                         (p['recipient_user_id'], a.get('person_id'))).fetchone() for a in after_allocs)
    month, year = after_txn.get('due_month'), after_txn.get('due_year')
    month_open = bool(month and year and not conn.execute('SELECT 1 FROM closed_months WHERE user_id=? AND month=? AND year=?',
                                  (p['recipient_user_id'], month, year)).fetchone())
    cross_user = bool(conn.execute('SELECT 1 FROM transactions WHERE id=? AND user_id<>?',
                        (p['recipient_txn_id'], p['recipient_user_id'])).fetchone())
    valid_manual = isinstance(legacy, dict) and int(legacy.get('id') or 0) == p['recipient_txn_id']
    # No writes even when the conditions are met. An authorized repair must use
    # its own reviewed transaction, consistent WAL backup, and rollback path.
    eligible_for_review = bool(source and card_ok and people_ok and month_open and not cross_user
                               and after_txn and valid_manual and p['duplicate_decision'] == 'replace_manual')
    print(f"case={p['id']} state={p['state']} decision={p['duplicate_decision']} missing_local_id={p['recipient_txn_id']}")
    print(f" source_valid={bool(source)} manual_snapshot_matches={valid_manual} event_snapshot={bool(last_valid)}")
    print(f" destination_card_valid={card_ok} allocations_people_valid={people_ok} month_open={month_open} id_conflict={cross_user}")
    print(f" last_valid_event_utc={last_valid['created_at'] if last_valid else 'NONE'} review_candidate={eligible_for_review}")
    print(' operation=DRY_RUN_ONLY (no INSERT/UPDATE/DELETE; not an authorization to restore)')


def main():
    parser = argparse.ArgumentParser(description='Read-only share projection integrity/pre-recovery report')
    parser.add_argument('--db', required=True, help='Absolute path to SQLite database (supports live WAL)')
    parser.add_argument('--projection', type=int, help='Only report this projection ID, e.g. 168')
    args = parser.parse_args()
    file_path = Path(args.db).expanduser().resolve()
    if not file_path.is_file():
        parser.error('Database not found')
    try:
        uri = 'file:' + quote(str(file_path), safe='/') + '?mode=ro'
        with sqlite3.connect(uri, uri=True, timeout=5) as conn:
            conn.row_factory = sqlite3.Row
            conn.execute('PRAGMA query_only=ON')
            conn.execute('PRAGMA foreign_keys=ON')
            conn.execute('BEGIN')
            violations = conn.execute('PRAGMA foreign_key_check').fetchall()
            rows = conn.execute('''SELECT p.* FROM purchase_share_projections p
              LEFT JOIN transactions t ON t.id=p.recipient_txn_id AND t.user_id=p.recipient_user_id
              WHERE p.recipient_txn_id IS NOT NULL AND t.id IS NULL
                AND p.state NOT IN ('removed','friendship_ended','detached_legacy')
                AND (? IS NULL OR p.id=?) ORDER BY p.id''',
                (args.projection, args.projection)).fetchall()
            print('ACERTTAPAY 8.3.7 SHARE DIAGNOSTIC - READ ONLY')
            print(f'foreign_key_check_violations={len(violations)} broken_projections={len(rows)}')
            for p in rows:
                check(conn, p)
            conn.rollback()
        return 0
    except sqlite3.Error as exc:
        print(f'BLOCKED: SQLite read-only diagnosis failed: {exc}', file=sys.stderr)
        return 2


if __name__ == '__main__':
    sys.exit(main())
