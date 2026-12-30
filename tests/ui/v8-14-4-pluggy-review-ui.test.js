'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'../..');
const code=fs.readFileSync(path.join(root,'public/pluggy-institution-edit.js'),'utf8');
const ACCOUNT='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TX=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const makeRow=(n,group)=>({remote_account_id:ACCOUNT,remote_transaction_id:TX(n),
  description:group==='existing'?'COMPRA MANUAL':group==='ambiguous'?'PARCELA':'LANÇAMENTO NOVO',
  transaction_date:'2026-12-30',amount_cents:11977,kind:'credit',card_name:'Cartão local',group,
  can_confirm_new:group==='clear',candidates:group==='existing'?[{id:44,origin:'manual',
    date:'2026-12-30',description:'COMPRA MANUAL',card_name:'Cartão local',competence:'01/2027'}]:[]});
function el(tag='div'){
  const handlers={},classes=new Set(['hidden']);
  const item={tagName:tag.toUpperCase(),dataset:{},children:[],_text:'',checked:false,disabled:false,value:'',hidden:false,open:false,
    classList:{add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k),
      toggle(k,val){if(val===false||val===undefined&&classes.has(k))classes.delete(k);else classes.add(k);}},
    appendChild(node){this.children.push(node);return node;},setAttribute(){},
    addEventListener(type,fn){(handlers[type]??=[]).push(fn);},
    async dispatch(type){for(const fn of handlers[type]||[])await fn({preventDefault(){},target:this});},
    querySelector(){return null;},querySelectorAll(){return []}};
  Object.defineProperty(item,'textContent',{get(){return this._text;},set(v){this._text=String(v);this.children=[];}});
  return item;
}
const response=(data,status=200)=>({ok:status>=200&&status<300,async json(){return data;}});
function environment({postFailure=false}={}){
  const modal=el(),opener=el('button'),shortcut=el('button'),review=el('details'),list=el(),load=el('button'),filter=el('select'),summary=el(),count=el(),
    selectPage=el('input'),clear=el('button'),selection=el(),selectedCount=el(),actions=el(),bulk=el(),feedback=el();
  const buttons=[['ignored','selected'],['independent','selected'],['ignored','existing'],['independent','clear'],['ignored','all']].map(([decision,scope])=>{
    const b=el('button');b.dataset={itemIdReviewAction:decision,scope};return b;
  });
  const sources={'[data-item-id-review-list]':list,'[data-item-id-review-load]':load,'[data-item-id-review-filter]':filter,
    '[data-item-id-review-summary]':summary,'[data-item-id-review-count]':count,'[data-item-id-review-select-page]':selectPage,
    '[data-item-id-review-clear]':clear,'[data-item-id-review-selection]':selection,
    '[data-item-id-review-selected-count]':selectedCount,'[data-item-id-review-actions]':actions,
    '[data-item-id-review-bulk]':bulk,'[data-item-id-review-feedback]':feedback};
  modal.querySelector=s=>s==='[data-item-id-review]'?review:null;
  modal.querySelectorAll=()=>[];
  review.querySelector=s=>sources[s]||null;
  review.querySelectorAll=s=>s==='[data-item-id-review-action]'?buttons:[];
  actions.querySelectorAll=s=>s==='[data-item-id-review-action]'?buttons.filter(b=>b.dataset.scope==='selected'):[];
  bulk.querySelectorAll=s=>s==='[data-item-id-review-action]'?buttons.filter(b=>b.dataset.scope!=='selected'):[];
  review.dataset.reviewUrl='/review';filter.value='all';
  const doc={querySelector:s=>s==='[data-institution-name-modal]'?modal:
    s==='[data-institution-name-open]'?opener:s==='[data-item-id-review-open]'?shortcut:null,
    querySelectorAll:()=>[],createElement:tag=>el(tag),createTextNode:value=>Object.assign(el('text'),{textContent:String(value)}),
    addEventListener(){},body:{classList:el().classList}};
  let rows=[makeRow(1,'existing'),makeRow(2,'clear'),makeRow(3,'ambiguous')],postCalls=0;
  const posted=[];let confirmations=0;
  const sandbox={document:doc,window:{matchMedia:()=>({matches:true}),confirm:()=>{confirmations++;return true;}},
    Intl,Date,console,URLSearchParams,fetch:async(url,opts={})=>{
      if(url==='/review/bulk'){
        postCalls++;const request=JSON.parse(opts.body);posted.push(request);
        if(postFailure)return response({ok:false,error:'REVIEW_STALE'},409);
        const chosen=request.scope==='existing'?rows.filter(x=>x.group==='existing'):
          request.scope==='clear'?rows.filter(x=>x.group==='clear'):
          request.scope==='all'?rows:rows.filter(x=>request.entries.some(e=>e.transaction_id===x.remote_transaction_id));
        rows=rows.filter(x=>!chosen.includes(x));
        return response({ok:true,processed:chosen.length,pending:rows.length});
      }
      const filterQuery=new URL('https://example.test'+String(url)).searchParams.get('group');
      const grouped=rows.filter(x=>!filterQuery||filterQuery==='all'||x.group===filterQuery);
      return response({ok:true,total:rows.length,matching:grouped.length,offset:0,limit:20,
        summary:{total:rows.length,existing:rows.filter(x=>x.group==='existing').length,
          clear:rows.filter(x=>x.group==='clear').length,ambiguous:rows.filter(x=>x.group==='ambiguous').length,capped:false},
        digest:('a'.repeat(63)+String(rows.length)),rows:grouped});
    },setTimeout:()=>1,clearTimeout(){}};
  vm.runInNewContext(code,sandbox);
  const run=async()=>{await shortcut.dispatch('click');await new Promise(r=>setImmediate(r));};
  return {run,list,review,summary,filter,selectPage,actions,bulk,feedback,buttons,
    get postCalls(){return postCalls;},get posted(){return posted;},get confirmations(){return confirmations;},get rows(){return rows;}};
}
const wait=()=>new Promise(resolve=>setImmediate(resolve));
test('shortcut opens full review and identifies existing/manual candidates',async()=>{
  const ui=environment();await ui.run();
  assert.equal(ui.review.open,true);
  assert.equal(ui.list.children.filter(x=>x.tagName==='ARTICLE').length,3);
  assert.ok(ui.summary.children.some(x=>/possíveis compras existentes/.test(x.textContent)));
  assert.equal(ui.buttons.find(b=>b.dataset.itemIdReviewAction==='independent'&&b.dataset.scope==='clear').disabled,false);
});
test('one confirmation for all safe purchases, never imports manual or ambiguous ones',async()=>{
  const ui=environment();await ui.run();
  const btn=ui.buttons.find(b=>b.dataset.itemIdReviewAction==='independent'&&b.dataset.scope==='clear');
  await btn.dispatch('click');await wait();
  assert.equal(ui.postCalls,1);assert.equal(ui.confirmations,1);
  assert.equal(ui.posted[0].scope,'clear');assert.equal(ui.posted[0].decision,'independent');
  assert.equal(ui.rows.length,2);assert.deepEqual(ui.rows.map(x=>x.group),['existing','ambiguous']);
  assert.match(ui.feedback.textContent,/Nenhuma compra local foi alterada/);
});
test('select all page cannot confirm existing or ambiguous as new, but can ignore as a batch',async()=>{
  const ui=environment();await ui.run();ui.selectPage.checked=true;await ui.selectPage.dispatch('change');
  const independent=ui.buttons.find(b=>b.dataset.scope==='selected'&&b.dataset.itemIdReviewAction==='independent');
  assert.equal(independent.disabled,true);
  const ignore=ui.buttons.find(b=>b.dataset.scope==='selected'&&b.dataset.itemIdReviewAction==='ignored');
  await ignore.dispatch('click');await wait();
  assert.equal(ui.postCalls,1);assert.equal(ui.posted[0].entries.length,3);
  assert.equal(ui.rows.length,0);
});
test('server rejects stale batch without browser retrying or clearing the pending list',async()=>{
  const ui=environment({postFailure:true});await ui.run();
  await ui.buttons.find(b=>b.dataset.scope==='clear').dispatch('click');await wait();
  assert.equal(ui.postCalls,1);assert.equal(ui.rows.length,3);
  assert.match(ui.feedback.textContent,/REVIEW_STALE/);
});
test('review uses visible selection and distinct manual-duplicate presentation; asset names updated',()=>{
  const view=fs.readFileSync(path.join(root,'views/partials/pluggy/institution-edit-modal.ejs'),'utf8');
  const header=fs.readFileSync(path.join(root,'views/partials/pluggy/institution-header.ejs'),'utf8');
  const nav=fs.readFileSync(path.join(root,'views/partials/pluggy/page-nav.ejs'),'utf8');
  const version=require('../../package.json').version;
  assert.match(view,/Selecionar página/);assert.match(view,/Manter todas as compras existentes/);
  assert.match(view,/Confirmar todas sem candidato local/);
  assert.match(header,/data-item-id-review-open/);
  assert.ok(nav.includes('pluggy-institution-edit.js?v='+version));
  assert.doesNotMatch(code,/Digite REVISADO/);
});
