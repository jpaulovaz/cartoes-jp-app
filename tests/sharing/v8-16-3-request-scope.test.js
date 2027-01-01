'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { recordTouchedPurchases, recordSharingAlreadySynced, getRequestReconciliation } = require('../../src/sharing/requestReconciliation');

test('8.16.3: sem marca de mutacao mantem fallback global seguro', () => {
  const req = { user: { id: 1 }, body: { txn_ids: [123] }, params: { id: 123 } };
  assert.deepEqual(getRequestReconciliation(req), { mode: 'global' });
});

test('8.16.3: IDs de compras sao aceitos somente do backend, validados e desduplicados', () => {
  const req = {};
  assert.equal(recordTouchedPurchases(req, [1, { id: 2 }, 2, null, '9', -1, Infinity, 0, 'invalid']), true);
  assert.deepEqual(getRequestReconciliation(req), { mode: 'targeted', txnIds: [1, 2, 9] });
  assert.equal(recordTouchedPurchases(req, [{ id: 7 }, { id: 1 }]), true);
  assert.deepEqual(getRequestReconciliation(req), { mode: 'targeted', txnIds: [1, 2, 9, 7] });
});

test('8.16.3: validacao sem IDs nao e interpretada como mutacao nula', () => {
  const req = {};
  assert.equal(recordTouchedPurchases(req, []), false);
  assert.deepEqual(getRequestReconciliation(req), { mode: 'global' });
  recordSharingAlreadySynced(req);
  assert.deepEqual(getRequestReconciliation(req), { mode: 'handled' });
  recordTouchedPurchases(req, [77]);
  assert.deepEqual(getRequestReconciliation(req), { mode: 'targeted', txnIds: [77] });
});

test('8.16.3: marcadores sao escritos apenas pelo backend depois da operacao', () => {
  const src = fs.readFileSync(path.join(__dirname, '../../server.runtime.js'), 'utf8');
  const routes = [
    ['/txn/manual', 'recordTouchedPurchases(req, allCreatedTxnIds)'],
    ['/txn/:id/alloc', 'recordSharingAlreadySynced(req)'],
    ['/txn/:id/edit', 'recordTouchedPurchases(req, refreshedRows)'],
    ['/txn/:id/category', 'recordTouchedPurchases(req, targetRows)'],
    ['/txn/:id', 'recordSharingAlreadySynced(req)'],
    ['/txn/:id/delete', 'recordTouchedPurchases(req, targetRows)'],
    ['/month/:year/:month/bulk/alloc', 'recordSharingAlreadySynced(req)'],
    ['/month/:year/:month/bulk/category', 'recordTouchedPurchases(req, targetRows)'],
    ['/month/:year/:month/bulk/delete', 'recordTouchedPurchases(req, targetRows)'],
    ['/month/:year/:month/bulk/move', 'recordTouchedPurchases(req, refreshedRows)']
  ];
  for (const [route, marker] of routes) {
    const prefix = `app.post("${route}",`;
    const start = src.indexOf(prefix);
    assert.notEqual(start, -1, route);
    const next = src.indexOf('\napp.post(', start + prefix.length);
    const code = src.slice(start, next < 0 ? undefined : next);
    assert.ok(code.includes(marker), `${route}: ${marker}`);
  }
  assert.ok(src.includes('getRequestReconciliation(req)'));
  assert.ok(src.includes('reconciliation.mode === \'targeted\''));
});
