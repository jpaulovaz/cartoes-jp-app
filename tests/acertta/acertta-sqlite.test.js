'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
// Produção utiliza Node 20 e better-sqlite3; o modulo nativo node:sqlite nao existe nela.
// Em ambientes recentes sem dependencias instaladas, usar node:sqlite somente para testes locais.
function createTestDb() {
  try {
    const Database = require('better-sqlite3');
    return new Database(':memory:');
  } catch (err) {
    if (err?.code !== 'MODULE_NOT_FOUND') throw err;
    const major = Number(process.versions.node.split('.')[0]);
    if (!Number.isInteger(major) || major < 22) {
      throw new Error('TEST_SQLITE_DEPENDENCY_MISSING: instale as dependencias existentes do AcerttaPay (better-sqlite3)');
    }
    const { DatabaseSync } = require('node:sqlite');
    const db = new DatabaseSync(':memory:');
    db.transaction = fn => (...args) => {
      db.exec('BEGIN');
      try { const out = fn(...args); db.exec('COMMIT'); return out; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    };
    return db;
  }
}

const { migrateAcertta }=require('../../src/acertta/schema');
const { createAcerttaRepository }=require('../../src/acertta/repository');

function setup() {
  const db=createTestDb();
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT); INSERT INTO users VALUES (1,\'Joao\'),(2,\'Glenda\');');
  migrateAcertta(db);migrateAcertta(db);
  return {db,repo:createAcerttaRepository(db)};
}

test('migration aditiva idempotente no SQLite real com foreign_keys',()=>{
  const {db}=setup();
  assert.equal(db.prepare('SELECT count(*) AS cnt FROM sqlite_master WHERE type=\'table\' AND name LIKE \'acertta_%\'').get().cnt,2);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
});
test('duas pessoas possuem historicos privados e IDs não atravessam contas',()=>{
  const {db,repo}=setup();
  const a=repo.createConversation(1,'Minha fatura');
  const b=repo.createConversation(2,'Minhas compras');
  assert.equal(repo.appendExchange(1,a,'Quanto?', 'R$ 100,00'),true);
  assert.equal(repo.appendExchange(2,b,'Quanto?', 'R$ 900,00'),true);
  assert.equal(repo.findConversation(2,a),null);
  assert.equal(repo.listMessages(2,a),null);
  assert.equal(repo.appendExchange(2,a,'intruso','tentativa'),false);
  assert.equal(repo.deleteConversation(2,a),false);
  assert.deepEqual(repo.listConversations(1).map(x=>x.id),[a]);
  assert.deepEqual(repo.listConversations(2).map(x=>x.id),[b]);
  assert.equal(repo.listMessages(1,a).length,2);
  assert.equal(repo.listMessages(1,a)[1].content,'R$ 100,00');
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
});
test('apagar minhas conversas não apaga mensagens de outro usuário',()=>{
  const {repo}=setup();
  const a=repo.createConversation(1,'Privado 1');
  const b=repo.createConversation(2,'Privado 2');
  repo.appendExchange(1,a,'pergunta','resposta');
  repo.appendExchange(2,b,'pergunta 2','resposta 2');
  assert.equal(repo.deleteAll(1),2);
  assert.equal(repo.listConversations(1).length,0);
  assert.equal(repo.listMessages(2,b).length,2);
});
test('IDs inválidos falham fechados',()=>{
  const {repo}=setup();
  assert.equal(repo.findConversation(1,'../admin'),null);
  assert.equal(repo.deleteConversation(1,'1 OR 1=1'),false);
});
test('compras: competência efetiva e filtro do dono em SQL real, sem vazamento entre contas',()=>{
  const {db}=setup();
  const {createPurchasesRepository}=require('../../src/acertta/purchasesRepository');
  db.exec(`
    CREATE TABLE cards(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, name TEXT NOT NULL);
    CREATE TABLE imports(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, month INTEGER, year INTEGER);
    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,is_owner INTEGER,profile_kind TEXT,status TEXT);
    CREATE TABLE purchase_categories(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,normalized_name TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, card_id INTEGER NOT NULL,
      import_id INTEGER, due_month INTEGER, due_year INTEGER, description TEXT, amount_cents INTEGER, txn_date TEXT,purchase_category_id INTEGER);
    INSERT INTO cards VALUES(10,1,'Local'),(20,2,'Outro');
    INSERT INTO imports VALUES(1,1,12,2026);
    INSERT INTO transactions VALUES(1,1,10,1,NULL,NULL,'Mercado',6500,'2026-12-01',NULL);
    INSERT INTO transactions VALUES(2,2,20,NULL,12,2026,'Segredo',999999,'2026-12-02',NULL);
  `);
  const repo=createPurchasesRepository(db);
  assert.deepEqual(repo.list(1,12,2026).map(x=>x.description),['Mercado']);
  assert.deepEqual(repo.list(2,12,2026).map(x=>x.description),['Segredo']);
  assert.deepEqual(repo.list(1,12,2026,'Segredo'),[]);
  assert.deepEqual(repo.list(1,12,2026,'%'),[]);
});
