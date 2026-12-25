#!/usr/bin/env node
'use strict';
// Opt-in operational EJS/Express preview against synthetic TEMPORARY tables
// in the fixed MariaDB SCRATCH schema. Neither normal server.js nor PM2
// imports this runner. --check is read only; all writes are temporary.
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { createScratchPool, assertScratchOptions, SCRATCH } = require('../src/persistence/mariadb/scratchPool');
const { createMariaDbPersistence } = require('../src/persistence/mariadb/adapter');
const { createMariaDbOperationalApp } = require('../src/app/mariadbOperationalApp');
const { readArgs: baseReadArgs, seedSynthetic, createTemporaryShadows,
  dropTemporaryShadows, LOCK, TABLES } = require('./mariadb-m1-integrated-http');
const { verifySchema, singleLeasePool } = require('./mariadb-e05b-live-smoke');
const { checkScratchEmpty, single } = require('./mariadb-e08c-full-schema-live-rehearsal');
const { sessionIdentifier } = require('./mariadb-e05c-live-isolation');
const { ADDITIONAL_TABLES: PLUGGY_ADDITIONAL_TABLES,createPluggyShadows,dropPluggyShadows,seedPluggy } = require('./mariadb-m2c-pluggy-shadows');
const {createMariaDbPluggyJobLeaseService}=require('../src/services/mariadbPluggyJobLease.service');
const {createWebhookShadow,dropWebhookShadow}=require('./mariadb-m2d-webhook-shadow');
const {runM2DFixture}=require('./mariadb-m2d-fixture');
const {runM2EFixture}=require('./mariadb-m2e-worker-fixture');
const {EXTRA:M2F_EXTRA,createM2FShadows,dropM2FShadows}=require('./mariadb-m2f-shadows');
const {runM2FFixture}=require('./mariadb-m2f-fixture');

const SESSION_TEMP_TABLE = 'app_http_sessions';
const SESSION_TEMP_DDL = `CREATE TEMPORARY TABLE ${SESSION_TEMP_TABLE} (
  sid_sha256 CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL PRIMARY KEY,
  session_json TEXT CHARACTER SET utf8mb4 COLLATE utf8mb4_nopad_bin NOT NULL,
  expires_at_ms BIGINT NOT NULL,
  INDEX idx_session_expiry(expires_at_ms)
) ENGINE=InnoDB`;
const VALID_MODES = new Set(['--check','--exercise-temp','--serve-temp']);
function readArgs(args=process.argv.slice(2), env=process.env) {
  if (args.length !== 1 || !VALID_MODES.has(args[0])) throw Error('M2_USAGE');
  return baseReadArgs(args,env);
}
async function startLoopback(app) {
  const server = await new Promise((resolve,reject)=>{
    const instance = app.listen(0,'127.0.0.1',()=>resolve(instance));
    instance.once('error',reject);
  });
  if (server.address()?.address !== '127.0.0.1') {
    await stopLoopback(server);throw Error('M2_LOOPBACK_REQUIRED');
  }
  return server;
}
async function stopLoopback(server) {
  if (!server) return;
  await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
}
function parseCsrf(html) {
  const match = /name="_csrf" value="([0-9a-f]{64})"/.exec(html);
  if (!match) throw Error('M2_CSRF_RENDER_MISSING');
  return match[1];
}
function getCookie(response) {
  const set = response.headers.get('set-cookie') || '';
  const match = /\b(ap\.mariadb\.lab=[^;\s]+)/.exec(set);
  if (!match) throw Error('M2_SESSION_COOKIE_MISSING');
  return match[1];
}
// After the synthetic scheduled sync, the old due date is no longer valid.
// The real view lists the new date only when it is already due relative to
// the server clock; otherwise it explicitly reports no overdue syncs.
function assertM2FScheduledPreview(html,nextSyncAt,nowMs=Date.now()) {
  assert.equal(typeof html,'string','M2F_PLUGGY_HTML_REQUIRED');
  assert.match(String(nextSyncAt),/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/,
    'M2F_NEW_SCHEDULE_INVALID');
  assert.ok(Number.isFinite(Date.parse(nextSyncAt)),'M2F_NEW_SCHEDULE_INVALID');
  assert.ok(Number.isFinite(nowMs),'M2F_CURRENT_TIME_INVALID');
  const expectedDue=Date.parse(nextSyncAt)<=nowMs;
  const newScheduleVisible=html.includes('Programada: '+nextSyncAt);
  const noOverdue=html.includes('N&atilde;o h&aacute; consultas vencidas habilitadas.');
  assert.equal(newScheduleVisible,expectedDue,'M2F_REPROGRAMMED_SCHEDULE_VISIBILITY');
  assert.equal(noOverdue,!expectedDue,'M2F_NO_OVERDUE_STATE_VISIBILITY');
  assert.doesNotMatch(html,/Programada: 2026-12-23T00:00:00\.000Z/,
    'M2F_STALE_SCHEDULE_MUST_NOT_RENDER');
}
async function httpJourney(base, token, {fetchFn=globalThis.fetch,onStep=()=>{},onStatus=()=>{},nextSyncAt}={}) {
  let steps=0;
  async function send(path,{ method='GET', cookie='', form=null }={}) {
    steps++;
    const area = /^\/bank-account(?:\/|\?|$)/.test(path)?'bank':/^\/pluggy/.test(path)?'pluggy':/^\/cards/.test(path)?'cards':/^\/finance/.test(path)?'finance':
      /^\/purchases/.test(path)?'purchases':/^\/sharing/.test(path)?'sharing':
      /^\/(?:lab\/fixture-login|login|auth)/.test(path)?'login':
      path==='/logout'?'logout':path==='/'||path.startsWith('/?')?'home':'health';
    onStep(steps,area);
    const resp=await fetchFn(base+path,{
      method,redirect:'manual',headers:{
        ...(cookie?{cookie}:{}), ...(form?{'content-type':'application/x-www-form-urlencoded'}:{})
      },...(form?{body:new URLSearchParams(form)}:{}),signal:AbortSignal.timeout(20000)
    });
    onStatus(steps,area,resp.status);
    return {status:resp.status,html:await resp.text(),response:resp};
  }
  assert.equal((await send('/')).status,302,'M2_AUTH_GUARD');
  const login=await send('/login');
  assert.equal(login.status,200,'M2_LOGIN_PAGE');
  assert.match(login.html,/Identidade fict/,'M2_FIXTURE_LOGIN_PAGE');
  assert.equal((await send('/auth/google')).status,404,'M2_NO_OAUTH_IN_SCRATCH');
  assert.equal((await send('/lab/fixture-login',{method:'POST',form:{userId:'41',token:'invalid'}})).status,403,
    'M2_BAD_FIXTURE_TOKEN');
  const signed=await send('/lab/fixture-login',{method:'POST',form:{userId:'41',token}});
  assert.equal(signed.status,302,'M2_LOGIN_VALID');
  const cookie=getCookie(signed.response);
  const second=await send('/lab/fixture-login',{method:'POST',form:{userId:'42',token}});
  assert.equal(second.status,302,'M2_SECOND_LOGIN');
  const secondCookie=getCookie(second.response);
  const secondHome=await send('/',{cookie:secondCookie});
  assert.equal(secondHome.status,200,'M2_SECOND_USER_HOME');
  const home=await send('/',{cookie});
  assert.equal(home.status,200,'M2_HOME_PAGE');
  assert.match(home.html,/Vis&atilde;o geral|Vis.o geral/,'M2_MAIN_EJS_RENDER');
  assert.match(home.html,/ap\.mariadb\.lab|AcerttaPay/,'M2_APP_BRAND');
  const csrf=parseCsrf(home.html);
  const cardPage=await send('/cards',{cookie});
  assert.equal(cardPage.status,200,'M2_CARDS_EJS_REUSED');
  assert.match(cardPage.html,/data-wallet-root/,'M2_WALLET_LAYOUT');
  assert.match(cardPage.html,/name="_csrf"/,'M2_CARD_CSRF');
  assert.equal((await send('/cards',{method:'POST',cookie,form:{name:'Nop',due_day:'20'}})).status,403,
    'M2_BAD_CSRF_BLOCK');
  const newCard=await send('/cards',{method:'POST',cookie,form:{
    _csrf:csrf,name:'Cartao EJS MariaDB',due_day:'20',close_day:'10',last4:'3322',brand:'visa'
  }});
  assert.equal(newCard.status,302,'M2_CARD_CREATE');
  const refreshed=await send('/cards',{cookie});
  assert.equal(refreshed.status,200,'M2_CARD_AFTER_CREATE');
  assert.match(refreshed.html,/Cartao EJS MariaDB/,'M2_CARD_IN_REAL_VIEW');
  const otherCards=await send('/cards',{cookie:secondCookie});
  assert.equal(otherCards.status,200,'M2_SECOND_CARDS');
  assert.doesNotMatch(otherCards.html,/Cartao EJS MariaDB/,'M2_CROSS_USER_CARD_ISOLATION');
  const oneoff=await send('/finance/variable',{method:'POST',cookie,form:{
    _csrf:csrf,description:'Despesa EJS ficticia',amount:'18,00',event_date:'2026-12-13'
  }});
  assert.equal(oneoff.status,302,'M2_FINANCE_CREATE');
  const month=await send('/?month=2026-12',{cookie});
  assert.equal(month.status,200,'M2_MONTH_AFTER_CREATE');
  assert.match(month.html,/18,00/,'M2_FINANCE_CENTS');
  const otherMonth=await send('/?month=2026-12',{cookie:secondCookie});
  assert.doesNotMatch(otherMonth.html,/Despesa EJS ficticia/,'M2_CROSS_USER_FINANCE_ISOLATION');
  const fixed=await send('/finance/fixed/create',{method:'POST',cookie,form:{
    _csrf:csrf,description:'Despesa fixa web',amount:'250,00',start_month:'2027-01',
    day_of_month:'31',duration:'months',duration_months:'3'
  }});
  assert.equal(fixed.status,302,'M2_FIXED_CREATE');
  const feb=await send('/?month=2027-02',{cookie});
  assert.equal(feb.status,200,'M2_FEB_FIXED_VIEW');
  assert.match(feb.html,/2027-02-28/,'M2_FIXED_MONTH_END');
  assert.match(feb.html,/Despesa fixa web/,'M2_FIXED_DESCRIPTION');
  const plan=/action="\/finance\/fixed\/(\d+)\/command"/.exec(feb.html);
  assert.ok(plan,'M2_FIXED_PAYMENT_FORM');
  assert.equal((await send('/finance/fixed/'+plan[1]+'/command',{method:'POST',cookie,
    form:{_csrf:csrf,month:'2027-02',action:'pay',paid_at:'2027-02-28'}})).status,302,'M2_FIXED_PAYMENT');
  const paid=await send('/?month=2027-02',{cookie});
  assert.match(paid.html,/Pago/,'M2_FIXED_PAID');
  const purchase=await send('/purchases',{method:'POST',cookie,form:{
    _csrf:csrf,card_id:'401',date:'2026-12-09',description:'Compra via interface EJS',amount:'21,01',installments:'1'
  }});
  assert.equal(purchase.status,302,'M2_PURCHASE_CREATE');
  const withPurchase=await send('/',{cookie});
  assert.match(withPurchase.html,/Compra via interface EJS/,'M2_PURCHASE_IN_OVERVIEW');
  const received=/href="\/purchases\/(\d+)"[^>]*>Compra via interface EJS/.exec(withPurchase.html);
  assert.ok(received,'M2_PURCHASE_DETAIL_LINK');
  assert.equal((await send('/purchases/'+received[1],{cookie:secondCookie})).status,404,
    'M2_CROSS_USER_PURCHASE_DENIED');
  const details=await send('/purchases/'+received[1],{cookie});
  assert.equal(details.status,200,'M2_PURCHASE_OWNER_DETAIL');
  assert.match(details.html,/Compra via interface EJS/,'M2_PURCHASE_OWNER_HTML');
  // The same real EJS/session stack exercises the cross-account domain.
  const sharingHome=await send('/sharing',{cookie});
  assert.equal(sharingHome.status,200,'M2B_SHARING_EJS');
  assert.match(sharingHome.html,/Compra compartilhavel inventada/,'M2B_ELIGIBLE_PERSON_LINK');
  assert.equal((await send('/sharing/one',{method:'POST',cookie,form:{txn_ref:'501:42'}})).status,403,
    'M2B_SHARING_CSRF_REQUIRED');
  assert.notEqual((await send('/sharing/one',{method:'POST',cookie:secondCookie,form:{
    _csrf:parseCsrf(secondHome.html),txn_ref:'501:42'
  }})).status,302,'M2B_RECIPIENT_CANNOT_SEND_SOURCE');
  const share=await send('/sharing/one',{method:'POST',cookie,form:{
    _csrf:csrf,txn_ref:'501:42'
  }});
  assert.equal(share.status,302,'M2B_SHARING_ONE');
  const recipientShares=await send('/sharing',{cookie:secondCookie});
  assert.equal(recipientShares.status,200,'M2B_RECIPIENT_SHARING_PAGE');
  assert.match(recipientShares.html,/Compra compartilhavel inventada/);
  const projection=/action="\/sharing\/(\d+)\/contest"/.exec(recipientShares.html);
  assert.ok(projection,'M2B_RECEIVED_CONTEST_FORM');
  assert.notEqual((await send('/sharing/'+projection[1]+'/contest',{method:'POST',cookie,
    form:{_csrf:csrf}})).status,302,'M2B_OWNER_CANNOT_CONTEST');
  const contest=await send('/sharing/'+projection[1]+'/contest',{method:'POST',cookie:secondCookie,
    form:{_csrf:parseCsrf(recipientShares.html)}});
  assert.equal(contest.status,302,'M2B_RECIPIENT_CONTEST');
  const ownerShares=await send('/sharing',{cookie});
  assert.match(ownerShares.html,/action="\/sharing\/\d+\/respond"/,'M2B_OWNER_CAN_RESPOND');
  const resolve=await send('/sharing/'+projection[1]+'/respond',{method:'POST',cookie,
    form:{_csrf:csrf,decision:'accept'}});
  assert.equal(resolve.status,302,'M2B_OWNER_RESPOND');
  const resolved=await send('/sharing',{cookie:secondCookie});
  assert.match(resolved.html,/contest_accepted/,'M2B_RECEIPT_CONTEST_RESOLVED');
  const family=await send('/sharing/family',{method:'POST',cookie,form:{
    _csrf:csrf,txn_ref:'602:42:601',scope:'following'
  }});
  assert.equal(family.status,302,'M2B_FAMILY_FOLLOWING');
  const familyReceipt=await send('/sharing',{cookie:secondCookie});
  assert.match(familyReceipt.html,/Compra de familia ficticia \(02\/03\)/,'M2B_FAMILY_SECOND');
  assert.match(familyReceipt.html,/Compra de familia ficticia \(03\/03\)/,'M2B_FAMILY_THIRD');
  assert.doesNotMatch(familyReceipt.html,/De Titular de teste[^]*?Compra de familia ficticia \(01\/03\)/,
    'M2B_FAMILY_FIRST_NOT_SHARED');
  const forbiddenAll=await send('/sharing/family',{method:'POST',cookie,form:{
    _csrf:csrf,txn_ref:'602:42:601',scope:''
  }});
  assert.notEqual(forbiddenAll.status,302,'M2B_SCOPE_MUST_BE_EXPLICIT');
  const otherScope=await send('/sharing',{cookie:secondCookie});
  assert.doesNotMatch(otherScope.html,/SELECT \* FROM/,'M2B_NO_SQL_TO_BROWSER');
  // M2-C: read-only Pluggy inventory over genuine MariaDB/EJS/Express.
  const pluggyHome=await send('/pluggy',{cookie});
  assert.equal(pluggyHome.status,200,'M2C_PLUGGY_HOME');
  assert.match(pluggyHome.html,/Banco ficticio 41/,'M2C_OWN_PLUGGY_ITEM');
  assertM2FScheduledPreview(pluggyHome.html,nextSyncAt);
  assert.doesNotMatch(pluggyHome.html,/Banco privado 42/,'M2C_FOREIGN_PLUGGY_ITEM_HIDDEN');
  const pluggyDetail=await send('/pluggy/items/item-demo-41',{cookie});
  assert.equal(pluggyDetail.status,200,'M2C_PLUGGY_DETAIL');
  assert.match(pluggyDetail.html,/Transacao Pluggy ficticia 41/,'M2C_CARD_TXN');
  assert.match(pluggyDetail.html,/Movimentacao ficticia 41/,'M2C_BANK_TXN');
  assert.match(pluggyDetail.html,/Snapshot M2D transacao de cartao ficticia/,'M2D_SNAPSHOT_CARD_VISIBLE');
  assert.match(pluggyDetail.html,/Snapshot M2D movimentacao bancaria ficticia/,'M2D_SNAPSHOT_BANK_VISIBLE');
  assert.match(pluggyDetail.html,/transactions\/updated/,'M2D_SIGNED_WEBHOOK_VISIBLE');
  assert.match(pluggyDetail.html,/2 entrega\(s\)/,'M2D_DEDUPLICATION_VISIBLE');
  assert.match(pluggyDetail.html,/R\$ 1\.234,56/,'M2C_EXACT_CENTS');
  assert.equal((await send('/pluggy/items/item-demo-41',{cookie:secondCookie})).status,404,
    'M2C_FOREIGN_PLUGGY_DETAIL_DENIED');
  const importedMonth=await send('/?month=2027-01',{cookie});
  assert.equal(importedMonth.status,200,'M2F_IMPORT_OWNER_MONTH');
  assert.match(importedMonth.html,/Compra M2F ficticia/,'M2F_IMPORTED_PURCHASE_IN_EJS');
  const otherImportedMonth=await send('/?month=2027-01',{cookie:secondCookie});
  assert.doesNotMatch(otherImportedMonth.html,/Compra M2F ficticia/,'M2F_IMPORTED_CROSS_USER_DENIED');
  // M5-G: the bank-account page uses real MariaDB async repositories.
  const bankPage=await send('/bank-account?month=2026-12',{cookie});
  assert.equal(bankPage.status,200,'M5G_BANK_PAGE');
  assert.match(bankPage.html,/Conta inventada 41/,'M5G_BANK_OWN_ACCOUNT');
  assert.match(bankPage.html,/Movimentacao ficticia 41/,'M5G_BANK_HISTORICAL_MOVEMENT');
  assert.match(bankPage.html,/R\$ 1\.876,51/,'M5G_BANK_CENTS_EXACT');
  const bankOther=await send('/bank-account?month=2026-12',{cookie:secondCookie});
  assert.equal(bankOther.status,200,'M5G_BANK_OTHER_PAGE');
  assert.doesNotMatch(bankOther.html,/Conta inventada 41|Movimentacao ficticia 41/,'M5G_BANK_OTHER_USER_ISOLATED');
  const bankForeign=await send('/bank-account?month=2026-12&account=item-demo-41%7Caccount-bank-41',{cookie:secondCookie});
  assert.equal(bankForeign.status,404,'M5G_BANK_FOREIGN_FILTER_DENIED');
  const invalidBank=await send('/bank-account?month=2026-12&account=invalid',{cookie});
  assert.equal(invalidBank.status,400,'M5G_BANK_FILTER_VALIDATION');
  assert.equal((await send('/bank-account/items/item-demo-41/accounts/account-bank-41/deactivate',{
    method:'POST',cookie,form:{confirm:'PAUSAR_CONTA'}})).status,403,'M5G_BANK_CSRF_REQUIRED');
  assert.equal((await send('/bank-account/items/item-demo-41/accounts/account-bank-41/deactivate',{
    method:'POST',cookie:secondCookie,form:{_csrf:parseCsrf(secondHome.html),confirm:'PAUSAR_CONTA'}})).status,404,
    'M5G_BANK_OTHER_USER_DEACTIVATION_DENIED');
  const pause=await send('/bank-account/items/item-demo-41/accounts/account-bank-41/deactivate',{
    method:'POST',cookie,form:{_csrf:csrf,confirm:'PAUSAR_CONTA'}});
  assert.equal(pause.status,302,'M5G_BANK_PAUSE');
  const paused=await send('/bank-account?month=2026-12',{cookie});
  assert.equal(paused.status,200,'M5G_BANK_AFTER_PAUSE');
  assert.match(paused.html,/Conta inventada 41/,'M5G_BANK_ACCOUNT_PRESERVED');
  assert.match(paused.html,/Movimentacao ficticia 41/,'M5G_BANK_HISTORY_PRESERVED');
  assert.match(paused.html,/Pausada/,'M5G_BANK_PAUSED_STATUS');
  const pausedAgain=await send('/bank-account/items/item-demo-41/accounts/account-bank-41/deactivate',{
    method:'POST',cookie,form:{_csrf:csrf,confirm:'PAUSAR_CONTA'}});
  assert.equal(pausedAgain.status,302,'M5G_BANK_PAUSE_IDEMPOTENT');
  const otherPluggy=await send('/pluggy',{cookie:secondCookie});
  assert.equal(otherPluggy.status,200,'M2C_OTHER_PLUGGY_HOME');
  assert.doesNotMatch(otherPluggy.html,/Banco ficticio 41/,'M2C_OTHER_USER_ISOLATED');
  assert.equal((await send('/pluggy/items/%40invalid',{cookie})).status,400,
    'M2C_PLUGGY_ID_REJECTED');
  const logout=await send('/logout',{method:'POST',cookie,form:{_csrf:csrf}});
  assert.equal(logout.status,302,'M2_LOGOUT');
  const denied=await send('/',{cookie});
  assert.equal(denied.status,302,'M2_SESSION_INVALIDATED');
  return {httpSteps:steps,auth:'session-mariadb',csrf:true,realViews:true,
    cards:true,finances:true,fixedPayment:true,purchases:true,sharing:true,contest:true,
    familyScope:'following',pluggyReadOnly:true,pluggyTransactions:true,pluggyBills:true,
    pluggyBanks:true,pluggyRuns:true,pluggyUserIsolation:true,
    bankHistorical:true,bankPause:true,bankHistoryPreserved:true,bankUserIsolation:true,
    crossUserScope:true,logout:true,users:2};
}
async function run({config,mode},{driver,output=console.log,waitForStop,fetchFn}={}) {
  assertScratchOptions(config);
  if (!VALID_MODES.has(mode)) throw Error('M2_MODE_INVALID');
  if (!driver?.createPool) throw Error('M2_DRIVER_REQUIRED');
  const pool=createScratchPool(config,{driver,interactivePreview:mode==='--serve-temp'});
  let primary, secondary, server, locked=false, sessionCreated=false, report, m2dReport, m2eReport, m2fReport;
  const created=[],templates=[],pluggyCreated=[],pluggyTemplates=[],webhookShadow={template:false,table:false};
  const m2fShadows={created:[],templates:[]};
  let error,cleanup,stage='connect',httpStep, httpArea, httpStatus,internalFailure, webErrorCount=0;
  try {
    primary=await pool.getConnection();
    stage='readonly_primary';
    await verifySchema(primary);await checkScratchEmpty(primary);
    output('M2_READONLY_PASS '+JSON.stringify({scratchOnly:true,tls:true,permanentTables:93,
      permanentRows:0,temporaryTablesPlanned:TABLES.length+PLUGGY_ADDITIONAL_TABLES.length+M2F_EXTRA.length+2}));
    if(mode==='--check')return;
    stage='readonly_secondary';
    secondary=await pool.getConnection();
    assert.notEqual(await sessionIdentifier(primary),await sessionIdentifier(secondary),'M2_SESSIONS_DISTINCT');
    await verifySchema(secondary);await checkScratchEmpty(secondary);
    stage='exclusive_lock';
    const lock=await single(primary,'SELECT GET_LOCK(?,0) AS acquired',[LOCK]);
    if(Number(lock.acquired)!==1)throw Error('M2_SCRATCH_LOCK_UNAVAILABLE');
    locked=true;
    stage='temporary_tables';
    await createTemporaryShadows(primary,{created,templates});
    await createPluggyShadows(primary,{created:pluggyCreated,templates:pluggyTemplates,baseCreated:created});
    await createWebhookShadow(primary,webhookShadow,{baseCreated:created,pluggyCreated});
    await createM2FShadows(primary,m2fShadows);
    await primary.query(SESSION_TEMP_DDL);sessionCreated=true;
    stage='synthetic_seed';
    const db=createMariaDbPersistence({pool:singleLeasePool(primary)});
    await seedSynthetic(db);
    await seedPluggy(db);
    // Exercise cross-instance lease semantics on synthetic data only; this
    // never triggers a remote API operation or a recurring scheduler.
    const coordinator=createMariaDbPluggyJobLeaseService({persistence:db,
      clock:()=> '2026-12-24T12:00:00.000Z'});
    const firstJob=await coordinator.claim(41,'item-demo-41',{triggerKind:'manual'});
    assert.equal(firstJob.claimed,true,'M2C_JOB_FIRST_CLAIM');
    const concurrentJob=await coordinator.claim(41,'item-demo-41',{triggerKind:'manual'});
    assert.equal(concurrentJob.claimed,false,'M2C_JOB_DUPLICATE_BLOCK');
    assert.equal(concurrentJob.reason,'already_running','M2C_JOB_DUPLICATE_REASON');
    assert.equal(await coordinator.abandon(42,'item-demo-41',firstJob.runId),false,
      'M2C_JOB_FOREIGN_ABORT_BLOCKED');
    assert.equal(await coordinator.abandon(41,'item-demo-41',firstJob.runId),true,
      'M2C_JOB_OWNER_CLEANUP');
    stage='snapshot_and_inbox';
    m2dReport=await runM2DFixture(db);
    stage='webhook_worker_synthetic';
    m2eReport=await runM2EFixture(db);
    stage='m2f_scheduled_and_import';
    m2fReport=await runM2FFixture(db);
    // TEMPORARY synthetic bank account: enable solely to prove safe pause.
    await db.execute(`UPDATE pluggy_bank_accounts SET enabled=1 WHERE user_id=? AND item_id=? AND account_id=?`,
      [41,'item-demo-41','account-bank-41']);
    assert.equal(await (async()=>{
      const other=createMariaDbPersistence({pool:singleLeasePool(secondary)});
      return other.queryOne('SELECT id FROM users WHERE id=?',[41]);
    })(),null,'M2_TEMP_SEED_ISOLATED');
    stage='operational_boot';
    const secret=crypto.randomBytes(48).toString('base64url');
    const testToken=crypto.randomBytes(48).toString('base64url');
    const operational=createMariaDbOperationalApp({persistence:db,sessionSecret:secret,
      singleSessionScratch:true,
      testIdentity:{enabled:true,allowedIds:[41,42],token:testToken},
      onInternalFailure:e=>{
        internalFailure=classifyError(e);
        if(mode==='--serve-temp' && webErrorCount++<5)
          output('M2_WEB_ERROR '+JSON.stringify(safeWebFailure(e)));
      }});
    await operational.sessions.assertSchema();
    server=await startLoopback(operational.app);
    const port=server.address().port;
    if(mode==='--exercise-temp') {
      stage='http_real_views';
      report=await httpJourney('http://127.0.0.1:'+port,testToken,{fetchFn,
        nextSyncAt:m2fReport.nextSyncAt,
        onStep:(step,area)=>{httpStep=step;httpArea=area;httpStatus=null;internalFailure=null;},
        onStatus:(step,area,status)=>{if(step===httpStep&&area===httpArea)httpStatus=status;}});
    } else {
      output('M2_WEB_LOOPBACK_READY '+JSON.stringify({host:'127.0.0.1',port,
        testUserIds:[41,42],temporaryLoginToken:testToken,temporaryTables:TABLES.length+PLUGGY_ADDITIONAL_TABLES.length+M2F_EXTRA.length+2,
        notice:'Sandbox identities only; Ctrl+C removes temporary data'}));
      stage='wait_for_signal';
      if(typeof waitForStop!=='function')throw Error('M2_STOP_HANDLER_REQUIRED');
      await waitForStop();
    }
  } catch(e) {
    error=e;
    error.m2Stage=stage;
    if(httpStep)error.m2Step=httpStep;
    if(httpArea)error.m2Area=httpArea;
    if(httpStatus)error.m2Status=httpStatus;
    if(internalFailure)error.m2Internal=internalFailure;
    throw error;
  } finally {
    if(server)try{await stopLoopback(server);}catch(e){cleanup ||=e;}
    if(primary && sessionCreated)try{
      await primary.query(`DROP TEMPORARY TABLE IF EXISTS ${SESSION_TEMP_TABLE}`);
    }catch(e){cleanup ||=e;}
    if(primary)try{await dropM2FShadows(primary,m2fShadows);}catch(e){cleanup ||=e;}
    if(primary)try{await dropWebhookShadow(primary,webhookShadow);}catch(e){cleanup ||=e;}
    if(primary)try{await dropPluggyShadows(primary,pluggyCreated,pluggyTemplates);}catch(e){cleanup ||=e;}
    if(primary)try{await dropTemporaryShadows(primary,created,templates);}catch(e){cleanup ||=e;}
    if(mode!=='--check' && (secondary||primary))try{
      await checkScratchEmpty(secondary||primary);
    }catch(e){cleanup ||=e;}
    if(locked && primary)try{
      const release=await single(primary,'SELECT RELEASE_LOCK(?) AS released',[LOCK]);
      if(Number(release.released)!==1)throw Error('M2_LOCK_RELEASE_FAILED');
    }catch(e){cleanup ||=e;}
    if(secondary)try{await secondary.release();}catch(e){cleanup ||=e;}
    if(primary)try{
      if((cleanup||error)&&typeof primary.destroy==='function')await primary.destroy();
      else await primary.release();
    }catch(e){cleanup ||=e;}
    try{await pool.end();}catch(e){cleanup ||=e;}
    if(cleanup){const fatal=Error('M2_CLEANUP_FAILED',{cause:cleanup});fatal.m2Stage='cleanup';throw fatal;}
    if(!error && report){
      output('M2D_OPERATIONAL_SNAPSHOT_INBOX_PASS '+JSON.stringify({...report,...m2dReport}));
      output('M2E_OPERATIONAL_WEBHOOK_WORKER_PASS '+JSON.stringify({...report,...m2dReport,...m2eReport})+
        ' TEMP_ONLY_CLEANUP_COMPLETE');
      output('M2F_OPERATIONAL_API_SCHEDULE_IMPORT_PASS '+JSON.stringify({...report,...m2fReport})+
        ' TEMP_ONLY_CLEANUP_COMPLETE');
      output('M5G_OPERATIONAL_BANK_ACCOUNTS_PASS '+JSON.stringify({...report,...m2fReport})+
        ' TEMP_ONLY_CLEANUP_COMPLETE');
    }
    else if(!error && mode==='--serve-temp')output('M2_TEMP_ONLY_CLEANUP_COMPLETE');
  }
}
function classifyError(e) {
  const info={};
  for(let origin=e,depth=0;origin&&depth<5;origin=origin.cause,depth++){
    if(!info.runtimeKind && origin instanceof TypeError)info.runtimeKind='type';
    if(!info.runtimeKind && origin instanceof RangeError)info.runtimeKind='range';
    if(/^ER_[A-Z0-9_]{2,60}$/.test(origin.code||''))info.driverCode=origin.code;
    if(Number.isSafeInteger(origin.errno)&&origin.errno>0&&origin.errno<=65535)
      info.driverErrno=origin.errno;
  }
  return info;
}
// Redacted, allowlisted diagnostics for interactive preview. Never log a
// raw exception, stack, SQL, request body, cookie or temporary login token.
function safeWebFailure(error) {
  const result={stage:'web_request',kind:'other'};
  const locations=[
    ['mariadbOperationalApp','operational_app'],
    ['mariadbOperationalSessionStore','session_store'],
    ['mariadbOperationalSessions.repository','session_repository'],
    ['mariadbOperationalAuth.repository','auth_repository'],
    ['mariadbOperationalSharing.controller','sharing_controller'],
    ['mariadbOperationalSharingOverview.repository','sharing_view_repository'],
    ['purchaseSharingAsync.service','sharing_service'],
    ['mariadbOperationalPluggy.controller','pluggy_controller'],
    ['mariadbOperationalPluggy.repository','pluggy_repository'],
    ['mariadbOperationalBankAccounts.controller','bank_controller'],
    ['mariadbOperationalBankAccounts.service','bank_service'],
    ['mariadbOperationalBankAccounts.repository','bank_repository'],
    ['adapter','persistence_adapter']
  ];
  for(let origin=error,depth=0;origin&&depth<5;origin=origin.cause,depth++) {
    if(result.kind==='other' && ['TypeError','RangeError','SyntaxError','Error','SqlError'].includes(origin.name))
      result.kind=origin.name;
    const code=String(origin.code||'');
    if(/^ER_[A-Z0-9_]{2,60}$/.test(code) ||
       ['ECONNRESET','ETIMEDOUT','EPIPE','PROTOCOL_CONNECTION_LOST'].includes(code))
      result.driverCode=code;
    const tag=String(origin.message||'');
    if(/^(?:MARIADB|ACERTTAPAY_MARIADB|M2|M5G)_[A-Z0-9_]{3,90}$/.test(tag))
      result.appCode=tag;
    if(Number.isSafeInteger(origin.errno)&&origin.errno>0&&origin.errno<=65535)
      result.driverErrno=origin.errno;
    if(!result.module) {
      const stack=String(origin.stack||'');
      const stackFrames=/([A-Za-z][A-Za-z0-9.]+)\.js:(\d+):\d+/g;
      let frame;
      while((frame=stackFrames.exec(stack))!==null){
        const found=locations.find(([file])=>file===frame[1]);
        if(found){
          const line=Number(frame[2]);
          if(Number.isSafeInteger(line)&&line>0&&line<10000){result.module=found[1];result.line=line;}
          break;
        }
      }
    }
  }
  return result;
}
function safeError(e) {
  const allowedStages=new Set(['connect','readonly_primary','readonly_secondary','exclusive_lock',
    'temporary_tables','synthetic_seed','snapshot_and_inbox','operational_boot','http_real_views','wait_for_signal','cleanup']);
  const stage=allowedStages.has(e?.m2Stage)?e.m2Stage:'unknown';
  const result={stage,code:'M2_OPERATIONAL_FAILED'};
  if(Number.isSafeInteger(e?.m2Step)&&e.m2Step>0)result.httpStep=e.m2Step;
  if(['login','cards','finance','purchases','sharing','pluggy','bank','logout','home','health'].includes(e?.m2Area))result.httpArea=e.m2Area;
  if(Number.isSafeInteger(e?.m2Status)&&e.m2Status>=200&&e.m2Status<=599)result.httpStatus=e.m2Status;
  if(['type','range'].includes(e?.m2Internal?.runtimeKind))result.runtimeKind=e.m2Internal.runtimeKind;
  if(/^ER_[A-Z0-9_]{2,60}$/.test(e?.m2Internal?.driverCode||''))
    result.driverCode=e.m2Internal.driverCode;
  if(Number.isSafeInteger(e?.m2Internal?.driverErrno))result.driverErrno=e.m2Internal.driverErrno;
  if(/^ER_[A-Z0-9_]{2,60}$/.test(e?.code||'')) result.driverCode=e.code;
  if(Number.isSafeInteger(e?.errno)&&e.errno>0&&e.errno<=65535)result.driverErrno=e.errno;
  return result;
}
async function waitForSignal() {await new Promise(resolve=>{
  const done=()=>{process.removeListener('SIGINT',done);process.removeListener('SIGTERM',done);resolve();};
  process.once('SIGINT',done);process.once('SIGTERM',done);
});}
if(require.main===module){
  run(readArgs(),{driver:require('mariadb'),waitForStop:waitForSignal}).catch(err=>{
    console.error('M2_FAIL',JSON.stringify(safeError(err)));process.exitCode=1;
  });
}
module.exports={readArgs,run,httpJourney,assertM2FScheduledPreview,SESSION_TEMP_DDL,safeError,safeWebFailure};
