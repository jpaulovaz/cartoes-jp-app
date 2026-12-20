'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('7.4.2: WhatsApp mobile mostra todas as ações em linhas visíveis, sem rolagem horizontal', () => {
  const css = read('public/app.css');
  const view = read('views/whatsapp.ejs');
  const rule = css.match(/\/\* \/whatsapp: actions must never[\s\S]*?html\[data-op-ui="v4"\] \.op-chip-nav \{/);
  assert.ok(rule, 'Regra responsiva específica de /whatsapp não encontrada');
  assert.match(rule[0], /\.op-whatsapp-screen-v5 \.op-social-share-hero__actions \{[\s\S]*?display: grid;[\s\S]*?grid-template-columns: minmax\(0, 1fr\);[\s\S]*?overflow: visible;/);
  assert.match(rule[0], /\.op-social-share-hero__actions > :is\(a, button\) \{[\s\S]*?width: 100%;[\s\S]*?min-width: 0;[\s\S]*?min-height: 48px;/);
  assert.match(view, /id="btnPng"/);
  assert.match(view, /id="btnEvolution"/);
  assert.match(view, /<% if \(person\.phone\) \{ %>/);
  assert.match(view, /op-social-share-hero__actions/);
});

test('7.4.2: atalhos de compartilhamento não anunciam WhatsApp para quem não pode enviar', () => {
  for (const rel of ['views/partials/header.ejs', 'views/partials/footer.ejs']) {
    const view = read(rel);
    assert.match(view, /<strong>Compartilhar resumo<\/strong><small>Imagem e resumo por pessoa<\/small>/);
    assert.doesNotMatch(view, /<small>Imagem e WhatsApp<\/small>/);
    assert.match(view, /#summary-distribution/);
  }
});

test('7.4.2: autorização do envio permanece obrigatória no backend', () => {
  const service = read('src/services/socialShare.service.js');
  const routes = read('src/routes/socialShare.routes.js');
  assert.match(service, /async function getWhatsappPage\([\s\S]*?if \(!repository\.isAdminUser\(userId\)\) \{/);
  assert.match(service, /async function sendWhatsappSummary\([\s\S]*?if \(!repository\.isAdminUser\(userId\)\) \{\s*return \{ status: 403/);
  assert.match(routes, /router\.post\('\/whatsapp\/send-summary', deps\.ensureAuthenticated/);
  assert.match(read('public/sw.js'), /v8\.0\.35-global-rich-select1/);
});
