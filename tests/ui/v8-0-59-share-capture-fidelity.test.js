'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'../..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');
const template=read('views/partials/share-summary-card.ejs');
const css=read('public/app.css');
const views=['views/share.ejs','views/whatsapp.ejs'];
const scripts=views.map(read);

test('8.0.59 keeps share/WhatsApp receipt structure and financial data untouched',()=>{
 const prev=read('tests/ui/v8-0-58-share-whatsapp-receipt.test.js');
 assert.match(prev,/integer-cent totals/);
 assert.match(template,/Falta pagar/);
 assert.match(template,/formatBRL\(normalizedRemainingCents\)/);
 assert.match(template,/formatBRL\(numericPaidCents\)/);
 assert.match(template,/formatBRL\(numericTotalCents\)/);
 assert.match(template,/safeSharePixContext\.qrDataUrl/);
 assert.match(template,/receiptItems\.forEach/);
 assert.match(template,/data-receipt-theme="light"/);
 assert.match(template,/data-capture-width="860"/);
 for (const s of scripts) assert.equal((s.match(/include\('partials\/share-summary-card'/g)||[]).length,2);
});
test('8.0.59 uses explicit lines for due text and payment status',()=>{
 assert.match(css,/\.share-receipt__due\s*\{[^}]*grid-auto-rows: max-content/s);
 assert.match(css,/\.share-receipt__due-value\s*\{[^}]*line-height: 38px; min-height: 38px/s);
 assert.match(css,/\.share-receipt__status\s*\{[^}]*min-height: 29px/s);
});
test('8.0.59 Pix details align SVG icons and text in explicit columns',()=>{
 assert.match(css,/\.share-receipt__pix-detail\s*\{[^}]*grid-template-columns: 17px minmax\(0, 1fr\)/s);
 assert.match(css,/\.share-receipt__pix-detail svg\s*\{[^}]*display: block; width: 17px; height: 17px/s);
 assert.match(css,/\.share-receipt__pix-detail > span\s*\{[^}]*line-height: 19px/s);
 assert.match(css,/\.share-receipt__pix-qr small\s*\{[^}]*min-height: 14px/s);
});
test('8.0.59 preserves high-resolution PNG and existing memory safeguards',()=>{
 for (const s of scripts) {
  assert.match(s,/const CAPTURE_MAX_PIXELS = 24000000;/);
  assert.match(s,/const CAPTURE_MAX_SCALE = 2;/);
  assert.match(s,/getCaptureScale\(width, height, requestedScale\)/);
  assert.match(s,/backgroundColor: '#ffffff'/);
  assert.match(s,/canvas\.toDataURL\('image\/png'\)/);
  assert.match(s,/windowWidth: Math\.max\(1366, width\)/);
  assert.match(s,/onclone: \(clonedDocument\) =>/);
  assert.match(s,/receipt\.dataset\.receiptTheme = 'light'/);
  assert.match(s,/element\.style\.setProperty\('animation', 'none'\)/);
  assert.match(s,/element\.style\.setProperty\('transition', 'none'\)/);
 }
});
test('8.0.59 shares the same high-res capture routine between both actions',()=>{
 for(const s of scripts){
  assert.match(s,/buildCaptureClone\(sourceNode, baseWidth\)/);
  assert.match(s,/trimTrailingBlankRows\(rawCanvas/);
  assert.match(s,/foreignObjectRendering: false/);
  assert.match(s,/foreignObjectRendering: true/);
  assert.match(s,/await waitForAssets\(clone\)/);
 }
 assert.match(scripts[0],/canvasToFile\(canvas, filename\)/);
 assert.match(scripts[1],/canvasToBlob\(canvas\)/);
 assert.match(scripts[1],/fetch\('\/whatsapp\/send-summary'/);
});
test('8.0.59 updates package, lockfile and SW version consistently',()=>{
 const pkg=JSON.parse(read('package.json'));
 const lock=JSON.parse(read('package-lock.json'));
 assert.equal(pkg.version,'8.0.59');
 assert.equal(lock.version,'8.0.59');
 assert.equal(lock.packages[''].version,'8.0.59');
 assert.match(read('public/sw.js'),/v8\.0\.59-share-whatsapp-capture1/);
});
