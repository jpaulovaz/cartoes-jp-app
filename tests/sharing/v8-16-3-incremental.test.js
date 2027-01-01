'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const Module = require('node:module');
const { DatabaseSync } = require('node:sqlite');

// O teste de domínio não depende do calendário externo. Em instalações completas,
// date-holidays real continua sendo usado pela aplicação.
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
const { createPerformanceMonitor } = require('../../src/observability/performance');
const { instrumentSqlite } = require('../../src/observability/sqliteMetrics');
if (restoreLoader) restoreLoader();

const EFFECTIVE = '2026-12-18T12:00:00.000Z';

function wrapDb(db) {
  let depth = 0;
  db.transaction = (fn) => (...args) => {
    const level = depth++;
    const savepoint = `share_test_${level}`;
    try {
      if (level === 0) db.exec('BEGIN IMMEDIATE');
      else db.exec(`SAVEPOINT ${savepoint}`);
      const result = fn(...args);
      if (level === 0) db.exec('COMMIT');
      else db.exec(`RELEASE SAVEPOINT ${savepoint}`);
      depth -= 1;
      return result;
    } catch (error) {
      try {
        if (level === 0) db.exec('ROLLBACK');
        else {
          db.exec(`ROLLBACK TO SAVEPOINT ${savepoint}`);
          db.exec(`RELEASE SAVEPOINT ${savepoint}`);
        }
      } catch (_) {}
      depth -= 1;
      throw error;
    }
  };
  return db;
}

function createFixture(options = {}) {
  const db = wrapDb(new DatabaseSync(':memory:'));
  db.exec(`
    PRAGMA foreign_keys=OFF;
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT DEFAULT 'active');
    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,status TEXT DEFAULT 'active',is_owner INTEGER DEFAULT 0,profile_kind TEXT);
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT NOT NULL,due_day INTEGER,close_day INTEGER,holiday_scope TEXT,brand TEXT,active INTEGER DEFAULT 1,created_at TEXT,last4 TEXT,UNIQUE(user_id,name));
    CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,import_id INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE friendships(id INTEGER PRIMARY KEY,user_low_id INTEGER,user_high_id INTEGER,status TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE person_app_links(id INTEGER PRIMARY KEY,owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER,created_at TEXT,updated_at TEXT,UNIQUE(owner_user_id,person_id));
    CREATE TABLE app_settings(key TEXT PRIMARY KEY,value TEXT,updated_at TEXT NOT NULL,updated_by_user_id INTEGER);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER,closed_at TEXT,PRIMARY KEY(user_id,month,year));
    CREATE TABLE card_statements(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,card_id INTEGER,month INTEGER,year INTEGER,computed_due_date TEXT,override_due_date TEXT,paid_cents INTEGER DEFAULT 0,created_at TEXT,updated_at TEXT,UNIQUE(user_id,card_id,month,year));
    CREATE TABLE pluggy_account_links(user_id INTEGER,item_id TEXT,account_id TEXT,card_id INTEGER,updated_at TEXT);
    CREATE TABLE pluggy_bills(user_id INTEGER,item_id TEXT,account_id TEXT,bill_id TEXT,due_date TEXT,closing_date TEXT,total_cents INTEGER);
    CREATE TABLE pluggy_financial_links(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,local_txn_id INTEGER,state TEXT,bank_status TEXT,kind TEXT);
    CREATE TABLE pluggy_transactions(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,card_last4 TEXT,purchase_date TEXT,transaction_date TEXT,transaction_datetime TEXT);
    CREATE TABLE pluggy_installment_members(user_id INTEGER,item_id TEXT,account_id TEXT,transaction_id TEXT,group_id INTEGER);
    CREATE TABLE pluggy_card_endings(user_id INTEGER,item_id TEXT,account_id TEXT,last4 TEXT,classification TEXT,person_id INTEGER);
  `);
  migratePurchaseSharingV800(db);
  if (options.withAvatars) db.exec(`
    ALTER TABLE users ADD COLUMN profile_photo_url TEXT;
    ALTER TABLE users ADD COLUMN google_photo_url TEXT;
    ALTER TABLE users ADD COLUMN profile_photo_mode TEXT DEFAULT 'default';
    ALTER TABLE people ADD COLUMN photo_url TEXT;
  `);
  db.prepare("UPDATE app_settings SET value=? WHERE key='purchase_sharing_effective_from'").run(EFFECTIVE);
  db.prepare('INSERT INTO users(id,name,email) VALUES(1,?,?),(2,?,?)').run('João', 'j@x', 'Maria', 'm@x');
  db.prepare("INSERT INTO people(id,user_id,name,is_owner,profile_kind) VALUES(10,1,'João',1,'self'),(11,1,'Maria',0,'contact'),(20,2,'Maria',1,'self')").run();
  db.prepare("INSERT INTO person_app_links(id,owner_user_id,person_id,linked_user_id,created_at,updated_at) VALUES(1,1,11,2,'x','x')").run();
  db.prepare("INSERT INTO friendships(id,user_low_id,user_high_id,status) VALUES(1,1,2,'active')").run();
  const ownerCard = Number(db.prepare("INSERT INTO cards(user_id,name,due_day,close_day,holiday_scope,brand,last4) VALUES(1,'Nubank',12,5,'BR','visa','1111')").run().lastInsertRowid);
  const recipientCard = Number(db.prepare("INSERT INTO cards(user_id,name,due_day,close_day,holiday_scope,brand,last4) VALUES(2,'Meu Nubank',20,10,'BR','visa','2222')").run().lastInsertRowid);
  const notifications = [];
  if (options.perf) instrumentSqlite(db, options.perf);
  const service = createPurchaseSharingService({
    db,
    ...(options.perf ? { performanceMonitor: options.perf } : {}),
    nowIso: () => EFFECTIVE,
    createNotification: (notification) => { notifications.push(notification); return notification; },
    resolveCatalogText: (_key, _vars, fallback) => ({ title: fallback.fallbackTitle, body: fallback.fallbackBody }),
    resolvePurchaseCategoryId: (userId, name) => {
      const existing = db.prepare('SELECT id FROM purchase_categories WHERE user_id=? AND name=?').get(userId, name);
      if (existing) return existing.id;
      return Number(db.prepare('INSERT INTO purchase_categories(user_id,name,active) VALUES(?,?,1)').run(userId, name).lastInsertRowid);
    }
  });
  function addSource({ description = 'Mercado', amount = 10000, month = 12, year = 2026, createdAt = '2026-12-18T12:01:00.000Z', recurringRuleId = null } = {}) {
    const id = Number(db.prepare(`INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,recurring_rule_id,created_at)
      VALUES(1,?,?,?,?,?,?,?,?)`).run(ownerCard, '2026-12-10', description, amount, month, year, recurringRuleId, createdAt).lastInsertRowid);
    db.prepare('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents,created_at) VALUES(1,?,?,?,?)').run(id, 11, amount, EFFECTIVE);
    return id;
  }
  return { db, service, ownerCard, recipientCard, notifications, addSource };
}

// 8.16.3 - regressao com banco SQLite sintetico, sem conexoes ou dados reais.
function eventCount(db) {
  return Number(db.prepare('SELECT COUNT(*) AS n FROM purchase_share_events').get().n);
}

test('8.16.3: sincronizacao idempotente nao grava eventos ou UPDATEs repetitivos', () => {
  const f = createFixture();
  const id = f.addSource({ description: 'Compras', amount: 9901 });
  assert.equal(f.service.syncForOwner(1, { txnIds: [id], notify: true }).created, 1);
  const p = f.service.repo.getProjection(1, id, 2);
  const old = f.db.prepare('SELECT * FROM transactions WHERE id=? AND user_id=2').get(p.recipient_txn_id);
  const initialEvents = eventCount(f.db);
  const notifyCount = f.notifications.length;
  const result = f.service.syncForOwner(1, { txnIds: [id], notify: true });
  const next = f.db.prepare('SELECT * FROM transactions WHERE id=? AND user_id=2').get(p.recipient_txn_id);
  assert.equal(result.updated, 0);
  assert.equal(result.skipped, 1);
  assert.deepEqual(next, old);
  assert.equal(eventCount(f.db), initialEvents);
  assert.equal(f.notifications.length, notifyCount);
  f.db.close();
});

test('8.16.3: edicao da origem atualiza destinatario uma vez, e centavos permanecem exatos', () => {
  const f = createFixture();
  const id = f.addSource({amount: 10101});
  f.service.syncForOwner(1, { txnIds: [id], notify: false });
  const p = f.service.repo.getProjection(1, id, 2);
  f.db.prepare('UPDATE transactions SET description=?,amount_cents=? WHERE id=? AND user_id=1').run('Compra corrigida', 10102, id);
  f.db.prepare('UPDATE allocations SET share_cents=? WHERE user_id=1 AND transaction_id=?').run(10102, id);
  const result = f.service.syncForOwner(1, { txnIds: [id], notify: true });
  assert.equal(result.updated, 1);
  const received = f.db.prepare('SELECT description,amount_cents FROM transactions WHERE id=? AND user_id=2').get(p.recipient_txn_id);
  assert.deepEqual([received.description, received.amount_cents], ['Compra corrigida', 10102]);
  const recipientShare = f.db.prepare('SELECT SUM(share_cents) AS amount FROM allocations WHERE user_id=2 AND transaction_id=?').get(p.recipient_txn_id);
  assert.equal(Number(recipientShare.amount), 10102);
  const events = eventCount(f.db);
  assert.equal(f.service.syncForOwner(1, { txnIds: [id], notify: true }).updated, 0);
  assert.equal(eventCount(f.db), events);
  f.db.close();
});

test('8.16.3: exclusao direcionada limpa projeções sem varrer outras compras', () => {
  const f = createFixture();
  const source = f.addSource({amount: 15000});
  const other = f.addSource({amount: 18000});
  f.service.syncForOwner(1, { txnIds: [source, other], notify: false });
  const p = f.service.repo.getProjection(1, source, 2);
  const q = f.service.repo.getProjection(1, other, 2);
  f.db.prepare('DELETE FROM allocations WHERE user_id=1 AND transaction_id=?').run(source);
  f.db.prepare('DELETE FROM transactions WHERE user_id=1 AND id=?').run(source);
  const result = f.service.syncForOwner(1, { txnIds: [source], notify: true });
  assert.equal(result.removed, 1);
  assert.equal(f.service.repo.getProjectionById(p.id).state, 'removed');
  assert.equal(f.db.prepare('SELECT COUNT(*) AS n FROM transactions WHERE id=? AND user_id=2').get(p.recipient_txn_id).n, 0);
  assert.equal(f.service.repo.getProjectionById(q.id).state, 'active');
  assert.equal(f.db.prepare('SELECT amount_cents FROM transactions WHERE id=? AND user_id=2').get(q.recipient_txn_id).amount_cents, 18000);
  f.db.close();
});

test('8.16.3: remocao com mes do destinatario fechado vira pendencia sem evento duplicado', () => {
  const f = createFixture();
  const source = f.addSource({amount: 9999});
  f.service.syncForOwner(1, { txnIds: [source], notify: false });
  const p = f.service.repo.getProjection(1, source, 2);
  f.db.prepare("INSERT INTO closed_months(user_id,month,year,closed_at) VALUES(2,12,2026,'x')").run();
  f.db.prepare('DELETE FROM allocations WHERE user_id=1 AND transaction_id=?').run(source);
  f.db.prepare('DELETE FROM transactions WHERE user_id=1 AND id=?').run(source);
  assert.equal(f.service.syncForOwner(1, { txnIds: [source], notify: false }).pending, 1);
  assert.equal(f.service.repo.getProjectionById(p.id).state, 'source_removed_pending');
  const before = eventCount(f.db);
  assert.equal(f.service.syncForOwner(1, { txnIds: [source], notify: false }).pending, 1);
  assert.equal(eventCount(f.db), before);
  assert.equal(f.db.prepare('SELECT amount_cents FROM transactions WHERE user_id=2 AND id=?').get(p.recipient_txn_id).amount_cents, 9999);
  f.db.prepare('DELETE FROM closed_months WHERE user_id=2 AND month=12 AND year=2026').run();
  assert.equal(f.service.syncForOwner(1, { txnIds: [source], notify: false }).removed, 1);
  assert.equal(f.service.repo.getProjectionById(p.id).state, 'removed');
  f.db.close();
});

test('8.16.3: pendencia em mes fechado nao gera repetidos eventos de mesma origem', () => {
  const f = createFixture();
  const id = f.addSource({amount: 13000});
  f.service.syncForOwner(1, { txnIds: [id], notify: false });
  f.db.prepare("INSERT INTO closed_months(user_id,month,year,closed_at) VALUES(2,12,2026,'x')").run();
  f.db.prepare('UPDATE transactions SET amount_cents=13001 WHERE user_id=1 AND id=?').run(id);
  f.db.prepare('UPDATE allocations SET share_cents=13001 WHERE user_id=1 AND transaction_id=?').run(id);
  f.service.syncForOwner(1, { txnIds: [id], notify: false });
  const count = eventCount(f.db);
  assert.equal(f.service.syncForOwner(1, { txnIds: [id], notify: false }).pending, 1);
  assert.equal(eventCount(f.db), count);
  f.db.close();
});

test('8.16.3: 270 IDs em lote preservam ordem e nao excedem limite de variaveis SQL', () => {
  const f = createFixture();
  const ids = [];
  for (let i=0; i<270; i++) {
    ids.push(Number(f.db.prepare('INSERT INTO transactions(user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at) VALUES(1,?, ?, ?, 100,12,2026,?)')
      .run(f.ownerCard, '2026-12-10', `Local ${i}`, EFFECTIVE).lastInsertRowid));
  }
  const rows = f.service.repo.listSourceTransactions(1, ids.slice().reverse());
  assert.deepEqual(rows.map(r => Number(r.id)), ids);
  assert.deepEqual(f.service.repo.listOwnerProjections(1, ids), []);
  assert.equal(f.service.syncForOwner(1, { txnIds: ids, notify: false }).sources, 270);
  f.db.close();
});

test('8.16.3: varredura direcionada toca menos statements que varredura global', () => {
  const f = createFixture();
  const ids = [];
  for (let i=0; i<60; i++) ids.push(f.addSource({amount: 5000+i,description:`Origem ${i}`}));
  f.service.syncForOwner(1, { notify: false });
  const orig = f.db.prepare.bind(f.db);
  let prepares = 0;
  f.db.prepare = (sql) => { prepares++; return orig(sql); };
  f.service.syncForOwner(1, { txnIds: [ids[20]], notify: false });
  const focused = prepares;
  prepares=0;
  f.service.syncForOwner(1, { notify: false });
  const global = prepares;
  if (process.env.ACERTTAPAY_TEST_DIAGNOSTIC === '1') console.log(`SQL_PREPARES_SYNTHETIC focused=${focused} global=${global}`);
  // 8.16.6 eliminou o recálculo quadrático do vencimento sintético.
  // Global continua mais caro que escopo por ID, mas não deve voltar ao N².
  assert.ok(global > focused * 2, `direcionado=${focused}, global=${global}`);
  assert.ok(global < 1500, `varredura global com SQL repetitivo: ${global}`);
  f.db.close();
});

test('8.16.3: rateio do destinatario divergente e corrigido, sem ignorar integridade', () => {
  const f = createFixture();
  const id = f.addSource({amount: 12001});
  f.service.syncForOwner(1, { txnIds: [id], notify: false });
  const p = f.service.repo.getProjection(1, id, 2);
  f.db.prepare('UPDATE allocations SET share_cents=7000 WHERE user_id=2 AND transaction_id=?').run(p.recipient_txn_id);
  assert.equal(f.service.syncForOwner(1, { txnIds: [id], notify: false }).updated, 1);
  assert.equal(f.db.prepare('SELECT SUM(share_cents) AS n FROM allocations WHERE user_id=2 AND transaction_id=?').get(p.recipient_txn_id).n, 12001);
  assert.equal(f.service.syncForOwner(1, { txnIds: [id], notify: false }).updated, 0);
  f.db.close();
});

test('8.16.3: trocar vinculo da pessoa para mesmo destinatario gera atualizacao auditada', () => {
  const f = createFixture();
  const id = f.addSource({amount: 11111});
  f.service.syncForOwner(1, { txnIds: [id], notify: false });
  const count = eventCount(f.db);
  f.db.prepare("INSERT INTO people(id,user_id,name,is_owner,profile_kind) VALUES(12,1,'Outra pessoa',0,'contact')").run();
  f.db.prepare("INSERT INTO person_app_links(id,owner_user_id,person_id,linked_user_id,created_at,updated_at) VALUES(2,1,12,2,'x','x')").run();
  f.db.prepare('UPDATE allocations SET person_id=? WHERE user_id=1 AND transaction_id=?').run(12, id);
  assert.equal(f.service.syncForOwner(1, { txnIds: [id], notify: false }).updated, 1);
  assert.ok(eventCount(f.db) > count);
  assert.equal(f.service.repo.getProjection(1, id, 2).owner_person_id, 12);
  assert.equal(f.service.syncForOwner(1, { txnIds: [id], notify: false }).updated, 0);
  f.db.close();
});

// 8.16.4 - diagnostico observa efeitos da mesma reconciliacao, sem mudar centavos ou historico.
test('8.16.4: service reports scoped/global source and projection counts without changing ledger', () => {
  const logs=[];
  const perf=createPerformanceMonitor({enabled:true,sqlEnabled:true,monitorEventLoop:false,
    logger:{info:row=>logs.push(row)},workMinMs:0});
  const f=createFixture({perf});
  const txn=f.addSource({amount:15555});
  const first=f.service.syncForOwner(1,{txnIds:[txn],notify:false,source:'http.targeted'});
  assert.equal(first.created,1);
  const second=f.service.syncForOwner(1,{notify:false,source:'recurrence.sweep'});
  assert.equal(second.updated,0);
  const rows=logs.map(x=>JSON.parse(x.slice(x.indexOf('{')))).filter(x=>x.event==='sharing');
  assert.equal(rows.length,2);
  assert.deepEqual(rows.map(x=>x.mode),['targeted','global']);
  assert.deepEqual(rows.map(x=>x.origin),['http.targeted','recurrence.sweep']);
  assert.equal(rows[0].sourceTransactions,1);
  assert.equal(rows[1].sourceTransactions,1); // apenas as compras do titular sao examinadas
  assert.ok(rows[0].sqlCount>0 && rows[1].sqlCount>0);
  assert.equal(rows[1].projectionsExamined,2); // uma projecao visitada nos dois caminhos da varredura global
  const projection=f.service.repo.getProjection(1,txn,2);
  assert.equal(f.db.prepare('SELECT amount_cents FROM transactions WHERE user_id=2 AND id=?').get(projection.recipient_txn_id).amount_cents,15555);
  f.db.close();perf.stop();
});

// 8.16.6 — Escopos de Pluggy e batch read-only de reconciliacao.
test('8.16.6: escopo vazio do Pluggy nao equivale a sync global nem relê compras', () => {
  const f=createFixture();
  const first=f.addSource({amount:12000}), other=f.addSource({amount:7200});
  f.service.syncForOwner(1,{txnIds:[first,other],notify:false});
  const beforeEvents=eventCount(f.db);
  const baseline=f.service.repo.getProjection(1,first,2);
  let queries=0;
  const orig=f.db.prepare.bind(f.db);
  f.db.prepare=(sql)=>{queries++;return orig(sql);};
  const result=f.service.syncRecipientProjectionsForOwner(1,'pluggy-item',{txnIds:[],source:'pluggy.sync',notifyDuplicates:false});
  const emptySql=queries;
  queries=0;
  f.service.syncForOwner(1,{notify:false,source:'recurrence.sweep'});
  const fullSql=queries;
  assert.equal(result.sources,0);
  assert.equal(result.removed,0);
  assert.equal(result.created,0);
  assert.equal(eventCount(f.db),beforeEvents);
  assert.equal(f.service.repo.getProjectionById(baseline.id).state,'active');
  assert.ok(emptySql<fullSql/10,`empty=${emptySql}, full=${fullSql}`);
  f.db.close();
});

test('8.16.6: alteracao Pluggy direcionada atualiza somente a origem modificada', () => {
  const f=createFixture();
  const changed=f.addSource({amount:20101}), untouched=f.addSource({amount:10202});
  f.service.syncForOwner(1,{txnIds:[changed,untouched],notify:false});
  const unmodifiedProjection=f.service.repo.getProjection(1,untouched,2);
  const unmodifiedBefore=f.db.prepare('SELECT * FROM transactions WHERE id=?').get(unmodifiedProjection.recipient_txn_id);
  const priorEvents=eventCount(f.db);
  f.db.prepare('UPDATE transactions SET amount_cents=? WHERE id=?').run(20102,changed);
  f.db.prepare('UPDATE allocations SET share_cents=? WHERE transaction_id=?').run(20102,changed);
  const result=f.service.syncRecipientProjectionsForOwner(1,null,{txnIds:[changed],source:'pluggy.sync'});
  assert.equal(result.sources,1);
  assert.equal(result.updated,1);
  assert.equal(f.db.prepare('SELECT amount_cents FROM transactions WHERE id=?').get(f.service.repo.getProjection(1,changed,2).recipient_txn_id).amount_cents,20102);
  assert.deepEqual(f.db.prepare('SELECT * FROM transactions WHERE id=?').get(unmodifiedProjection.recipient_txn_id),unmodifiedBefore);
  assert.ok(eventCount(f.db)>priorEvents);
  f.db.close();
});

test('8.16.6: exclusao bancaria sem txnId recupera orfao mesmo com escopo vazio', () => {
  const f=createFixture();
  const removed=f.addSource({amount:18799}), unrelated=f.addSource({amount:22500});
  f.service.syncForOwner(1,{txnIds:[removed,unrelated],notify:false});
  const p=f.service.repo.getProjection(1,removed,2), other=f.service.repo.getProjection(1,unrelated,2);
  f.db.prepare('DELETE FROM allocations WHERE user_id=1 AND transaction_id=?').run(removed);
  f.db.prepare('DELETE FROM transactions WHERE user_id=1 AND id=?').run(removed);
  const result=f.service.syncRecipientProjectionsForOwner(1,null,{txnIds:[],source:'pluggy.sync',notifyDuplicates:false});
  assert.equal(result.removed,1);
  assert.equal(f.service.repo.getProjectionById(p.id).state,'removed');
  assert.equal(f.service.repo.getProjectionById(other.id).state,'active');
  f.db.close();
});

test('8.16.6: projecao orfa em mes fechado continua como pendencia e resolve depois', () => {
  const f=createFixture();
  const id=f.addSource({amount:17333});
  f.service.syncForOwner(1,{txnIds:[id],notify:false});
  const p=f.service.repo.getProjection(1,id,2);
  f.db.prepare("INSERT INTO closed_months(user_id,month,year,closed_at) VALUES(2,12,2026,'x')").run();
  f.db.prepare('DELETE FROM allocations WHERE user_id=1 AND transaction_id=?').run(id);
  f.db.prepare('DELETE FROM transactions WHERE user_id=1 AND id=?').run(id);
  assert.equal(f.service.syncRecipientProjectionsForOwner(1,null,{txnIds:[],source:'pluggy.sync'}).pending,1);
  assert.equal(f.service.repo.getProjectionById(p.id).state,'source_removed_pending');
  const before=eventCount(f.db);
  f.service.syncRecipientProjectionsForOwner(1,null,{txnIds:[],source:'pluggy.sync'});
  assert.equal(eventCount(f.db),before);
  f.db.prepare('DELETE FROM closed_months WHERE user_id=2 AND month=12 AND year=2026').run();
  assert.equal(f.service.syncRecipientProjectionsForOwner(1,null,{txnIds:[],source:'pluggy.sync'}).removed,1);
  assert.equal(f.service.repo.getProjectionById(p.id).state,'removed');
  f.db.close();
});

test('8.16.6: compra de destino ausente permanece falha de integridade bloqueante', () => {
  const f=createFixture();
  const id=f.addSource({amount:8002});
  f.service.syncForOwner(1,{txnIds:[id],notify:false});
  const p=f.service.repo.getProjection(1,id,2);
  f.db.prepare('DELETE FROM allocations WHERE user_id=2 AND transaction_id=?').run(p.recipient_txn_id);
  f.db.prepare('DELETE FROM transactions WHERE user_id=2 AND id=?').run(p.recipient_txn_id);
  assert.throws(()=>f.service.syncRecipientProjectionsForOwner(1,null,{txnIds:[],source:'pluggy.sync'}),
    e=>e?.code==='SHARE_RECIPIENT_TXN_MISSING');
  f.db.close();
});

test('8.16.6: recalcula vencimento sintetico uma vez por competencia, preserva resultado final', () => {
  const f=createFixture();
  const ids=[f.addSource({amount:3011}),f.addSource({amount:4011}),f.addSource({amount:5011})];
  f.service.syncForOwner(1,{txnIds:ids,notify:false});
  const syn=f.db.prepare('SELECT card_id FROM purchase_share_synthetic_cards WHERE recipient_user_id=2 AND owner_user_id=1').get();
  assert.ok(syn?.card_id);
  const current=()=>f.db.prepare('SELECT computed_due_date FROM card_statements WHERE user_id=2 AND card_id=? AND month=12 AND year=2026').get(syn.card_id)?.computed_due_date;
  const initial=current();
  assert.ok(initial);
  const beforeEvents=eventCount(f.db);
  f.service.syncForOwner(1,{notify:false,source:'recurrence.sweep'});
  assert.equal(current(),initial);
  assert.equal(eventCount(f.db),beforeEvents);
  f.db.prepare('UPDATE cards SET due_day=20 WHERE user_id=1 AND id=?').run(f.ownerCard);
  f.service.syncForOwner(1,{notify:false,source:'recurrence.sweep'});
  const changed=current();
  assert.ok(changed && changed!==initial,`antes=${initial} depois=${changed}`);
  // O novo vencimento decorre exclusivamente do cartão/banco de origem;
  // valores e IDs dos compartilhamentos não podem mudar por causa da otimização.
  for (const id of ids) {
    const p=f.service.repo.getProjection(1,id,2);
    assert.equal(p.state,'active');
    const source=f.db.prepare('SELECT amount_cents FROM transactions WHERE id=?').get(id);
    const dest=f.db.prepare('SELECT amount_cents FROM transactions WHERE id=?').get(p.recipient_txn_id);
    assert.equal(dest.amount_cents,source.amount_cents);
  }
  assert.equal(eventCount(f.db),beforeEvents);
  f.db.close();
});

test('8.16.6: lote com falha posterior ainda atualiza vencimento de projeções anteriores', () => {
  const f=createFixture();
  const first=f.addSource({amount:2221}),second=f.addSource({amount:3331});
  f.service.syncForOwner(1,{txnIds:[first,second],notify:false});
  const syn=f.db.prepare('SELECT card_id FROM purchase_share_synthetic_cards WHERE recipient_user_id=2 AND owner_user_id=1').get();
  const stmt=()=>f.db.prepare('SELECT computed_due_date FROM card_statements WHERE user_id=2 AND card_id=? AND month=12 AND year=2026').get(syn.card_id)?.computed_due_date;
  const before=stmt();
  f.db.prepare('UPDATE cards SET due_day=20 WHERE user_id=1 AND id=?').run(f.ownerCard);
  const broken=f.service.repo.getProjection(1,second,2);
  f.db.prepare('DELETE FROM allocations WHERE user_id=2 AND transaction_id=?').run(broken.recipient_txn_id);
  f.db.prepare('DELETE FROM transactions WHERE user_id=2 AND id=?').run(broken.recipient_txn_id);
  assert.throws(()=>f.service.syncForOwner(1,{notify:false}),err=>err.code==='SHARE_RECIPIENT_TXN_MISSING');
  assert.notEqual(stmt(),before); // refresh acumulado executado no finally
  f.db.close();
});


test('8.16.6: amizade revogada aciona reconciliação direcionada mesmo sem mudança bancária', () => {
  const f=createFixture();
  const id=f.addSource({amount:9211}), untouched=f.addSource({amount:7144});
  f.service.syncForOwner(1,{txnIds:[id,untouched],notify:false});
  const p=f.service.repo.getProjection(1,id,2);
  f.db.prepare("UPDATE friendships SET status='ended' WHERE user_low_id=1 AND user_high_id=2").run();
  const out=f.service.syncRecipientProjectionsForOwner(1,null,{txnIds:[],source:'pluggy.sync'});
  assert.equal(out.sources,2); // ambas as projeções ativas perderam autorização
  assert.equal(f.service.repo.getProjectionById(p.id).state,'friendship_ended');
  f.db.close();
});

test('8.16.6: vínculo de pessoa retirado não mantém projeção ativa em sincronização sem compras novas', () => {
  const f=createFixture();
  const id=f.addSource({amount:6222});
  f.service.syncForOwner(1,{txnIds:[id],notify:false});
  const p=f.service.repo.getProjection(1,id,2);
  f.db.prepare('DELETE FROM person_app_links WHERE owner_user_id=1 AND person_id=11').run();
  const out=f.service.syncRecipientProjectionsForOwner(1,null,{txnIds:[],source:'pluggy.sync'});
  assert.equal(out.sources,1);
  assert.equal(out.removed,1);
  assert.equal(f.service.repo.getProjectionById(p.id).state,'removed');
  f.db.close();
});
