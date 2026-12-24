"""Synthetic SQLite-only regression cases for E07-A (one Python process)."""
import contextlib
import hashlib
import importlib.util
import io
import json
import os
from pathlib import Path
import sqlite3
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).resolve().parents[2] / 'scripts/mariadb-e07a-readonly-preflight.py'
spec = importlib.util.spec_from_file_location('e07a', SCRIPT)
e07a = importlib.util.module_from_spec(spec)
spec.loader.exec_module(e07a)


class E07A(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory(prefix='acerttapay-e07a-')
        self.addCleanup(self.temp.cleanup)
        root = Path(self.temp.name)
        self.db = root / 'test.db'
        self.ref = root / 'ref.json'
        self.out = root / 'report'
        with sqlite3.connect(self.db) as db:
            db.execute('PRAGMA foreign_keys=ON')
            db.executescript('''
CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT NOT NULL);
CREATE TABLE transactions(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL,
    amount_cents INTEGER, FOREIGN KEY(user_id) REFERENCES users(id));
CREATE INDEX ix_txn_user ON transactions(user_id);
CREATE TRIGGER trg_test BEFORE DELETE ON users BEGIN SELECT RAISE(ABORT,'no delete'); END;
INSERT INTO users VALUES(1,'private full name DO NOT EXPORT');
INSERT INTO transactions VALUES(1,1,5100);
''')
            tables=[]
            for (name,) in db.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"):
                cols=[dict(name=c[1],declared_type=c[2],not_null=bool(c[3]),pk_order=c[5],has_default=c[4] is not None) for c in db.execute('PRAGMA table_info("'+name+'")')]
                idx=[dict(name=i[1],unique=bool(i[2]),partial=bool(i[4])) for i in db.execute('PRAGMA index_list("'+name+'")')]
                fks=[dict(id=i[0]) for i in db.execute('PRAGMA foreign_key_list("'+name+'")')]
                tables.append(dict(name=name,columns=cols,indexes=idx,foreign_keys=fks))
        self.ref.write_text(json.dumps(dict(snapshot_version=1,tables=tables,triggers_not_converted=['trg_test'])))

    def report(self):
        return e07a.inspect(self.db,self.ref)

    def edit(self,sql):
        with sqlite3.connect(self.db) as db:db.executescript(sql)

    def test_valid_readonly_and_no_export(self):
        before=hashlib.sha256(self.db.read_bytes()).hexdigest()
        r=self.report()
        self.assertEqual(r['counts']['tables'],2)
        self.assertEqual(r['counts']['total_rows'],2)
        self.assertEqual(r['blockers'],[])
        self.assertTrue(r['reference']['custom_reference'])
        e07a.save_report(self.out,r)
        text=(self.out/'E07A_Inventario_Readonly.json').read_text()+(self.out/'E07A_Resumo.md').read_text()
        self.assertNotIn('private full name DO NOT EXPORT',text)
        self.assertNotIn('5100',text)
        self.assertEqual(hashlib.sha256(self.db.read_bytes()).hexdigest(),before)
        self.assertEqual((self.out/'E07A_Inventario_Readonly.json').stat().st_mode & 0o777,0o600)

    def test_extra_column_blocks(self):
        self.edit('ALTER TABLE transactions ADD COLUMN new_field TEXT')
        self.assertIn('source_schema_metadata_drift',self.report()['blockers'])

    def test_reference_type_mismatch_blocks(self):
        r=json.loads(self.ref.read_text())
        next(x for x in r['tables'] if x['name']=='transactions')['columns'][2]['declared_type']='TEXT'
        self.ref.write_text(json.dumps(r))
        self.assertIn('source_schema_metadata_drift',self.report()['blockers'])

    def test_extra_table_blocks(self):
        self.edit('CREATE TABLE rogue(secret TEXT)')
        self.assertEqual(self.report()['schema_drift']['extra_tables'],['rogue'])

    def test_missing_table_blocks(self):
        self.edit('DROP TABLE transactions')
        self.assertIn('transactions',self.report()['schema_drift']['missing_tables'])

    def test_missing_trigger_blocks(self):
        self.edit('DROP TRIGGER trg_test')
        self.assertEqual(self.report()['schema_drift']['missing_triggers'],['trg_test'])

    def test_foreign_key_violation_blocked(self):
        self.edit('PRAGMA foreign_keys=OFF;INSERT INTO transactions VALUES(17,999,300)')
        r=self.report()
        self.assertEqual(r['integrity']['foreign_key_violation_count'],1)
        self.assertEqual(r['integrity']['foreign_key_affected_tables'],['transactions'])
        self.assertNotIn('999',json.dumps(r))

    def test_non_integer_cents_blocked(self):
        self.edit("INSERT INTO transactions VALUES(2,1,'12.50')")
        r=self.report()
        self.assertEqual(r['integrity']['integer_cents_problems'][0]['non_integer_count'],1)
        self.assertNotIn('12.50',json.dumps(r))

    def test_index_drift_blocks(self):
        self.edit('DROP INDEX ix_txn_user')
        self.assertTrue(any(x['issue']=='indexes' for x in self.report()['schema_drift']['structural_differences']))

    def test_missing_db_never_created(self):
        self.db.unlink()
        with self.assertRaises(ValueError):self.report()
        self.assertFalse(self.db.exists())

    def test_symlink_output_rejected(self):
        self.out.mkdir()
        victim=self.out.parent/'victim'
        victim.write_text('keep')
        (self.out/'E07A_Inventario_Readonly.json').symlink_to(victim)
        with self.assertRaises(ValueError):e07a.save_report(self.out,self.report())
        self.assertEqual(victim.read_text(),'keep')

    def test_cli_rejects_relative_paths(self):
        with contextlib.redirect_stderr(io.StringIO()):
            with self.assertRaises(SystemExit) as x:
                e07a.main(['--source','test.db','--output',str(self.out)])
        self.assertEqual(x.exception.code,2)

    def test_sql_writes_not_in_script(self):
        import re
        src=SCRIPT.read_text()
        self.assertNotRegex(src,r'\b(?:INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|CREATE\s+TABLE|DROP\s+TABLE)\b')
        self.assertNotRegex(src,r'\b(?:pymysql|mariadb\.connect|mysql\.connector)\b')


class Collector(unittest.TestResult):
    def __init__(self):
        super().__init__()
        self.cases=[]
    def addSuccess(self,test):
        super().addSuccess(test)
        self.cases.append(dict(name=test._testMethodName,passed=True,error=''))
    def addFailure(self,test,err):
        super().addFailure(test,err)
        self.cases.append(dict(name=test._testMethodName,passed=False,error=str(err[1])))
    def addError(self,test,err):
        super().addError(test,err)
        self.cases.append(dict(name=test._testMethodName,passed=False,error=str(err[1])))


if __name__=='__main__':
    suite=unittest.defaultTestLoader.loadTestsFromTestCase(E07A)
    result=Collector()
    suite.run(result)
    print(json.dumps(dict(total=result.testsRun,cases=result.cases)))
    sys.exit(0 if result.wasSuccessful() else 1)
