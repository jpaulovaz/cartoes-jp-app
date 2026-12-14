'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const { encryptSecret, decryptSecret } = require('../../src/pluggy/crypto');
const { makeClient, safeError } = require('../../src/pluggy/client');
const { syncItem } = require('../../src/pluggy/collector');
const { cents, last4 } = require('../../src/pluggy/repository');
const TEST_ITEM = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const TEST_ACCOUNT = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const env = { PLUGGY_ENCRYPTION_KEY: crypto.randomBytes(32).toString('base64') };
const item = { id: TEST_ITEM, status: 'UPDATED', executionStatus: 'SUCCESS', connector: {name:'Banco de teste'}, lastUpdatedAt:'2026-12-11T10:00:00Z' };
const acct = { id: TEST_ACCOUNT, type:'CREDIT', subtype:'CREDIT_CARD', name:'Cartao Teste', number:'1702', creditData:{brand:'MASTERCARD',additionalCards:[{number:'0402'}]} };
const txns = [
  {id:'11111111-1111-4111-8111-111111111111', accountId:TEST_ACCOUNT, amount:2, description:'Agua',status:'PENDING',creditCardMetadata:{cardNumber:'0402',billForecastDate:'2027-01'}},
  {id:'22222222-2222-4222-8222-222222222222', accountId:TEST_ACCOUNT, amount:2, description:'Agua',status:'PENDING',creditCardMetadata:{cardNumber:'0402',billForecastDate:'2027-01'}},
];
function stubFetch({ breakBills=false, cursorMode='good' }={}) {
  const calls=[];
  async function fetchImpl(url, opt) {
    calls.push(url);
    const u=new URL(url);
    let data;
    if (u.pathname==='/auth') {assert.equal(opt.method,'POST');assert.ok(!opt.headers['X-API-KEY']);data={apiKey:'test-key'};}
    else { assert.equal(opt.headers['X-API-KEY'],'test-key');
      if (u.pathname==='/items/'+TEST_ITEM) data=item;
      else if(u.pathname==='/accounts') data={results:[acct],totalPages:1,page:1};
      else if(u.pathname==='/bills') {if (breakBills) return {ok:false,status:503};data={results:[{id:'33333333-3333-4333-8333-333333333333',totalAmount:2,dueDate:'2027-01-12'}],totalPages:1,page:1};}
      else if(u.pathname==='/v2/transactions' && !u.searchParams.has('after')) data={results:[txns[0]],next:cursorMode==='evil'?'https://attacker.test/?after=x':`?accountId=${TEST_ACCOUNT}&after=cursor1`};
      else if(u.pathname==='/v2/transactions') data={results:[txns[1]],next:null};
      else throw new Error('unexpected path '+url);
    }
    return {ok:true,status:200,json:async()=>data};
  }
  return {fetchImpl,calls};
}
test('secret uses authenticated encryption and is bound to user ID', () => {
  const ct=encryptSecret('secret-value', 10, env);
  assert.ok(!ct.includes('secret-value'));
  assert.equal(decryptSecret(ct,10,env),'secret-value');
  assert.throws(()=>decryptSecret(ct,11,env));
});
test('two identical purchases with distinct IDs survive cursor pagination',async()=>{
  const {fetchImpl,calls}=stubFetch();
  const client=makeClient('client','secret',{fetchImpl});
  await client.auth();
  assert.equal((await client.item(TEST_ITEM)).status,'UPDATED');
  assert.equal((await client.accounts(TEST_ITEM)).results.length,1);
  assert.equal((await client.bills(TEST_ACCOUNT)).results.length,1);
  const result=await client.transactions(TEST_ACCOUNT);
  assert.equal(result.results.length,2);
  assert.notEqual(result.results[0].id,result.results[1].id);
  assert.equal(result.pages,2);
  assert.ok(calls.every(x=>x.startsWith('https://api.pluggy.ai/')));
});
test('cursor cannot redirect to arbitrary URL', async()=>{
  const client=makeClient('client','secret',stubFetch({cursorMode:'evil'}));
  await client.auth();
  await assert.rejects(client.transactions(TEST_ACCOUNT),e=>safeError(e)==='INVALID_TXN_CURSOR');
});
test('partial remote failure leaves previous complete staging untouched',async()=>{
  let committed=0, failed=0;
  const repo={
    getItem:()=>({item_id:TEST_ITEM}),beginRun:()=>7,failRun:()=>failed++,commitSnapshot:()=>committed++,
    privateCredentials:()=>({clientId:'abc',clientSecret:'xyz'})
  };
  await assert.rejects(syncItem(repo,1,TEST_ITEM,stubFetch({breakBills:true})),e=>safeError(e)==='HTTP_503');
  assert.equal(committed,0); assert.equal(failed,1);
});
test('complete sync reaches staging but never creates financial purchases',async()=>{
  let entries=[];let failed=0;
  const repo={
    getItem:()=>({item_id:TEST_ITEM}),beginRun:()=>2,failRun:()=>failed++,
    privateCredentials:()=>({clientId:'abc',clientSecret:'xyz'}),
    commitSnapshot:(_user,_item,_run,_remote,values)=>{entries=values;return {accounts:1,bills:1,transactions:2};}
  };
  const stats=await syncItem(repo,1,TEST_ITEM,stubFetch());
  assert.equal(stats.transactions,2);assert.equal(entries[0].transactions.length,2);assert.equal(failed,0);
});
test('signed currency values remain signed and account endings truncated',()=>{
  assert.equal(cents(173.00),17300);assert.equal(cents(-1730),-173000);
  assert.equal(last4('**** 1234'),'1234');assert.equal(last4(null),'');
});
