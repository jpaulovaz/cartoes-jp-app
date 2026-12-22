'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function hash(rel) {
  return crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, rel))).digest('hex');
}

function balancedEjs(text) {
  const opens = (text.match(/<%/g) || []).length;
  const closes = (text.match(/%>/g) || []).length;
  return opens === closes;
}

test('8.0.85 preserva os contratos da página bancária sem congelar seu layout', () => {
  const bank=read('views/bank-account.ejs');
  assert.match(bank,/ap-bank-heading__icon/);
  assert.match(bank,/ap-bank-account-scope/);
  assert.match(bank,/ap-bank-account-logo/);
  assert.match(bank,/bank\.accountDistribution/);
  assert.match(bank,/ap-bank-section-title/);
});

test('8.0.0 mantém apenas o compartilhamento Pluggy por final na Central', () => {
  const view = read('views/pluggy-shares.ejs');
  assert.match(view, /Reconciliar compras/);
  assert.match(view, /Final <%= rule\.last4 %>/);
  assert.doesNotMatch(view, /Compartilhamento por cartão local/i);
  assert.doesNotMatch(view, /Convite para compartilhar cartão/i);
  assert.ok(balancedEjs(view));
});

test('8.0.0 expõe ações mínimas de compartilhamento em /month', () => {
  const view = read('views/month.ejs');
  assert.match(view, /Recebida de:/);
  assert.match(view, /Enviar compra/);
  assert.match(view, /Contestar compra/);
  assert.match(view, /Reenviar compra/);
  assert.match(view, /Somente selecionadas/);
  assert.match(view, /Incluir próximas parcelas\/recorrências/);
  assert.ok(balancedEjs(view));
});

test('8.0.0 protege compras recebidas no backend e evita segundo salto', () => {
  const server = read('server.runtime.js');
  const service = read('src/sharing/service.js');
  assert.match(server, /purchaseSharingService\.getProjectionByRecipientTxn/);
  assert.match(read('views/month.ejs'), /!item\.received_share/);
  assert.match(service, /Uma compra recebida pode ter rateio local, mas nunca cria um segundo salto/);
  assert.match(service, /repo\.getProjectionByRecipientTxn\(ownerUserId, source\.id\)/);
});

test('8.0.0 cartão virtual não entra em seletores manuais ou Pluggy', () => {
  const links = read('src/pluggy/links.js');
  const cardsRepository = read('src/repositories/cards.repository.js');
  const cardsService = read('src/services/cards.service.js');
  assert.match(links, /purchase_share_synthetic_cards/);
  assert.match(links, /s\.card_id IS NULL/);
  assert.match(cardsRepository + cardsService, /purchase_share_synthetic_cards/);
});

test('8.0.0 rotas novas usam CSRF e dry-run separado de execução', () => {
  const routes = read('src/routes/purchaseSharing.routes.js');
  assert.match(routes, /timingSafeEqual/);
  assert.match(routes, /\/sharing\/history\/preview/);
  assert.match(routes, /\/sharing\/history\/execute/);
  assert.match(routes, /reconcile\/preview/);
  assert.match(routes, /reconcile\/execute/);
  assert.match(routes, /csrf, controller\.historicalExecute/);
  assert.match(routes, /csrf, controller\.reconcileExecute/);
});

test('8.0.0 migration é aditiva e mantém tabelas antigas fora do schema novo', () => {
  const schema = read('src/sharing/schema-v800.js');
  for (const table of [
    'purchase_share_projections',
    'purchase_share_events',
    'purchase_share_synthetic_cards',
    'purchase_share_card_mappings',
    'purchase_share_pluggy_rules',
    'purchase_share_future_blocks'
  ]) assert.match(schema, new RegExp(`CREATE TABLE IF NOT EXISTS ${table}`));
  assert.doesNotMatch(schema, /DROP TABLE|DELETE FROM local_card_shares|DELETE FROM pluggy_card_ending_shares/i);
});

for (const rel of [
  'views/sharing-duplicate.ejs',
  'views/sharing-contest.ejs',
  'views/sharing-resend.ejs',
  'views/month.ejs',
  'views/cards.ejs',
  'views/pluggy-account.ejs'
]) {
  test(`8.0.0 mantém delimitadores EJS balanceados em ${rel}`, () => {
    assert.ok(balancedEjs(read(rel)), `${rel} tem delimitadores EJS desequilibrados`);
  });
}
