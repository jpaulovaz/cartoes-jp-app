'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const base=path.join(__dirname,'../..');
const code=fs.readFileSync(path.join(base,'public/pluggy-reconnection-import-v8145.js'),'utf8');
const ACCOUNT='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const TX='11111111-1111-4111-8111-111111111111';
const ready={account_id:ACCOUNT,transaction_id:TX,kind:'credit',date:'2026-12-29',
 amount_cents:1234,description:'COMPRA AUTORIZADA',card_name:'Cartão local',state:'ready'};
function element(){
 const events={},classes=new Set(['hidden']);
 const e={children:[],dataset:{},checked:false,indeterminate:false,disabled:false,
   classList:{add:v=>classes.add(v),remove:v=>classes.delete(v),contains:v=>classes.has(v)},
   appendChild(child){this.children.push(child);return child;},
   replaceChildren(...children){this.children=children;},
   setAttribute(){},
   addEventListener(type,fn){events[type]=fn;},
   async fire(type){if(events[type])await events[type]({target:this});}
 };
 let txt='';Object.defineProperty(e,'textContent',{get(){return txt;},set(v){txt=String(v);e.children=[];}});
 return e;
}
const tick=()=>new Promise(r=>setImmediate(r));
function environment(){
 const selectors=['data-import-list','data-import-summary','data-import-count','data-import-selected',
  'data-import-select-all','data-import-start','data-import-refresh','data-import-job','data-import-report','data-import-csrf'];
 const map=Object.fromEntries(selectors.map(x=>['['+x+']',element()]));
 map['[data-import-csrf]'].value='test-csrf';
 const root=element();root.dataset.importUrl='/pluggy/items/old/item-id/import-approved';root.querySelector=s=>map[s]||null;
 let post=0,confirms=0;
 let latest={status:'completed',id:'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',report:{created:1,already:0,blocked:0,results:[{status:'created',description:'COMPRA AUTORIZADA'}]}};
 let dataRows=[ready,{...ready,transaction_id:'22222222-2222-4222-8222-222222222222',state:'already'}];
 const requests=[];
 const fetch=async (url,opts={})=>{
  const request={url,opts};requests.push(request);
  let body;
  if(String(url).endsWith('/start')){post++;body={ok:true,job:{id:latest.id,status:'queued'}};}
  else if(String(url).includes('/jobs/'))body={ok:true,job:latest};
  else body={ok:true,summary:{approved_credit:2,ready:1,already:1,blocked:0,approved_bank:1},
    credit:dataRows,digest:'secure-demo-token',capped:false,job:null};
  return {ok:true,json:async()=>body};
 };
 const sandbox={document:{querySelector:s=>s==='[data-reconnect-import]'?root:null,
  createElement:()=>element()},Intl,fetch,console,
  setTimeout:()=>0,clearTimeout:()=>{},confirm:()=>{confirms++;return true;}};
 vm.runInNewContext(code,sandbox);
 return {root,map,requests,fetch,get post(){return post;},get confirms(){return confirms;}};
}
test('UI shows approved purchases but never selects already imported',async()=>{
 const ui=environment();await tick();await tick();
 assert.equal(ui.root.classList.contains('hidden'),false);
 assert.equal(ui.map['[data-import-list]'].children.length,2);
 assert.equal(ui.map['[data-import-start]'].disabled,true);
 await ui.map['[data-import-select-all]'].fire('change');
 assert.equal(ui.map['[data-import-start]'].disabled,true,'checkbox remains disabled if user did not check it');
 ui.map['[data-import-select-all]'].checked=true;
 await ui.map['[data-import-select-all]'].fire('change');
 assert.equal(ui.map['[data-import-start]'].disabled,false);
 assert.match(ui.map['[data-import-selected]'].textContent,/1 selecionada/);
});
test('UI sends one confirmed POST only for eligible purchase, with CSRF and digest',async()=>{
 const ui=environment();await tick();await tick();
 ui.map['[data-import-select-all]'].checked=true;
 await ui.map['[data-import-select-all]'].fire('change');
 await ui.map['[data-import-start]'].fire('click');
 assert.equal(ui.post,1);
 assert.equal(ui.confirms,1);
 const request=ui.requests.find(r=>r.url.endsWith('/start'));
 const obj=JSON.parse(request.opts.body);
 assert.equal(obj.entries.length,1);
 assert.equal(obj.entries[0].transaction_id,TX);
 assert.equal(obj._csrf,'test-csrf');
 assert.equal(obj.digest,'secure-demo-token');
 await ui.map['[data-import-start]'].fire('click');
 assert.equal(ui.post,1,'no duplicate click while job is running');
});
test('JS and PWA versions are updated together, bank remains outside credit import',()=>{
 const header=fs.readFileSync(path.join(base,'views/partials/pluggy/institution-header.ejs'),'utf8');
 const nav=fs.readFileSync(path.join(base,'views/partials/pluggy/page-nav.ejs'),'utf8');
 const sw=fs.readFileSync(path.join(base,'public/sw.js'),'utf8');
 assert.match(header,/Importar selecionadas agora/);
 assert.match(header,/Movimentações bancárias são tratadas separadamente/);
 assert.match(nav,/pluggy-reconnection-import-v8145\.js\?v=8\.14\.5/);
 assert.match(sw,/pluggy-reconnection-import-v8145\.js\?v=8\.14\.5/);
});
