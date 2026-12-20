'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const rootDir = path.resolve(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(rootDir, rel), 'utf8');
const css = read('public/rebrand.css');
const app = read('public/app.js');
const head = read('views/partials/header.ejs');
const footer = read('views/partials/footer.ejs');
const manifest = JSON.parse(read('public/manifest.json'));

function runtimeColor({mode, android, standalone, phone}) {
  const start = app.indexOf('  function getThemeColor(appearance) {');
  const end = app.indexOf('\n  function syncThemeChrome()', start);
  assert.ok(start > -1 && end > start, 'theme-color function found');
  const source = app.slice(start, end) + '\n getThemeColor(appearance);';
  const classes = new Set([...standalone ? ['op-standalone'] : [], ...phone ? ['op-device-phone'] : []]);
  const document = {documentElement:{classList:{contains:name=>classes.has(name)}}};
  return vm.runInNewContext(source, {root:document.documentElement, navigator:{userAgent:android?'Mozilla/5.0 (Linux; Android 16; Mobile)':'Mozilla/5.0 (iPhone; CPU iPhone OS 18)'}, appearance:mode}, {timeout:1000});
}

test('8.0.32: installed Android phone requests exact bottom-bar color for both themes', () => {
  assert.equal(manifest.theme_color, '#ffffff');
  assert.equal(manifest.background_color, '#f6f8f7', 'preserve splash screen');
  assert.equal(runtimeColor({mode:'light',android:true,standalone:true,phone:true}), '#ffffff');
  assert.equal(runtimeColor({mode:'dark',android:true,standalone:true,phone:true}), '#142128');
  assert.match(head, /isAndroidPhonePwa[\s\S]*?#142128'[\s\S]*?'#ffffff'/);
  assert.match(app, /themeColorMeta\.setAttribute\('content', getThemeColor\(appearance\)\)/);
});

test('8.0.32: regular browsers, iOS and desktop retain original status bar theme', () => {
  const settings = [
    {android:true,standalone:false,phone:true},
    {android:false,standalone:true,phone:true},
    {android:true,standalone:true,phone:false},
    {android:false,standalone:false,phone:false}
  ];
  for (const s of settings) {
    assert.equal(runtimeColor({mode:'light',...s}), '#f6f8f7');
    assert.equal(runtimeColor({mode:'dark',...s}), '#0b1519');
  }
});

test('8.0.32: only installed Android phones get smaller nav; safe-area is respected', () => {
  const start=css.indexOf('/* v8.0.32 | Android installed PWA:');
  const end=css.indexOf('/* Global purchase modal is rendered once',start);
  assert.ok(start>=0 && end>start);
  const block=css.slice(start,end);
  const scoped='html.op-standalone:not(.op-ios) body.op-rebrand-v73.op-device-phone';
  assert.equal((block.match(new RegExp(scoped.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'),'g'))||[]).length,4);
  assert.match(block,/padding: 5px 4px calc\(4px \+ env\(safe-area-inset-bottom, 0px\)\) !important/);
  assert.match(block,/min-height: 49px !important/);
  assert.match(block,/margin-top: -27px/);
  assert.match(block,/padding-bottom: max\(96px, var\(--op-mobile-bottom-clearance\)\)/);
  assert.match(css,/mask: radial-gradient\(circle 36px at 50% -6px/);
  const bar = footer.slice(footer.indexOf('<nav class="op-bottom-nav'),footer.indexOf('</nav>')+6);
  const order=['data-nav-key="painel"','data-nav-key="month"','data-global-purchase-open','data-nav-key="cards-overview"','data-mobile-more-open'];
  let pos=-1;
  for(const key of order){const index=bar.indexOf(key);assert.ok(index>pos,key);pos=index;}
  assert.match(footer,/include\("mobile-global-purchase"\)/);
  assert.match(read('views/partials/mobile-global-purchase.ejs'),/data-global-purchase-form/);
});

test('8.0.32: patch version, cache and release note agree', () => {
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version, '8.0.32');
  assert.equal(lock.version, '8.0.32');
  assert.equal(lock.packages[''].version, '8.0.32');
  assert.match(read('public/sw.js'),/v8\.0\.32-android-pwa-gesture-color1/);
  assert.match(read('docs/releases/8.0.32.md'),/Chrome\/Android/);
});
