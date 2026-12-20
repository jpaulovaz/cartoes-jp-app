'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('7.3.1 unifies Desktop and Mobile/PWA with the Executive visual language', () => {
  const pkg = JSON.parse(read('package.json'));
  const manifest = JSON.parse(read('public/manifest.json'));
  const header = read('views/partials/header.ejs');
  const css = read('public/rebrand.css');
  const sw = read('public/sw.js');
  assert.equal(pkg.version, '8.0.35');
  assert.equal(manifest.start_url, '/');
  assert.equal(manifest.theme_color, '#000000'); // Android PWA requests fixed black gesture/system bar (v8.0.33).
  assert.match(header, /op-rebrand-v73/);
  assert.match(header, /href="\/rebrand\.css"/);
  assert.match(header, /src="\/brand-mark\.svg"/);
  assert.match(css, /--ap-surface: #ffffff/);
  assert.match(css, /--ap-teal: #078c78/);
  assert.match(css, /html\[data-op-device="large"\]\[data-op-desktop-experience="v2"\]/);
  assert.match(css, /\.op-mobile-pro-home \{ display: grid !important/);
  assert.doesNotMatch(read('views/detalhamento.ejs'), /op-dashboard-kpi-strip/);
  assert.match(css, /\.op-screen--cards-overview/);
  assert.match(css, /\.op-page-hero/);
  assert.match(css, /\.op-settings-pix-card/);
  assert.match(css, /\.op-month-ledger-card/);
  assert.match(css, /\.op-pluggy-connection-card/);
  assert.match(css, /\.op-admin-v5-hero/);
  assert.match(sw, /acerttapay-static-v8\.0\.35-global-rich-select1/);
  assert.match(sw, /'\/rebrand\.css'/);
  assert.match(sw, /'\/brand-mark\.svg'/);
});

test('7.3.1 keeps the full function map visible without adding fake controls', () => {
  const header = read('views/partials/header.ejs');
  const footer = read('views/partials/footer.ejs');
  const detail = read('views/detalhamento.ejs');
  const summary = read('views/summary.ejs');
  const socialRoutes = read('src/routes/socialShare.routes.js');
  const whatsapp = read('views/whatsapp.ejs');
  for (const key of ['painel','geral','summary','month','cards-overview','analytics','people','cards','pluggy','import','settings','admin']) {
    assert.ok(header.includes(`key: '${key}'`), `Desktop nav lost ${key}`);
  }
  assert.match(header, /canImportData \? \[/);
  assert.match(header, /href="\/logout" class="ap-desktop-logout"/);
  assert.match(header, /isUserAdmin \? \[/);
  for (const label of ['In\u00edcio','Compras','Cart\u00f5es','Resumo','Mais','Vis\u00e3o Mensal','Minha Rede','Gerenciar cart\u00f5es','Pluggy','Configura\u00e7\u00f5es','Compartilhar resumo']) {
    assert.ok(footer.includes(label), `Mobile nav lost ${label}`);
  }
  assert.match(detail, /data-mobile-pro-home/);
  assert.match(detail, /data-manual-modal-open/);
  assert.match(detail, /toggleLock\('close'\)/);
  assert.match(detail, /id="grana-entra"/);
  assert.match(detail, /id="grana-sai"/);
  assert.doesNotMatch(summary, /id="summary-share-actions"/);
  assert.match(summary, /id="summary-distribution"/);
  assert.match(summary, /visibleDetailPeople\.forEach/);
  assert.match(summary, /href="\/whatsapp\//);
  assert.match(summary, /href="\/share\//);
  assert.match(socialRoutes, /router\.get\('\/whatsapp\/:year\/:month\/:personId'/);
  assert.match(socialRoutes, /router\.post\('\/whatsapp\/send-summary'/);
  assert.match(whatsapp, /html2canvas/);
  assert.match(whatsapp, /downloadReceipt/);
  assert.match(whatsapp, /sendWhatsappSummary|send-summary/);
});

test('7.3.1 offline page is sober but keeps recovery and local context', () => {
  const html = read('public/offline.html');
  assert.match(html, /id="retryButton"/);
  assert.match(html, /id="lastPageButton"/);
  assert.match(html, /acerttapay:last-visit/);
  assert.match(html, /acerttapay:offline-draft-summary/);
  assert.match(html, /id="networkStatus"/);
  assert.doesNotMatch(html, /piggyScene|coinButton|Cofrinho da paci\u00eancia/);
});

test('7.3.1 applies the brand to standalone login, setup, lock and privacy pages', () => {
  for (const rel of ['views/login_oauth.ejs','views/setup.ejs','views/lock.ejs','views/privacy-policy.ejs']) {
    const page = read(rel);
    assert.match(page, /op-rebrand-v73/, rel);
    assert.match(page, /href="\/rebrand\.css"/, rel);
    assert.match(page, /content="#f6f8f7"/, rel);
  }
  for (const rel of ['views/login_oauth.ejs','views/setup.ejs','views/lock.ejs']) {
    assert.match(read(rel), /src="\/brand-mark\.svg"/, rel);
  }
});
