'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const view=read('views/bank-account.ejs');
const css=read('public/bank-account-v84.css');
const header=read('views/partials/header.ejs');
const sw=read('public/sw.js');

test('8.0.84: real bank page follows the approved header and uses three original tabs',()=>{
  assert.match(view,/Contas e movimenta/);
  assert.match(view,/ap-bank-eyebrow/);
  for(const tab of ['overview','flow','accounts']) assert.ok(view.includes("bankTabHref('"+tab+"')"),tab);
  assert.match(view,/ap-bank-heading__subrow/);
  assert.doesNotMatch(view,/ap-bank-heading__icon" aria-hidden="true"[\s\S]*?<h1>/);
});

test('8.0.84: four overview indicators derive from the original financial fields',()=>{
  for(const field of ['bank.summary.totalBalanceCents','bank.cardToEntriesPct','bank.metrics.raw_credits','bank.metrics.raw_debits','activeCount']) assert.ok(view.includes(field),field);
  assert.match(view,/bank.positionAfterCardsCents/);
  assert.match(view,/bank.cardsOpenCents/);
  assert.match(view,/bank.expectedReceivableCents/);
  assert.match(view,/ap-bank-kpi--featured/);
});

test('8.0.84: section title belongs to one surface, not a second legacy visual card',()=>{
  assert.match(view,/ap-bank-section-block/);
  for(const cls of ['ap-bank-distribution','ap-bank-position','ap-bank-flow-card','ap-bank-compact-list','ap-bank-statement','ap-bank-pending','ap-bank-recent']){
    assert.ok(view.includes('class="'+cls+'"'),cls);
    assert.doesNotMatch(view,new RegExp('class="'+cls+' op-surface-card"'));
  }
  assert.match(css,/\.ap-bank-section-block \{/);
});

test('8.0.84: account selector retains the source account IDs and GET contract',()=>{
  assert.match(view,/data-bank-account-scope/);
  assert.match(view,/name="accounts" value="<%= a.account_id %>"/);
  assert.match(view,/data-bank-scope-all/);
  assert.match(view,/data-bank-scope-apply/);
  assert.match(view,/form\.requestSubmit\(\)/);
});

test('8.0.84: bank account deactivation preserves CSRF, ownership service route and safe return',()=>{
  assert.match(view,/bank-account\/items\/<%= a.item_id %>\/accounts\/<%= a.account_id %>\/deactivate/);
  assert.match(view,/name="_csrf" value="<%= bankCSRF %>"/);
  assert.match(view,/data-confirm-prompt/);
  assert.match(view,/name="return_to" value="<%= bankTabHref\('accounts'\) %>"/);
  assert.match(read('src/controllers/bankAccounts.controller.js'),/service\.deactivateAccount\(\{userId:req\.user\.id/);
});

test('8.0.84: full cash-flow data, transaction classifications and filtering are preserved',()=>{
  for(const name of ['bank.dailyFlow','bank.categories','bank.topExpenses','bank.futurePending','bank.grouped','is_self_transfer','is_credit_card_payment','bank.filters.q','bank.filters.direction']) assert.ok(view.includes(name),name);
  assert.match(view,/name="direction" value="credit"/);
  assert.match(view,/name="direction" value="debit"/);
  assert.match(view,/name="q"/);
});

test('8.0.84: custom page styling covers theme, phone/tablet and keeps banking logos real',()=>{
  assert.match(css,/html.dark \.ap-bank-page/);
  assert.match(css,/@media \(max-width:720px\)/);
  assert.match(css,/@media \(max-width:350px\)/);
  assert.match(view,/a.logoPath/);
  assert.match(view,/t.logoPath/);
  assert.match(view,/institution_remote_updated_at/);
});

test('8.0.84: bank stylesheet is page-scoped and precached, version and lockfile match',()=>{
  assert.match(header,/\/bank-account-v84\.css\?v=8\.0\.84/);
  assert.match(sw,/\/bank-account-v84\.css\?v=8\.0\.84/);
  assert.match(sw,/v8\.0\.84-bank-account-redesign1/);
  const pkg=JSON.parse(read('package.json'));const lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.84');assert.equal(lock.version,pkg.version);assert.equal(lock.packages[''].version,pkg.version);
});
