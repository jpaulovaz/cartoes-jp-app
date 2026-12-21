'use strict';
const { assertReleaseMetadata } = require('../helpers/releaseMetadata');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root,file),'utf8');

test('8.0.76: PWA central cobre viewport inteiro, sem offsets dinamicos das barras', () => {
  const css = read('public/app.css');
  const app = read('public/app.js');
  const block = css.slice(css.indexOf('/* Smartphone/PWA: Central ocupa'),css.indexOf('body.op-device-phone .ap-alert-backdrop'));
  assert.match(block,/body\.op-device-phone \.ap-alert-overlay\s*\{\s*inset:\s*0\s*;/);
  assert.match(block,/height:\s*100dvh;/);
  assert.match(block,/background:\s*var\(--ap-bg\);/);
  assert.doesNotMatch(app,/updateMobileBounds|--ap-alert-top|--ap-alert-bottom|--ap-alert-width/);
  assert.match(app,/panel\.setAttribute\('aria-modal', 'true'\)/);
});

test('8.0.76: switch mantem geometria de Configuracoes sem pseudo-elementos adicionais', () => {
  const css = read('public/app.css');
  const html = read('views/partials/header.ejs');
  const start = css.indexOf('.ap-alert-header .setting-switch.ap-alert-switch');
  const stop = css.indexOf('.ap-alert-header .ap-alert-switch[data-push-state=',start);
  const styles = css.slice(start,stop);
  assert.match(styles,/min-width:\s*39px/);
  assert.match(styles,/max-width:\s*39px/);
  assert.match(styles,/min-height:\s*23px/);
  assert.match(styles,/max-height:\s*23px/);
  assert.match(styles,/::before,[\s\S]*?::after\s*\{\s*content:\s*none/);
  assert.match(css,/body\.op-device-phone \.ap-alert-header-toggle__label\s*\{ display: none;/);
  assert.match(html,/role="switch" aria-checked="false" aria-label="Ativar alertas neste aparelho"/);
  assert.match(html,/data-push-status-compact="1"/);
});

test('8.0.76: gestos, filtro reduzido e retorno por botao permanecem', () => {
  const css = read('public/app.css');
  const app = read('public/app.js');
  const html = read('views/partials/header.ejs');
  assert.match(html,/data-notification-center-close aria-label="Voltar à página anterior"/);
  assert.match(app,/if \(dx < -38\) setSwipeRevealed\(shell, true\)/);
  assert.match(app,/updateUnreadAfterDelete\(shell\)/);
  assert.match(app,/if \(event\.key !== 'Tab'\) return/);
  assert.match(css,/body\.op-device-phone \.ap-alert-filter\[data-notification-filter="actions"\]/);
  assert.match(css,/body\.op-device-phone \.ap-alert-footer/);
});

test('8.0.76: versionamento e SW atualizados', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assertReleaseMetadata();
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
  assertReleaseMetadata();
});
