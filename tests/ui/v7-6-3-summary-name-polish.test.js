"use strict";
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'../..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');

test('7.6.3 standardizes desktop summary typography without touching mobile cards',()=>{
  const css=read('public/app.css');
  const view=read('views/summary.ejs');
  assert.match(css,/Summary desktop typography consolidated[\s\S]*?font-size: \.82rem;[\s\S]*?font-size: \.67rem;/);
  assert.match(css,/op-summary-cards-col-card \{ width: 31%; \}/);
  assert.match(css,/op-summary-cards-col-due \{ width: 18%; \}/);
  assert.match(css,/op-summary-cards-col-total \{ width: 16%; \}/);
  assert.match(css,/op-summary-cards-col-paid \{ width: 16%; \}/);
  assert.match(css,/op-summary-cards-col-remaining \{ width: 19%; \}/);
  assert.match(css,/op-summary-people-col-name \{ width: 20%; \}/);
  assert.match(css,/op-summary-people-col-manual \{ width: 25%; \}/);
  assert.match(css,/ap-summary-distribution-table[\s\S]*?font-size: \.82rem;/);
  assert.doesNotMatch(view,/font-bold text-ap-neutral-800 dark:text-white text-base whitespace-nowrap/);
  assert.match(css,/body\.op-mobile-pro-v72 \.op-summary-cards-table/);
});

test('7.6.3 persists the Pluggy account name into the linked local card',()=>{
  const links=read('src/pluggy/links.js');
  const routes=read('src/pluggy/routes.js');
  assert.match(links,/function pluggyCardName\(account\)/);
  assert.match(links,/SET name=CASE WHEN \?<>'' THEN \? ELSE name END/);
  assert.match(links,/id<>\? AND lower\(name\)=lower\(\?\)/);
  assert.match(links,/db\.transaction\(apply\)\(\)/);
  assert.match(routes,/cartão local passou a usar o nome identificado pela Pluggy/);
});
