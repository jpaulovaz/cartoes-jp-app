"""Only-read preview and incident guardrails for the 8.3.8 administrative detach plan."""
import hashlib
import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

SCRIPT = Path(__file__).resolve().parents[2] / 'scripts' / 'preview-detach-share-838.py'


def make_fixture(path):
    with sqlite3.connect(path) as db:
        db.executescript('''
        PRAGMA foreign_keys=ON;
        CREATE TABLE purchase_share_projections(id INTEGER PRIMARY KEY, owner_user_id INTEGER,owner_txn_id INTEGER,recipient_user_id INTEGER,
          recipient_txn_id INTEGER,owner_card_id INTEGER,recipient_card_id INTEGER,owner_person_id INTEGER,shared_amount_cents INTEGER,
          state TEXT,duplicate_decision TEXT,recipient_created INTEGER,manual_snapshot_json TEXT);
        CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,amount_cents INTEGER,parent_txn_id INTEGER);
        CREATE TABLE allocations(id INTEGER PRIMARY KEY,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER);
        CREATE TABLE pluggy_financial_links(local_txn_id INTEGER);
        CREATE TABLE person_app_links(owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER);
        CREATE TABLE purchase_share_card_mappings(recipient_user_id INTEGER,owner_user_id INTEGER,owner_card_id INTEGER,recipient_card_id INTEGER,active INTEGER);
        CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER);
        CREATE TABLE purchase_share_events(projection_id INTEGER,event_type TEXT);
        CREATE TABLE pluggy_items(auto_sync_enabled INTEGER,next_sync_at TEXT);
        INSERT INTO transactions VALUES(3779,1,6,29213,NULL);
        INSERT INTO transactions VALUES(3349,10,23,29213,NULL);
        INSERT INTO allocations VALUES(1,1,3779,101,29213);
        INSERT INTO person_app_links VALUES(1,101,10);
        INSERT INTO cards VALUES(23,10);
        INSERT INTO cards VALUES(25,10);
        INSERT INTO purchase_share_card_mappings VALUES(10,1,6,23,1);
        INSERT INTO purchase_share_events VALUES(168,'updated');
        INSERT INTO pluggy_items VALUES(0,NULL);
        INSERT INTO pluggy_items VALUES(0,NULL);
        ''')
        snapshot=json.dumps({'transaction':{'id':3351,'parent_txn_id':3349}})
        db.execute('INSERT INTO purchase_share_projections VALUES (168,1,3779,10,3351,6,23,101,29213,\'active\',\'replace_manual\',0,?)', (snapshot,))


class PreviewTest(unittest.TestCase):
    def run_preview(self, path, case=168):
        return subprocess.run([sys.executable, str(SCRIPT), '--db', str(path), '--projection', str(case)],
                              capture_output=True, text=True, check=False)

    def test_dry_run_is_read_only_and_eligible_for_review(self):
        with tempfile.TemporaryDirectory() as td:
            path=Path(td)/'app.db'; make_fixture(path)
            before=hashlib.sha256(path.read_bytes()).hexdigest()
            result=self.run_preview(path)
            self.assertEqual(result.returncode,0,result.stderr+'\n'+result.stdout)
            self.assertIn('STATUS=ELEGIVEL_PARA_APROVACAO',result.stdout)
            self.assertIn('OPERACAO=READ_ONLY',result.stdout)
            self.assertEqual(hashlib.sha256(path.read_bytes()).hexdigest(),before)
            with sqlite3.connect(path) as db:
                self.assertEqual(db.execute('SELECT state FROM purchase_share_projections WHERE id=168').fetchone()[0],'active')
                self.assertEqual(db.execute('SELECT COUNT(*) FROM purchase_share_events').fetchone()[0],1)

    def test_blocks_if_unpaused_or_dest_has_reappeared(self):
        with tempfile.TemporaryDirectory() as td:
            path=Path(td)/'app.db'; make_fixture(path)
            with sqlite3.connect(path) as db:
                db.execute('UPDATE pluggy_items SET auto_sync_enabled=1,next_sync_at=\'future\' WHERE rowid=1')
            result=self.run_preview(path)
            self.assertEqual(result.returncode,2)
            self.assertIn('STATUS=BLOQUEADO',result.stdout)
            with sqlite3.connect(path) as db:
                db.execute('UPDATE pluggy_items SET auto_sync_enabled=0,next_sync_at=NULL')
                db.execute('INSERT INTO transactions VALUES(3351,10,23,29213,3349)')
            result=self.run_preview(path)
            self.assertEqual(result.returncode,2)
            self.assertIn('ID 3351 nao foi reutilizado',result.stdout)

    def test_rejects_other_projection_ids(self):
        with tempfile.TemporaryDirectory() as td:
            path=Path(td)/'app.db'; make_fixture(path)
            result=self.run_preview(path,169)
            self.assertNotEqual(result.returncode,0)
            self.assertIn('limitado a projecao 168',result.stderr)


if __name__=='__main__':
    unittest.main()
