'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const project = path.resolve(__dirname,'../..');
const read = name => fs.readFileSync(path.join(project,name),'utf8');
const header = read('views/partials/header.ejs');
const app = read('public/app.js');
const detector = header.match(/function detectDeviceMode\(\) \{[\s\S]*?\n      \}/)?.[0];
const syncStart = app.indexOf('(function () {\n  function detectIOS() {');
const syncEnd = app.indexOf('\n})();', syncStart) + 6;
assert.ok(detector && syncStart >= 0 && syncEnd > syncStart, 'device detection/synchronization functions present');
const syncScript = app.slice(syncStart,syncEnd);

function device({ua, platform, touch, width, height, viewportWidth, viewportHeight, mobile = false, type = ''}) {
  const navigator={userAgent:ua, platform, maxTouchPoints:touch,userAgentData:{mobile}};
  const window={screen:{width,height,orientation:{type}},innerWidth:viewportWidth,innerHeight:viewportHeight};
  const fn=vm.runInNewContext(`(${detector})`,{navigator,window},{timeout:1000});
  return {mode:fn(),hardware:window.OPDeviceHardware,orientation:window.OPDeviceOrientation};
}
const ipad = 'Mozilla/5.0 (iPad; CPU OS 18_0 like Mac OS X) Mobile Safari/604.1';
const androidTablet = 'Mozilla/5.0 (Linux; Android 15; SM-X710) Chrome/159 Safari/537.36';
const win = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/159 Safari/537.36';
const phone = 'Mozilla/5.0 (Linux; Android 15; Pixel 9) Mobile Safari/537.36';

test('8.3.3: phones retain Mobile/PWA in both orientations',()=>{
  for(const [w,h,t] of [[390,844,'portrait-primary'],[844,390,'landscape-primary']]) {
    assert.deepEqual(device({ua:phone,platform:'Linux armv8l',touch:5,width:390,height:844,viewportWidth:w,viewportHeight:h,mobile:true,type:t}),
      {mode:'phone',hardware:'phone',orientation:t.startsWith('portrait')?'portrait':'landscape'});
  }
});

test('8.3.3: iPad, Android tablet and Windows touch 2-in-1 change shell with orientation',()=>{
  const cases=[
    {ua:ipad,platform:'iPad',touch:5,width:820,height:1180,mobile:true},
    {ua:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Version/18 Safari',platform:'MacIntel',touch:5,width:820,height:1180,mobile:false},
    {ua:androidTablet,platform:'Linux armv8l',touch:10,width:800,height:1280,mobile:false},
    {ua:win,platform:'Win32',touch:10,width:800,height:1280,mobile:false}
  ];
  for(const c of cases){
    assert.deepEqual(device({...c,viewportWidth:800,viewportHeight:1180,type:'portrait-primary'}),{mode:'phone',hardware:'tablet',orientation:'portrait'});
    assert.deepEqual(device({...c,viewportWidth:1180,viewportHeight:800,type:'landscape-primary'}),{mode:'large',hardware:'tablet',orientation:'landscape'});
  }
});

test('8.3.3: normal desktops and portrait monitors never become PWA',()=>{
  assert.deepEqual(device({ua:win,platform:'Win32',touch:0,width:1080,height:1920,viewportWidth:1080,viewportHeight:1920,mobile:false,type:'portrait-primary'}),
    {mode:'large',hardware:'desktop',orientation:'portrait'});
  assert.deepEqual(device({ua:'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) Safari',platform:'MacIntel',touch:0,width:1080,height:1920,viewportWidth:850,viewportHeight:1180,mobile:false,type:'portrait-primary'}),
    {mode:'large',hardware:'desktop',orientation:'portrait'});
  assert.deepEqual(device({ua:win,platform:'Win32',touch:2,width:1400,height:2000,viewportWidth:900,viewportHeight:1500,mobile:false,type:'portrait-primary'}),
    {mode:'large',hardware:'desktop',orientation:'portrait'});
});

test('8.3.3: Android phone with desktop-site user agent remains Mobile/PWA',()=>{
  assert.equal(device({ua:androidTablet,platform:'Linux armv8l',touch:5,width:412,height:915,viewportWidth:915,viewportHeight:412,type:'landscape-primary',mobile:false}).mode,'phone');
});

test('8.3.3: detection uses physical orientation when viewport height changes due to keyboard',()=>{
  const c={ua:androidTablet,platform:'Linux armv8l',touch:10,width:800,height:1280,mobile:false,type:'portrait-primary'};
  assert.equal(device({...c,viewportWidth:800,viewportHeight:600}).mode,'phone');
});

test('8.3.3: reclassification events without page reload, PWA remains responsive',()=>{
  const listeners = {};
  const classSet=()=>{
    const classes=new Set();
    return {classes,toggle(key,on){if(on)classes.add(key);else classes.delete(key);return on;},contains(key){return classes.has(key);}};
  };
  const root={classList:classSet(),dataset:{},style:{setProperty(){}}};
  const body={classList:classSet(),dataset:{}};
  const window={innerWidth:820,innerHeight:1180,screen:{width:820,height:1180,orientation:{type:'portrait-primary'}},
    navigator:null,visualViewport:null,
    matchMedia(query){return {matches:query==='(orientation: portrait)' ? window.innerHeight >= window.innerWidth : false,addEventListener(){}};},
    addEventListener(name,fn){listeners[name]=fn;},setTimeout(fn){fn();}};
  const navigator={userAgent:ipad,platform:'iPad',maxTouchPoints:5,userAgentData:{mobile:false}};
  window.navigator=navigator;
  const document={documentElement:root,body,addEventListener(name,fn){listeners[`doc:${name}`]=fn;}};
  window.OPDetectDeviceMode=vm.runInNewContext(`(${detector})`,{window,navigator},{timeout:1000});
  const context={window,document,navigator,URL,Math,Number,String,Error};
  vm.runInNewContext(syncScript,context,{timeout:1000});
  assert.equal(root.dataset.opDevice,'phone');
  assert.equal(root.dataset.opHardware,'tablet');
  assert.ok(body.classList.contains('op-mobile-pro-v72'));
  assert.ok(body.classList.contains('op-device-phone'));
  window.screen.orientation.type='landscape-primary'; window.innerWidth=1180; window.innerHeight=820;
  listeners.resize();
  assert.equal(root.dataset.opDevice,'large');
  assert.equal(root.dataset.opHardware,'tablet');
  assert.ok(body.classList.contains('op-device-large'));
  assert.ok(!body.classList.contains('op-mobile-pro-v72'));
  window.screen.orientation.type='portrait-primary'; window.innerWidth=820; window.innerHeight=1180;
  listeners.orientationchange();
  assert.equal(root.dataset.opDevice,'phone');
  assert.ok(body.classList.contains('op-device-phone'));
  assert.ok(!body.classList.contains('op-device-large'));
});

test('8.3.3: two shells are preserved and tablet portrait sheets use PWA form layout',()=>{
  const css=read('public/rebrand.css');
  const sheets=read('public/form-sheet-v822.css');
  const drawer=read('public/desktop-drawer-v830.js');
  const orientation=read('public/pwa-portrait.js');
  assert.match(css,/body\.op-device-phone \.op-desktop-v2-chrome \{ display: none !important; \}/);
  assert.match(css,/body\.op-device-large > \.op-bottom-nav[\s\S]*?display: none !important/);
  assert.match(sheets,/body\.op-device-tablet\.op-device-phone/);
  assert.match(sheets,/border-radius:24px 24px 0 0/);
  assert.match(drawer,/!document\.body\.classList\.contains\('op-device-phone'\)/);
  assert.match(orientation,/Guard tablet\/convertible identities/);
});

test('8.3.3: version, load order and PWA cache are aligned; no migration',()=>{
  const pack=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  const sw=read('public/sw.js');
  assert.match(pack.version, /^8\.\d+\.\d+$/);
  assert.equal(lock.version,pack.version); assert.equal(lock.packages[''].version,pack.version);
  assert.deepEqual(pack.dependencies,lock.packages[''].dependencies);
  for(const asset of ['app.js','app.css','rebrand.css','form-sheet-v822.css']){
    const version = asset === 'form-sheet-v822.css' ? '8.3.5' : pack.version;
    const pattern=`/${asset}?v=${version}`;
    assert.ok(header.includes(pattern),pattern);
    assert.ok(sw.includes(pattern),pattern);
  }
  assert.ok(sw.includes('acerttapay-static-v' + pack.version + '-'));
  assert.match(header,/root\.dataset\.opHardware/);
  assert.match(header,/root\.dataset\.opDevice = deviceMode/);
});
