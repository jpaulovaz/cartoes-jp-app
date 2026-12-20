'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=(file)=>fs.readFileSync(path.join(root,file),'utf8');

test('contact cards stay compact and omit explanatory-only content',()=>{
  const partial=read('views/partials/people/network-list-section.ejs');
  const people=read('views/people.ejs');
  assert.equal(partial.includes('Situa\u00e7\u00e3o atual'),false);
  assert.equal(partial.includes('Convite indispon\u00edvel'),false);
  assert.match(partial,/ap-people-social__contacts/);
  assert.match(read('public/people-social.css'),/grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(partial,/op-people-card-menu/);
  assert.match(people,/ap-people-social/);
  assert.doesNotMatch(partial,/Contato salvo apenas na sua lista|Amizade ativa no aplicativo/);
});

test('Pluggy movement filters use the shared rich-select language',()=>{
  const panel=read('views/partials/pluggy/movements-panel.ejs');
  assert.match(panel,/data-pluggy-filter-picker/);
  assert.match(panel,/op-rich-select-toggle/);
  assert.doesNotMatch(panel,/<select name="(?:imported|status|account|run)"/);
  assert.equal(panel.includes('t.import_reason'),true);
});

test('Pluggy movement repository exposes non-import reasons',()=>{
  const repo=read('src/pluggy/repository.js');
  assert.equal(repo.includes('import_reason: importReason(row)'),true);
  assert.match(repo,/duplicate_status === 'open'/);
  assert.match(repo,/review_decision === 'ignore'/);
  assert.equal(repo.includes('characterize('),true);
});
