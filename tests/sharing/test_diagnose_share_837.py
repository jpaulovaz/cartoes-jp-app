"""Regression tests for the 8.3.7 read-only orphan share diagnostic."""
import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[2] / 'scripts' / 'diagnose-share-projections-837.py'


class ShareDiagnosticTests(unittest.TestCase):
    def test_orphan_is_reported_without_modifying_sqlite(self):
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / 'fake.db'
            with sqlite3.connect(db_path) as db:
                db.executescript('''
                    CREATE TABLE transactions(id INTEGER PRIMARY KEY, user_id INTEGER,card_id INTEGER,due_month INTEGER,due_year INTEGER,amount_cents INTEGER);
                    CREATE TABLE purchase_share_projections(id INTEGER PRIMARY KEY,owner_user_id INTEGER,owner_txn_id INTEGER,recipient_user_id INTEGER,recipient_txn_id INTEGER,state TEXT,duplicate_decision TEXT,manual_snapshot_json TEXT);
                    CREATE TABLE purchase_share_events(id INTEGER PRIMARY KEY,projection_id INTEGER,event_type TEXT,created_at TEXT,after_json TEXT);
                    CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER);
                    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER);
                    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
                    INSERT INTO transactions VALUES(42,1,10,2,2027,29213);
                    INSERT INTO cards VALUES(20,2);
                    INSERT INTO people VALUES(99,2);
                ''')
                old = {'transaction': {'id': 3351, 'description': 'manual original'}}
                after = {'transaction': {'id': 3351, 'card_id': 20, 'due_month': 2, 'due_year': 2027},
                         'allocations': [{'person_id': 99, 'share_cents': 29213}]}
                db.execute('INSERT INTO purchase_share_projections VALUES(168,1,42,2,3351,?,?,?)',
                           ('active', 'replace_manual', json.dumps(old)))
                db.execute('INSERT INTO purchase_share_events VALUES(1,168,?,?,?)',
                           ('updated', '2026-12-25T02:45:14.870Z', json.dumps(after)))
                db.commit()
                before = list(db.iterdump())
            p = subprocess.run([sys.executable, str(SCRIPT), '--db', str(db_path), '--projection', '168'],
                               capture_output=True, text=True, check=False)
            self.assertEqual(p.returncode, 0, p.stderr)
            self.assertIn('broken_projections=1', p.stdout)
            self.assertIn('case=168', p.stdout)
            self.assertIn('review_candidate=True', p.stdout)
            self.assertIn('DRY_RUN_ONLY', p.stdout)
            with sqlite3.connect(db_path) as db:
                self.assertEqual(before, list(db.iterdump()))

    def test_missing_file_fails_closed(self):
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / 'does-not-exist.db'
            p = subprocess.run([sys.executable, str(SCRIPT), '--db', str(path)],
                               capture_output=True, text=True, check=False)
            self.assertNotEqual(p.returncode, 0)
            self.assertFalse(path.exists())


if __name__ == '__main__':
    unittest.main()
