'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'../..');
const code=fs.readFileSync(path.join(root,'public/pluggy-institution-edit.js'),'utf8');

function element(){
  const classes=new Set(['hidden']);
  const handlers={};
  return {
    dataset:{},value:'',textContent:'',disabled:false,checked:false,action:'',
    classList:{add(...c){c.forEach(x=>classes.add(x));},remove(...c){c.forEach(x=>classes.delete(x));},contains(x){return classes.has(x);},toggle(x,force){if(force===undefined?classes.has(x):!force){classes.delete(x);return false;}classes.add(x);return true;}},
    addEventListener(type,cb){(handlers[type]??=[]).push(cb);},
    async dispatch(type){await Promise.all((handlers[type]||[]).map(cb=>cb({preventDefault(){},target:this})));},
    querySelector(){return null;},querySelectorAll(){return [];},setAttribute(){},reportValidity(){return true;}
  };
}
function deferred(){let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve};}
function response(payload,status=200){return {ok:status>=200&&status<300,status,async json(){return payload;}};}
const OLD={id:'old-operation',status:'failed',createdAt:new Date().toISOString(),finishedAt:new Date().toISOString(),errorCode:'SQLITE_BUSY_SNAPSHOT',backupCreated:true};
const NEW={id:'new-operation',status:'queued',createdAt:new Date().toISOString(),backupCreated:false};
const PREVIEW={ok:true,token:'a'.repeat(64),review:{accountsMapped:2,transactionsMapped:2989,billsMapped:12,quarantined:94},counts:{pluggy_financial_links:140}};
function environment(handler){
  const opener=element(),modal=element(),replaceForm=element(),confirmForm=element();
  const previewResult=element(),operationBox=element(),history=element();
  const input=element(),previewButton=element(),token=element(),check=element(),phrase=element(),confirmButton=element();
  const title=element(),message=element(),refresh=element(),reload=element(),historyText=element();
  const files={
    '[data-item-id-preview-form]':replaceForm,
    '[data-item-id-preview-result]':previewResult,
    '[data-item-id-confirm-form]':confirmForm,
    '[data-item-id-operation]':operationBox,
    '[data-item-id-operation-history]':history
  };
  modal.querySelector=s=>files[s]||null;
  replaceForm.querySelector=s=>({'[name="new_item_id"]':input,'[data-item-id-preview-button]':previewButton,'[name="_csrf"]':Object.assign(element(),{value:'csrf'})}[s]||null);
  confirmForm.querySelector=s=>({'[data-item-id-token]':token,'[data-item-id-confirm-check]':check,'[data-item-id-confirm-phrase]':phrase,'[data-item-id-confirm-button]':confirmButton}[s]||null);
  operationBox.querySelector=s=>({'[data-item-id-operation-title]':title,'[data-item-id-operation-message]':message,'[data-item-id-operation-refresh]':refresh,'[data-item-id-operation-reload]':reload}[s]||null);
  history.querySelector=s=>s==='[data-item-id-operation-history-text]'?historyText:null;
  operationBox.dataset.itemIdOperationUrl='/pluggy/items/old/item-id/operation';
  replaceForm.action='/preview';confirmForm.action='/commit';
  input.value='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  confirmButton.disabled=true;
  const calls=[];const pendingTimers=new Map();let nextTimerId=1;
  class FormDataMock {
    constructor(form){this.pairs=form===replaceForm?[['_csrf','csrf'],['new_item_id',input.value]]:[['_csrf','csrf'],['token',token.value],['confirm_phrase',phrase.value],...(check.checked?[['confirm_change','yes']]:[])];}
    *[Symbol.iterator](){yield* this.pairs;}
  }
  const document={querySelector:s=>s==='[data-institution-name-modal]'?modal:s==='[data-institution-name-open]'?opener:null,
    addEventListener(){},querySelectorAll(){return [];},body:{classList:element().classList}};
  const sandbox={document,window:{matchMedia:()=>({matches:false}),location:{reload(){}}},
    fetch:async (url,opts)=>{calls.push({url,opts});return handler(url,opts);},
    URLSearchParams,FormData:FormDataMock,Intl,Date,
    setTimeout:(fn,ms)=>{const id=nextTimerId++;pendingTimers.set(id,{fn,ms});return id;},
    clearTimeout:id=>pendingTimers.delete(id),console};
  vm.runInNewContext(code,sandbox,{filename:'pluggy-institution-edit.js'});
  return {calls,opener,replaceForm,confirmForm,previewResult,operationBox,history,historyText,input,previewButton,
    token,check,phrase,confirmButton,title,message,refresh,reload,pendingTimers};
}
async function tick(){await new Promise(resolve=>setImmediate(resolve));}
async function confirmReady(ui){
  await ui.replaceForm.dispatch('submit');
  ui.check.checked=true;await ui.check.dispatch('change');
  ui.phrase.value='SUBSTITUIR';await ui.phrase.dispatch('input');
  assert.equal(ui.confirmButton.disabled,false,'um token novo, checkbox e frase devem liberar a confirmacao');
}

test('falha anterior aparece apenas no historico e nao bloqueia nova validacao',async()=>{
  const ui=environment(url=>url.endsWith('/latest')?response({ok:true,operation:OLD}):response(PREVIEW));
  await tick();
  assert.equal(ui.history.classList.contains('hidden'),false);
  assert.equal(ui.operationBox.classList.contains('hidden'),true);
  assert.match(ui.historyText.textContent,/SQLITE_BUSY_SNAPSHOT/);
  await confirmReady(ui);
  assert.equal(ui.operationBox.classList.contains('hidden'),true);
  await ui.refresh.dispatch('click');
  assert.equal(ui.confirmButton.disabled,false,'consulta da tentativa antiga nao pode limpar token novo');
  assert.equal(ui.token.value,PREVIEW.token);
  assert.equal(ui.history.classList.contains('hidden'),false);
});

test('GET antigo concluido apos preview novo nao deve sobrescrever formulario',async()=>{
  const wait=deferred();
  const ui=environment(url=>url.endsWith('/latest')?wait.promise:response(PREVIEW));
  await confirmReady(ui);
  wait.resolve(response({ok:true,operation:OLD}));
  await tick();
  assert.equal(ui.token.value,PREVIEW.token);
  assert.equal(ui.confirmButton.disabled,false);
  assert.equal(ui.operationBox.classList.contains('hidden'),true);
});

test('preview atrasado apos edicao do Item ID e descartado',async()=>{
  const wait=deferred();
  const ui=environment(url=>url.endsWith('/latest')?response({ok:true,operation:OLD}):wait.promise);
  await tick();
  const request=ui.replaceForm.dispatch('submit');
  ui.input.value='cccccccc-cccc-4ccc-8ccc-cccccccccccc';
  await ui.input.dispatch('input');
  wait.resolve(response(PREVIEW));await request;
  assert.equal(ui.token.value,'');
  assert.equal(ui.confirmButton.disabled,true);
  assert.equal(ui.previewResult.classList.contains('hidden'),true);
});

test('falha na operacao atual e seguida por nova validacao independente',async()=>{
  let current=OLD;
  const ui=environment(url=>url.endsWith('/latest')?response({ok:true,operation:current}):url==='/preview'?response(PREVIEW):response({ok:true,operation:NEW},202));
  await tick();await confirmReady(ui);
  await ui.confirmForm.dispatch('submit');
  assert.equal(ui.operationBox.dataset.status,'queued');
  current={...NEW,status:'failed',finishedAt:new Date().toISOString(),errorCode:'PREVIEW_STALE'};
  await ui.refresh.dispatch('click');
  assert.equal(ui.operationBox.dataset.status,'failed');
  assert.equal(ui.confirmButton.disabled,true);
  assert.equal(ui.previewButton.disabled,false);
  await confirmReady(ui);
  assert.equal(ui.operationBox.classList.contains('hidden'),true);
  assert.equal(ui.history.classList.contains('hidden'),false,'falha atual foi arquivada no historico da nova validacao');
  await ui.refresh.dispatch('click');
  assert.equal(ui.confirmButton.disabled,false);
  assert.equal(ui.token.value,PREVIEW.token);
});

test('resposta perdida nao repete POST e ignora falha historica enquanto procura nova operacao',async()=>{
  let op=OLD;
  const ui=environment(url=>url.endsWith('/latest')?response({ok:true,operation:op}):url==='/preview'?response(PREVIEW):Promise.reject(Error('connection reset')));
  await tick();await confirmReady(ui);
  await ui.confirmForm.dispatch('submit');
  assert.equal(ui.calls.filter(x=>x.url==='/commit').length,1);
  assert.equal(ui.previewButton.disabled,true,'nao permitir novo commit enquanto o resultado e desconhecido');
  assert.match(ui.title.textContent,/Verificando/);
  op=NEW;
  await ui.refresh.dispatch('click');
  assert.equal(ui.operationBox.dataset.status,'queued');
  assert.equal(ui.calls.filter(x=>x.url==='/commit').length,1);
});

test('validacao vencida nao libera confirmacao',async()=>{
  const ui=environment(url=>url.endsWith('/latest')?response({ok:true,operation:OLD}):response(PREVIEW));
  await tick();await confirmReady(ui);
  const expire=Array.from(ui.pendingTimers.values()).find(x=>x.ms>100000);
  assert.ok(expire);
  // The timeout runs after expiry in a real browser; confirm disabling without waiting five minutes.
  const now=Date.now;
  try{Date.now=()=>now()+6*60*1000;expire.fn();}
  finally{Date.now=now;}
  assert.equal(ui.confirmButton.disabled,true);
  assert.equal(ui.token.value,'');
  assert.match(ui.previewResult.textContent,/expirou/i);
});

test('UI/asset versions and old-operation history are scoped to modal',()=>{
  const view=fs.readFileSync(path.join(root,'views/partials/pluggy/institution-edit-modal.ejs'),'utf8');
  const nav=fs.readFileSync(path.join(root,'views/partials/pluggy/page-nav.ejs'),'utf8');
  const sw=fs.readFileSync(path.join(root,'public/sw.js'),'utf8');
  assert.match(view,/data-item-id-operation-history/);
  assert.match(view,/data-item-id-operation-history-text/);
  const pkg=require('../../package.json');
  const version=pkg.pwaAssetVersion || pkg.version;
  assert.ok(nav.includes('pluggy-institution-edit.js?v='+version));
  assert.ok(sw.includes('acerttapay-static-v'+version+'-pluggy'));
  assert.ok(sw.includes('pluggy-institution-edit.js?v='+version));
  assert.doesNotMatch(code,/fetch\([^\n]*\/commit[^\n]*\)/);
});

test('operacao concluida em visita anterior fica no historico e nao impede futura troca',async()=>{
  const completed={...OLD,id:'already-completed',status:'completed'};
  const ui=environment(url=>url.endsWith('/latest')?response({ok:true,operation:completed}):response(PREVIEW));
  await tick();
  assert.equal(ui.history.classList.contains('hidden'),false);
  assert.match(ui.historyText.textContent,/Concluída/);
  assert.equal(ui.previewButton.disabled,false);
  await confirmReady(ui);
  assert.equal(ui.confirmButton.disabled,false);
});

test('operacao ativa de outra aba bloqueia nova validacao',async()=>{
  const ui=environment(url=>url.endsWith('/latest')?response({ok:true,operation:NEW}):response(PREVIEW));
  await tick();
  assert.equal(ui.operationBox.dataset.status,'queued');
  assert.equal(ui.previewButton.disabled,true);
  await ui.replaceForm.dispatch('submit');
  assert.equal(ui.calls.filter(x=>x.url==='/preview').length,0);
});

test('substituicao concluida no mesmo fluxo informa sucesso sem segundo POST',async()=>{
  let op=OLD;
  const ui=environment(url=>url.endsWith('/latest')?response({ok:true,operation:op}):url==='/preview'?response(PREVIEW):response({ok:true,operation:NEW},202));
  await tick();await confirmReady(ui);
  await ui.confirmForm.dispatch('submit');
  op={...NEW,status:'completed',finishedAt:new Date().toISOString()};
  await ui.refresh.dispatch('click');
  assert.equal(ui.operationBox.dataset.status,'completed');
  assert.equal(ui.reload.classList.contains('hidden'),false);
  assert.equal(ui.previewButton.disabled,true);
  assert.equal(ui.calls.filter(x=>x.url==='/commit').length,1);
});

test('confirmacao sem resposta e sem operacao nova exige recarga antes de nova tentativa',async()=>{
  const ui=environment(url=>url.endsWith('/latest')?response({ok:true,operation:OLD}):url==='/preview'?response(PREVIEW):Promise.reject(Error('upstream reset')));
  await tick();await confirmReady(ui);
  await ui.confirmForm.dispatch('submit');
  assert.equal(ui.previewButton.disabled,true);
  const originalNow=Date.now;
  try{
    Date.now=()=>originalNow()+15000;
    await ui.refresh.dispatch('click');
  }finally{Date.now=originalNow;}
  assert.match(ui.title.textContent,/Nenhuma nova operação registrada/);
  assert.equal(ui.reload.classList.contains('hidden'),false);
  assert.equal(ui.previewButton.disabled,true);
  assert.equal(ui.input.disabled,true);
  await ui.refresh.dispatch('click');
  assert.equal(ui.previewButton.disabled,true,'um polling posterior nao pode desbloquear a operacao desconhecida');
  await ui.replaceForm.dispatch('submit');
  assert.equal(ui.calls.filter(x=>x.url==='/preview').length,1);
  assert.equal(ui.calls.filter(x=>x.url==='/commit').length,1);
});
