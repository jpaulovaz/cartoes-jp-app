'use strict';





const test = require('node:test');


const assert = require('node:assert/strict');


const fs = require('node:fs');


const path = require('node:path');





const root = path.resolve(__dirname, '../..');


const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');


const topLevelViews = fs.readdirSync(path.join(root, 'views'))


  .filter((name) => name.endsWith('.ejs'))


  .sort();





const design = read('public/design-system.css');


const header = read('views/partials/header.ejs');


const app = read('public/app.js');


const sw = read('public/sw.js');





test('7.16.1 installs one canonical design system after the historical rebrand layer', () => {


  const pkg = JSON.parse(read('package.json'));


  const lock = JSON.parse(read('package-lock.json'));


  assert.equal(pkg.version, '8.0.50');


  assert.equal(lock.version, '8.0.50');


  assert.equal(lock.packages[''].version, '8.0.50');


  assert.match(header, /class="op-rebrand-v73 op-design-v716 /);


  assert.match(header, /data-ap-design="v7\.16"/);


  const rebrandIndex = header.indexOf('href="/rebrand.css"');


  const designIndex = header.indexOf('href="/design-system.css"');


  assert.ok(rebrandIndex >= 0 && designIndex > rebrandIndex, 'canonical stylesheet must load after rebrand.css');


  assert.match(design, /AcerttaPay 7\.16\.0 — canonical visual system/);


  assert.doesNotMatch(design, /!important/);


  for (const standalone of ['login_oauth.ejs', 'setup.ejs', 'lock.ejs', 'privacy-policy.ejs']) {


    const html = read(`views/${standalone}`);


    assert.match(html, /<body class="op-design-v716 /, `${standalone} does not activate the canonical system`);


    const baseIndex = html.indexOf('href="/rebrand.css"');


    const standaloneDesignIndex = html.indexOf('href="/design-system.css"');


    assert.ok(baseIndex >= 0 && standaloneDesignIndex > baseIndex, `${standalone} does not load the canonical stylesheet after rebrand.css`);


  }


});





test('7.16.1 scopes every migrated route while preserving bank-account as the immutable reference', () => {


  assert.ok(topLevelViews.length >= 28, `unexpected top-level route count: ${topLevelViews.length}`);


  const bank = read('views/bank-account.ejs');


  assert.doesNotMatch(bank, /ap-ui-screen|ap-ui-card/, 'bank-account must not consume the extracted design layer');


  assert.match(bank, /class="op-screen ap-bank-page mx-auto max-w-7xl space-y-4 pb-28" data-bank-account-v2/);


  for (const name of topLevelViews.filter((entry) => entry !== 'bank-account.ejs')) {


    const source = read(`views/${name}`);


    assert.match(source, /ap-ui-screen/, `${name} is outside the canonical screen contract`);


    const modifier = `ap-ui-screen--${name.replace(/\.ejs$/, '').replace(/_/g, '-')}`;


    assert.ok(source.includes(modifier), `${name} has no route-specific design scope`);


  }


});





test('7.16.1 extracts the bank-account language into route-neutral tokens and components', () => {


  for (const token of [


    '--ap-ui-page-title', '--ap-ui-section-title', '--ap-ui-body', '--ap-ui-meta',


    '--ap-ui-radius', '--ap-ui-control-radius', '--ap-ui-card-padding', '--ap-ui-section-gap'


  ]) assert.ok(design.includes(token), `missing canonical token: ${token}`);


  for (const contract of [


    '.ap-ui-card', '.ap-ui-page-header', '.ap-ui-page-title', '.ap-ui-empty-state',


    '.op-mobile-pro-home__balance', '.op-analytics-v6__card', '.op-network-person-card',


    '.op-import-panel-v5', '.op-settings-section', '.op-pluggy-panel-v6'


  ]) assert.ok(design.includes(contract), `missing visual coverage: ${contract}`);


  const cardMarkers = fs.readdirSync(path.join(root, 'views'), { withFileTypes: true })


    .filter((entry) => entry.isFile() && entry.name.endsWith('.ejs'))


    .reduce((total, entry) => total + (read(`views/${entry.name}`).match(/ap-ui-card/g) || []).length, 0);


  assert.ok(cardMarkers >= 77, `too few route surfaces migrated: ${cardMarkers}`);
  // Three route-local purchase forms are now one shared EJS partial.
  for(const name of ['home','detalhamento','month']) assert.match(read(`views/${name}.ejs`), /include\('partials\/manual-purchase-desktop'/);


});





test('7.16.1 keeps Desktop and Mobile/PWA as distinct geometries of the same system', () => {


  assert.match(design, /body\.op-design-v716\.op-device-large/);


  assert.match(design, /body\.op-design-v716\.op-device-phone/);


  assert.match(design, /@media \(orientation: landscape\)/);


  assert.match(design, /--ap-ui-page-title-mobile/);


  assert.match(design, /--ap-ui-card-padding-mobile/);


  assert.doesNotMatch(design, /\(pointer:\s*(?:coarse|fine)\)/);


  assert.doesNotMatch(design, /\(hover:\s*hover\)/);


});





test('7.16.1 removes arbitrary visual drift while preserving intentional artwork and legacy hooks', () => {


  const routeSources = topLevelViews.map((name) => read(`views/${name}`)).join('\n');


  assert.doesNotMatch(routeSources, /rounded-3xl|rounded-t-3xl/);


  assert.doesNotMatch(routeSources, /text-\[(?:9|10|10\.5|12|13)px\]/);


  assert.match(read('views/month.ejs'), /text-\[11px\] tracking-normal ap-ui-meta/);


  assert.doesNotMatch(read('views/partials/credit-card-front.ejs'), /ap-ui-card/);


  assert.match(read('public/app.css'), /\.op-credit-card-face\{[^}]*border-radius:1\.45rem/);


  assert.match(app, /ap-ui-empty-state/);


});





test('7.16.1 keeps semantic overlays elevated and rotates the PWA caches', () => {


  assert.match(design, /Purpose-specific elevation remains semantic/);


  assert.match(design, /\[role="dialog"\]/);


  assert.match(design, /\.op-rich-select-menu/);


  assert.match(sw, /acerttapay-static-v8\.0\.50-settings-prototype-complete1/);


  assert.match(sw, /acerttapay-runtime-v8\.0\.50-settings-prototype-complete1/);


  assert.match(sw, /'\/design-system\.css'/);


});


