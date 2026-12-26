'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const rootDir = path.resolve(__dirname,'../..');
const code = fs.readFileSync(path.join(rootDir,'public/pwa-sheet-gestures-v850.js'),'utf8');
const css = fs.readFileSync(path.join(rootDir,'public/pwa-sheet-gestures-v850.css'),'utf8');

function scene({type='notifications',dirty=false}={}) {
  let time=0, observer;
  const timers=[];
  const setTimer=(fn,ms=0)=> {const handle={at:time+ms,fn,cancelled:false};timers.push(handle);return handle;};
  const cancelTimer=t => {if(t)t.cancelled=true;};
  const advance=ms => {const target=time+ms;for(;;){const next=timers.filter(x=>!x.cancelled&&x.at<=target).sort((a,b)=>a.at-b.at)[0];if(!next)break;next.cancelled=true;time=next.at;next.fn();}time=target;};
  class Classes { constructor(){this.names=new Set();}add(...xs){xs.forEach(x=>this.names.add(x));}remove(...xs){xs.forEach(x=>this.names.delete(x));}contains(x){return this.names.has(x);}toggle(x,v){if(v)this.add(x);else this.remove(x);} }
  class Style {constructor(){this.props={};}setProperty(k,v){this.props[k]=v;}removeProperty(k){delete this.props[k];}}
  class Node {
    constructor(role){this.role=role;this.dataset={};this.attrs={};this.hidden=false;this.isConnected=true;this.classList=new Classes();this.style=new Style();this.children=[];this.listeners={};this.height=520;this.disabled=false;this.firstChild=null;this.name='description';this.value='inicial';}
    matches(s){if(this.role==='root')return s.includes(type==='notifications'?'[data-notification-center]':'[data-ap-gesture-root]');if(this.role==='input')return s.includes('input');return false;}
    closest(){return null;}
    querySelector(s){if(this.role==='root'){if(s.includes(type==='notifications'?'.ap-alert-center':'[data-ap-gesture-panel]'))return panel;if(s.includes(type==='notifications'?'[data-notification-center-close]':'[data-ap-gesture-close]'))return closer;}return null;}
    querySelectorAll(s){if(this.role==='root'&&dirty&&s.includes('input:not([type="hidden"])'))return [field];if(this.role==='body')return [root];return [];}
    getAttribute(k){return this.attrs[k]??null;}setAttribute(k,v){this.attrs[k]=v;}removeAttribute(k){delete this.attrs[k];}
    getClientRects(){return [{height:this.height}];}getBoundingClientRect(){return {height:this.height};}
    insertBefore(n){this.children.unshift(n);this.firstChild=n;}addEventListener(k,fn){(this.listeners[k]??=[]).push(fn);}dispatch(k,e){for(const fn of this.listeners[k]||[])fn(e);}
    contains(n){return this===n||this.children.includes(n);}setPointerCapture(){}focus(){}
  }
  const root=new Node('root'),panel=new Node('panel'),closer=new Node('close'),field=new Node('input');
  const body=new Node('body'),html=new Node('html');
  closer.click=()=>{
    closer.calls=(closer.calls||0)+1;
    if(type==='notifications') {
      root.classList.add('is-closing');
      observer?.([{type:'attributes',target:root}]);
      setTimer(()=>{root.hidden=true;observer?.([{type:'attributes',target:root}]);},230);
    } else {root.hidden=true;observer?.([{type:'attributes',target:root}]);}
  };
  const document={body,documentElement:html,activeElement:null,hidden:false,
    createElement:()=>new Node('handle'),addEventListener(){}};
  const window={innerHeight:800,visualViewport:{height:800,addEventListener(){}},
    matchMedia:q=>({matches:!String(q).includes('prefers-reduced-motion')}),addEventListener(){},setTimeout:setTimer,clearTimeout:cancelTimer};
  const context={window,document,HTMLElement:Node,Element:Node,
    MutationObserver:class {constructor(fn){observer=fn;}observe(){}disconnect(){}},
    performance:{now:()=>time},getComputedStyle:()=>({display:'block'}),console};
  vm.runInNewContext(code,context,{filename:'pwa-sheet-gestures-v850.js'});
  const handle=panel.children[0];
  const swipe=(delta)=>{
    const e=y=>({pointerId:1,clientY:y,button:0,isPrimary:true,cancelable:true,preventDefault(){}});
    handle.dispatch('pointerdown',e(100));advance(100);
    handle.dispatch('pointermove',e(100+delta));advance(50);
    handle.dispatch('pointerup',e(100+delta));
  };
  return {root,panel,closer,handle,advance,swipe,field,emit:()=>observer?.([{type:'attributes',target:root}])};
}

test('8.5.1: arraste fecha sem restaurar a altura enquanto o owner anima a Central',()=>{
  const s=scene();
  s.swipe(350);
  assert.equal(s.root.dataset.apGestureExiting,'1');
  assert.equal(s.panel.classList.contains('ap-gesture-sheet--dismissing'),true);
  assert.equal(s.closer.calls||0,0,'controlador proprio so fecha quando slide terminou');
  s.advance(240);
  assert.equal(s.closer.calls,1);
  assert.equal(s.root.classList.contains('is-closing'),true);
  assert.equal(s.panel.classList.contains('ap-gesture-sheet--active'),true,'nao resetar durante native is-closing');
  assert.equal(s.panel.classList.contains('ap-gesture-sheet--dismissing'),true,'nao voltar ao topo');
  s.advance(230);
  assert.equal(s.root.hidden,true);
  assert.equal(s.panel.classList.contains('ap-gesture-sheet--active'),false);
  assert.equal(s.root.dataset.apGestureExiting,undefined);
});

test('8.5.1: reabertura durante fechamento restaura a posição do painel',()=>{
  const s=scene();
  s.swipe(350);
  s.advance(240);
  assert.equal(s.root.classList.contains('is-closing'),true);
  // The owning controller cancels its exit and opens the same modal again.
  s.root.classList.remove('is-closing');
  s.emit();
  assert.equal(s.panel.classList.contains('ap-gesture-sheet--dismissing'),false);
  assert.equal(s.root.dataset.apGestureExiting,undefined);
  assert.equal(s.panel.classList.contains('ap-gesture-sheet--active'),true);
});

test('8.5.1: gesto de modal especial usa fechamento existente, nunca escreve dados',()=>{
  const s=scene({type:'special'});
  s.swipe(350);
  s.advance(240);
  assert.equal(s.closer.calls,1);
  assert.equal(s.root.hidden,true);
});

test('8.5.1: formularios especiais com edicao nao sao fechados por gesto',()=>{
  const s=scene({type:'special',dirty:true});
  s.field.value='alterado';
  s.swipe(350);s.advance(300);
  assert.equal(s.closer.calls||0,0);
  assert.equal(s.root.hidden,false);
  assert.match(s.handle.attrs['aria-label'],/alterações/);
});

test('8.5.1: CSS mantem posicionamento durante saida e nao desativa animacao de fechar X',()=>{
  assert.match(css,/\[data-ap-gesture-exiting="1"\]/);
  assert.match(css,/\.ap-alert-overlay\.is-closing/);
  assert.match(css,/\.op-mobile-more\.is-leaving/);
  assert.match(css,/calc\(100dvh \+ 24px\)/);
  assert.match(code,/if \(exiting\(state\.root\) && present\(state\.root\)\) return/);
  assert.match(code,/if \(ownerClosing\(state\.root\)\) return/);
});

test('8.5.1: novas telas aderem por trio explicito root/panel/close',()=>{
  for(const f of ['views/partials/footer.ejs','views/cards-overview.ejs',
    'views/partials/settings/categories-section.ejs','views/partials/settings/security-section.ejs',
    'views/import.ejs','views/admin-messages.ejs']){
    const html=fs.readFileSync(path.join(rootDir,f),'utf8');
    for(const role of ['data-ap-gesture-root','data-ap-gesture-panel','data-ap-gesture-close'])
      assert.match(html,new RegExp(role),`${f}: ${role} ausente`);
  }
});

test('8.5.1: modal de importacao preserva formulario e nao altera rota financeira',()=>{
  const html=fs.readFileSync(path.join(rootDir,'views/import.ejs'),'utf8');
  assert.match(html,/method="post" action="\/import\/confirm"/);
  assert.match(html,/data-import-review-confirm/);
  assert.doesNotMatch(code,/fetch\(|XMLHttpRequest|\.submit\(/);
});
