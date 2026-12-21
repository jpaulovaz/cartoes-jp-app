'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const views={home:'views/pluggy.ejs',item:'views/pluggy-item.ejs',account:'views/pluggy-account.ejs',imports:'views/pluggy-import.ejs',transactions:'views/pluggy-movements.ejs',sharing:'views/pluggy-shares.ejs',diagnostics:'views/pluggy-diagnostics.ejs'};
const source=Object.fromEntries(Object.entries(views).map(([k,v])=>[k,read(v)]));
const style=read('public/design-system.css');
const nav=read('views/partials/pluggy/page-nav.ejs');
const routes=read('src/pluggy/routes.js');
const compiled=src=>{
  const t=/<%([=#-]?)([\s\S]*?)%>/g;
  let pos=0,out='let __out="";\n';
  for(const m of src.matchAll(t)){
    out+='__out+='+JSON.stringify(src.slice(pos,m.index))+';\n';
    if(m[1]==='=')out+='__out+=escapeHtml(('+m[2]+'));\n';
    else if(m[1]==='-')out+='__out+=('+m[2]+');\n';
    else if(m[1]!=='#')out+=m[2]+'\n';
    pos=m.index+m[0].length;
  }
  out+='__out+='+JSON.stringify(src.slice(pos))+';\nreturn __out;';
  return new Function('locals','include','escapeHtml','with(locals){\n'+out+'\n}');
};
test('8.0.40: all seven Open Finance routes share their modern root and compile as EJS',()=>{
  for(const [name,html] of Object.entries(source)){
    assert.match(html,/class="[^"]*\bap-of\b/,name);
    assert.doesNotThrow(()=>compiled(html),name);
    assert.match(html,/partials\/footer/,name);
  }
});
test('8.0.40: institution dashboard keeps real Pluggy logos, filters, and actions',()=>{
  for(const token of ['data-ap-of-search','data-ap-of-filter','ap-of-health','ap-of-management','data-pluggy-add-modal','name="_csrf"','data-ap-of-no-results' ]){
    assert.ok(source.home.includes(token),token);
  }
  assert.match(source.home,/institution_effective_logo_url/);
  assert.match(source.home,/\/pluggy\/compartilhamentos/);
});
test('8.0.40 + 8.0.41: institution functionality stays in its correct tab, with shared editor',()=>{
  for(const token of ['ap-of-tab-content','data-ap-of-tab-panel="overview"','data-ap-of-tab-panel="links"','data-ap-of-tab-panel="history"','ap-of-item-sync','ap-of-item-links','ap-of-item-history','data-ap-of-bank','/check','/sync/toggle','/remove','id="cartoes-e-vinculos"','id="historico"','ap-of-history-table'])assert.ok(source.item.includes(token),token);
  for(const token of ['data-institution-name-open'])assert.ok(read('views/partials/pluggy/institution-header.ejs').includes(token),token);
  for(const token of ['data-directory-search'])assert.ok(read('views/partials/pluggy/institution-edit-modal.ejs').includes(token),token);
  assert.doesNotMatch(source.item,/ap-of-item-import/);
  for(const token of ['?tab=links','/importacao','/transacoes','?tab=history'])assert.ok(nav.includes(token),token);
});
test('8.0.40: card/account management has transparent enlarged logos and retains all pickers',()=>{
  const v=source.account;
  for(const token of ['ap-of-account-head-logos','ap-of-account-institution-image','ap-of-account-brand-image','ap-of-account-intro-grid','op-rich-select-toggle','data-pluggy-card-picker','data-pluggy-person-picker','data-pluggy-classification-picker','enlargedLogos: true','/manual-ending','/create-person','name="_csrf"'])assert.ok(v.includes(token),token);
  assert.match(style,/\.ap-of\.ap-of-account \.ap-of-account-institution-image \{ width:70px; height:70px; \}/);
  assert.match(style,/\.ap-of\.ap-of-account \.ap-of-account-brand-image \{ width:76px; height:52px; \}/);
  assert.match(style,/\.ap-of\.ap-of-account \.ap-of-account-institution-image,\.ap-of\.ap-of-account \.ap-of-account-brand-image \{[^}]*background:transparent/);
  assert.match(read('views/partials/credit-card-front.ejs'),/op-credit-card-front--enlarged-logos/);
});
test('8.0.40: import policy is functional, rather than a static prototype',()=>{
  const v=source.imports;
  for(const t of ['ap-of-import-policy','ap-of-import-summary','data-import-policy-picker','data-import-policy-menu','/politica','name="_csrf"'])assert.ok(v.includes(t),t);
  assert.match(v,/method="post"/);
});
test('8.0.40: transactions retain real filters and review controls',()=>{
  const v=source.transactions;
  for(const t of ['ap-of-workspace','partials/pluggy/movements-panel','partials/pluggy/page-nav'])assert.ok(v.includes(t),t);
  assert.match(read('views/partials/pluggy/movements-panel.ejs'),/name="/);
});
test('8.0.40: sharing is fully redesigned with real rule data and safety context',()=>{
  const v=source.sharing;
  for(const t of ['ap-of-share-center','ap-of-share-list','ap-of-share-row','data-reconcile-open','data-reconcile-modal','data-reconcile-preview-button','data-reconcile-confirm','data-reconcile-retry','data-reconcile-progress','data-reconcile-done','/reconcile/preview','/reconcile/execute','purchaseSharingCSRF'])assert.ok(v.includes(t),t);
  assert.match(v,/\(rules \|\| \[\]\)\.forEach/);
  assert.match(v,/Nenhum final compartilhado/);
  assert.doesNotMatch(v,/ap-of-share-safeguards|Proteções mantidas/);
});
test('8.0.40: historic runs become visible but diagnostics remain technical',()=>{
  assert.match(source.item,/ap-of-history-table/);
  assert.match(source.item,/runs\.slice\(0,15\)/);
  assert.match(source.item,/ap-of-history-technical/);
  assert.match(source.diagnostics,/Diagnóstico técnico/);
  assert.match(source.diagnostics,/ap-of-diagnostics/);
});
test('8.0.40: duplicate-review keeps original controls',()=>{
  const v=read('views/partials/pluggy-duplicate-review.ejs');
  for(const t of ['ap-of-duplicate-alert','ap-of-duplicate-dialog','ap-of-duplicate-list'])assert.ok(v.includes(t),t);
});
test('8.0.40: styles are scoped, theme-aware and responsive',()=>{
  for(const t of ['.ap-of.ap-of-item','.ap-of.ap-of-account','.ap-of.ap-of-import','.ap-of.ap-of-transactions','.ap-of.ap-of-shares','.ap-of-share-row','.ap-of .ap-of-history-table','html.dark .ap-of','@media (max-width: 390px)'])assert.ok(style.includes(t),t);
});
test('8.0.40: only existing backend Pluggy routes are used',()=>{
  for(const token of ["router.get('/items/:itemId'","router.get('/items/:itemId/importacao'","router.get('/items/:itemId/transacoes'","router.get('/compartilhamentos'"])assert.ok(routes.includes(token),token);
});
test('8.0.40: version, cache and release notes match',()=>{
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.50');
  assert.equal(lock.version,'8.0.50');
  assert.equal(lock.packages[''].version,'8.0.50');
  assert.match(read('public/sw.js'),/v8\.0\.50-settings-prototype-complete1/);
  assert.match(read('docs/releases/8.0.40.md'),/8\.0\.39/);
});
