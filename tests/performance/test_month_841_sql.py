#!/usr/bin/env python3
"""Exercita as queries reais do modulo 8.4.1 em SQLite ficticio, sem app.db."""
import json
import sqlite3
import subprocess
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def load_queries():
    script = r'''const {createMonthOverviewRepository}=require('./src/repositories/monthOverview.repository');
const sql=[]; createMonthOverviewRepository({prepare:q=>{sql.push(q);return {get:()=>null,all:()=>[]}}});
process.stdout.write(JSON.stringify(sql));'''
    return json.loads(subprocess.check_output(['node', '-e', script], cwd=ROOT, text=True))


class MonthSqlParity(unittest.TestCase):
    def setUp(self):
        self.db = sqlite3.connect(':memory:')
        self.db.executescript('''
        PRAGMA foreign_keys=ON;
        CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,month INTEGER,year INTEGER);
        CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,import_id INTEGER,
          card_id INTEGER, amount_cents INTEGER, due_month INTEGER,due_year INTEGER);
        CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,profile_kind TEXT,is_owner INTEGER,
          status TEXT,active INTEGER);
        CREATE TABLE allocations(id INTEGER PRIMARY KEY,user_id INTEGER,transaction_id INTEGER,
          person_id INTEGER,share_cents INTEGER);
        CREATE TABLE person_payments(user_id INTEGER,month INTEGER,year INTEGER,person_id INTEGER,paid_cents INTEGER);
        ''')
        self.db.executemany('INSERT INTO imports VALUES (?,?,?,?)', [(11,1,2,2027),(12,1,3,2027),(13,2,2,2027)])
        self.db.executemany('INSERT INTO transactions VALUES (?,?,?,?,?,?,?)',[
          (1,1,None,1,9000,2,2027),       # proprio do periodo
          (2,1,11,1,11000,None,None),     # importado fallback
          (3,1,11,1,7000,2,None),        # ano vem de imports
          (4,1,11,1,3000,None,2027),     # mes vem de imports
          (5,1,11,1,1000,3,2027),        # periodo manual diferente
          (6,1,12,1,1100,None,None),     # outro mes importado
          (7,1,None,1,-200,2,2027),      # estorno
          (8,2,13,2,9000,None,None),     # outro usuario
          (9,1,None,1,1000,2,2026)      # outro ano
        ])
        self.db.executemany('INSERT INTO people VALUES (?,?,?,?,?,?)',[
          (1,1,'self',1,'active',1),(2,1,'contact',0,'active',1),
          (3,1,'self',1,'deleted',0),(4,1,'contact',0,'inactive',0)
        ])
        self.db.executemany('INSERT INTO allocations VALUES (?,?,?,?,?)',[
          (1,1,1,1,5000),(2,1,2,2,6000),(3,1,3,2,4000),(4,1,4,3,1500),
          (5,1,7,4,-100),(6,1,5,2,1000),(7,2,8,2,5000)
        ])
        self.db.executemany('INSERT INTO person_payments VALUES (?,?,?,?,?)',[
          (1,2,2027,2,3500),(1,2,2027,3,1000),(1,2,2027,4,100),
          (1,3,2027,2,1000)
        ])

    def test_compatibility_of_effective_period_and_amounts(self):
        total_sql, alloc_sql, payment_sql = load_queries()
        total = self.db.execute(total_sql,(1,2,2027)).fetchone()[0]
        self.assertEqual(total,29800)
        allocations=self.db.execute(alloc_sql,(1,2,2027)).fetchall()
        # Consulta antiga agregava por pessoa/cartao e somava novamente por pessoa.
        baseline_allocations=self.db.execute('''
          SELECT a.person_id,SUM(a.share_cents) FROM allocations a
          JOIN transactions t ON t.id=a.transaction_id AND t.user_id=a.user_id
          LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
          WHERE a.user_id=? AND COALESCE(t.due_month,i.month)=? AND COALESCE(t.due_year,i.year)=?
          GROUP BY a.person_id,t.card_id''',(1,2,2027)).fetchall()
        totals={}
        for pid,cents in baseline_allocations: totals[pid]=totals.get(pid,0)+cents
        self.assertEqual({r[0]:r[1] for r in allocations},totals)
        payments={r[0]:r[1] for r in self.db.execute(payment_sql,(1,2,2027))}
        self.assertEqual(payments[2],3500)
        third_party=0; receivable=0
        for pid,allocated,profile,is_owner,status in allocations:
            self_person=status != 'deleted' and (profile=='self' or (profile not in ('self','contact') and is_owner))
            if not self_person:
                third_party+=allocated
                receivable+=max(0,allocated-max(0,payments.get(pid,0)))
        self.assertEqual((third_party,receivable), (11400,7000))
        self.assertEqual(total-third_party,18400)

    def test_other_month_and_user_are_isolated(self):
        total_sql,*_ = load_queries()
        self.assertEqual(self.db.execute(total_sql,(1,3,2027)).fetchone()[0],2100)
        self.assertEqual(self.db.execute(total_sql,(2,2,2027)).fetchone()[0],9000)


if __name__=='__main__':
    unittest.main()
