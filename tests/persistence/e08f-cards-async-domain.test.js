'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {DatabaseSync}=require('node:sqlite');
const {createSqlitePersistence}=require('../../src/persistence/sqlite');
const {createMariaDbPersistence}=require('../../src/persistence/mariadb/adapter');
const {createCardsService}=require('../../src/services/cards.service');
const {createCardsController}=require('../../src/controllers/cards.controller');
const {createCardsAsyncRepository,normalizeSafeId}=require('../../src/repositories/cardsAsync.repository');

const SCHEMA=`
CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT NOT NULL,due_day INTEGER,close_day INTEGER,holiday_scope TEXT,
  brand TEXT,last4 TEXT,active INTEGER DEFAULT 1,visual_color TEXT,UNIQUE(user_id,name));
CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT);
CREATE TABLE purchase_share_synthetic_cards(card_id INTEGER,recipient_user_id INTEGER,owner_user_id INTEGER,last4 TEXT);
CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER);
CREATE TABLE card_statements(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER);
CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER);
CREATE TABLE pluggy_items(user_id INTEGER,item_id TEXT,label TEXT,owner_name TEXT,connector_name TEXT,connector_image_url TEXT,
  institution_name TEXT,institution_legal_name TEXT,institution_friendly_name TEXT,institution_custom_name TEXT,institution_logo_url TEXT,
  institution_manual_legal_name TEXT,institution_manual_friendly_name TEXT,institution_manual_logo_url TEXT);
CREATE TABLE pluggy_accounts(user_id INTEGER,item_id TEXT,account_id TEXT,name TEXT,last4 TEXT,brand TEXT,level TEXT,account_status TEXT,
  available_credit_limit_cents INTEGER);
CREATE TABLE pluggy_account_links(user_id INTEGER,item_id TEXT,account_id TEXT,card_id INTEGER,updated_at TEXT);
CREATE TABLE pluggy_bills(user_id INTEGER,item_id TEXT,account_id TEXT,bill_id TEXT,due_date TEXT,closing_date TEXT,total_cents INTEGER);
`;
const normalizeDayNumber = v=>{const n=Number(v);return Number.isInteger(n)&&n>=1&&n<=31?n:null;};
const normalizeCardBrand = v=>['visa','mastercard'].includes(String(v))?String(v):null;
function fixture(engine='sqlite', options={}){
  const db=new DatabaseSync(':memory:'); db.exec(SCHEMA);
  db.prepare("INSERT INTO users(id,name) VALUES(1,'Titular'),(2,'Destinatário')").run();
  db.prepare("INSERT INTO cards(id,user_id,name,due_day,close_day,brand,last4,active) VALUES(11,1,'Cartão A',12,6,'visa','1234',1)").run();
  db.prepare("INSERT INTO cards(id,user_id,name,due_day,close_day,brand,last4,active) VALUES(22,2,'Cartão B',22,17,'visa','2222',1)").run();
  db.prepare("INSERT INTO cards(id,user_id,name,due_day,close_day,brand,last4,active) VALUES(33,2,'Cartão Compartilhado',22,17,'visa','2222',1)").run();
  db.prepare('INSERT INTO purchase_share_synthetic_cards(card_id,recipient_user_id,owner_user_id,last4) VALUES(33,2,1,?)').run('4567');
  let releases=0,commits=0,rollbacks=0,sqlSeen=[],failPattern=options.failPattern||null;
  const connection={
    async query(command,params=[]){
      const sql=(typeof command==='string'?command:command.sql).replace(/\s+FOR UPDATE\s*$/i,'');
      sqlSeen.push({sql,params});
      if(failPattern?.test(sql))throw new Error('E08F_SIMULATED_SQL_FAILURE');
      const stmt=db.prepare(sql);
      if(/^SELECT\s/i.test(sql)){
        if(/available_credit_limit_cents|total_cents/i.test(sql))stmt.setReadBigInts(true);
        return stmt.all(...params);
      }
      const result=stmt.run(...params);
      return {affectedRows:result.changes,insertId:result.lastInsertRowid};
    },
    async release(){releases++;},async beginTransaction(){db.exec('BEGIN');},
    async commit(){commits++;db.exec('COMMIT');},async rollback(){rollbacks++;db.exec('ROLLBACK');}
  };
  const persistence=engine==='sqlite'
    ? createSqlitePersistence({connection:db})
    : createMariaDbPersistence({pool:{getConnection:async()=>connection}});
  const deps={db,persistence,normalizeDayNumber,normalizeCardBrand,
    findCardByNameForUser:(user,name,exclude)=>db.prepare('SELECT id FROM cards WHERE user_id=? AND lower(name)=lower(?) AND id<>? LIMIT 1').get(user,name,exclude||-1)};
  // Tests use the async domain on both real SQLite and simulated MariaDB driver.
  const service=createCardsService(deps);
  return {db,service,repo:createCardsAsyncRepository(deps),persistence,connection,
    close:()=>db.close(),get sqlSeen(){return sqlSeen;},get releases(){return releases;},
    get commits(){return commits;},get rollbacks(){return rollbacks;}};
}
function card(f,id){return f.db.prepare('SELECT * FROM cards WHERE id=?').get(id);}
for(const engine of ['sqlite','mariadb']){
  test(`E08-F: ${engine} carteira usa leituras assíncronas por user_id e sintéticos isolados`,async t=>{
    const f=fixture(engine);t.after(f.close);
    const userA=await f.service.getCardsPageAsync(1);
    const userB=await f.service.getCardsPageAsync(2);
    assert.deepEqual(userA.cards.map(x=>Number(x.id)),[11]);
    assert.deepEqual(userB.cards.map(x=>Number(x.id)),[22,33]);
    assert.equal(userB.cards[1].synthetic_card,true);
    assert.equal(userB.cards[1].effective_last4,'4567');
    assert.equal(userB.cards[1].name,'Titular');
    assert.equal(await f.repo.findCardById(1,22),null);
    assert.equal(await f.repo.isSyntheticCard(1,33),false);
    assert.ok(f.sqlSeen.every(x=>Array.isArray(x.params)&&!/;/.test(x.sql)) || engine==='sqlite');
  });
  test(`E08-F: ${engine} criar, validar duplicidade, editar campos e restringir usuário`,async t=>{
    const f=fixture(engine);t.after(f.close);
    const wrong={name:'Carteira Nova',last4:'XYZ',due_day:'11',close_day:'6'};
    assert.equal((await f.service.saveCardAsync(1,wrong)).flash.type,'error');
    assert.equal((await f.service.saveCardAsync(1,{name:'Cartão A',last4:'9876'})).flash.type,'error');
    const ok=await f.service.saveCardAsync(1,{name:'Carteira Nova',last4:'9876',brand:'visa',due_day:'30',close_day:'15'});
    assert.equal(ok.flash.type,'success');
    const inserted=f.db.prepare('SELECT * FROM cards WHERE user_id=1 AND name=?').get('Carteira Nova');
    assert.equal(inserted.close_day,15);
    assert.equal((await f.service.updateCardAsync(2,inserted.id,{name:'Hacked'})).flash.type,'error');
    assert.equal((await f.service.updateCardAsync(1,inserted.id,{name:'Carteira Nova',last4:'9876',visual_color_changed:'1',visual_color:'#bad'})).flash.type,'error');
    assert.equal((await f.service.updateCardAsync(1,inserted.id,{name:'Carteira Nova',last4:'9876',visual_color_changed:'1',visual_color:'#AABBCC'})).flash.type,'success');
    assert.equal(card(f,inserted.id).visual_color,'#AABBCC');
    assert.equal((await f.service.updateCardAsync(1,inserted.id,{name:'Carteira Nova',last4:'9876'})).flash.type,'success');
    assert.equal(card(f,inserted.id).visual_color,'#AABBCC');
    assert.equal((await f.service.saveCardAsync(1,{edit_id:'9007199254740993',name:'Overflow',last4:'0000'})).flash.type,'error');
  });
  test(`E08-F: ${engine} cartao Pluggy preserva dados bancarios e centavos`,async t=>{
    const f=fixture(engine);t.after(f.close);
    f.db.prepare(`INSERT INTO pluggy_items(user_id,item_id,label,owner_name,institution_name) VALUES(1,'itemX','Banco X','Holder X','Banco X')`).run();
    f.db.prepare(`INSERT INTO pluggy_accounts(user_id,item_id,account_id,name,last4,brand,account_status,available_credit_limit_cents)
      VALUES(1,'itemX','acctX','Conta X','9999','mastercard','ACTIVE',?)`).run(9007199254740993n);
    f.db.prepare(`INSERT INTO pluggy_account_links(user_id,item_id,account_id,card_id,updated_at) VALUES(1,'itemX','acctX',11,'2026-12-24')`).run();
    f.db.prepare(`INSERT INTO pluggy_bills(user_id,item_id,account_id,bill_id,due_date,closing_date,total_cents) VALUES(1,'itemX','acctX','b1','2027-01-12','2027-01-06',?)`).run(12345);
    const page=await f.service.getCardsPageAsync(1);
    assert.equal(page.cards[0].pluggy_linked,true);
    assert.equal(page.cards[0].effective_last4,'9999');
    assert.match(page.cards[0].available_limit_label,/90\.071\.992\.547\.409,93/);
    assert.equal((await f.service.updateCardAsync(1,11,{name:'Cartão A',last4:'0000',brand:'visa',due_day:'1',close_day:'1',visual_color_changed:'1',visual_color:'#ABCDEF'})).flash.type,'success');
    const after=card(f,11);
    assert.equal(after.last4,'1234');assert.equal(after.due_day,12);assert.equal(after.close_day,6);
    assert.equal(after.visual_color,'#ABCDEF');
  });
  test(`E08-F: ${engine} pausar, reativar e recusar alteração sintética`,async t=>{
    const f=fixture(engine);t.after(f.close);
    assert.equal((await f.service.toggleCardAsync(2,33)).flash.type,'info');
    assert.equal((await f.service.updateCardAsync(2,33,{name:'Alteração'})).flash.type,'info');
    assert.equal((await f.service.toggleCardAsync(1,22)).flash.type,'error');
    assert.equal((await f.service.toggleCardAsync(1,11)).flash.type,'success');
    assert.equal(card(f,11).active,0);
    assert.equal((await f.service.toggleCardAsync(1,11)).flash.type,'success');
    assert.equal(card(f,11).active,1);
  });
}

test('E08-F: SQLite exclusao permanece na transacao sincrona legada e historico impede exclusao',async t=>{
  const f=fixture();t.after(f.close);
  f.db.transaction=(fn)=>(...args)=>{f.db.exec('BEGIN');try{const out=fn(...args);f.db.exec('COMMIT');return out;}catch(e){f.db.exec('ROLLBACK');throw e;}};
  f.db.prepare('INSERT INTO transactions(id,user_id,card_id) VALUES(100,1,11)').run();
  const blocked=await f.service.deleteCardAsync(1,11);
  assert.equal(blocked.flash.type,'info');
  assert.ok(card(f,11));
  f.db.prepare('DELETE FROM transactions WHERE id=100').run();
  const done=await f.service.deleteCardAsync(1,11);
  assert.equal(done.flash.type,'success');
  assert.equal(card(f,11),undefined);
  assert.ok(card(f,22));
});

test('E08-F: MariaDB exclusao atomica verifica historico e preserva outros usuarios',async t=>{
  const f=fixture('mariadb');t.after(f.close);
  f.db.prepare('INSERT INTO transactions(id,user_id,card_id) VALUES(100,1,11)').run();
  assert.equal((await f.service.deleteCardAsync(1,11)).flash.type,'info');
  f.db.prepare('DELETE FROM transactions WHERE id=100').run();
  f.db.prepare('INSERT INTO imports(id,user_id,card_id) VALUES(66,1,11)').run();
  assert.equal((await f.service.deleteCardAsync(1,11)).flash.type,'success');
  assert.equal(card(f,11),undefined);
  assert.equal(f.db.prepare('SELECT COUNT(*) as n FROM imports WHERE user_id=1').get().n,0);
  assert.ok(card(f,22));
  assert.equal(f.commits,2);assert.equal(f.rollbacks,0);
});

test('E08-F: erro entre DELETEs MariaDB força rollback da mesma conexao',async t=>{
  const f=fixture('mariadb',{failPattern:/^DELETE FROM cards WHERE/i});t.after(f.close);
  f.db.prepare('INSERT INTO imports(id,user_id,card_id) VALUES(66,1,11)').run();
  await assert.rejects(f.service.deleteCardAsync(1,11),/ACERTTAPAY_MARIADB_TRANSACTION_QUERY_FAILED|E08F_SIMULATED_SQL_FAILURE/);
  assert.ok(card(f,11));
  assert.equal(f.db.prepare('SELECT COUNT(*) as n FROM imports WHERE user_id=1').get().n,1);
  assert.equal(f.rollbacks,1);assert.equal(f.commits,0);
});

test('E08-F: operacoes MariaDB com compartilhamento SQLite ainda presente falham fechadas',async t=>{
  const f=fixture('mariadb');t.after(f.close);
  const s=createCardsService({db:f.db,persistence:f.persistence,normalizeDayNumber,normalizeCardBrand,
    purchaseSharingService:{handleRecipientCardDeactivated(){throw Error('should not run');}}});
  await assert.rejects(s.toggleCardAsync(1,11),/CARDS_SHARING_ENGINE_UNAVAILABLE/);
  await assert.rejects(s.deleteCardAsync(1,11),/CARDS_SHARING_ENGINE_UNAVAILABLE/);
  assert.ok(card(f,11));
});

function response(){return {
  headersSent:false,writableEnded:false,statusCode:200,redirected:null,body:null,
  redirect(where){this.redirected=where;this.headersSent=true;return this;},
  status(code){this.statusCode=code;return this;},
  send(body){this.body=body;this.headersSent=true;return this;}
};}
test('E08-F: controller Express4 aguarda SQL e nao confirma antes do await',async()=>{
  let finish;
  const delayed=new Promise(resolve=>{finish=resolve;});
  const calls=[];
  const controller=createCardsController({
    service:{async saveCardAsync(){await delayed;return {redirectTo:'/cards',flash:{type:'success',message:'OK'}};}},
    setFlash:(req,type,message)=>calls.push([type,message])
  });
  const res=response(),req={user:{id:1},body:{name:'Banco'}};
  const pending=controller.saveCard(req,res);
  assert.equal(res.redirected,null);assert.equal(calls.length,0);
  finish();await pending;
  assert.equal(res.redirected,'/cards');assert.deepEqual(calls,[['success','OK']]);
});
test('E08-F: falha SQL nao confirma sucesso nem faz duas respostas',async()=>{
  const calls=[];
  const controller=createCardsController({
    service:{async toggleCardAsync(){throw new Error('E08F_DB_DOWN');}},
    setFlash:(req,type,message)=>calls.push(type)
  });
  const res=response();const logger=console.error;
  try{console.error=()=>{};await controller.toggleCard({user:{id:1},params:{id:'11'}},res);}finally{console.error=logger;}
  assert.equal(res.redirected,'/cards');assert.deepEqual(calls,['error']);
});

test('E08-F: IDs de cartao recusam formatos alternativos e conversao imprecisa',()=>{
  for(const value of ['0x10','1e2','1.0','0','-1','9007199254740993',1.5,0n])
    assert.equal(normalizeSafeId(value),null);
  assert.equal(normalizeSafeId('101'),101);
  assert.equal(normalizeSafeId(101n),101);
});
