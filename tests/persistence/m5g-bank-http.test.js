'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const {createMariaDbOperationalApp}=require('../../src/app/mariadbOperationalApp');
let express,sessionModule,Passport;
try { express=require('express');sessionModule=require('express-session');Passport=require('passport').Passport; }
catch { /* Full HTTP proof is mandatory on Odroid, where npm ci installed dependencies. */ }
function createEnvironment(){
  const sessionRows=new Map(), accounts=new Map([[41,[{
    item_id:'item-demo-41',account_id:'account-bank-41',institution_label:'Banco de teste',
    name:'<img src=x onerror=alert(1)>',number_last4:'2020',balance_cents:'1234',
    enabled:1,remote_present:1,last_success_at:null
  }]], [42,[]]]);
  const history=new Map([[41,[{item_id:'item-demo-41',account_id:'account-bank-41',
    transaction_id:'txn-41',transaction_date:'2026-12-22',description:'Compra ficticia bancaria',
    amount_cents:'-2199',category_name:'Alimentacao',status:'POSTED',remote_present:1,
    account_name:'Conta bancaria' }]], [42,[]]]);
  const sqlWrites=[];
  const persistence={engine:'mariadb',capabilities:{asyncTransactions:true},
    withTransaction:async fn=>fn({}),
    queryOne:async()=>null,queryAll:async()=>[],
    execute:async()=>{throw Error('M5G_UNEXPECTED_APP_SQL_WRITE');}};
  const sessions={
    read:async sid=>sessionRows.get(sid)||null,
    write:async(sid,data)=>sessionRows.set(sid,structuredClone(data)),
    touch:async()=>{},destroy:async sid=>sessionRows.delete(sid)
  };
  const bankRepository={
    accounts:async uid=>accounts.get(uid).map(row=>({...row})),
    movements:async uid=>history.get(uid).map(row=>({...row})),
    deactivate:async(uid,itemId,accountId)=>{
      if(uid!==41||itemId!=='item-demo-41'||accountId!=='account-bank-41')return {state:'not_found'};
      if(accounts.get(41)[0].enabled===0)return {state:'already_inactive'};
      accounts.get(41)[0].enabled=0;
      sqlWrites.push('PAUSE_ONLY');return {state:'deactivated'};
    }
  };
  const users=new Map([[41,{id:41,name:'Dono ficticio',email:'41@example.invalid',role:'user'}],
    [42,{id:42,name:'Outro ficticio',email:'42@example.invalid',role:'user'}]]);
  const pluggy=Object.fromEntries(['items','item','accounts','transactions','bills','bankAccounts',
    'bankTransactions','runs','dueCandidates','webhookEvents'].map(k=>[k,async()=>[]]));
  const sharing=Object.fromEntries(['syncOne','syncInstallments','decideDuplicate','contest','respondContest']
    .map(k=>[k,async()=>{}]));
  const sharingView=Object.fromEntries(['eligible','outgoing','incoming','events'].map(k=>[k,async()=>[]]));
  const app=createMariaDbOperationalApp({persistence,sessionSecret:'synthetic-session-key-'.repeat(4),
    testIdentity:{enabled:true,allowedIds:[41,42],token:'t'.repeat(64)},
    injected:{express,sessionModule,Passport,sessions,
      auth:{findActiveUser:async id=>users.get(Number(id))||null},
      cards:{getCardsPageAsync:async()=>({cards:[]})},
      finance:{monthView:async()=>({})},purchases:{inspect:async()=>null},
      overview:{recentPurchases:async()=>[],notifications:async()=>[]},
      sharing,sharingView,pluggy,bankRepository}}).app;
  return {app,sqlWrites};
}
async function start(app){return new Promise((resolve,reject)=>{
  const instance=app.listen(0,'127.0.0.1',()=>resolve(instance));instance.once('error',reject);
});}
async function stop(server){return new Promise(resolve=>server.close(resolve));}
async function send(base,path,{method='GET',cookie='',body}={}){
  const r=await fetch(base+path,{method,redirect:'manual',headers:{...(cookie?{cookie}:{}),
    ...(body?{'content-type':'application/x-www-form-urlencoded'}:{})},
    ...(body?{body:new URLSearchParams(body)}:{}),signal:AbortSignal.timeout(8000)});
  return {status:r.status,cookie:r.headers.get('set-cookie'),html:await r.text()};
}
test('M5-G: EJS HTTP and CSRF gate protect historic bank view between real Express sessions',
  {skip:!(express&&sessionModule&&Passport),timeout:12000},async()=>{
  const {app,sqlWrites}=createEnvironment();const server=await start(app);
  const base='http://127.0.0.1:'+server.address().port;
  try{
    assert.equal((await send(base,'/bank-account')).status,302);
    async function login(id){
      const resp=await send(base,'/lab/fixture-login',{method:'POST',body:{userId:String(id),token:'t'.repeat(64)}});
      assert.equal(resp.status,302);return resp.cookie.split(';')[0];
    }
    const owner=await login(41),other=await login(42);
    const page=await send(base,'/bank-account?month=2026-12',{cookie:owner});
    assert.equal(page.status,200);
    assert.match(page.html,/Compra ficticia bancaria/);
    assert.match(page.html,/R\$ 12,34/);
    assert.match(page.html,/onerror=alert\(1\)&gt;/);
    assert.doesNotMatch(page.html,/<img src=x onerror=alert\(1\)>/);
    const csrf=page.html.match(/name="_csrf" value="([0-9a-f]{64})"/)?.[1];
    assert.ok(csrf);
    const foreign=await send(base,'/bank-account?month=2026-12',{cookie:other});
    assert.equal(foreign.status,200);
    assert.doesNotMatch(foreign.html,/Compra ficticia bancaria/);
    const route='/bank-account/items/item-demo-41/accounts/account-bank-41/deactivate';
    const wrong=await send(base,route,{method:'POST',cookie:owner,body:{confirm:'PAUSAR_CONTA'}});
    assert.equal(wrong.status,403);
    const otherCsrf=foreign.html.match(/name="_csrf" value="([0-9a-f]{64})"/)?.[1];
    assert.equal((await send(base,route,{method:'POST',cookie:other,
      body:{_csrf:otherCsrf,confirm:'PAUSAR_CONTA'}})).status,404);
    assert.equal((await send(base,route,{method:'POST',cookie:owner,body:{_csrf:csrf,confirm:'PAUSAR_CONTA'}})).status,302);
    const after=await send(base,'/bank-account?month=2026-12',{cookie:owner});
    assert.match(after.html,/Compra ficticia bancaria/);
    assert.match(after.html,/Pausada/);
    assert.deepEqual(sqlWrites,['PAUSE_ONLY']);
  } finally{await stop(server);}
});
