'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'../..');
const source=fs.readFileSync(path.join(root,'src/pluggy/routes.js'),'utf8');
const view=fs.readFileSync(path.join(root,'views/pluggy-import.ejs'),'utf8');

function invokeImportRoute(mode){
  const begin=source.indexOf("  router.get('/items/:itemId/importacao',");
  const end=source.indexOf("  router.post('/items/:itemId/importacao/politica'",begin);
  assert.ok(begin>=0 && end>begin,'import GET handler was found');
  let handler,received;
  const calls={preview:0,summary:0,excluded:0,issues:0};
  const policy=mode?{mode,scope:'current',activated_at:'2026-12-01T00:00:00Z'}:null;
  const ctx={
    process,
    router:{get(_url,fn){handler=fn;}},
    itemFor(){return ['item-demo',{item_id:'item-demo',last_success_at:'2026-12-20T00:00:00Z'}];},
    policies:{getPolicy(){return policy;}},
    previewer:{preview(){calls.preview++;return {count:{total:3}};}},
    finance:{summary(){calls.summary++;return {eligible:1};},excluded(){calls.excluded++;return [{transaction_id:'removed-1'}];}},
    l5:{openIssues(){calls.issues++;return [{issue_type:'test'}];},audits(){return [];}},
    duplicates:{listOpen(){return [{id:3}];}},
    renderTabPage(_req,_res,_view,locals,tab){received={locals,tab};return received;}
  };
  vm.runInNewContext(source.slice(begin,end),ctx,{filename:'isolated-pluggy-import-route.js'});
  assert.equal(typeof handler,'function');
  handler({user:{id:7},query:{},params:{itemId:'item-demo'}},{});
  return {calls,received};
}

test('8.0.44: automatic policy omits preview and summary computation before rendering',()=>{
  const {calls,received}=invokeImportRoute('auto');
  assert.equal(calls.preview,0);
  assert.equal(calls.summary,0);
  assert.equal(received.locals.preview,null);
  assert.equal(received.locals.financeSummary,null);
  assert.equal(received.tab,'import');
  assert.equal(calls.excluded,1,'excluded transaction restoration remains available');
  assert.equal(calls.issues,1,'reconciliation issues remain available');
  assert.equal(received.locals.duplicateCases.length,1);
});

test('8.0.44: manual and review policies still compute both and keep originals',()=>{
  for(const mode of ['manual','review']){
    const {calls,received}=invokeImportRoute(mode);
    assert.equal(calls.preview,1,mode);
    assert.equal(calls.summary,1,mode);
    assert.equal(received.locals.preview.count.total,3,mode);
    assert.equal(received.locals.financeSummary.eligible,1,mode);
  }
  const {calls}=invokeImportRoute(null);
  assert.equal(calls.preview,0);
  assert.equal(calls.summary,0);
});

// Small EJS test renderer for verification without installing a database or
// the app's production dependencies. It compiles the actual template and
// shared duplicate-alert partial rather than emulating the application UI.
function escapeHtml(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function compileEjs(src){
  const regex=/<%([=#-]?)([\s\S]*?)%>/g;
  let last=0,body='let __out="";';
  for(const match of src.matchAll(regex)){
    body+='__out+='+JSON.stringify(src.slice(last,match.index))+';';
    if(match[1]==='=')body+='__out+=escapeHtml(('+match[2]+'));';
    else if(match[1]==='-')body+='__out+=('+match[2]+');';
    else if(match[1]!=='#')body+=match[2]+';';
    last=match.index+match[0].length;
  }
  body+='__out+='+JSON.stringify(src.slice(last))+';return __out;';
  return new Function('locals','include','escapeHtml','with(locals){'+body+'}');
}
const compiled=new Map();
function render(name,locals){
  if(!compiled.has(name)) compiled.set(name,compileEjs(fs.readFileSync(path.join(root,'views',name+'.ejs'),'utf8')));
  const include=(rel,extra={})=>render(rel,{...locals,...extra});
  return compiled.get(name)(locals,include,escapeHtml);
}
const samplePreview={
  count:{total:3,ready:1,selected:0,review:2,blocked:0,outside:0,pending:0,payments:0,refunds:0,fees:0,possibleDuplicates:0,possibleOffsets:0,changed:0,netCents:100,netCount:1},
  accounts:[],rows:[],matching:0,page:1,pages:1,filters:{state:'all',month:'',q:''}
};
function importLocals(mode){
  return {
    tabOnly:true,item:{item_id:'item-demo'},policy:{mode,scope:'current',activated_at:'2026-12-01T00:00:00Z'},
    preview:samplePreview,financeSummary:{eligible:1,already:0,closed:0,digest:'fake'},
    financeDeleted:[{account_id:'a',transaction_id:'b',deleted_at:'2026-12-10T00:00:00Z'}],
    reconciliationIssues:[{issue_type:'test-alert',transaction_id:'b',updated_at:'2026-12-20T00:00:00Z'}],
    duplicateCases:[{id:3,context:'owner',details:{matches:[]}}],
    openDuplicateReview:false,pluggyCSRF:'test-csrf'
  };
}
test('8.0.44: automatic response contains no summary or review cards in HTML',()=>{
  const html=render('pluggy-import',importLocals('auto'));
  assert.doesNotMatch(html,/Resumo encontrado/);
  assert.doesNotMatch(html,/Revisar transa\u00e7\u00f5es/);
  assert.doesNotMatch(html,/Importar selecionadas/);
  assert.doesNotMatch(html,/\/importacao\/aplicar/);
  assert.match(html,/Como trazer as transa\u00e7\u00f5es/);
  assert.match(html,/Autom\u00e1tico ativo/);
  assert.match(html,/Restaurar individualmente/);
  assert.match(html,/Pend\u00eancias para conferir/);
  assert.match(html,/transa\u00e7\u00e3o precisa de revis\u00e3o/);
});
test('8.0.44: manual and review still render summary and transaction review',()=>{
  for(const mode of ['manual','review']){
    const html=render('pluggy-import',importLocals(mode));
    assert.match(html,/Resumo encontrado/,mode);
    assert.match(html,/Revisar transa\u00e7\u00f5es/,mode);
    assert.match(html,/Importar selecionadas/,mode);
    assert.match(html,/\/importacao\/aplicar/,mode);
  }
});

test('8.0.44: lockfile, PWA cache and release declaration match',()=>{
  const pkg=require(path.join(root,'package.json'));
  const lock=require(path.join(root,'package-lock.json'));
  assert.equal(pkg.version,'8.0.50');
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
  assert.match(fs.readFileSync(path.join(root,'public/sw.js'),'utf8'),/v8\.0\.50-settings-prototype-complete1/);
  assert.match(fs.readFileSync(path.join(root,'docs/releases/8.0.44.md'),'utf8'),/8\.0\.43/);
});

test('8.0.44: empty-state and stale-preview branches do not leak manual review to automatic mode',()=>{
  const autoEmpty=render('pluggy-import',{...importLocals('auto'),preview:null,financeSummary:null});
  const autoStale=render('pluggy-import',importLocals('auto'));
  for(const html of [autoEmpty,autoStale]){
    assert.doesNotMatch(html,/Resumo encontrado|Revisar transa\u00e7\u00f5es|Importar selecionadas/);
    assert.match(html,/Restaurar individualmente/);
  }
  for(const mode of ['manual','review']){
    const html=render('pluggy-import',{...importLocals(mode),preview:null,financeSummary:null});
    assert.match(html,/Resumo encontrado/,'status waiting for initial collection');
    assert.doesNotMatch(html,/Revisar transa\u00e7\u00f5es/);
  }
});
