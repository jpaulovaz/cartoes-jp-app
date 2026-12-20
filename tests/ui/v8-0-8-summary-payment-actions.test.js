'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createSummaryRepository } = require('../../src/repositories/summary.repository');
const { createSummaryService } = require('../../src/services/summary.service');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

function fixture() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`
    CREATE TABLE card_statements (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, card_id INTEGER NOT NULL,
      month INTEGER NOT NULL, year INTEGER NOT NULL, computed_due_date TEXT,
      override_due_date TEXT, paid_cents INTEGER NOT NULL, created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL, UNIQUE(card_id, month, year)
    );
    CREATE TABLE person_payments (
      id INTEGER PRIMARY KEY, user_id INTEGER NOT NULL, person_id INTEGER NOT NULL,
      month INTEGER NOT NULL, year INTEGER NOT NULL, paid_cents INTEGER NOT NULL,
      created_at TEXT NOT NULL, updated_at TEXT NOT NULL, UNIQUE(person_id, month, year)
    );
  `);
  const db = {
    prepare: (sql) => raw.prepare(sql),
    transaction: (callback) => (...args) => {
      raw.exec('BEGIN IMMEDIATE');
      try {
        const result = callback(...args);
        raw.exec('COMMIT');
        return result;
      } catch (error) {
        raw.exec('ROLLBACK');
        throw error;
      }
    }
  };
  let closed = false;
  const deps = {
    db, parseMonthYear: (month, year) => ({ month: Number(month), year: Number(year) }),
    isMonthClosed: () => closed, getMonthLockMessage: () => 'Competência fechada.',
    getCards: (userId) => userId === 1 ? [{ id: 5, due_day: 15, holiday_scope: 'BR' }] : [],
    getPeopleAll: (userId) => userId === 1 ? [{ id: 7 }] : [],
    computeDueDate: () => '2027-01-15', nowIso: () => '2026-12-19T00:00:00.000Z'
  };
  const repository = createSummaryRepository(deps);
  const service = createSummaryService({ repository });
  const card = (payment_action, expected_cents, amount_cents) => service.saveCardPaymentActionAsync(1,
    { year: 2026, month: 12 }, { card_id: '5', payment_action, expected_cents, amount_cents });
  const person = (payment_action, expected_cents, amount_cents) => service.savePersonPaymentActionAsync(1,
    { year: 2026, month: 12 }, { person_id: '7', payment_action, expected_cents, amount_cents });
  return { raw, service, card, person, close: () => { closed = true; } };
}

test('8.0.8: pagamento parcial soma centavos sem duplicar POST repetido, mantendo vencimento', () => {
  const f = fixture();
  try {
    assert.deepEqual(f.card('add', '0', '30000').body, { ok: true, paid_cents: 30000 });
    f.raw.prepare("UPDATE card_statements SET override_due_date = '2027-01-20'").run();
    assert.equal(f.card('add', '30000', '10000').body.paid_cents, 40000);
    assert.equal(f.card('add', '30000', '10000').status, 409);
    assert.equal(f.raw.prepare('SELECT paid_cents FROM card_statements').get().paid_cents, 40000);
    assert.equal(f.raw.prepare('SELECT override_due_date FROM card_statements').get().override_due_date, '2027-01-20');
    assert.equal(f.card('replace', '40000', '15000').body.paid_cents, 15000);
    assert.equal(f.card('zero', '15000').body.paid_cents, 0);
  } finally { f.raw.close(); }
});

test('8.0.8: recebimento soma, substitui e zera sem alterar outro registro', () => {
  const f = fixture();
  try {
    assert.equal(f.person('add', '0', '1499').body.paid_cents, 1499);
    assert.equal(f.person('add', '1499', '1').body.paid_cents, 1500);
    assert.equal(f.person('add', '1499', '1').status, 409);
    assert.equal(f.person('replace', '1500', '500').body.paid_cents, 500);
    assert.equal(f.person('zero', '500').body.paid_cents, 0);
    assert.equal(f.raw.prepare('SELECT COUNT(*) AS count FROM person_payments').get().count, 1);
    assert.equal(f.raw.prepare('SELECT paid_cents FROM person_payments').get().paid_cents, 0);
  } finally { f.raw.close(); }
});

test('8.0.8: validade do valor, vinculo com usuario e fechamento protegem o backend', () => {
  const f = fixture();
  try {
    assert.equal(f.card('add', '0', '0').status, 400);
    assert.equal(f.card('replace', '0', '').status, 400);
    assert.equal(f.card('add', '0', '-1').status, 400);
    assert.equal(f.card('add', '0', '9007199254740992').status, 400);
    assert.equal(f.card('add', '9007199254740991', '1').status, 400);
    assert.equal(f.card('unknown', '0', '100').status, 400);
    assert.equal(f.service.saveCardPaymentActionAsync(1,{month:12,year:2026}, {
      card_id: 999, payment_action:'add',expected_cents:0,amount_cents:100
    }).status, 404);
    assert.equal(f.service.savePersonPaymentActionAsync(2,{month:12,year:2026}, {
      person_id: 7, payment_action:'add',expected_cents:0,amount_cents:100
    }).status, 404);
    f.close();
    assert.equal(f.card('add', '0', '100').status, 423);
    assert.equal(f.person('add', '0', '100').status, 423);
    assert.equal(f.raw.prepare('SELECT COUNT(*) AS count FROM card_statements').get().count, 0);
    assert.equal(f.raw.prepare('SELECT COUNT(*) AS count FROM person_payments').get().count, 0);
  } finally { f.raw.close(); }
});

test('8.0.8: zerar sem pagamento registrado nao cria registros vazios', () => {
  const f = fixture();
  try {
    assert.equal(f.card('zero', '0').body.paid_cents, 0);
    assert.equal(f.person('zero', '0').body.paid_cents, 0);
    assert.equal(f.raw.prepare('SELECT COUNT(*) AS count FROM card_statements').get().count, 0);
    assert.equal(f.raw.prepare('SELECT COUNT(*) AS count FROM person_payments').get().count, 0);
  } finally { f.raw.close(); }
});

test('8.0.8: a interface preserva edicao de vencimento e exibe os quatro comandos em ambos pagamentos', () => {
  const ejs = read('views/summary.ejs');
  const app = read('public/app.js');
  const css = read('public/app.css');
  for (const action of ['add','replace','zero']) {
    assert.equal((ejs.match(new RegExp(`data-summary-payment-action="${action}"`, 'g')) || []).length, 2);
  }
  assert.equal((ejs.match(/data-summary-edit-cancel/g) || []).length, 3);
  assert.equal((ejs.match(/data-summary-edit-save/g) || []).length, 1, 'data de vencimento permanece com salvamento simples');
  assert.equal((ejs.match(/data-summary-current-value/g) || []).length, 2);
  assert.match(app, /input\.value = editor\.dataset\.summaryKind === 'card-due' \? \(editor\.dataset\.committedValue \|\| ''\) : ''/);
  assert.match(app, /payment_action: action,[\s\S]*?expected_cents: expectedCents/);
  assert.match(app, /result\.paid_cents/);
  assert.match(read('src/routes/summary.routes.js'), /cards\/payment-action/);
  assert.match(read('src/routes/summary.routes.js'), /people\/payment-action/);
  assert.match(app, /syncSummaryPanels\(root\)/);
  assert.match(css, /\.op-summary-edit-actions--payment/);
  assert.match(css, /@media \(min-width: 360px\) and \(max-width: 767px\)/);
});

test('8.0.8: release e cache PWA combinam', () => {
  assert.equal(JSON.parse(read('package.json')).version, '8.0.35');
  assert.equal(JSON.parse(read('package-lock.json')).packages[''].version, '8.0.35');
  assert.match(read('public/sw.js'), /v8\.0\.35-global-rich-select1/);
  assert.match(read('docs/releases/8.0.8.md'), /Somar/);
});

test('8.0.8: abertura vazia, clique de Somar e Zerar, retorno ao estado de leitura', async () => {
  const vm = require('node:vm');
  const app = read('public/app.js');
  const start = app.indexOf('(function () {\n  const brlFormatter =', app.indexOf('window.OPMoneyMask'));
  const end = app.indexOf('\n})();', start) + '\n})();'.length;
  assert.ok(start > 0 && end > start);
  const handlers = {};
  const element = () => ({
    dataset: {}, style: {}, textContent: '', disabled: false, hidden: false,
    classList: { toggle() {} },
    addEventListener(type, fn) { this.events = this.events || {}; this.events[type] = fn; },
    fire(type) { return this.events?.[type]?.(); }
  });
  const input = { ...element(), value: 'R$ 300,00', type: 'text', focus() {} };
  const display = { ...element(), hidden: false };
  const controls = { ...element(), hidden: true };
  const amount = element();
  const current = element();
  const pencil = element();
  const buttons = ['add', 'replace', 'zero'].map((action) => ({ ...element(), dataset: { summaryPaymentAction: action } }));
  const cancel = element();
  const feedback = element();
  const node = element();
  const map = {
    '[data-summary-edit-display]': display,
    '[data-summary-edit-controls]': controls,
    '[data-summary-edit-value]': amount,
    '[data-summary-current-value]': current,
    '[data-summary-edit-trigger]': pencil,
    '[data-summary-edit-cancel]': cancel,
    '[data-summary-edit-feedback]': feedback
  };
  const row = {
    dataset: { cardId: '5' },
    getAttribute: (key) => key === 'data-total-cents' ? '60000' : '5',
    querySelector: (selector) => selector === '[data-summary-card-paid]' ? input : null
  };
  const editor = {
    dataset: { summaryKind: 'card-paid' },
    querySelector(selector) {
      if (selector.startsWith('input[data-summary-card-due]')) return input;
      return map[selector] || null;
    },
    querySelectorAll(selector) {
      if (selector === '[data-summary-payment-action]') return buttons;
      if (selector.includes('[data-summary-edit-save]')) return [...buttons, cancel];
      return [];
    },
    closest: () => row
  };
  const root = {
    dataset: { month: '12', year: '2026' },
    querySelectorAll(selector) {
      if (selector === '[data-summary-editor]') return [editor];
      if (selector === '[data-summary-card-row]') return [row];
      return [];
    },
    querySelector: () => node
  };
  let currentCents = 30000;
  const posts = [];
  const fetchMock = async (url, options) => {
    assert.match(url, /\/cards\/payment-action$/);
    const data = Object.fromEntries(new URLSearchParams(options.body));
    posts.push(data);
    const expected = Number(data.expected_cents);
    if (expected !== currentCents) return { ok: false, status: 409, json: async () => ({ error: 'Valor mudou.' }) };
    currentCents = data.payment_action === 'add' ? currentCents + Number(data.amount_cents)
      : (data.payment_action === 'zero' ? 0 : Number(data.amount_cents));
    return { ok: true, status: 200, json: async () => ({ ok: true, paid_cents: currentCents }) };
  };
  let onReady;
  vm.runInNewContext(app.slice(start, end), {
    Intl, URLSearchParams, fetch: fetchMock,
    document: {
      querySelector: () => root,
      addEventListener(type, fn) { if (type === 'DOMContentLoaded') onReady = fn; }
    }
  }, { timeout: 2500 });
  assert.ok(onReady);
  onReady();
  pencil.fire('click');
  assert.equal(input.value, '', 'campo abre vazio');
  assert.equal(buttons[0].disabled, true, 'somar fica bloqueado sem lancamento');
  assert.equal(buttons[1].disabled, true, 'substituir fica bloqueado sem lancamento');
  assert.equal(buttons[2].disabled, false, 'zerar nao exige digitacao');
  input.value = 'R$ 100,00';
  input.fire('input');
  assert.equal(buttons[0].disabled, false);
  await buttons[0].fire('click');
  assert.equal(currentCents, 40000);
  assert.equal(posts[0].payment_action, 'add');
  assert.equal(posts[0].expected_cents, '30000');
  assert.equal(posts[0].amount_cents, '10000');
  assert.equal(controls.hidden, true, 'volta ao modo de leitura apos confirmacao');
  assert.match(amount.textContent, /400,00/);
  pencil.fire('click');
  assert.equal(input.value, '');
  await buttons[2].fire('click');
  assert.equal(currentCents, 0);
  assert.equal(posts[1].payment_action, 'zero');
  assert.equal(posts[1].expected_cents, '40000');
  pencil.fire('click');
  assert.equal(input.value, '');
  cancel.fire('click');
  assert.equal(posts.length, 2, 'cancelar nao envia requisicao');
});
