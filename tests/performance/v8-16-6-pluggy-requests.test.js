'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {recordTouchedPurchases,recordNoPurchaseMutation,getRequestReconciliation}=require('../../src/sharing/requestReconciliation');

test('8.16.6: decisões de ausência de mutação só vêm do backend e não do body',()=>{
  const req={body:{sharing_sync:'skip'},params:{reconciliation:'handled'}};
  assert.deepEqual(getRequestReconciliation(req),{mode:'global'});
  recordNoPurchaseMutation(req);
  assert.deepEqual(getRequestReconciliation(req),{mode:'handled'});
  assert.equal(recordTouchedPurchases(req,[5273,5273]),true);
  assert.deepEqual(getRequestReconciliation(req),{mode:'targeted',txnIds:[5273]});
});

test('8.16.6: POST Verificar agora marca no-op após enfileiramento ou L5 concluído',()=>{
  const code=fs.readFileSync(path.join(__dirname,'../../src/pluggy/routes.js'),'utf8');
  const start=code.indexOf("router.post('/items/:itemId/check'");
  const end=code.indexOf("router.post('/items/:itemId/sync/toggle'",start);
  assert.ok(start>0&&end>start);
  const route=code.slice(start,end);
  assert.match(route,/jobQueue\.enqueue\([\s\S]*?recordNoPurchaseMutation\(req\)/);
  assert.match(route,/await l5\.syncAndReconcile\([\s\S]*?recordNoPurchaseMutation\(req\)/);
  assert.doesNotMatch(route,/recordTouchedPurchases\(req,\s*req\.(body|params)/);
});

test('8.16.6: fluxo de aplicação manual e decisão automática informa IDs reais de compra',()=>{
  const code=fs.readFileSync(path.join(__dirname,'../../src/pluggy/routes.js'),'utf8');
  assert.match(code,/finance\.applyAutomatic\([\s\S]{0,125}recordTouchedPurchases\(req,applied\.touchedTxnIds\)/);
  assert.match(code,/finance\.apply\([\s\S]{0,125}recordTouchedPurchases\(req,result\.touchedTxnIds\)/);
  const server=fs.readFileSync(path.join(__dirname,'../../server.runtime.js'),'utf8');
  assert.ok(server.includes("if(reconciliation.mode === 'handled')return;"));
  assert.ok(server.includes("source: reconciliation.mode === 'targeted' ? 'http.targeted' : 'http.fallback'"));
});
