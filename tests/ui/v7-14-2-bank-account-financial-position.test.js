'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const { cardPositionFromSummary } = require('../../src/services/bankAccounts.service');

test('7.14.2: posicao usa saldo menos cartoes em aberto mais previsao a receber, excluindo self', () => {
  const result = cardPositionFromSummary({
    people: [
      { id: 1, profile_kind: 'self', is_owner: 1 },
      { id: 2, profile_kind: 'contact' },
      { id: 3, profile_kind: 'contact' }
    ],
    cardsPanel: [
      { total_cents: 100000, paid_cents: 25000 },
      { total_cents: 50000, paid_cents: 60000 }
    ],
    personPanel: [
      { person_id: 1, total_cents: 40000, paid_cents: 0 },
      { person_id: 2, total_cents: 35000, paid_cents: 15000 },
      { person_id: 3, total_cents: 20000, paid_cents: 20000 }
    ]
  }, 30000);

  assert.deepEqual(result, {
    cardsTotalCents: 150000,
    cardsPaidCents: 75000,
    cardsOpenCents: 75000,
    expectedReceivableCents: 20000,
    positionAfterCardsCents: -25000
  });
});

test('7.14.2: saldo final nao subtrai novamente cartao ja pago nem soma valor de pessoa ja recebido', () => {
  const result = cardPositionFromSummary({
    people: [{ id: 1, is_self: 1 }, { id: 2 }],
    cardsPanel: [{ total_cents: 120000, paid_cents: 120000 }],
    personPanel: [
      { person_id: 1, total_cents: 70000, paid_cents: 0 },
      { person_id: 2, total_cents: 50000, paid_cents: 50000 }
    ]
  }, 64000);
  assert.equal(result.cardsOpenCents, 0);
  assert.equal(result.expectedReceivableCents, 0);
  assert.equal(result.positionAfterCardsCents, 64000);
});

test('7.14.2: Conta Bancaria reutiliza a mesma fonte de verdade financeira do summary', () => {
  const service = read('src/services/bankAccounts.service.js');
  const runtime = read('server.runtime.js');
  assert.match(runtime, /createBankAccountsService\(\{ db, buildMonthlyReviewViewModel \}\)/);
  assert.match(service, /buildMonthlyReviewViewModel\(userId,mon,year,\{includeAnalytics:false\}\)/);
  assert.match(service, /cardPositionFromSummary\(monthlyReview,summary\.totalBalanceCents\)/);
  assert.match(service, /cardPosition\.cardsTotalCents\/metrics\.analytic_credits/);
  assert.doesNotMatch(service, /const cardShare=repository\.ownerCardShare/);
});

test('7.14.2: card mostra composicao aprovada e picklist usa componente padrao', () => {
  const view = read('views/bank-account.ejs');
  assert.match(view, /Saldo atual em contas/);
  assert.match(view, /Cartões ainda em aberto/);
  assert.match(view, /Previsão de valores a receber/);
  assert.match(view, /bank\.expectedReceivableCents/);
  assert.match(view, /select name="account" data-op-rich-select/);
  assert.match(view, /data-rich-icon="<%= a\.logoPath %>"/);
  assert.match(view, /data-rich-meta=/);
});

test('7.14.2: horario exibido ao lado do banco vem do lastUpdatedAt persistido do Item Pluggy', () => {
  const repository = read('src/repositories/bankAccounts.repository.js');
  const view = read('views/bank-account.ejs');
  assert.match(repository, /i\.remote_updated_at AS institution_remote_updated_at/);
  assert.match(view, /pluggyUpdateLabel\(a\.institution_remote_updated_at\)/);
  assert.match(view, /Atualizado/);
  assert.doesNotMatch(view, /pluggyUpdateLabel\(a\.last_success_at\)/);
});
