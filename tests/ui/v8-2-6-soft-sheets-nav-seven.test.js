'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'..','..');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
const footer=read('views/partials/footer.ejs');
const navCss=read('public/rebrand.css');
const appJs=read('public/app.js');
const sheetCss=read('public/form-sheet-v822.css');
const sheetJs=read('public/form-sheet-v823.js');

test('8.2.6 matches package-lock and preserves dependency versions',()=>{
 const pkg=JSON.parse(read('package.json'));
 const lock=JSON.parse(read('package-lock.json'));
 assert.equal(pkg.version,'8.2.6');
 assert.equal(lock.version,'8.2.6');
 assert.equal(lock.packages[''].version,'8.2.6');
 assert.deepEqual(pkg.dependencies,lock.packages[''].dependencies);
});
test('PWA bottom nav has seven positions in approved order with center +',()=>{
 const fragment=footer.split('<nav class="op-bottom-nav')[1].split('</nav>')[0];
 const names=[...fragment.matchAll(/data-nav-key="([^"]+)"|data-global-purchase-open|data-mobile-more-open/g)]
   .map(m=>m[1]|| (m[0].includes('purchase')?'+':'more'));
 assert.deepEqual(names,['painel','month','cards-overview','+','summary','geral','more']);
});
test('PWA Resumo and Visão Mensal routes reuse the existing month context',()=>{
 assert.match(footer,/href="\/summary\/<%= yFoot %>\/<%= mFoot %>" data-nav-key="summary"/);
 assert.match(footer,/href="\/geral" data-nav-key="geral"/);
 assert.match(footer,/Visão\s+Mensal/);
});
test('CSS uses three tabs to each side and keeps center + centered',()=>{
 const section=navCss.split('/* AcerttaPay 8.0.30')[1];
 assert.match(section,/grid-template-columns: repeat\(3, minmax\(0, 1fr\)\) 56px repeat\(3, minmax\(0, 1fr\)\)/);
 assert.match(section,/grid-column: 4/);
 assert.match(section,/@media \(max-width: 355px\)/);
 assert.match(section,/52px repeat\(3,minmax\(0,1fr\)\)/);
});
test('PWA navigation labels can wrap and remain complete at small widths',()=>{
 assert.match(navCss,/op-bottom-nav--seven \.op-bottom-nav__label \{[\s\S]*?white-space:normal/);
 assert.match(navCss,/op-bottom-nav--seven \.op-bottom-nav__link \{[\s\S]*?min-height:53px/);
});
test('New bottom routes have their own active state, without changing Desktop keys',()=>{
 assert.match(appJs,/const bottomKey =/);
 assert.match(appJs,/\? 'summary'/);
 assert.match(appJs,/\? 'geral'/);
 assert.match(appJs,/link\.closest\('\[data-op-bottom-nav\]'\) \? bottomKey : activeKey/);
 assert.doesNotMatch(footer,/const secondaryPath = \/\^\(\\\/geral/);
});
test('Native global Nova compra no longer opens the Android keyboard automatically',()=>{
 assert.match(appJs,/const phoneForm = document\.body\.classList\.contains\('op-device-phone'\)/);
 assert.match(appJs,/if \(!phoneForm && amountInput instanceof HTMLInputElement\) focusManualAmount/);
});
test('Financial drawers only autofocus an input on Desktop',()=>{
 const f=read('public/finance-control-v820.js');
 assert.match(f,/do not summon the keyboard while the sheet is rising/);
 assert.match(f,/if\(!window\.matchMedia\('\(max-width:767px\)'\)\.matches && !document\.body\.classList\.contains\('op-device-phone'\)\)/);
});
test('Contacts avoid initial editable focus on Mobile, preserving Desktop editing',()=>{
 const src=read('views/people.ejs');
 const m=src.match(/if \(!window\.matchMedia\('\(max-width:767px\)'\)\.matches && !document\.body\.classList\.contains\('op-device-phone'\)\)/g)||[];
 assert.ok(m.length>=2);
 assert.match(src,/getField\('contact', 'Name'\)\?\.focus\(\)/);
});
test('Settings and Pluggy dialogs preserve Desktop autofocus while leaving Mobile keyboard closed',()=>{
 assert.match(read('public/settings-prototype.js'),/phoneDialog[\s\S]*?data-action="close-modal"/);
 assert.match(read('views/pluggy.ejs'),/if\(open && !window\.matchMedia/);
 assert.match(read('public/pluggy-institution-edit.js'),/if\(open && !window\.matchMedia/);
});
test('Form-sheet focus protection allows explicit tap and keyboard navigation',()=>{
 assert.match(sheetJs,/lastExplicitFocus = new WeakMap/);
 assert.match(sheetJs,/addEventListener\('pointerdown',directUserFocus,true\)/);
 assert.match(sheetJs,/addEventListener\('keydown'/);
 assert.match(sheetJs,/addEventListener\('focusin'/);
 assert.match(sheetJs,/event\.target\.blur\(\)/);
 assert.match(sheetJs,/now - \(lastExplicitFocus\.get\(root\)/);
});
test('Focus policy remains scoped to approved routes, not admin/import/inline',()=>{
 assert.match(sheetJs,/const approved =/);
 assert.match(sheetJs,/if \(!approved \|\| technical\) return/);
 assert.match(sheetJs,/const rootSelector =/);
 assert.doesNotMatch(sheetJs,/HTMLElement\.prototype\.focus\s*=/);
});
test('Entrance is shorter and gentler than full-height slide',()=>{
 assert.match(sheetCss,/@keyframes ap-form-sheet-mobile-enter\{[\s\S]*?translate3d\(0,48px,0\);opacity:\.94/);
 assert.match(sheetCss,/ap-form-sheet-mobile-enter \.38s cubic-bezier/);
 assert.match(sheetCss,/ap-form-sheet-mobile-exit\{[\s\S]*?translate3d\(0,50px,0\);opacity:0/);
});
test('All approved Mobile forms and native PWA Nova compra gain a visual-only drag handle',()=>{
 assert.match(sheetCss,/\.ap-pwa-sheet::before/);
 assert.match(sheetCss,/\.op-global-purchase__sheet::before/);
 assert.match(sheetCss,/width:40px;height:4px;margin:10px auto 0/);
 assert.match(sheetCss,/pointer-events:none/);
 assert.match(read('public/finance-quick-add-v820.js'),/ac-quick-bar/);
 assert.match(footer,/op-mobile-more__grab/);
});
test('Phone in landscape keeps its form handle and vertical opening',()=>{
 assert.match(sheetCss,/@media\(min-width:768px\)\{[\s\S]*?body\.op-device-phone \.ap-pwa-sheet::before/);
 assert.match(sheetCss,/body\.op-device-phone \[data-ap-form-sheet\]/);
 assert.match(sheetCss,/ap-form-sheet-mobile-enter/);
});
test('Screen readers and reduced-motion preferences remain supported',()=>{
 assert.match(footer,/aria-label="Novo lançamento"/);
 assert.match(footer,/aria-label="Visão Mensal"/);
 assert.match(sheetCss,/@media\(prefers-reduced-motion:reduce\)/);
 assert.match(sheetJs,/const reduced = \(\) => window\.matchMedia/);
});
test('Cached assets and PWA cache are bumped together',()=>{
 const h=read('views/partials/header.ejs'), sw=read('public/sw.js');
 for(const asset of ['rebrand.css','app.js','form-sheet-v822.css','form-sheet-v823.js','finance-control-v820.js']){
  assert.ok(h.includes(`/${asset}?v=8.2.6`),`${asset} header`);
  assert.ok(sw.includes(`/${asset}?v=8.2.6`),`${asset} precache`);
 }
 assert.match(sw,/v8\.2\.6-pwa-soft-nav7-1/);
});
test('Visual-only patch preserves existing handlers and prior approved exclusions',()=>{
 assert.match(sheetJs,/target\.click\(\)/);
 assert.match(sheetJs,/event\.stopImmediatePropagation\(\)/);
 assert.doesNotMatch(sheetJs,/fetch\(|XMLHttpRequest|requestSubmit\(/);
 assert.match(footer,/if \(safeFooterUser\)/);
});
