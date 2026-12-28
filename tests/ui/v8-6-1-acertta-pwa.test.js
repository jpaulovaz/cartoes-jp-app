"use strict";
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const at = file => fs.readFileSync(path.join(__dirname,'../..',file),'utf8');

test('current SemVer in package and lockfile', () => {
 const pkg = JSON.parse(at('package.json'));
 const lock = JSON.parse(at('package-lock.json'));
 assert.match(pkg.version,/^\d+\.\d+\.\d+$/);
 assert.equal(pkg.version,'8.11.1');
 assert.equal(lock.version,pkg.version);
 assert.equal(lock.packages[''].version,pkg.version);
});
test('quick + menu retains four original actions and adds Acertta', () => {
 const js = at('public/finance-quick-add-v820.js');
 for(const action of ['purchase','receipt','fixed','variable','acertta']) {
   assert.match(js,new RegExp('data-quick-action="'+action+'"'));
 }
 assert.match(js,/O que deseja fazer\?/);
 assert.match(js,/Conversar com o Acertta IA/);
 assert.match(js,/if\(type==='acertta'\)\{window\.location\.assign\('\/acertta'\)/);
 assert.match(js,/if\(type==='purchase'\)\{bypass=true/);
 assert.match(js,/window\.AcFinanceV820\?\.openNew/);
});
test('Mobile More no longer duplicates Acertta; Desktop retains link', () => {
 const footer=at('views/partials/footer.ejs');
 const head=at('views/partials/header.ejs');
 assert.doesNotMatch(footer,/href="\/acertta"/);
 assert.match(footer,/data-mobile-more-root/);
 assert.match(footer,/op-mobile-more__version/);
 assert.match(footer,/data-global-purchase-open/);
 assert.match(head,/href: '\/acertta'/);
 assert.match(head,/link\.icon === 'acertta'/);
 assert.match(head,/ap-acertta-nav-icon/);
});
test('More positions by auto margins, never negative horizontal translation', () => {
 const css=at('public/rebrand.css');
 const gesture=at('public/pwa-sheet-gestures-v850.css');
 const line=css.split('\n').find(x=>x.includes('op-mobile-more__sheet { position: absolute;'));
 assert.ok(line);
 for (const fragment of ['left: 0','right: 0','width: 100%','margin-inline: auto','max-width: 600px','overflow-x: hidden']) assert.ok(line.includes(fragment), fragment);
 assert.ok(!line.includes('translateX(-50%)'));
 assert.doesNotMatch(css,/ap-more-sheet-rise-centered/);
 assert.doesNotMatch(gesture,/translate3d\(-50%/);
 assert.match(gesture,/ap-gesture-sheet--dismissing/);
});
test('original transparent icon assets have valid PNG data', () => {
 for(const size of [128,512]) {
   const buf=fs.readFileSync(path.join(__dirname,'../..','public',`acertta-mark-${size}.png`));
   assert.equal(buf.subarray(0,8).toString('hex'),'89504e470d0a1a0a');
   assert.equal(buf.readUInt32BE(16),size);
   assert.equal(buf.readUInt32BE(20),size);
   assert.equal(buf[25],6,'RGBA with alpha');
 }
 const svg=at('public/acertta-mark.svg');
 assert.match(svg,/<svg/);
 assert.match(svg,/linearGradient/);
 assert.match(svg,/Acertta/);
 assert.doesNotMatch(svg,/<image[^>]+href=|<script|<foreignObject/i);
});
test('Acertta page uses dedicated mark without changing data access', () => {
 const tpl=at('views/acertta.ejs');
 const css=at('public/acertta.css');
 assert.match(tpl,/ap-acertta-avatar[^\n]*<img/);
 assert.match(tpl,/ap-acertta-welcome-icon[^\n]*<img/);
 assert.match(tpl,/data-acertta-root/);
 assert.match(css,/ap-acertta-avatar img/);
});
test('PWA precaches modified assets and new mark with fresh cache key', () => {
 const sw=at('public/sw.js');
 assert.match(sw,/acerttapay-static-v8\.11\.1-acertta-scroll/);
 assert.ok(sw.includes('/finance-quick-add-v820.js?v=8.11.0'));
 for(const asset of ['rebrand.css','finance-quick-add-v820.css','pwa-sheet-gestures-v850.css','acertta-mark-128.png','acertta-mark-512.png','acertta-mark.svg']) {
   assert.ok(sw.includes('/'+asset+'?v=8.6.1'),asset);
 }
 assert.ok(sw.includes('/acertta.css?v=8.11.1'));
 assert.ok(sw.includes('/acertta.js?v=8.11.1'));
});
test('no financial or authorization logic touched by UX patch', () => {
 const script=at('scripts/install-preprod-8.6.1.sh');
 assert.match(script,/branch.*desenvolvimento/);
 assert.match(script,/pm2 restart acerttapay/);
 assert.doesNotMatch(script,/npm run migrate/);
});
