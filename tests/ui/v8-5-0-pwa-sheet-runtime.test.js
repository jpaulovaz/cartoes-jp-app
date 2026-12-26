'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../../public/pwa-sheet-gestures-v850.js'),'utf8');

function buildFixture({kind='global',busy=false,dirty=false}={}) {
  class Style {
    constructor(){this.data={};}
    setProperty(key,value){this.data[key]=String(value);}
    removeProperty(key){delete this.data[key];}
  }
  class Classes {
    constructor(){this.names=new Set();}
    add(...names){names.forEach(n=>this.names.add(n));}
    remove(...names){names.forEach(n=>this.names.delete(n));}
    contains(name){return this.names.has(name);}
    toggle(name,yes){if(yes)this.names.add(name);else this.names.delete(name);}
  }
  class Element {
    constructor(type='generic') {
      this.type=type;this.style=new Style();this.classList=new Classes();this.dataset={};
      this.hidden=false;this.isConnected=true;this.children=[];this.listeners={};this.attrs={};
      this.height=500;this.value='antes';this.name='description';this.firstChild=null;this.disabled=false;
    }
    matches(selector){
      if(this.type==='root')return selector.includes(kind==='global'?'[data-global-purchase-modal]':'[data-ap-form-sheet]');
      if(this.type==='input')return selector.includes('input');
      return false;
    }
    closest(){return null;}
    getAttribute(k){return this.attrs[k]||null;}
    setAttribute(k,v){this.attrs[k]=v;}
    removeAttribute(k){delete this.attrs[k];}
    getClientRects(){return [{height:this.height}];}
    getBoundingClientRect(){return {height:this.height};}
    insertBefore(item){this.children.unshift(item);this.firstChild=this.children[0];}
    addEventListener(k,fn){(this.listeners[k]||(this.listeners[k]=[])).push(fn);}
    dispatch(k,event){for(const fn of this.listeners[k]||[])fn(event);}
    setPointerCapture(){}
    contains(node){return node===this||this.children.includes(node);}
    click(){this.clickCount=(this.clickCount||0)+1;}
    querySelector(){return null;}
    querySelectorAll(){return [];}
  }
  const root=new Element('root'), panel=new Element('panel'), closer=new Element('close');
  const input=new Element('input');
  root.querySelector=(selector)=>{
    if(selector.includes('op-global-purchase__sheet')||selector.includes('ap-form-sheet__panel'))return panel;
    if(selector.includes('op-global-purchase__close')||selector.includes('data-manual-modal-close'))return closer;
    return null;
  };
  root.querySelectorAll=selector=> selector.includes('input:not([type="hidden"])')&&dirty?[input]:[];
  closer.click=()=>{closer.clickCount=(closer.clickCount||0)+1;root.hidden=true;};
  if(busy) root.dataset.apGestureBusy='1';
  const body=new Element('body');body.querySelectorAll=()=>[root];
  const html=new Element('html');
  const document={body,documentElement:html,activeElement:null,hidden:false,
    createElement:()=>new Element('grip'),addEventListener(){}};
  const window={innerHeight:800,visualViewport:{height:800,addEventListener(){}},
    matchMedia:()=>({matches:true}),addEventListener(){},setTimeout:(fn)=>{fn();return 123;},clearTimeout(){}};
  const context={window,document,HTMLElement:Element,Element,MutationObserver:class{observe(){}disconnect(){}},
    performance:{now:(()=>{let clock=0;return ()=>clock+=100;})()},getComputedStyle:()=>({display:'block'}),console};
  vm.runInNewContext(source,context,{filename:'pwa-sheet-gestures-v850.js'});
  const handle=panel.children[0];
  const swipe=(dy,id=1)=>{
    const make=(y)=>({pointerId:id,clientY:y,button:0,isPrimary:true,cancelable:true,preventDefault(){}});
    handle.dispatch('pointerdown',make(100));
    handle.dispatch('pointermove',make(100+dy));
    handle.dispatch('pointerup',make(100+dy));
  };
  return {root,panel,closer,handle,swipe,input};
}

test('8.5.0 runtime: uma interação real pelo handle recolhe e depois chama o X original',()=>{
  const f=buildFixture();
  assert.equal(f.panel.classList.contains('ap-gesture-sheet--active'),true);
  assert.equal(f.panel.style.data['--ap-gesture-height'],undefined,'altura inicial deve continuar natural');
  f.swipe(150);
  assert.equal(f.panel.style.data['--ap-gesture-height'],'368px');
  assert.equal(f.closer.clickCount||0,0);
  f.swipe(135);
  assert.equal(f.closer.clickCount,1);
  assert.equal(f.root.hidden,true);
});
test('8.5.0 runtime: salvar em andamento impede arraste e fechamento',()=>{
  const f=buildFixture({busy:true});
  f.swipe(500);
  assert.equal(f.closer.clickCount||0,0);
  assert.equal(f.panel.style.data['--ap-gesture-height'],undefined);
});
test('8.5.0 runtime: alteração no campo impede fechamento por gesto em formulário padrão',()=>{
  const f=buildFixture({kind:'standard',dirty:true});
  f.input.value='depois';
  f.swipe(150);
  f.swipe(140);
  assert.equal(f.closer.clickCount||0,0);
  assert.match(f.handle.attrs['aria-label'],/alterações/);
});
