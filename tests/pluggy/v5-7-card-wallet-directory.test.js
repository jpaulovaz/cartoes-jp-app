'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyV57}=require('../../src/pluggy/schema-v57');
const {createCardsService}=require('../../src/services/cards.service');
const {createRepository}=require('../../src/pluggy/repository');
const root=path.resolve(__dirname,'../..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');

function makeDb(){
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const out=fn(...args);db.exec('COMMIT');return out;}catch(error){db.exec('ROLLBACK');throw error;}};
  db.exec(`
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,due_day INTEGER,close_day INTEGER,holiday_scope TEXT,brand TEXT,active INTEGER DEFAULT 1,created_at TEXT);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER);
    CREATE TABLE card_statements(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER);
    CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER);
    CREATE TABLE pluggy_items(
      user_id INTEGER,item_id TEXT,label TEXT,owner_name TEXT,connector_name TEXT,connector_image_url TEXT,
      institution_name TEXT,institution_legal_name TEXT,institution_friendly_name TEXT,institution_custom_name TEXT,
      institution_logo_url TEXT,updated_at TEXT,PRIMARY KEY(user_id,item_id)
    );
    CREATE TABLE pluggy_accounts(
      user_id INTEGER,item_id TEXT,account_id TEXT,name TEXT,last4 TEXT,brand TEXT,level TEXT,account_status TEXT,additional_cards_json TEXT,
      PRIMARY KEY(user_id,item_id,account_id)
    );
    CREATE TABLE pluggy_account_links(user_id INTEGER,item_id TEXT,account_id TEXT,card_id INTEGER,updated_at TEXT,PRIMARY KEY(user_id,item_id,account_id));
    CREATE TABLE pluggy_bills(user_id INTEGER,item_id TEXT,account_id TEXT,bill_id TEXT,due_date TEXT,closing_date TEXT,total_cents INTEGER,PRIMARY KEY(user_id,item_id,account_id,bill_id));
    CREATE TABLE pluggy_openfinance_organisations(registration_number TEXT PRIMARY KEY,organisations_json TEXT,fetched_at TEXT);
    CREATE TABLE pluggy_openfinance_directory_meta(id INTEGER PRIMARY KEY,fetched_at TEXT,expires_at TEXT);
    CREATE TABLE pluggy_institution_logo_cache(source_url TEXT PRIMARY KEY,content_type TEXT,body BLOB,sha256 TEXT,fetched_at TEXT,expires_at TEXT);
  `);
  migratePluggyV57(db);
  return db;
}

function deps(db){
  return {
    db,
    normalizeDayNumber(value){const n=Number(value);return Number.isInteger(n)&&n>=1&&n<=31?n:null;},
    normalizeCardBrand(value){const s=String(value||'').trim().toLowerCase();return ['visa','mastercard','elo'].includes(s)?s:'';},
    findCardByNameForUser(userId,name,excludeId){return db.prepare(`SELECT id,name FROM cards WHERE user_id=? AND lower(name)=lower(?) AND (? IS NULL OR id<>?) LIMIT 1`).get(userId,name,excludeId??null,excludeId??null);}
  };
}

test('5.7 migration is additive and idempotent for directory override and wallet fields',()=>{
  const db=makeDb();
  try{
    migratePluggyV57(db);
    const itemCols=new Set(db.prepare('PRAGMA table_info(pluggy_items)').all().map(r=>r.name));
    for(const name of ['institution_manual_organisation_id','institution_manual_authorisation_server_id','institution_manual_registration_number','institution_manual_legal_name','institution_manual_friendly_name','institution_manual_logo_url','institution_manual_updated_at']) assert.ok(itemCols.has(name),name);
    const accountCols=new Set(db.prepare('PRAGMA table_info(pluggy_accounts)').all().map(r=>r.name));
    assert.ok(accountCols.has('available_credit_limit_cents'));
    const cardCols=new Set(db.prepare('PRAGMA table_info(cards)').all().map(r=>r.name));
    assert.ok(cardCols.has('last4'));
  }finally{db.close();}
});

test('5.7 wallet enriches linked card with Pluggy data but keeps manual card simple',()=>{
  const db=makeDb();
  try{
    db.prepare(`INSERT INTO cards(id,user_id,name,due_day,close_day,brand,last4,active) VALUES(1,1,'Manual',15,10,'visa','0111',1)`).run();
    db.prepare(`INSERT INTO cards(id,user_id,name,due_day,close_day,brand,last4,active) VALUES(2,1,'Cartão conectado',20,9,'visa',NULL,1)`).run();
    db.prepare(`INSERT INTO pluggy_items(user_id,item_id,label,owner_name,connector_name,connector_image_url,institution_name,institution_legal_name,institution_friendly_name,institution_custom_name,institution_logo_url,institution_manual_friendly_name,institution_manual_legal_name,institution_manual_logo_url)
      VALUES(1,'item-1','Instituição','JOAO TESTE','MeuPluggy','','Banco Teste','BANCO TESTE S.A.','','','https://logo','','','')`).run();
    db.prepare(`INSERT INTO pluggy_accounts(user_id,item_id,account_id,name,last4,brand,level,account_status,additional_cards_json,available_credit_limit_cents)
      VALUES(1,'item-1','acc-1','Cartão Platinum','9876','mastercard','PLATINUM','ACTIVE','[]',875000)`).run();
    db.prepare(`INSERT INTO pluggy_account_links VALUES(1,'item-1','acc-1',2,'2099-12-01T00:00:00Z')`).run();
    db.prepare(`INSERT INTO pluggy_bills VALUES(1,'item-1','acc-1','bill-1','2099-12-15','2099-12-08',123400)`).run();

    const service=createCardsService(deps(db));
    const rows=service.getCardsPage(1).cards;
    const manual=rows.find(r=>r.id===1), linked=rows.find(r=>r.id===2);
    assert.equal(manual.pluggy_linked,false);
    assert.equal(manual.masked_number,'XXXX XXXX XXXX 0111');
    assert.equal(manual.display_due,'Dia 15');
    assert.equal(linked.pluggy_linked,true);
    assert.equal(linked.masked_number,'XXXX XXXX XXXX 9876');
    assert.equal(linked.display_brand,'mastercard');
    assert.equal(linked.pluggy_level,'Platinum');
    assert.equal(linked.holder_name,'Joao Teste');
    assert.equal(linked.display_due,'Dia 20');
    assert.equal(linked.display_close,'Dia 9');
    assert.equal(linked.due_is_dynamic,true);
    assert.equal(linked.close_is_dynamic,true);
    assert.match(linked.available_limit_label,/8\.750,00/);
  }finally{db.close();}
});

test('5.7 ignores edits to Pluggy-controlled dates and final while allowing local name',()=>{
  const db=makeDb();
  try{
    db.prepare(`INSERT INTO cards(id,user_id,name,due_day,close_day,brand,last4,active) VALUES(2,1,'Cartão conectado',20,9,'visa','1234',1)`).run();
    db.prepare(`INSERT INTO pluggy_items(user_id,item_id,label,owner_name,connector_name,connector_image_url,institution_name,institution_legal_name,institution_friendly_name,institution_custom_name,institution_logo_url) VALUES(1,'item-1','Instituição','Titular','MeuPluggy','','Banco Teste','','','','')`).run();
    db.prepare(`INSERT INTO pluggy_accounts(user_id,item_id,account_id,name,last4,brand,level,account_status,additional_cards_json,available_credit_limit_cents) VALUES(1,'item-1','acc-1','Cartão','9876','mastercard','BLACK','ACTIVE','[]',100000)`).run();
    db.prepare(`INSERT INTO pluggy_account_links VALUES(1,'item-1','acc-1',2,'2099-12-01')`).run();
    db.prepare(`INSERT INTO pluggy_bills VALUES(1,'item-1','acc-1','bill-1','2099-12-15','2099-12-08',1000)`).run();
    const service=createCardsService(deps(db));
    service.updateCard(1,2,{name:'Novo nome',due_day:'1',close_day:'2',last4:'0000',brand:'elo'});
    const saved=db.prepare('SELECT * FROM cards WHERE id=2').get();
    assert.equal(saved.name,'Novo nome');
    assert.equal(saved.due_day,20);
    assert.equal(saved.close_day,9);
    assert.equal(saved.last4,'1234');
    assert.equal(saved.brand,'visa');
  }finally{db.close();}
});



test('5.7 directory refresh keeps manual server selection and refreshes its official metadata',()=>{
  const db=makeDb();
  try{
    db.prepare(`INSERT INTO pluggy_items(user_id,item_id,label,owner_name,connector_name,connector_image_url,institution_name,institution_legal_name,institution_friendly_name,institution_custom_name,institution_logo_url,updated_at,
      institution_manual_organisation_id,institution_manual_authorisation_server_id,institution_manual_registration_number,institution_manual_legal_name,institution_manual_friendly_name,institution_manual_logo_url)
      VALUES(1,'item-1','Instituição','','MeuPluggy','','Banco automático','','','','','2026-01-01','org-old','server-1','00112233000144','Nome legal antigo','Marca antiga','https://old.example/logo.svg')`).run();
    const repo=createRepository(db);
    repo.replaceOpenFinanceDirectory([{
      registrationNumber:'00112233000144',
      organisations:[{
        organisationId:'org-new',status:'Active',registrationNumber:'00112233000144',registeredName:'BANCO ATUALIZADO S.A.',legalEntityName:'BANCO ATUALIZADO S.A.',organisationName:'BANCO ATUALIZADO',
        authorisationServers:[{id:'server-1',status:'Active',friendlyName:'Marca Atualizada',logoUrl:'https://cdn.example/logo-new.svg',openid:'https://id.example/.well-known/openid-configuration',apiFamilies:['accounts']}]
      }]
    }],'2026-12-13T12:00:00.000Z','2026-12-14T12:00:00.000Z');
    const item=repo.getItem(1,'item-1');
    assert.equal(item.institution_manual_authorisation_server_id,'server-1');
    assert.equal(item.institution_manual_organisation_id,'org-new');
    assert.equal(item.institution_manual_legal_name,'BANCO ATUALIZADO S.A.');
    assert.equal(item.institution_manual_friendly_name,'Marca Atualizada');
    assert.equal(item.institution_manual_logo_url,'https://cdn.example/logo-new.svg');
    assert.equal(item.institution_display_name,'Marca Atualizada');
  }finally{db.close();}
});

test('5.7 UI uses official-directory picker and contextual card editor without institution hardcodes',()=>{
  const cards=read('views/cards.ejs');
  const item=read('views/pluggy-item.ejs');
  const routes=read('src/pluggy/routes.js');
  const directory=read('src/pluggy/openfinance-directory.js');
  assert.match(read('views/partials/credit-card-front.ejs'),/data-card-flip-open/);
  assert.match(cards,/data-wallet-drawer/);
  assert.match(cards,/data-op-rich-select/);
  assert.match(read('src/services/cards.service.js'),/XXXX XXXX XXXX/);
  assert.match(cards,/Limite de crédito/);
  assert.match(cards,/Disponível/);
  assert.match(read('public/app.css'),/prefers-reduced-motion/);
  assert.doesNotMatch(cards,/data-card-edit-button/);
  assert.match(item,/partials\/pluggy\/institution-edit-modal/);
  assert.match(read('views/partials/pluggy/institution-edit-modal.ejs'),/data-directory-search/);
  assert.match(read('views/partials/pluggy/institution-edit-modal.ejs'),/Usar identificação automática/);
  assert.match(routes,/\/directory\/search/);
  assert.match(routes,/setManualInstitutionIdentity/);
  const productionSource=routes+'\n'+directory+'\n'+read('src/pluggy/repository.js');
  assert.doesNotMatch(productionSource,/08357240000150|60701190000104|00416968000101|18236120000158|SAMS CLUB|Carrefour|Nubank|Banco Inter/i);
});
