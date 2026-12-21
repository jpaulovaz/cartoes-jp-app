const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const capture = read('public/share-receipt-native-capture.js');
const share = read('views/share.ejs');
const whatsapp = read('views/whatsapp.ejs');

test('8.0.60 uses the same native receipt renderer in both flows', () => {
  for (const view of [share, whatsapp]) {
    assert.match(view, /src="\/share-receipt-native-capture\.js"/);
    assert.match(view, /AcReceiptNativeCapture\.render\(node,/);
    assert.match(view, /nativeCanvas\.width/);
  }
});

test('8.0.60 preserves the existing html2canvas fallback', () => {
  for (const view of [share, whatsapp]) {
    assert.match(view, /src="\/vendor\/html2canvas\/html2canvas\.min\.js"/);
    assert.match(view, /foreignObjectRendering: false/);
    assert.match(view, /foreignObjectRendering: true/);
    assert.match(view, /ensureHtml2CanvasAvailable\(\);/);
  }
});

test('8.0.60 rasterizes SVG foreignObject with same-page receipt CSS, not screenshots or remote services', () => {
  assert.match(capture, /createElementNS\(SVG_NS, 'foreignObject'\)/);
  assert.match(capture, /XMLSerializer/);
  assert.match(capture, /data:image\/svg\+xml;charset=utf-8,/);
  assert.match(capture, /getImageData\(0, 0, 1, 1\)/);
  assert.doesNotMatch(capture, /fetch\s*\(/);
});

test('8.0.60 embeds existing logo and QR without modifying payment or purchase contents', () => {
  assert.match(capture, /querySelectorAll\('img'\)/);
  assert.match(capture, /target\.setAttribute\('src', canvas\.toDataURL\('image\/png'\)\)/);
  assert.match(capture, /url\.startsWith\('data:'\)/);
  const receipt = read('views/partials/share-summary-card.ejs');
  assert.match(receipt, /share-receipt__pix-qr/);
  assert.match(receipt, /getDescription\(item\)/);
  assert.match(receipt, /formatBRL\(amount\)/);
});

test('8.0.60 preserves high-resolution PNG export and the existing pixel safety limit', () => {
  for (const view of [share, whatsapp]) {
    assert.match(view, /CAPTURE_MAX_PIXELS = 24000000/);
    assert.match(view, /CAPTURE_MAX_SCALE = 2/);
    assert.match(view, /getCaptureScale\(width, height, requestedScale\)/);
  }
  assert.match(capture, /width \* height \* scale \* scale > 24000000/);
});

test('8.0.60 keeps a fixed light receipt and same capture across light and dark app themes', () => {
  assert.match(capture, /color-scheme', 'light'/);
  assert.match(capture, /background:#ffffff/);
  assert.match(read('public/app.css'), /\.share-summary-card--v5\s*\{[\s\S]*?color-scheme:\s*light;/);
});

test('8.0.60 updates package versions and pre-caches native renderer for PWA', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version, '8.0.60');
  assert.equal(lock.version, '8.0.60');
  assert.equal(lock.packages[''].version, '8.0.60');
  const sw = read('public/sw.js');
  assert.match(sw, /v8\.0\.60-share-native-capture1/);
  assert.match(sw, /'\/share-receipt-native-capture\.js'/);
});
