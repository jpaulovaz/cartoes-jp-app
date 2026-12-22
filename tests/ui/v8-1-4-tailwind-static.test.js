'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const stylesheet = read('public/tailwind-utilities-v3.css');
const config = require('../../tailwind.config.cjs');

// The palette's single source of truth is the existing EJS include.
test('8.1.4: compiled palette and visual tokens match existing theme', () => {
  assert.equal(config.darkMode, 'class');
  for (const color of ['ap-neutral', 'ap-accent', 'ap-positive']) {
    assert.ok(config.theme.extend.colors[color]);
  }
  assert.equal(config.theme.extend.colors['ap-accent']['600'], '#078c78');
  assert.match(stylesheet, /\.dark\\:text-ap-neutral-200/);
  assert.match(stylesheet, /\.text-ap-neutral-800/);
  assert.match(stylesheet, /\.bg-ap-neutral-900/);
  assert.match(stylesheet, /\.shadow-soft/);
  assert.match(stylesheet, /@keyframes spin/);
});

test('8.1.4: all runtime CDN and injected tailwind config removed', () => {
  for (const file of ['views/partials/header.ejs', 'views/login_oauth.ejs', 'views/lock.ejs', 'views/privacy-policy.ejs']) {
    const source = read(file);
    assert.doesNotMatch(source, /cdn\.tailwindcss\.com|tailwind\.config\s*=/, file);
    assert.match(source, /href="\/tailwind-utilities-v3\.css\?v=8\.1\.4"/, file);
    assert.ok(source.indexOf('tailwind-utilities-v3.css') < source.indexOf('href="/app.css"'), 'Tailwind must load before app.css');
  }
  assert.doesNotMatch(read('views/setup.ejs'), /cdn\.tailwindcss\.com|tailwind\.config\s*=/);
});

test('8.1.4: dynamically created dialogs, toasts and mobile utilities included', () => {
  const expected = [
    '.fixed', '.inset-0', '.hidden', '.overflow-hidden', '.max-w-4xl',
    '.backdrop-blur-sm', '.rounded-2xl', '.animate-spin',
    '.hover\\:bg-red-700', '.dark\\:bg-ap-neutral-900',
    '.dark\\:text-ap-positive-100', '.text-ap-neutral-700'
  ];
  expected.forEach((cls) => assert.ok(stylesheet.includes(cls), `Missing compiled CSS utility: ${cls}`));
});

test('8.1.4: PWA, lockfile and build artifacts consistent', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const sw = read('public/sw.js');
  assert.equal(pkg.version, '8.1.4');
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  assert.match(sw, /v8\.1\.4-tailwind-static1/);
  assert.match(sw, /'\/tailwind-utilities-v3\.css\?v=8\.1\.4'/);
  assert.match(read('assets/tailwind.input.css'), /@tailwind utilities/);
  assert.match(read('scripts/build-tailwind-static.sh'), /tailwindcss v3\.4\.19/);
});
