const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('6.2.1 restores payment details in shared WhatsApp image', () => {
  const card = read('views/partials/share-summary-card.ejs');
  assert.match(card, /Situação do pagamento/);
  assert.match(card, /Pagamento parcial/);
  assert.match(card, /Pagamento concluído/);
  assert.match(card, /Já pago/);
  assert.match(card, /Falta pagar/);
  assert.match(card, /Pix desta vez/);
  assert.match(card, /normalizedRemainingCents/);
  const runtime = read('server.runtime.js');
  assert.match(runtime, /state: resolveStatementShareState\(\{ paidCents, remainingCents: amountCents \}\)/);
});

test('6.2.1 integrates summary header into desktop shell without redundant shortcuts', () => {
  const summary = read('views/summary.ejs');
  const css = read('public/app.css');
  assert.match(summary, /op-summary-hero-integrated/);
  assert.doesNotMatch(summary, />\s*Insights\s*</);
  assert.doesNotMatch(summary, />\s*Compras\s*</);
  assert.match(css, /Summary desktop integration/);
  assert.match(css, /grid-template-columns:\s*minmax\(0, \.88fr\) minmax\(0, 1\.12fr\)/);
});

test('6.2.1 shows selected month participants as avatars with first-name labels', () => {
  const month = (read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs'));
  assert.match(month, /data-month-participant-avatars/);
  assert.match(month, /getParticipantPhotoUrl\(person\)/);
  assert.match(month, /getParticipantInitials\(person\)/);
  assert.match(month, /participantLabel/);
});
