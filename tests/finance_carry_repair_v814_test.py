"""Testes do reparo de carry_key; usa SQLite temporario, nunca banco real."""
import json
import re
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPT = ROOT / 'scripts/repair-finance-carry-keys-v8-0-14.py'
MANIFEST = json.loads((ROOT / 'scripts/repair-finance-carry-keys-v8-0-14-manifest.json').read_text(encoding='utf8'))


def fixture(location):
    db = sqlite3.connect(str(location))
    db.executescript('''
      PRAGMA journal_mode=WAL;
      CREATE TABLE monthly_finances(
        id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL,year INTEGER,month INTEGER,
        type TEXT,description TEXT,amount_mode TEXT,category_id INTEGER,
        carry_key TEXT,amount_cents INTEGER,formula TEXT,is_paid INTEGER,paid_at TEXT,day_of_month INTEGER
      );
      CREATE UNIQUE INDEX idx_monthly_finances_user_period_carry_key
        ON monthly_finances(user_id,month,year,carry_key) WHERE carry_key IS NOT NULL;
      CREATE TABLE monthly_finance_items(
        id INTEGER PRIMARY KEY,user_id INTEGER,finance_id INTEGER,item_date TEXT,item_source TEXT,
        amount_cents INTEGER,is_paid INTEGER,paid_at TEXT
      );
      CREATE TABLE monthly_finance_carry_exceptions(
        id INTEGER PRIMARY KEY,user_id INTEGER,carry_key TEXT,year INTEGER,month INTEGER,created_at TEXT,
        UNIQUE(user_id,carry_key,month,year)
      );
      CREATE TABLE closed_months(user_id INTEGER,year INTEGER,month INTEGER);
    ''')
    for row in MANIFEST['rows']:
        amount = 12499 if row['id'] == 21 else (773600 if row['id'] == 31 else 0)
        paid = 1 if row['id'] == 21 else 0
        db.execute('''INSERT INTO monthly_finances(id,user_id,year,month,type,description,amount_mode,category_id,carry_key,amount_cents,formula,is_paid,paid_at,day_of_month)
                      VALUES (?,?,?,?,?,?,?,?,NULL,?,'',?,?,12)''',
                   (row['id'],row['user_id'],row['year'],row['month'],row['type'],row['description'],row['amount_mode'],row['category_id'],amount,paid,'2026-10-01' if paid else None))
    known = {26:(1,2026,12,'expense','Seguro do Carro'),63:(3,2026,5,'expense','Carro'),
             66:(3,2026,5,'expense','Garagem'),71:(3,2026,5,'expense','JP'),
             67:(3,2026,5,'expense','Light Mãe'),68:(3,2026,5,'expense','Mãe'),
             70:(3,2026,5,'expense','Pedrinho'),62:(3,2026,5,'income','Reserva')}
    for anchor in MANIFEST['key_anchors']:
        user,year,month,kind,name=known[anchor['id']]
        db.execute('''INSERT INTO monthly_finances(id,user_id,year,month,type,description,amount_mode,carry_key,amount_cents,formula,is_paid,day_of_month)
                      VALUES (?,?,?,?,?,?,'fixed',?,10000,'',0,12)''',
                   (anchor['id'],user,year,month,kind,name,f'uuid-{anchor["id"]}'))
    db.execute("INSERT INTO monthly_finance_carry_exceptions(user_id,carry_key,year,month,created_at) VALUES (3,'uuid-71',2026,6,'x')")
    db.commit()
    return db


def run(db_path, *extra):
    return subprocess.run([sys.executable,str(SCRIPT),'--db',str(db_path),*extra],capture_output=True,text=True)


class RepairTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='acertta-carry-v814-')
        self.addCleanup(self.tmp.cleanup)
        self.base=Path(self.tmp.name)
        self.db_path=self.base/'app.db'
        self.db=fixture(self.db_path)
        self.addCleanup(self.db.close)

    def test_dry_run_is_readonly_and_requires_academia_review(self):
        before=self.db.execute('SELECT id,carry_key FROM monthly_finances ORDER BY id').fetchall()
        result=run(self.db_path)
        self.assertEqual(result.returncode,0,result.stderr)
        self.assertIn('STATUS: PENDENTE',result.stdout)
        self.assertIn('EXPECTED_COUNT=49',result.stdout)
        after=self.db.execute('SELECT id,carry_key FROM monthly_finances ORDER BY id').fetchall()
        self.assertEqual(before,after)

    def test_apply_uses_backup_keeps_financials_and_reuses_anchors(self):
        result=run(self.db_path,'--academy-mode','historical')
        self.assertEqual(result.returncode,0,result.stderr)
        h=re.search(r'EXPECTED_HASH=([0-9a-f]{64})',result.stdout).group(1)
        finances=self.db.execute('SELECT id,amount_cents,is_paid,paid_at,description FROM monthly_finances ORDER BY id').fetchall()
        backups=self.base/'backups';backups.mkdir()
        applied=run(self.db_path,'--academy-mode','historical','--apply','--expected-count','49','--expected-hash',h,
                    '--confirm','REGULARIZAR_49_CHAVES_SEM_APAGAR','--backup-dir',str(backups))
        self.assertEqual(applied.returncode,0,applied.stderr)
        self.assertIn('APLICADO: 49',applied.stdout)
        self.assertEqual(self.db.execute("SELECT count(*) FROM monthly_finances WHERE carry_key IS NULL OR TRIM(carry_key)=''").fetchone()[0],0)
        self.assertEqual(self.db.execute('SELECT id,amount_cents,is_paid,paid_at,description FROM monthly_finances ORDER BY id').fetchall(),finances)
        for target_id, anchor_id in [(20,26),(23,26),(33,63),(36,66),(39,71),(34,67),(37,68),(38,70),(57,62)]:
            a=self.db.execute('SELECT carry_key FROM monthly_finances WHERE id=?',(target_id,)).fetchone()[0]
            b=self.db.execute('SELECT carry_key FROM monthly_finances WHERE id=?',(anchor_id,)).fetchone()[0]
            self.assertEqual(a,b)
        salary=self.db.execute("SELECT DISTINCT carry_key FROM monthly_finances WHERE user_id=1 AND type='income'").fetchall()
        self.assertEqual(len(salary),1)
        tim=self.db.execute("SELECT DISTINCT carry_key FROM monthly_finances WHERE user_id=1 AND description='Conta Tim'").fetchall()
        self.assertEqual(len(tim),2)
        tim_oct=self.db.execute('SELECT carry_key FROM monthly_finances WHERE id=21').fetchone()[0]
        tim_future=self.db.execute('SELECT carry_key FROM monthly_finances WHERE id=305').fetchone()[0]
        self.assertNotEqual(tim_oct,tim_future)
        for ident in (310,315,320,325,330,338,343):
            self.assertEqual(self.db.execute('SELECT carry_key FROM monthly_finances WHERE id=?',(ident,)).fetchone()[0],tim_future)
        exception=self.db.execute('SELECT year,month FROM monthly_finance_carry_exceptions WHERE user_id=1 AND carry_key=?',(tim_oct,)).fetchone()
        self.assertEqual(exception,(2026,11))
        self.assertIsNone(self.db.execute('SELECT 1 FROM monthly_finance_carry_exceptions WHERE user_id=1 AND carry_key=?',(tim_future,)).fetchone())
        academy=self.db.execute('SELECT carry_key FROM monthly_finances WHERE id=35').fetchone()[0]
        self.assertIsNotNone(academy)
        self.assertEqual(self.db.execute('SELECT year,month FROM monthly_finance_carry_exceptions WHERE user_id=3 AND carry_key=?',(academy,)).fetchone(),(2026,5))
        backup=list(backups.glob('*.sqlite3'))
        self.assertEqual(len(backup),1)
        with sqlite3.connect(backup[0]) as old:
            self.assertEqual(old.execute("SELECT count(*) FROM monthly_finances WHERE carry_key IS NULL").fetchone()[0],49)
            self.assertEqual(old.execute('PRAGMA integrity_check').fetchone()[0],'ok')

    def test_dry_run_shows_distinct_tim_series_and_stop_without_touching_bank(self):
        before=self.db.execute('SELECT id,carry_key FROM monthly_finances ORDER BY id').fetchall()
        result=run(self.db_path,'--academy-mode','historical')
        self.assertEqual(result.returncode,0,result.stderr)
        self.assertIn('1:expense:Conta Tim:historico-2026-10: 1 registro(s)',result.stdout)
        self.assertIn('1:expense:Conta Tim:desde-2027-08: 8 registro(s)',result.stdout)
        self.assertIn("'year': 2026, 'month': 11",result.stdout)
        self.assertEqual(self.db.execute('SELECT id,carry_key FROM monthly_finances ORDER BY id').fetchall(),before)

    def test_historical_academia_can_be_stopped_only_after_explicit_option(self):
        result=run(self.db_path,'--academy-mode','historical')
        self.assertEqual(result.returncode,0,result.stderr)
        h=re.search(r'EXPECTED_HASH=([0-9a-f]{64})',result.stdout).group(1)
        dest=self.base/'backup';dest.mkdir()
        result=run(self.db_path,'--academy-mode','historical','--apply','--expected-count','49','--expected-hash',h,
                   '--confirm','REGULARIZAR_49_CHAVES_SEM_APAGAR','--backup-dir',str(dest))
        self.assertEqual(result.returncode,0,result.stderr)
        row=self.db.execute("SELECT year,month FROM monthly_finance_carry_exceptions WHERE user_id=3 AND carry_key=(SELECT carry_key FROM monthly_finances WHERE id=35)").fetchone()
        self.assertEqual(row,(2026,5))

    def test_continue_mode_is_rejected_after_academia_historical_decision(self):
        result = run(self.db_path, '--academy-mode', 'continue')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('invalid choice', result.stderr)
        self.assertIsNone(self.db.execute('SELECT carry_key FROM monthly_finances WHERE id=35').fetchone()[0])

    def test_changes_in_db_block_stale_hash_and_leave_rows_unmodified(self):
        prior=run(self.db_path,'--academy-mode','historical')
        h=re.search(r'EXPECTED_HASH=([0-9a-f]{64})',prior.stdout).group(1)
        self.db.execute('UPDATE monthly_finances SET amount_cents=12500 WHERE id=21'); self.db.commit()
        dest=self.base/'backup';dest.mkdir()
        result=run(self.db_path,'--academy-mode','historical','--apply','--expected-count','49','--expected-hash',h,
                   '--confirm','REGULARIZAR_49_CHAVES_SEM_APAGAR','--backup-dir',str(dest))
        self.assertEqual(result.returncode,2)
        self.assertEqual(self.db.execute('SELECT carry_key FROM monthly_finances WHERE id=21').fetchone()[0],None)

    def test_closed_month_blocks_changes_even_when_other_months_are_open(self):
        self.db.execute('INSERT INTO closed_months VALUES (1,2027,8)'); self.db.commit()
        result=run(self.db_path,'--academy-mode','historical')
        self.assertEqual(result.returncode,2)
        self.assertIn('Competencia fechada',result.stderr)
        self.assertIsNone(self.db.execute('SELECT carry_key FROM monthly_finances WHERE id=305').fetchone()[0])

    def test_additional_user_keyless_row_blocks_unreviewed_cross_user_change(self):
        self.db.execute("INSERT INTO monthly_finances(id,user_id,year,month,type,description,amount_mode,amount_cents) VALUES(999,99,2026,12,'expense','Nao autorizado','fixed',0)")
        self.db.commit()
        result=run(self.db_path,'--academy-mode','historical')
        self.assertEqual(result.returncode,2)
        self.assertIn('Conjunto sem chave divergiu',result.stderr)

if __name__ == '__main__':
    unittest.main()
