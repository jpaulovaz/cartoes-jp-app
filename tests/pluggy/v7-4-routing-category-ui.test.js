'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
test('7.4 Pluggy route and scheduled sync both inject the same category resolver',()=>{
  const routes=read('src/pluggy/routes.js');
  const runtime=read('server.runtime.js');
  assert.match(routes,/createL5Service\(db,\{[^\n]*resolvePurchaseCategoryId[^\n]*\}/);
  assert.match(runtime,/createPluggyRouter\(\{[^\n]*resolvePurchaseCategoryId: resolvePluggyPurchaseCategoryId/);
  assert.match(runtime,/createL5Service\(db, \{[^\n]*resolvePurchaseCategoryId: resolvePluggyPurchaseCategoryId/);
  assert.match(routes,/localCardSharingService\.decide\(/);
  assert.match(routes,/localCardSharingService\.decideBulk\(/);
});
test('7.4 duplicate UI has three owner choices; mobile summary only uses distribution share links',()=>{
  const duplicate=read('views/partials/pluggy-duplicate-review.ejs');
  const summary=read('views/summary.ejs');
  const footer=read('views/partials/footer.ejs');
  const css=read('public/rebrand.css');
  assert.match(duplicate,/value="overwrite_existing"/);
  assert.match(duplicate,/Importar e sobrescrever/);
  assert.doesNotMatch(summary,/id="summary-share-actions"/);
  assert.doesNotMatch(summary,/Enviar resumo por pessoa/);
  assert.doesNotMatch(css,/\.ap-share-hub--has-distribution/);
  assert.match(summary,/id="summary-distribution"/);
  assert.match(summary,/href="\/whatsapp\//);
  assert.match(summary,/href="\/share\//);
  assert.match(footer,/#summary-distribution/);
});
test('7.4 local sharing UI exposes invitation, acceptance, historical review, independent decisions',()=>{
  const center=read('views/pluggy-shares.ejs');
  for(const key of ['/cartoes-locais/convites','/cartoes-locais/','/pendencias/decidir-lote','value="overwrite_existing"','value="keep_existing"','value="show_both"','recipient_card_mode'])
    assert.ok(center.includes(key),`missing ${key}`);
});
