'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const ROOT=path.resolve(__dirname,'../..');
const read=name=>fs.readFileSync(path.join(ROOT,name),'utf8');

function policyHandler(item){
  const file=read('src/pluggy/routes.js');
  const begin=file.indexOf("  router.post('/items/:itemId/importacao/politica'");
  const end=file.indexOf('  const saveTransactionDecision=',begin);
  assert.ok(begin>=0 && end>begin);
  let handler, saved=0, activated=0, flash=null, redirect=null;
  const router={post:(path,csrf,cb)=>{assert.equal(path,'/items/:itemId/importacao/politica'); handler=cb;}};
  const mock={router,csrfCheck:()=>{},itemFor:()=>[item.item_id,item],
    policies:{savePolicy:()=>{saved++;return {mode:'auto'};}},
    l5:{activateConfiguredPolicy:()=>{activated++;return {importResult:{},imported:0};}},
    setFlash:(_req,kind,message)=>{flash={kind,message};},
    friendly:error=>error.code||error.message};
  vm.runInNewContext(file.slice(begin,end),mock);
  const req={user:{id:1},body:{mode:'auto',scope:'next'}};
  handler(req,{redirect:(url)=>{redirect=url;}});
  return {saved,activated,flash,redirect};
}
const replaced={item_id:'old-id',remote_item_id:'new-id',auto_sync_enabled:0,replacement_review_required:0};

test('8.15.1: policy save is rejected before DB mutation when reconnected sync is paused',()=>{
  const result=policyHandler(replaced);
  assert.equal(result.saved,0);
  assert.equal(result.activated,0);
  assert.equal(result.flash.kind,'error');
  assert.equal(result.flash.message,'ITEM_REPLACEMENT_PAUSED');
  assert.equal(result.redirect,'/pluggy/items/old-id/importacao');
});
test('8.15.1: pending replacement review also blocks writes before saving',()=>{
  const result=policyHandler({...replaced,auto_sync_enabled:1,replacement_review_required:1});
  assert.equal(result.saved,0);
  assert.equal(result.activated,0);
  assert.equal(result.flash.message,'ITEM_REPLACEMENT_REVIEW_REQUIRED');
});
test('8.15.1: already reactivated replaced connection can save normally',()=>{
  const result=policyHandler({...replaced,auto_sync_enabled:1});
  assert.equal(result.saved,1);
  assert.equal(result.activated,1);
  assert.equal(result.flash.kind,'success');
});
test('8.15.1: existing POST can safely return to import screen, not arbitrary URLs',()=>{
  const routes=read('src/pluggy/routes.js');
  const start=routes.indexOf("  router.post('/items/:itemId/sync/toggle'");
  const end=routes.indexOf('  // Item ID replacement lives',start);
  let handler;
  const router={post:(_path,_csrf,cb)=>{handler=cb;}};
  const ctx={router,csrfCheck:()=>{},itemFor:()=>[replaced.item_id,{...replaced,remote_status:'UPDATED'}],
    itemOperations:{active:()=>false}, l5:{setItemAutoSync:()=>{}},setFlash:()=>{},friendly:e=>e.message};
  vm.runInNewContext(routes.slice(start,end),ctx);
  const submit=(return_to)=>{
    let location='';
    handler({user:{id:1},body:{enabled:'1',return_to}},{redirect:v=>{location=v;}});
    return location;
  };
  assert.equal(submit('importacao'),'/pluggy/items/old-id/importacao');
  assert.equal(submit('https://example.invalid'),'/pluggy/items/old-id');
  assert.equal(submit('//example.invalid'),'/pluggy/items/old-id');
});

test('8.15.1: icon-only submit receives spinner only and keeps its accessible label',()=>{
  const file=read('public/app.js');
  const start=file.indexOf('  function startButton(');
  const end=file.indexOf('  function showProgress(',start);
  assert.ok(start>=0 && end>start);
  const context=vm.createContext({});
  vm.runInContext(`
    const activeButtons=new Map();
    class HTMLButtonElement {
      constructor(iconOnly){
        this.iconOnly=iconOnly; this.disabled=false;
        this.innerHTML='<svg>pause</svg>';this.attrs=new Map([['aria-label','Pausar consultas automáticas'],['title','Pausar consultas automáticas']]);
        const classes=new Set();this.classList={add:v=>classes.add(v),remove:v=>classes.delete(v),contains:v=>classes.has(v)};
        this.children=[];
      }
      getAttribute(k){return k==='data-submit-icon-only'&&this.iconOnly?'':(this.attrs.has(k)?this.attrs.get(k):null);}
      setAttribute(k,v){this.attrs.set(k,String(v));}
      removeAttribute(k){this.attrs.delete(k);}
      hasAttribute(k){return k==='data-submit-icon-only'&&this.iconOnly;}
      replaceChildren(...children){this.children=children;this.innerHTML='';}
    }
    class HTMLInputElement {}
    const document={createElement(tag){return {tag,className:'',attrs:new Map(),setAttribute(k,v){this.attrs.set(k,v);}};}};
    ${file.slice(start,end)}
    function run(iconOnly){
      const button=new HTMLButtonElement(iconOnly);
      const first=startButton(button,'Pausando consultas…');
      const blockedAgain=startButton(button,'Pausando consultas…');
      const state={first,blockedAgain,children:button.children.length,spinner:button.children[0]?.className,
        label:button.getAttribute('aria-label'),disabled:button.disabled,loading:button.classList.contains('op-button-loading')};
      stopButton(button);
      state.restored={html:button.innerHTML,label:button.getAttribute('aria-label'),disabled:button.disabled,loading:button.classList.contains('op-button-loading')};
      return state;
    }`, context);
  const icon=vm.runInContext('run(true)',context);
  assert.equal(icon.first,true);assert.equal(icon.blockedAgain,false);
  assert.equal(icon.children,1);assert.equal(icon.spinner,'op-submit-spinner');
  assert.equal(icon.label,'Pausando consultas…');assert.equal(icon.disabled,true);
  assert.equal(icon.restored.html,'<svg>pause</svg>');
  assert.equal(icon.restored.label,'Pausar consultas automáticas');
  assert.equal(icon.restored.disabled,false);
  const ordinary=vm.runInContext('run(false)',context);
  assert.equal(ordinary.children,2,'other form buttons retain their spinner and text');
});

test('8.15.1: review link shows busy feedback, blocks repeated click and resets on pageshow',()=>{
  const template=read('views/pluggy-import.ejs');
  const start=template.indexOf('    const reviewLink=document.querySelector(');
  const end=template.indexOf('    const form=document.querySelector(',start);
  assert.ok(start>=0 && end>start);
  const clickHandlers=[],pageshowHandlers=[];
  const link={dataset:{},attrs:new Map(),innerHTML:'Ver lançamentos para conferir',children:[],
    addEventListener:(_,fn)=>clickHandlers.push(fn),
    setAttribute(k,v){this.attrs.set(k,v);},removeAttribute(k){this.attrs.delete(k);},
    replaceChildren(...children){this.children=children;this.innerHTML='';}};
  const context={document:{querySelector:()=>link,createElement:tag=>({tag,className:'',textContent:'',setAttribute(){}})},
    window:{addEventListener:(_,fn)=>pageshowHandlers.push(fn)}};
  vm.runInNewContext(template.slice(start,end),context);
  assert.equal(clickHandlers.length,1);
  const evt={button:0,defaultPrevented:false,metaKey:false,ctrlKey:false,shiftKey:false,altKey:false,
    preventDefault(){this.prevented=true;}};
  clickHandlers[0](evt);
  assert.equal(link.dataset.busy,'1');
  assert.equal(link.attrs.get('aria-busy'),'true');
  assert.equal(link.children.length,2);
  assert.equal(link.children[1].textContent,'Consultando…');
  assert.equal(evt.prevented,undefined);
  clickHandlers[0](evt);
  assert.equal(evt.prevented,true);
  assert.equal(pageshowHandlers.length,1);
  pageshowHandlers[0]();
  assert.equal(link.innerHTML,'Ver lançamentos para conferir');
  assert.equal(link.attrs.has('aria-busy'),false);
});

test('8.15.1: import screen gives explicit empty result and a visible resume action',()=>{
  const view=read('views/pluggy-import.ejs');
  const item=read('views/pluggy-item.ejs');
  const css=read('public/design-system.css');
  assert.match(view,/data-import-paused-state/);
  assert.match(view,/Reativar consultas/);
  assert.match(view,/name="return_to" value="importacao"/);
  assert.match(view,/Nenhum lançamento para conferir/);
  assert.match(view,/Number\(preview\.matching\|\|0\)===0/);
  assert.match(view,/state=review#ap-import-review-result/);
  assert.match(view,/policy\.mode==='manual' \|\| Number\(item\.auto_sync_enabled\)===1/);
  assert.match(item,/data-submit-icon-only/);
  assert.match(css,/\.ap-of-sync-toggle\.op-button-loading/);
  assert.match(css,/width:40px; min-width:40px; max-width:40px/);
});

test('8.15.1: versioning, PWA cache and native preview remain consistent',()=>{
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  const sw=read('public/sw.js');
  const header=read('views/partials/header.ejs');
  assert.match(pkg.version,/^8\.\d+\.\d+$/);
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
  assert.deepEqual(pkg.dependencies,lock.packages[''].dependencies);
  const pwa=pkg.pwaAssetVersion || pkg.version;
  assert.ok(sw.includes('acerttapay-static-v'+pwa+'-pluggy-ux'));
  for(const asset of ['design-system.css','app.js']){
    assert.ok(header.includes('/'+asset+'?v='+pwa));
    assert.ok(sw.includes('/'+asset+'?v='+pwa));
  }
  const routes=read('src/pluggy/routes.js');
  assert.match(routes,/previewer\.preview\(req\.user\.id,itemId,policy,req\.query\)/);
  assert.match(routes,/needsManualReview/);
});
