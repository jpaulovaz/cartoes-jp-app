'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { DatabaseSync } = require('node:sqlite');

let restoreLoader = null;
try { require.resolve('date-holidays'); }
catch (_) {
  const originalLoad = Module._load;
  Module._load = function load(request, parent, isMain) {
    if (request === 'date-holidays') return class Holidays { getHolidays() { return []; } };
    return originalLoad.call(this, request, parent, isMain);
  };
  restoreLoader = () => { Module._load = originalLoad; };
}
const { migratePurchaseSharingV800 } = require('../../src/sharing/schema-v800');
const { createPurchaseSharingService } = require('../../src/sharing/service');
if (restoreLoader) restoreLoader();

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT DEFAULT 'active');
    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,status TEXT DEFAULT 'active',is_owner INTEGER DEFAULT 0,profile_kind TEXT);
    CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,close_day INTEGER,due_day INTEGER,holiday_scope TEXT,brand TEXT,active INTEGER DEFAULT 1,last4 TEXT);
    CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,import_id INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE friendships(id INTEGER PRIMARY KEY,user_low_id INTEGER,user_high_id INTEGER,status TEXT);
    CREATE TABLE person_app_links(id INTEGER PRIMARY KEY,owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER,UNIQUE(owner_user_id,person_id));
    CREATE TABLE app_settings(key TEXT PRIMARY KEY,value TEXT,updated_at TEXT,updated_by_user_id INTEGER);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER,closed_at TEXT);
    CREATE TABLE card_statements(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,month INTEGER,year INTEGER,computed_due_date TEXT,override_due_date TEXT,paid_cents INTEGER DEFAULT 0,created_at TEXT,updated_at TEXT);
    CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER);
    CREATE TABLE pluggy_financial_links(user_id INTEGER,local_txn_id INTEGER,state TEXT);
  `);
  migratePurchaseSharingV800(db);
  db.exec(`
    INSERT INTO users(id,name) VALUES(1,'João'),(2,'Maria'),(3,'Pedro');
    INSERT INTO people(id,user_id,name,profile_kind) VALUES(10,1,'João','self'),(11,1,'Maria','contact'),(12,1,'Pedro','contact'),(20,2,'Maria','self');
    INSERT INTO cards(id,user_id,name,due_day,close_day) VALUES(1,1,'Origem',10,5),(2,2,'Destino',15,8),(3,3,'Outro',20,10);
    INSERT INTO person_app_links(id,owner_user_id,person_id,linked_user_id) VALUES(1,1,11,2),(2,1,12,3);
    INSERT INTO friendships(id,user_low_id,user_high_id,status) VALUES(1,1,2,'active'),(2,1,3,'active');
  `);
  const service = createPurchaseSharingService({ db });
  const addOwner = (personId = 11, amount = 10000) => {
    const txnId = Number(db.prepare(`INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year)
      VALUES(1,1,'2026-12-18','Exemplo',?,12,2026)`).run(amount).lastInsertRowid);
    db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents) VALUES(1,?,?,?)').run(txnId, personId, amount);
    return txnId;
  };
  const addDestination = (userId = 2) => Number(db.prepare(`INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year)
    VALUES(?,?,'2026-12-18','Recebida',10000,12,2026)`).run(userId, userId === 2 ? 2 : 3).lastInsertRowid);
  const projection = (txnId, state, recipientTxnId = null, candidates = [], recipientUserId = 2) => {
    db.prepare(`INSERT INTO purchase_share_projections (
      owner_user_id,owner_txn_id,recipient_user_id,owner_person_id,owner_card_id,
      shared_amount_cents,state,recipient_txn_id,duplicate_candidates_json,effective_at,created_at,updated_at
    ) VALUES(1,?,?,?,?,10000,?,?,?,'2026-12-18','2026-12-18','2026-12-18')
    ON CONFLICT(owner_user_id,owner_txn_id,recipient_user_id)
      DO UPDATE SET state=excluded.state,recipient_txn_id=excluded.recipient_txn_id,duplicate_candidates_json=excluded.duplicate_candidates_json`)
      .run(txnId, recipientUserId, recipientUserId === 3 ? 12 : 11, 1, state, recipientTxnId, JSON.stringify(candidates));
  };
  const color = (txnId, personId = 11) => service.getParticipantDeliveryStatuses(1, [txnId])[txnId]?.[personId];
  return { db, service, addOwner, addDestination, projection, color };
}

test('8.0.1: sem envio é vermelho apenas com amizade ativa e rateio positivo', () => {
  const f = fixture();
  const id = f.addOwner();
  assert.equal(f.color(id), 'red');
  f.db.prepare("UPDATE friendships SET status='ended' WHERE user_low_id=1 AND user_high_id=2").run();
  assert.equal(f.color(id), 'neutral');
  f.db.prepare("UPDATE friendships SET status='active' WHERE user_low_id=1 AND user_high_id=2").run();
  f.db.prepare('UPDATE allocations SET share_cents=0 WHERE transaction_id=?').run(id);
  assert.equal(f.color(id), undefined);
});

test('8.0.1: duplicidade pendente ou primeira competência fechada são amarelos', () => {
  const f = fixture();
  const id = f.addOwner();
  f.projection(id, 'duplicate_pending');
  assert.equal(f.color(id), 'yellow');
  f.projection(id, 'projection_pending_closed_month');
  assert.equal(f.color(id), 'yellow');
});

test('8.0.1: verde exige transação efetiva no perfil do destinatário', () => {
  const f = fixture();
  const id = f.addOwner();
  f.projection(id, 'active', 99999);
  assert.equal(f.color(id), 'yellow');
  const recipient = f.addDestination();
  f.projection(id, 'active', recipient);
  assert.equal(f.color(id), 'green');
  f.projection(id, 'source_change_pending', recipient);
  assert.equal(f.color(id), 'green');
  f.db.prepare('DELETE FROM transactions WHERE id=?').run(recipient);
  assert.equal(f.color(id), 'yellow');
});

test('8.0.1: Manter existente somente fica verde com candidata existente no destino correto', () => {
  const f = fixture();
  const id = f.addOwner();
  const candidate = f.addDestination();
  f.projection(id, 'duplicate_kept_existing', null, [{ id: candidate }]);
  assert.equal(f.color(id), 'green');
  f.db.prepare('UPDATE transactions SET user_id=3,card_id=3 WHERE id=?').run(candidate);
  assert.equal(f.color(id), 'yellow');
});

test('8.0.1: contestação e reenvio bloqueados usam roxo sem afirmar entrega', () => {
  const f = fixture();
  const id = f.addOwner();
  for (const state of ['contested', 'contest_rejected', 'contest_accepted', 'resend_pending', 'resend_rejected']) {
    f.projection(id, state);
    assert.equal(f.color(id), 'purple', state);
  }
  f.projection(id, 'friendship_ended');
  assert.equal(f.color(id), 'neutral');
});

test('8.0.1: compra com múltiplos destinatários é independente, com leitura em lotes', () => {
  const f = fixture();
  const id = f.addOwner();
  f.db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents) VALUES(1,?,12,2000)').run(id);
  const recipient = f.addDestination();
  f.projection(id, 'active', recipient);
  const statuses = f.service.getParticipantDeliveryStatuses(1, [id]);
  assert.deepEqual(statuses[id], { 11: 'green', 12: 'red' });
  const ids = [];
  for (let i = 0; i < 270; i += 1) ids.push(f.addOwner());
  const batch = f.service.getParticipantDeliveryStatuses(1, ids);
  assert.equal(Object.keys(batch).length, 270);
  assert.equal(batch[ids[269]][11], 'red');
});
