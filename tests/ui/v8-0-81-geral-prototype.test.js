'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const home = read('views/home.ejs');
const month = read('views/partials/geral-month-card.ejs');
const cards = read('views/partials/geral-card-rows.ejs');
const actions = read('views/partials/geral-period-actions.ejs');
const detail = read('views/detalhamento.ejs');
const css = read('public/geral-v81.css');

test('8.0.81: a nova Visão Mensal é a estrutura principal, sem contagem redundante no título', () => {
  assert.match(home, /<main class="[^"]*ap-g81"/);
  assert.match(home, /<h1>Panorama mensal<\/h1>/);
  assert.doesNotMatch(home, /competências no radar|itens no radar/i);
  assert.match(home, /data-geral-section=/);
  assert.match(home, /data-geral-periods/);
  assert.match(home, /geral-month-card/);
});

test('8.0.81: o mês vigente preserva os seis indicadores financeiros originais e progresso', () => {
  for (const amount of ['total_cents', 'paid_cents', 'remaining_cents', 'gathered_cents', 'receivable_cents', 'cash_cents']) {
    assert.ok(month.includes(`formatBRLFromCents(sm.${amount})`), amount);
  }
  assert.match(month, /sm\.percent_paid/);
  assert.match(month, /class="featured"/);
  assert.match(month, /aria-valuenow="<%= sm\.percent_paid %>"/);
});

test('8.0.81: competências passadas, futuras e fechadas continuam acessíveis e expansíveis', () => {
  for (const kind of ['current', 'past', 'future', 'closed']) assert.ok(home.includes(kind), kind);
  assert.match(month, /<details class="period-card"/);
  assert.match(month, /<details class="g81-feature-disclosure"/);
  assert.match(home, /data-geral-load-more/);
  assert.match(home, /data-offset="<%= section\.groups\.length %>"/);
});

test('8.0.81: ações reais de compras, resumo, análises e envio por e-mail não foram substituídas', () => {
  for (const href of ['/month/', '/summary/', '/analytics/']) assert.ok(actions.includes(href));
  assert.match(actions, /data-monthly-summary-email-open/);
  assert.match(home, /include\('partials\/manual-purchase-desktop'/);
  assert.match(read('views/partials/manual-purchase-desktop.ejs'), /id="<%= modalId %>"/);
  assert.match(home, /data-manual-modal-open/);
  assert.match(home, /include\("partials\/monthly-email-summary-modal"\)/);
});

test('8.0.81: cartões exibem bandeira real, origem, final, valores e consulta filtrada', () => {
  assert.match(cards, /getCardBrandMeta\(card\.display_brand \|\| card\.card_brand \|\| card\.brand\)/);
  assert.match(cards, /brand\.asset/);
  assert.match(cards, /card\.last4/);
  assert.match(cards, /card\.pluggy_linked/);
  assert.match(cards, /card\.synthetic_card/);
  assert.match(cards, /formatBRLFromCents\(card\.import_total\)/);
  assert.match(cards, /f_card=<%= encodeURIComponent\(card\.card_name\) %>/);
});

test('8.0.81: exclusão financeira depende de competência aberta e confirmação explícita', () => {
  assert.match(cards, /if \(group\.isClosed\)/);
  assert.match(cards, /data-confirm-prompt/);
  assert.match(cards, /data-confirm-phrase="Quero apagar"/);
  assert.match(cards, /action="\/geral\//);
  assert.match(cards, /data-geral-card-id/);
});

test('8.0.81: ajustes PWA e cache seguem a versão, sem novo CSS global', () => {
  const sw = read('public/sw.js');
  const header = read('views/partials/header.ejs');
  const script = read('public/geral-v81.js');
  for (const width of ['max-width:820px', 'max-width:620px', 'max-width:365px']) assert.ok(css.includes(width), width);
  assert.match(header, /href="\/geral-v81\.css\?v=8\.0\.81"/);
  assert.match(home, /src="\/geral-v81\.js"/);
  assert.match(script, /scrollIntoView/);
  assert.match(sw, /v8\.1\.4-tailwind-static1/);
  assert.match(sw, /\/geral-v81\.css\?v=8\.0\.81/);
  assert.match(sw, /\/geral-v81\.js/);
});

test('8.0.81: chip aberto de Detalhamento removido, indicador fechado preservado', () => {
  assert.doesNotMatch(detail, /Mês em edição/);
  assert.match(detail, /if \(isClosed\) \{ %>[\s\S]*?dv80-month-state is-closed/);
  assert.match(detail, /Mês fechado/);
  assert.match(detail, /toggleLock\('open'\)/);
});

test('8.0.81: versão e lockfile sincronizados', () => {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version, '8.1.4');
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
});
