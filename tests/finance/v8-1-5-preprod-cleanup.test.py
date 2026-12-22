"""Non-production fixture test. Verifies dry-run, WAL-safe backup and strict scope."""
import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / 'scripts' / 'retire-monthly-finances-preprod.py'

class LegacyCleanupTest(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.db = self.root / 'preprod-fixture.sqlite'
        with sqlite3.connect(self.db) as conn:
            conn.executescript('''
                PRAGMA journal_mode=WAL;
                CREATE TABLE monthly_finances (id INTEGER PRIMARY KEY, user_id INTEGER, type TEXT);
                CREATE TABLE monthly_finance_items (id INTEGER PRIMARY KEY, finance_id INTEGER REFERENCES monthly_finances(id));
                CREATE TABLE monthly_finance_carry_exceptions (id INTEGER PRIMARY KEY);
                CREATE TABLE monthly_finance_alert_logs (id INTEGER PRIMARY KEY);
                CREATE TABLE finance_categories (id INTEGER PRIMARY KEY);
                CREATE TABLE notifications (id INTEGER PRIMARY KEY, type TEXT, related_type TEXT);
                CREATE TABLE scheduled_push_logs (id INTEGER PRIMARY KEY, event_type TEXT);
                CREATE TABLE app_settings (key TEXT PRIMARY KEY, value TEXT);
                CREATE TABLE closed_months (id INTEGER PRIMARY KEY);
                CREATE TABLE scratchpad (id INTEGER PRIMARY KEY);
                CREATE TABLE cards (id INTEGER PRIMARY KEY);
                CREATE TABLE transactions (id INTEGER PRIMARY KEY);
                CREATE TABLE allocations (id INTEGER PRIMARY KEY);
                CREATE TABLE pluggy_bank_transactions (id INTEGER PRIMARY KEY);
                INSERT INTO monthly_finances VALUES (10,1,'expense'),(11,2,'income');
                INSERT INTO monthly_finance_items VALUES (20,10);
                INSERT INTO monthly_finance_carry_exceptions VALUES (3);
                INSERT INTO monthly_finance_alert_logs VALUES (4);
                INSERT INTO finance_categories VALUES (7);
                INSERT INTO notifications VALUES (1,'monthly_finance_date','monthly_finance'),(2,'card_due','card');
                INSERT INTO scheduled_push_logs VALUES (1,'monthly_finance_date'),(2,'card_due');
                INSERT INTO app_settings VALUES ('MONTHLY_FINANCE_DATE_ALERT_ENABLED','1'),('OTHER_KEY','1');
                INSERT INTO closed_months VALUES (4);
                INSERT INTO scratchpad VALUES (5);
                INSERT INTO cards VALUES (6);
                INSERT INTO transactions VALUES (7);
                INSERT INTO allocations VALUES (8);
                INSERT INTO pluggy_bank_transactions VALUES (9);
            ''')

    def run_script(self, *options):
        return subprocess.run([sys.executable, str(SCRIPT), '--environment', 'preprod', '--db', str(self.db), *options],
                              capture_output=True, text=True, check=False)

    def test_requires_explicit_confirmation(self):
        result=self.run_script('--execute')
        self.assertNotEqual(result.returncode,0)
        self.assertIn('requires --scope all-users',result.stderr)

    def test_dry_run_does_not_remove_rows(self):
        result=self.run_script()
        self.assertEqual(result.returncode,0, result.stderr)
        self.assertIn('DRY-RUN',result.stdout)
        with sqlite3.connect(self.db) as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM monthly_finances').fetchone()[0],2)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM notifications').fetchone()[0],2)

    def test_cleanup_preserves_independent_data_and_backup_restores(self):
        result=self.run_script('--execute','--scope','all-users','--confirm','RETIRE_PREPROD_MONTHLY_FINANCES_8_1_5')
        self.assertEqual(result.returncode,0,result.stderr)
        report=json.loads(result.stdout[result.stdout.rfind('{\n  "result"'):])
        backup=Path(report['backup'])
        self.assertTrue(backup.is_file())
        self.assertTrue(Path(report['report']).is_file())
        with sqlite3.connect(self.db) as db:
            for table in ['monthly_finances','monthly_finance_items','monthly_finance_carry_exceptions','monthly_finance_alert_logs','finance_categories']:
                self.assertEqual(db.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0],0)
            for table in ['closed_months','scratchpad','cards','transactions','allocations','pluggy_bank_transactions']:
                self.assertEqual(db.execute(f'SELECT COUNT(*) FROM {table}').fetchone()[0],1)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM notifications').fetchone()[0],1)
            self.assertEqual(db.execute("SELECT key FROM app_settings").fetchone()[0],'OTHER_KEY')
        with sqlite3.connect(backup) as db:
            self.assertEqual(db.execute('SELECT COUNT(*) FROM monthly_finances').fetchone()[0],2)
            self.assertEqual(db.execute('SELECT COUNT(*) FROM monthly_finance_items').fetchone()[0],1)

if __name__=='__main__':
    unittest.main()
