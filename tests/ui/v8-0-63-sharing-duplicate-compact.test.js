'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('8.0.63: grade de dois cards somente no Desktop com sanfonas individuais', () => {
  const css = read('public/sharing-duplicate-review.css');
  const view = read('views/sharing-duplicate.ejs');
  assert.match(css, /@media \(min-width: 1180px\)/);
  assert.match(css, /grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 750px\)/);
  assert.match(view, /pendingReviews\.forEach/);
  assert.match(view, /data-duplicate-toggle/);
  assert.match(view, /data-duplicate-detail/);
  assert.doesNotMatch(view, /ap-duplicate-quick-actions/);
});

test('8.0.63: candidatas sem radio marcado antes de acao Substituir manual', () => {
  const view = read('views/sharing-duplicate.ejs');
  const css = read('public/sharing-duplicate-review.css');
  assert.match(view, /canChoose = canReplace && replaceable\.length > 1/);
  assert.doesNotMatch(view, /name="candidate_txn_id"[^>]*\bchecked\b/);
  assert.match(css, /\.ap-duplicate-item\.is-replacing.*radio/);
  assert.match(css, /display: none/);
  assert.match(view, /data-open-replacement/);
  assert.match(view, /data-duplicate-replacement hidden/);
});

test('8.0.63: confirmar requer escolha explicita quando houver mais de uma candidata manual', () => {
  const view = read('views/sharing-duplicate.ejs');
  const js = read('public/sharing-duplicate-review.js');
  assert.match(view, /replaceable\.length === 1/);
  assert.match(view, /replaceable\.length > 1 \? 'disabled' : ''/);
  assert.match(view, /data-cancel-replacement/);
  assert.match(view, /data-confirm-replacement/);
  assert.match(js, /candidate_txn_id/);
  assert.match(js, /window\.confirm/);
  assert.match(js, /event\.preventDefault\(\)/);
  assert.match(js, /replacementOff\(item\)/);
});

test('8.0.63: fluxo financeiro ainda e feito por POST CSRF protegido e validado pelo service', () => {
  const view = read('views/sharing-duplicate.ejs');
  const ctrl = read('src/controllers/purchaseSharing.controller.js');
  const service = read('src/sharing/service.js');
  const routes = read('src/routes/purchaseSharing.routes.js');
  assert.match(view, /action="\/sharing\/duplicates\/<%= projectionId %>"/);
  assert.match(view, /name="_csrf" value="<%= purchaseSharingCSRF %>"/);
  for (const v of ['keep_existing','show_both','replace_manual']) assert.match(view,new RegExp(`value="${v}"`));
  assert.match(ctrl, /service\.resolveDuplicate\(req\.user\.id/);
  assert.match(routes, /csrf, controller\.resolveDuplicate/);
  assert.match(service, /c\.safeReplace/);
  assert.match(service, /candidate\.import_id/);
});
