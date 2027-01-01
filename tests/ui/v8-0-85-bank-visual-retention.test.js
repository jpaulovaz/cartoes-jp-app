
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=x=>fs.readFileSync(path.join(root,x),'utf8');
const bank=read('views/bank-account.ejs');
const css=read('public/rebrand.css');

test('8.0.85 retains original bank icons, navigation, layout classes and finance data',()=>{
 for(const tab of ['overview','flow','accounts']) assert.ok(bank.includes(`bankTabHref('${tab}')`));
 assert.match(bank,/ap-bank-heading__icon/);
 for(const cls of ['ap-bank-kpis','ap-bank-flow-kpis','ap-bank-account-summary','ap-bank-balance-grid','ap-bank-overview-grid','ap-bank-two-columns','ap-bank-account-list','ap-bank-account-row','ap-bank-distribution','ap-bank-position']) assert.ok(bank.includes(`class="${cls}`),cls);
 for(const key of ['bank.summary.totalBalanceCents','bank.metrics.raw_credits','bank.metrics.raw_debits','bank.positionAfterCommitmentsCents','bank.fixedVariablePendingCents','bank.cardToEntriesPct','bank.accountDistribution','bank.grouped','bank.futurePending','pluggyUpdateLabel','a.logoPath','t.logoPath']) assert.ok(bank.includes(key),key);
});

test('8.0.85 places panel headings inside the existing card, retaining a single surface',()=>{
 for(const cls of ['ap-bank-distribution','ap-bank-position','ap-bank-flow-card','ap-bank-compact-list','ap-bank-recent','ap-bank-pending','ap-bank-statement']){
  const re=new RegExp('<article class="'+cls+' op-surface-card">\\s*<div class="ap-bank-section-title');
  assert.match(bank,re,cls);
 }
 assert.equal((bank.match(/<div class="ap-bank-section-title/g)||[]).length,12);
 assert.equal((bank.match(/<article class="ap-bank-[\w-]+ op-surface-card">/g)||[]).length,12);
 assert.match(bank,/ap-bank-account-list/);
});

test('8.0.85 uses explicit gaps on all original bank grids without hiding sections',()=>{
 assert.match(css,/--ap-bank-gap: 16px/);
 assert.match(css,/--ap-bank-gap:14px/);
 assert.match(css,/ap-bank-account-list \{ display:grid; gap:var\(--ap-bank-gap\)/);
 for(const cls of ['ap-bank-kpis','ap-bank-balance-grid','ap-bank-overview-grid','ap-bank-flow-kpis','ap-bank-two-columns','ap-bank-account-summary']){
  assert.match(css,new RegExp('\\.'+cls+'.*gap:var\\(--ap-bank-gap\\)'),cls);
 }
});

test('8.0.85 preserves financial/account actions and session scope',()=>{
 for(const fragment of ['name="accounts" value="<%= a.account_id %>"','name="direction" value="credit"','name="direction" value="debit"','data-bank-scope-apply','_csrf','data-confirm-prompt','requestSubmit()',"bankTabHref('accounts')"]) assert.ok(bank.includes(fragment),fragment);
 assert.match(bank,/\/bank-account\/items\/<%= a.item_id %>\/accounts\/<%= a.account_id %>\/deactivate/);
});
