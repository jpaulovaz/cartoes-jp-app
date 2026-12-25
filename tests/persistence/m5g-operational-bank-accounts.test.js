'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {createMariaDbOperationalBankAccountsRepository,bankAccountId}=require('../../src/repositories/mariadbOperationalBankAccounts.repository');
const {createMariaDbOperationalBankAccountsService,exactCents,nextMonth}=require('../../src/services/mariadbOperationalBankAccounts.service');
const {createMariaDbOperationalBankAccountsController}=require('../../src/controllers/mariadbOperationalBankAccounts.controller');
const {money}=require('../../src/services/mariadbOperationalPresentation.service');
const ROOT=path.resolve(__dirname,'../..');
function mockPersistence({accounts=[],movements=[],current={enabled:1},updateChanges=1}={}) {
  const queries=[],mutations=[];
  return {
    engine:'mariadb',capabilities:{asyncTransactions:true,asyncInterface:true},
    queries,mutations,
    queryOne:async()=>null,
    queryAll:async(sql,args)=>{queries.push({sql,args});
      if(/FROM pluggy_bank_transactions/.test(sql))return movements;
      if(/FROM pluggy_bank_accounts/.test(sql))return accounts;
      throw Error('M5G_QUERY_UNEXPECTED');},
    execute:async()=>{throw Error('ROOT_WRITE_FORBIDDEN');},
    withTransaction:async work=>work({
      queryOne:async(sql,args)=>{queries.push({sql,args});return current;},
      execute:async(sql,args)=>{mutations.push({sql,args});return {changes:updateChanges};}
    })
  };
}
const account=(override={})=>({user_id:41,item_id:'item-demo-41',account_id:'bank-41',
  institution_label:'Banco de teste',name:'Conta corrente',number_last4:'1122',enabled:1,
  remote_present:1,balance_cents:'9007199254740993',...override});
function makeService(p){return createMariaDbOperationalBankAccountsService({repository:
  createMariaDbOperationalBankAccountsRepository({persistence:p,clock:()=> '2026-12-24T12:00:00.000Z'})});}
test('M5-G: cents preserve bigint beyond Number.MAX_SAFE_INTEGER and reject float/overflow',()=>{
  assert.equal(exactCents('9007199254740993'),9007199254740993n);
  assert.equal(exactCents('-12345678999999'),-12345678999999n);
  assert.equal(money(exactCents('9007199254740993')),'R$ 90.071.992.547.409,93');
  for(const bad of ['12.34','12,34','123e2','9'.repeat(22),'',null,NaN])
    assert.throws(()=>exactCents(bad),/M5G_BANK_CENTS/);
  assert.throws(()=>exactCents('9223372036854775808'),/M5G_BANK_CENTS_RANGE/);
});
test('M5-G: months use calendar boundaries, including leap year and December',()=>{
  assert.equal(nextMonth('2026-12'),'2027-01-01');
  assert.equal(nextMonth('2028-02'),'2028-03-01');
  assert.equal(nextMonth('2026-01'),'2026-02-01');
});
test('M5-G: repository reads user-owned bank accounts and movements with bound filters',async()=>{
  const p=mockPersistence(),r=createMariaDbOperationalBankAccountsRepository({persistence:p});
  await r.accounts(41);
  await r.movements(41,'2026-12-01','2027-01-01',{itemId:'item-demo-41',accountId:'bank-41'});
  assert.match(p.queries[0].sql,/WHERE b\.user_id=\?/);
  assert.deepEqual(p.queries[0].args,[41]);
  assert.match(p.queries[1].sql,/t\.user_id=\?/);
  assert.match(p.queries[1].sql,/b\.user_id=t\.user_id/);
  assert.match(p.queries[1].sql,/AND t\.item_id=\? AND t\.account_id=\?/);
  assert.deepEqual(p.queries[1].args,[41,'2026-12-01','2027-01-01','item-demo-41','bank-41']);
  assert.match(p.queries[1].sql,/CAST\(t\.amount_cents AS CHAR\)/);
  assert.doesNotMatch(p.queries[1].sql,/DELETE|ON CONFLICT|UPDATE\s/i);
});
test('M5-G: month view counts only active present balances and displays history of paused accounts',async()=>{
  const p=mockPersistence({accounts:[account(),account({account_id:'bank-paused',enabled:0,balance_cents:'9999'}),
    account({account_id:'bank-remote-missing',remote_present:0,balance_cents:'8888'}),
    account({account_id:'bank-balance-null',balance_cents:null})],
    movements:[{amount_cents:'9007199254740993',description:'credito'},
      {amount_cents:'-1234',description:'debito',account_id:'bank-paused'}]});
  const view=await makeService(p).page(41,{month:'2026-12'});
  assert.equal(view.activeBalance,'R$ 90.071.992.547.409,93');
  assert.equal(view.knownAccounts,1);
  assert.equal(view.incoming,'R$ 90.071.992.547.409,93');
  assert.equal(view.outgoing,'-R$ 12,34');
  assert.equal(view.movements.length,2);
  assert.equal(view.accounts.find(a=>a.account_id==='bank-balance-null').balance_text,'Nao informado');
  assert.deepEqual(p.queries[1].args,[41,'2026-12-01','2027-01-01']);
});
test('M5-G: account filtering cannot enumerate accounts belonging to another user',async()=>{
  const p=mockPersistence({accounts:[account()]});
  await assert.rejects(makeService(p).page(42,{month:'2026-12',accountItem:'item-demo-42',accountId:'bank-42'}),
    /M5G_BANK_ACCOUNT_NOT_OWNED/);
  assert.equal(p.queries.length,1,'filter denied before accessing transactions');
  await assert.rejects(makeService(p).page(41,{month:'2026-12',accountItem:'item-demo-41',accountId:'bank-unknown'}),
    /M5G_BANK_ACCOUNT_NOT_OWNED/);
  assert.throws(()=>bankAccountId('b?admin=true'),/M5G_BANK_ACCOUNT_ID_INVALID/);
  assert.throws(()=>bankAccountId('x'.repeat(160)),/M5G_BANK_ACCOUNT_ID_INVALID/);
});
test('M5-G: truncation clearly limits sums to displayed entries; never silently presents full history',async()=>{
  const p=mockPersistence({accounts:[account()],movements:Array.from({length:301},(_,i)=>({
    amount_cents:String(i+1),transaction_id:String(i)}))});
  const view=await makeService(p).page(41,{month:'2026-12'});
  assert.equal(view.truncated,true);
  assert.equal(view.movements.length,300);
  assert.equal(view.incoming,'R$ 451,50');
});
test('M5-G: pause is atomic, idempotent and never deletes movements or categories',async()=>{
  const p=mockPersistence();const r=createMariaDbOperationalBankAccountsRepository({persistence:p,
    clock:()=> '2026-12-24T12:00:00.000Z'});
  assert.deepEqual(await r.deactivate(41,'item-demo-41','bank-41'),{state:'deactivated'});
  assert.match(p.queries.at(-1).sql,/FOR UPDATE/);
  assert.deepEqual(p.queries.at(-1).args,[41,'item-demo-41','bank-41']);
  assert.deepEqual(p.mutations[0].args,['2026-12-24T12:00:00.000Z','2026-12-24T12:00:00.000Z',41,'item-demo-41','bank-41']);
  assert.match(p.mutations[0].sql,/SET enabled=0,disabled_at=\?,next_sync_at=NULL,updated_at=\?/);
  assert.doesNotMatch(p.mutations[0].sql,/DELETE|category|transaction/i);
  const already=mockPersistence({current:{enabled:0}});
  assert.deepEqual(await createMariaDbOperationalBankAccountsRepository({persistence:already}).deactivate(41,'item-demo-41','bank-41'),{state:'already_inactive'});
  assert.equal(already.mutations.length,0);
  const missing=mockPersistence({current:null});
  assert.deepEqual(await createMariaDbOperationalBankAccountsRepository({persistence:missing}).deactivate(41,'item-demo-41','bank-41'),{state:'not_found'});
  assert.equal(missing.mutations.length,0);
});
test('M5-G: failed pause cannot claim success without exactly one affected row',async()=>{
  const p=mockPersistence({updateChanges:0});
  await assert.rejects(createMariaDbOperationalBankAccountsRepository({persistence:p}).deactivate(41,'item-demo-41','bank-41'),
    /M5G_BANK_DEACTIVATION_NOT_CONFIRMED/);
});
test('M5-G: bank controller requires explicit confirmation and user session, no freeform redirect',async()=>{
  const calls=[];const controller=createMariaDbOperationalBankAccountsController({service:{
    page:async()=>({month:'2026-12',accounts:[],movements:[]}),
    deactivate:async(...args)=>{calls.push(args);return {state:'deactivated'};}
  }});
  const response=()=>({status(n){this.statusCode=n;return this;},sendStatus(n){this.statusCode=n;return this;},redirect(p){this.location=p;return this;},render(n,data){this.view=n;this.data=data;return this;}});
  const req={user:{id:41},body:{},params:{itemId:'item-demo-41',accountId:'bank-41'},session:{}};
  assert.equal((await controller.deactivate(req,response())).statusCode,400);
  assert.equal(calls.length,0);
  req.body={confirm:'PAUSAR_CONTA',return_to:'https://evil.example.test'};
  const res=response();await controller.deactivate(req,res);
  assert.equal(res.location,'/bank-account');
  assert.deepEqual(calls,[[41,'item-demo-41','bank-41']]);
  assert.match(req.session.opFlash,/preservado/);
});
test('M5-G: EJS escapes bank labels; runtime uses the scoped service, HTTP/CSRF and menu',()=>{
  const source=fs.readFileSync(path.join(ROOT,'views/mariadb-operational-bank-account.ejs'),'utf8');
  assert.match(source,/<%= a\.institution_label/);
  assert.match(source,/<%= m\.description/);
  assert.doesNotMatch(source,/<%-\s*(?:a|m)\./);
  const routes=fs.readFileSync(path.join(ROOT,'src/routes/mariadbOperational.routes.js'),'utf8');
  assert.match(routes,/ensureAuth,checkCsrf,safe\(bankController\.deactivate\)/);
  const app=fs.readFileSync(path.join(ROOT,'src/app/mariadbOperationalApp.js'),'utf8');
  assert.match(app,/createMariaDbOperationalBankAccountsRepository/);
  assert.match(app,/bankController/);
  const runner=fs.readFileSync(path.join(ROOT,'scripts/mariadb-m2-operational-web.js'),'utf8');
  assert.match(runner,/M5G_OPERATIONAL_BANK_ACCOUNTS_PASS/);
  assert.match(runner,/M5G_BANK_OTHER_USER_DEACTIVATION_DENIED/);
  assert.match(runner,/M5G_BANK_HISTORY_PRESERVED/);
  const regular=fs.readFileSync(path.join(ROOT,'server.js'),'utf8');
  assert.doesNotMatch(regular,/mariadbOperationalBankAccounts/);
});
