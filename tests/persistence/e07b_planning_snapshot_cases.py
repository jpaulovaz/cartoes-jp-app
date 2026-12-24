"""E07-B synthetic test suite: never opens MariaDB or production data."""
from contextlib import closing, redirect_stderr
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

ROOT = Path(__file__).resolve().parents[2]

def load(name, relative):
    spec=importlib.util.spec_from_file_location(name,ROOT/relative)
    module=importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    return module

plan = load('e07b_plan','scripts/mariadb-e07b-transfer-plan.py')
snapshot = load('e07b_snapshot','scripts/mariadb-e07b-snapshot.py')


def make_reference(inventory_rows=(3, 2), cyclic=False):
    fks_a = [{'table':'transactions'}] if cyclic else []
    fks_b = [{'table':'users'}]
    tables = [
        {'name':'users','columns':[{'name':'id'}],'foreign_keys':fks_a,'indexes':[],'auto_increment':True},
        {'name':'transactions','columns':[{'name':'id'}, {'name':'user_id'}],
         'foreign_keys':fks_b,'indexes':[], 'auto_increment':True},
    ]
    ref={'snapshot_version':1,'tables':tables,'triggers_not_converted':[]}
    inv={
        'phase':'E07-A','mode':'SQLITE_READ_ONLY_AGGREGATES_ONLY','no_sql_writes':True,
        'no_mariadb_connection':True,'result':'SOURCE_INVENTORY_READY_FOR_RECONCILIATION_DESIGN',
        'blockers':[], 'schema_drift':{'structural_differences':[]},
        'integrity':{'quick_check':'ok','foreign_key_violation_count':0,'integer_cents_problems':[]},
        'counts':{'tables':2,'columns':3,'foreign_key_entries':sum(len(t['foreign_keys']) for t in tables),
                  'indexes':0,'triggers':0,'total_rows':sum(inventory_rows)},
        'table_counts':[{'table':'users','count':inventory_rows[0]},
                        {'table':'transactions','count':inventory_rows[1]}]
    }
    return inv,ref


class E07B(unittest.TestCase):
    def setUp(self):
        tmp=tempfile.TemporaryDirectory(prefix='acerttapay-e07b-synthetic-')
        self.addCleanup(tmp.cleanup)
        self.root=Path(tmp.name)
        self.out=self.root/'report';self.out.mkdir(mode=0o700)
        self.private=self.root/'secrets';self.private.mkdir(mode=0o700)
        self.db=self.root/'fake.sqlite'
        self.dest=self.private/'E07B_Snapshot_LAB.sqlite'
        self.ref=self.root/'schema.json'
        with closing(sqlite3.connect(self.db)) as db:
            db.executescript('''
                CREATE TABLE users(id INTEGER PRIMARY KEY, name TEXT NOT NULL);
                CREATE TABLE transactions(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL,
                    amount_cents INTEGER NOT NULL, FOREIGN KEY(user_id) REFERENCES users(id));
                INSERT INTO users VALUES(1,'PRIVATE SECRET VALUE NEVER PRINT');
                INSERT INTO transactions VALUES(1,1,7300);
            ''')
            tables=[]
            for (name,) in db.execute("SELECT name FROM sqlite_master WHERE type='table' ORDER BY name"):
                columns=[{'name':c[1], 'declared_type':c[2], 'not_null':bool(c[3]),
                          'pk_order':c[5], 'has_default':c[4] is not None}
                         for c in db.execute('PRAGMA table_info("'+name+'")')]
                tables.append({'name':name,'columns':columns,
                               'indexes':[{'name':i[1],'unique':bool(i[2]),'partial':bool(i[4])} for i in db.execute('PRAGMA index_list("'+name+'")')],
                               'foreign_keys':[{'id':i[0]} for i in db.execute('PRAGMA foreign_key_list("'+name+'")')]})
        self.ref.write_text(json.dumps({'snapshot_version':1,'tables':tables,'triggers_not_converted':[]}))

    def test_parent_before_child(self):
        i,r=make_reference()
        p=plan.build_plan(i,r)
        self.assertEqual([t['table'] for t in p['table_load_plan']],['users','transactions'])
        self.assertEqual(p['counts']['total_rows'],5)
        self.assertEqual(p['result'],'SOURCE_LOAD_ORDER_READY_FOR_LOADER_DESIGN')

    def test_cycles_block_loader(self):
        i,r=make_reference(cyclic=True)
        p=plan.build_plan(i,r)
        self.assertEqual(p['result'],'SOURCE_LOAD_PLAN_BLOCKED')
        self.assertCountEqual(p['cycle_tables'],['users','transactions'])

    def test_missing_or_extra_names_rejected(self):
        i,r=make_reference();i['table_counts'].pop()
        with self.assertRaises(ValueError):plan.build_plan(i,r)

    def test_bad_aggregates_rejected(self):
        i,r=make_reference();i['counts']['total_rows'] += 1
        with self.assertRaises(ValueError):plan.build_plan(i,r)

    def test_blocked_integrity_rejected(self):
        i,r=make_reference();i['integrity']['foreign_key_violation_count']=1
        with self.assertRaises(ValueError):plan.build_plan(i,r)

    def test_no_pii_copied_to_plan(self):
        i,r=make_reference();i['leaked_name']='PRIVATE SECRET VALUE NEVER PRINT'
        result=plan.build_plan(i,r)
        plan.write_private(self.out,result)
        text=(self.out/'E07B_Planejamento_Readonly.json').read_text()+(self.out/'E07B_Resumo.md').read_text()
        self.assertNotIn('PRIVATE SECRET VALUE NEVER PRINT',text)
        self.assertEqual((self.out/'E07B_Planejamento_Readonly.json').stat().st_mode & 0o777,0o600)

    def test_symlink_plan_output_refused(self):
        victim=self.root/'victim';victim.write_text('keep')
        (self.out/'E07B_Resumo.md').symlink_to(victim)
        i,r=make_reference()
        with self.assertRaises(ValueError):plan.write_private(self.out,plan.build_plan(i,r))
        self.assertEqual(victim.read_text(),'keep')

    def test_reference_all_93_ordered(self):
        j=json.loads(plan.REFERENCE.read_text())
        i={'phase':'E07-A','mode':'SQLITE_READ_ONLY_AGGREGATES_ONLY',
           'no_sql_writes':True,'no_mariadb_connection':True,
           'result':'SOURCE_INVENTORY_READY_FOR_RECONCILIATION_DESIGN','blockers':[],
           'schema_drift':{'structural_differences':[]},
           'integrity':{'quick_check':'ok','foreign_key_violation_count':0,'integer_cents_problems':[]},
           'table_counts':[{'table':t['name'],'count':0} for t in j['tables']]}
        i['counts']={'tables':len(j['tables']),
                     'columns':sum(len(t['columns']) for t in j['tables']),
                     'foreign_key_entries':sum(len(t.get('foreign_keys',[])) for t in j['tables']),
                     'indexes':sum(len(t.get('indexes',[])) for t in j['tables']),
                     'triggers':len(j.get('triggers_not_converted',[])), 'total_rows':0}
        result=plan.build_plan(i,j)
        self.assertEqual(result['counts']['tables'],93)
        self.assertEqual(result['counts']['foreign_key_entries'],85)
        self.assertEqual(len(result['table_load_plan']),93)
        self.assertEqual(result['blockers'],[])

    def test_snapshot_cli_requires_acknowledgement(self):
        with redirect_stderr(io.StringIO()):
            code=snapshot.main(['--source',str(self.db),'--destination',str(self.dest)])
        self.assertEqual(code,2)
        self.assertFalse(self.dest.exists())

    def test_snapshot_no_overwrite(self):
        self.dest.write_bytes(b'KEEP EXISTING')
        with self.assertRaises(ValueError):snapshot.create_snapshot(self.db,self.dest,self.ref)
        self.assertEqual(self.dest.read_bytes(),b'KEEP EXISTING')

    def test_snapshot_rejects_public_directory(self):
        os.chmod(self.private,0o755)
        with self.assertRaises(ValueError):snapshot.create_snapshot(self.db,self.dest,self.ref)
        self.assertFalse(self.dest.exists())

    def test_snapshot_rejects_symlink_destination(self):
        victim=self.root/'victim';victim.write_bytes(b'KEEP')
        self.dest.symlink_to(victim)
        with self.assertRaises(ValueError):snapshot.create_snapshot(self.db,self.dest,self.ref)
        self.assertEqual(victim.read_bytes(),b'KEEP')

    def test_snapshot_private_copy_includes_committed_wal(self):
        with closing(sqlite3.connect(self.db)) as writer:
            writer.execute('PRAGMA journal_mode=WAL')
            writer.execute("INSERT INTO transactions VALUES(2,1,9900)")
            writer.commit()
            source_hash=hashlib.sha256(self.db.read_bytes()).hexdigest()
            result=snapshot.create_snapshot(self.db,self.dest,self.ref)
            self.assertEqual(result['rows'],3)
            self.assertEqual(result['foreign_key_violation_count'],0)
            self.assertEqual(self.dest.stat().st_mode & 0o777,0o600)
            with closing(sqlite3.connect(self.dest)) as dest:
                self.assertEqual(dest.execute('SELECT COUNT(*) FROM transactions').fetchone()[0],2)
                self.assertEqual(dest.execute('SELECT name FROM users').fetchone()[0],'PRIVATE SECRET VALUE NEVER PRINT')
            self.assertEqual(hashlib.sha256(self.db.read_bytes()).hexdigest(),source_hash)
        self.assertNotIn('PRIVATE SECRET VALUE NEVER PRINT',json.dumps(result))

    def test_snapshot_fk_failure_does_not_publish_copy(self):
        with closing(sqlite3.connect(self.db)) as writer:
            writer.execute('PRAGMA foreign_keys=OFF')
            writer.execute('INSERT INTO transactions VALUES(2,999,4400)')
            writer.commit()
        with self.assertRaises(ValueError):snapshot.create_snapshot(self.db,self.dest,self.ref)
        self.assertFalse(self.dest.exists())
        self.assertFalse(list(self.private.glob('.e07b-snapshot-*')))

    def test_snapshot_source_missing(self):
        self.db.unlink()
        with self.assertRaises(ValueError):snapshot.create_snapshot(self.db,self.dest,self.ref)
        self.assertFalse(self.dest.exists())


class Collector(unittest.TestResult):
    def __init__(self):super().__init__();self.cases=[]
    def addSuccess(self,test):super().addSuccess(test);self.cases.append({'name':test._testMethodName,'passed':True,'error':''})
    def addFailure(self,test,err):super().addFailure(test,err);self.cases.append({'name':test._testMethodName,'passed':False,'error':str(err[1])})
    def addError(self,test,err):super().addError(test,err);self.cases.append({'name':test._testMethodName,'passed':False,'error':str(err[1])})

if __name__=='__main__':
    result=Collector();unittest.defaultTestLoader.loadTestsFromTestCase(E07B).run(result)
    print(json.dumps({'total':result.testsRun,'cases':result.cases}))
    sys.exit(0 if result.wasSuccessful() else 1)
