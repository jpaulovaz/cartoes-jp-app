'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const root=path.resolve(__dirname,'../..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
const css=read('public/rebrand.css');
const js=read('public/app.js');
const header=read('views/partials/header.ejs');
const footer=read('views/partials/footer.ejs');
const manifest=JSON.parse(read('public/manifest.json'));

const nav=css.slice(css.indexOf('/* 8.0.33: edge-to-edge bar'),css.indexOf('/* Global purchase modal is rendered once'));
function getColor(appearance,ua,displayMode){
  const source=js.match(/  function getThemeColor\(appearance\) \{[\s\S]*?\n  \}/);
  assert.ok(source,'função real getThemeColor no JS do app');
  return vm.runInNewContext(`${source[0]}; getThemeColor(${JSON.stringify(appearance)});`,{
    navigator:{userAgent:ua},root:{dataset:{opDisplayMode:displayMode}}
  },{timeout:1000});
}
function getInitialColor(storedTheme,ua,displayMode){
  const match=[...header.matchAll(/<script>([\s\S]*?)<\/script>/g)].find(m=>m[1].includes('const storedTheme'));
  assert.ok(match,'script de tema antes da pintura inicial');
  let content='#f6f8f7';
  const root={dataset:{opDisplayMode:displayMode,themeStyle:''},classList:{toggle(){}}};
  vm.runInNewContext(match[1],{
    document:{documentElement:root,querySelector:s=>s==='meta[name="theme-color"]'?{setAttribute:(k,v)=>{content=v;}}:null},
    navigator:{userAgent:ua},
    window:{matchMedia:q=>({matches:false})},
    localStorage:{getItem:k=>k==='theme'?storedTheme:null,removeItem(){},setItem(){}},
  },{timeout:1000});
  return content;
}

test('PWA Android instalado solicita preto fixo no manifesto e no JS; Chrome e iOS seguem os temas',()=>{
  const android='Mozilla/5.0 (Linux; Android 15; Mobile) AppleWebKit/537.36';
  const ios='Mozilla/5.0 (iPhone; CPU iPhone OS 18_4 like Mac OS X)';
  assert.equal(manifest.theme_color,'#000000');
  assert.equal(manifest.background_color,'#f6f8f7');
  assert.equal(manifest.display,'standalone');
  for(const theme of ['dark','light']){
    assert.equal(getColor(theme,android,'standalone'),'#000000');
    assert.equal(getInitialColor(theme,android,'standalone'),'#000000');
    const expected=theme==='dark'?'#0b1519':'#f6f8f7';
    assert.equal(getColor(theme,android,'browser'),expected);
    assert.equal(getInitialColor(theme,android,'browser'),expected);
    assert.equal(getColor(theme,ios,'standalone'),expected);
    assert.equal(getInitialColor(theme,ios,'standalone'),expected);
  }
});

test('entradas independentes do shell mantêm a exceção de cor restrita ao PWA Android',()=>{
  for(const view of ['public/offline.html','views/lock.ejs','views/setup.ejs','views/login_oauth.ejs','views/privacy-policy.ejs']){
    const html=read(view);
    assert.match(html, /\/Android\/i\.test\(navigator\.userAgent \|\| ''\)/,view);
    assert.match(html,/\(display-mode: standalone\)/,view);
    assert.match(html,/setAttribute\('content', '#000000'\)/,view);
  }
});

test('largura total e cantos retos; sem deixar lateral inferior desprotegida',()=>{
  assert.match(nav,/left: 0 !important;\s+right: 0 !important;/);
  assert.match(nav,/border-radius: 0 !important;/);
  assert.match(nav,/\.op-bottom-nav::before \{[\s\S]*?border-radius: 0;/);
  assert.match(nav,/\.op-bottom-nav__inner \{[\s\S]*?border-radius: 0 !important;/);
  assert.doesNotMatch(nav,/\.op-bottom-nav::after/);
  assert.doesNotMatch(nav,/left: max\(8px/);
});

test('50% de opacidade apenas na camada de fundo com blur leve; ícones permanecem nítidos',()=>{
  assert.match(nav,/background: color-mix\(in srgb, var\(--ap-surface\) 50%, transparent\);/);
  assert.match(nav,/backdrop-filter: blur\(5px\);/);
  assert.match(nav,/\.op-bottom-nav__inner \{[\s\S]*?background: transparent !important;/);
  assert.doesNotMatch(nav,/opacity: 0\.5/);
  assert.match(nav,/--ap-surface/);
});

test('indicador deslocado exatamente 8px sem compactar barra nem botões da 8.0.31',()=>{
  const old=read('tests/ui/v8-0-31-bottom-nav-safe-area.test.js');
  assert.match(nav,/\.op-bottom-nav__link\.is-active::after \{[\s\S]*?bottom: -3px;/);
  assert.match(nav,/min-height: 67px;/);
  assert.match(nav,/min-height: 53px !important;/);
  assert.match(nav,/margin-top: -29px;/);
  assert.match(nav,/width: 58px;\s+height: 58px;/);
  assert.match(nav,/mask: radial-gradient\(circle 39px at 50% 6px/);
  assert.ok(old.includes('safe area is painted below buttons'));
  for(const marker of ['data-nav-key="painel"','data-nav-key="month"','data-global-purchase-open','data-nav-key="cards-overview"','data-mobile-more-open']){
    assert.ok(footer.includes(marker));
  }
});

test('versão / lock / cache nova e isolada do PATCH descartado',()=>{
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.0.35');
  assert.equal(lock.version,'8.0.35');
  assert.equal(lock.packages[''].version,'8.0.35');
  const sw=read('public/sw.js');
  assert.match(sw,/acerttapay-static-v8\.0\.35-global-rich-select1/);
  assert.match(sw,/acerttapay-runtime-v8\.0\.35-global-rich-select1/);
  assert.doesNotMatch(sw,/v8\.0\.32/);
});
