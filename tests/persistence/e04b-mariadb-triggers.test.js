'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {execFileSync} = require('node:child_process');
const {DatabaseSync} = require('node:sqlite');
const {SCHEMA, IMMUTABLE_FIELDS, differentField, buildTriggersSQL, buildTestSQL} = require('../../scripts/mariadb-e04b-candidate');

const triggerSQL = buildTriggersSQL();
const testSQL = buildTestSQL();
const sqliteV71 = fs.readFileSync(path.join(__dirname,'../../src/pluggy/schema-v71.js'),'utf8');
const sqliteL4 = fs.readFileSync(path.join(__dirname,'../../src/pluggy/schema-l4.js'),'utf8');
const sqliteV74 = fs.readFileSync(path.join(__dirname,'../../src/pluggy/schema-v74.js'),'utf8');

function triggerBody(sql,name) {
  const regex=new RegExp(`CREATE TRIGGER (?:IF NOT EXISTS )?${name}\\b[\\s\\S]*?END;`);
  const match=sql.match(regex);
  assert.ok(match,`trigger SQLite ${name} nao encontrada`);
  return match[0];
}

test('E04-B: as tres triggers vigentes existem e mantem os tres erros de dominio',()=>{
  const expected={
    trg_local_card_share_protect_card:'LOCAL_CARD_SHARE_CARD_IN_USE',
    trg_pluggy_l4_no_bulk_delete:'PLUGGY_INDIVIDUAL_DELETE_ONLY',
    trg_pluggy_l4_no_finance_edit:'PLUGGY_FINANCIAL_IMMUTABLE'
  };
  for(const [name,message] of Object.entries(expected)) {
    const origin=triggerBody(name==='trg_local_card_share_protect_card'?sqliteV74:(name==='trg_pluggy_l4_no_bulk_delete'?sqliteL4:sqliteV71),name);
    assert.ok(origin.includes(message));
    assert.ok(triggerSQL.includes('CREATE TRIGGER `'+SCHEMA+'`.`'+name+'`'));
    assert.ok(triggerSQL.includes(`MESSAGE_TEXT = '${message}'`));
  }
  assert.equal((triggerSQL.match(/^CREATE TRIGGER /gm)||[]).length,3);
  assert.equal((triggerSQL.match(/SIGNAL SQLSTATE '45000'/g)||[]).length,3);
});

test('E04-B: campos protegidos da migration SQLite vigente identicos aos 14 do MariaDB',()=>{
  const original=triggerBody(sqliteV71,'trg_pluggy_l4_no_finance_edit');
  const sqlFields=[...original.matchAll(/NEW\.([a-z_]+) IS NOT OLD\.\1/g)].map(x=>x[1]);
  assert.deepEqual(IMMUTABLE_FIELDS.map(x=>x[0]),sqlFields);
  assert.ok(!IMMUTABLE_FIELDS.some(x=>x[0]==='purchase_category_id'));
  assert.ok(!triggerSQL.includes('NEW.`purchase_category_id`'));
});

test('E04-B: texto usa comparacao binaria byte-a-byte e NULL seguro; inteiros usam NULL seguro',()=>{
  for(const [name,type] of IMMUTABLE_FIELDS) {
    const text=differentField(name,type);
    assert.ok(triggerSQL.includes(text));
    assert.ok(text.includes('<=>'));
    if(type==='TEXT') assert.ok(text.includes(' AS BINARY'));
    else assert.ok(!text.includes('CAST'));
  }
});

test('E04-B: SQL de triggers e restrito por qualificacao ao schema descartavel, sem DROP',()=>{
  assert.equal(SCHEMA,'acerttapay_e04_scratch');
  assert.ok(triggerSQL.includes('BEFORE DELETE ON `acerttapay_e04_scratch`.`cards`'));
  assert.ok(triggerSQL.includes('BEFORE UPDATE ON `acerttapay_e04_scratch`.`transactions`'));
  assert.doesNotMatch(triggerSQL,/(?:`acerttapay_lab`|\bDROP\s+(?:DATABASE|TABLE|TRIGGER)\b|\bCREATE DATABASE\b|\bTRUNCATE\b)/i);
  assert.doesNotMatch(triggerSQL,/\bOR REPLACE\b|\bIF NOT EXISTS\s+`/i);
});

test('E04-B: SQL de ensaio exige scratch vazio e 3 triggers, sempre reverte os dados',()=>{
  assert.ok(testSQL.includes('BEGIN NOT ATOMIC'));
  assert.ok(testSQL.includes('START TRANSACTION;'));
  assert.ok(testSQL.includes('ROLLBACK;'));
  assert.ok(testSQL.includes('DECLARE EXIT HANDLER FOR SQLEXCEPTION'));
  assert.ok(testSQL.includes('IF NOT (DATABASE() <=> \'acerttapay_e04_scratch\')'));
  assert.ok(testSQL.includes('scratch test tables not empty'));
  assert.doesNotMatch(testSQL,/\b(COMMIT|DROP DATABASE|TRUNCATE TABLE|REPLACE INTO|SET FOREIGN_KEY_CHECKS)\b/i);
  const count=(testSQL.match(/SET v_pass = v_pass \+ 1;/g)||[]).length;
  assert.equal(count,29);
  assert.ok(testSQL.includes(`IF v_pass <> ${count} THEN`));
  assert.ok(testSQL.includes('E04B_SYNTHETIC_PASS'));
});

test('E04-B: ensaio cobre casos protegidos, liberados e indices parciais',()=>{
  for(const marker of [
    'card owner pending','card recipient pending','card owner accepted','card recipient accepted',
    'allow rejected card delete','allow revoked card delete','Pluggy linked delete',
    'Pluggy amount protected','Pluggy case protected','Pluggy trailing spaces protected',
    'Pluggy nullable field protected','Pluggy category editable','Pluggy no-op editable',
    'guard permits atomic sync','guard never permits linked deletion','guard removed restores immutability',
    'unlinked transaction editable','inactive link permits deletion','self profile conditional unique',
    'seed key conditional unique','monthly carry conditional unique','monthly NULL carry duplicates',
    'share status check','foreign key user required'
  ]) assert.ok(testSQL.includes(`-- ${marker}`),marker);
});

test('E04-B: gerador reproduz arquivos e nao aceita host ou banco',()=>{
  const temp=fs.mkdtempSync(path.join(os.tmpdir(),'e04b-scratch-'));
  try {
    const script=path.join(__dirname,'../../scripts/mariadb-e04b-candidate.js');
    const stdout=execFileSync(process.execPath,[script,'--output',temp],{encoding:'utf8'});
    assert.match(stdout,/SEM conexao/);
    assert.equal(fs.readFileSync(path.join(temp,'E04B_Triggers_Scratch_ONLY.sql'),'utf8'),triggerSQL);
    assert.equal(fs.readFileSync(path.join(temp,'E04B_Behavior_Scratch_ROLLBACK.sql'),'utf8'),testSQL);
    assert.throws(()=>execFileSync(process.execPath,[script,'--output',temp,'--database','acerttapay_lab'],{stdio:'pipe'}));
  } finally {fs.rmSync(temp,{recursive:true,force:true});}
});

test('E04-B: SQLite de referencia bloqueia deletar cartoes compartilhados e preserva revogados',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec(`CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER);
      CREATE TABLE local_card_shares(owner_user_id INTEGER,recipient_user_id INTEGER,local_card_id INTEGER,recipient_card_id INTEGER,status TEXT);
      ${triggerBody(sqliteV74,'trg_local_card_share_protect_card')}`);
    db.exec(`INSERT INTO cards VALUES(1,10),(2,20),(3,10);
      INSERT INTO local_card_shares VALUES(10,20,1,2,'pending'),(10,20,3,NULL,'revoked');`);
    assert.throws(()=>db.exec('DELETE FROM cards WHERE id=1'),/LOCAL_CARD_SHARE_CARD_IN_USE/);
    assert.throws(()=>db.exec('DELETE FROM cards WHERE id=2'),/LOCAL_CARD_SHARE_CARD_IN_USE/);
    db.exec("UPDATE local_card_shares SET status='accepted' WHERE local_card_id=1");
    assert.throws(()=>db.exec('DELETE FROM cards WHERE id=1'),/LOCAL_CARD_SHARE_CARD_IN_USE/);
    db.exec('DELETE FROM cards WHERE id=3');
    db.exec("UPDATE local_card_shares SET status='revoked' WHERE local_card_id=1");
    db.exec('DELETE FROM cards WHERE id=1');
    assert.equal(db.prepare('SELECT COUNT(*) n FROM cards WHERE id IN (1,3)').get().n,0);
  } finally {db.close();}
});

test('E04-B: SQLite de referencia protege Pluggy e permite apenas categoria/guard',()=>{
  const db=new DatabaseSync(':memory:');
  try {
    db.exec(`CREATE TABLE transactions(
      id INTEGER PRIMARY KEY, created_at TEXT, user_id INTEGER, import_id INTEGER,
      card_id INTEGER, txn_date TEXT, description TEXT, amount_cents INTEGER,
      card_number TEXT, due_month INTEGER, due_year INTEGER, parent_txn_id INTEGER,
      recurring_rule_id INTEGER, raw_json TEXT, purchase_category_id INTEGER);
      CREATE TABLE pluggy_financial_links(user_id INTEGER,local_txn_id INTEGER,state TEXT);
      CREATE TABLE pluggy_financial_write_guards(user_id INTEGER,local_txn_id INTEGER);
      ${triggerBody(sqliteV71,'trg_pluggy_l4_no_finance_edit')}
      CREATE TRIGGER trg_pluggy_l4_no_bulk_delete BEFORE DELETE ON transactions
       WHEN EXISTS(SELECT 1 FROM pluggy_financial_links p
        WHERE p.user_id=OLD.user_id AND p.local_txn_id=OLD.id AND p.state='active')
       BEGIN SELECT RAISE(ABORT,'PLUGGY_INDIVIDUAL_DELETE_ONLY'); END;
      INSERT INTO transactions(id,user_id,card_id,description,amount_cents,created_at)
        VALUES (1,10,3,'Original',12345,'2026-12-23');
      INSERT INTO pluggy_financial_links VALUES(10,1,'active');`);
    assert.throws(()=>db.exec('DELETE FROM transactions WHERE id=1'),/PLUGGY_INDIVIDUAL_DELETE_ONLY/);
    assert.throws(()=>db.exec('UPDATE transactions SET amount_cents=12346 WHERE id=1'),/PLUGGY_FINANCIAL_IMMUTABLE/);
    assert.throws(()=>db.exec("UPDATE transactions SET description='Original ' WHERE id=1"),/PLUGGY_FINANCIAL_IMMUTABLE/);
    db.exec('UPDATE transactions SET purchase_category_id=23 WHERE id=1');
    assert.equal(db.prepare('SELECT purchase_category_id FROM transactions WHERE id=1').get().purchase_category_id,23);
    db.exec('INSERT INTO pluggy_financial_write_guards VALUES(10,1)');
    db.exec('UPDATE transactions SET amount_cents=12346 WHERE id=1');
    assert.equal(db.prepare('SELECT amount_cents FROM transactions WHERE id=1').get().amount_cents,12346);
    assert.throws(()=>db.exec('DELETE FROM transactions WHERE id=1'),/PLUGGY_INDIVIDUAL_DELETE_ONLY/);
  } finally {db.close();}
});
