'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const fs = require('node:fs');
const { DatabaseSync } = require('node:sqlite');
const { createFinancesRepository } = require('../../src/repositories/finances.repository');
const { createFinancesService } = require('../../src/services/finances.service');
const { expressionToCents } = require('../../src/financeExpression');

const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
function fixture() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`
    CREATE TABLE monthly_finances (
      id INTEGER PRIMARY KEY, user_id INTEGER, month INTEGER, year INTEGER,
      type TEXT, amount_mode TEXT, carry_key TEXT, description TEXT, amount_cents INTEGER,
      formula TEXT DEFAULT '', is_paid INTEGER DEFAULT 0, paid_at TEXT
    );
    CREATE TABLE monthly_finance_items (
      id INTEGER PRIMARY KEY, finance_id INTEGER, user_id INTEGER, item_date TEXT,
      item_source TEXT, amount_cents INTEGER, is_paid INTEGER, paid_at TEXT
    );
    CREATE TABLE monthly_finance_carry_exceptions (
      id INTEGER PRIMARY KEY, user_id INTEGER, carry_key TEXT, month INTEGER, year INTEGER,
      created_at TEXT, UNIQUE(user_id, carry_key, month, year)
    );
    CREATE TABLE closed_months (user_id INTEGER, month INTEGER, year INTEGER);
  `);
  const db = {
    prepare: (sql) => raw.prepare(sql),
    transaction: (callback) => (...args) => {
      raw.exec('BEGIN IMMEDIATE');
      try { const value = callback(...args); raw.exec('COMMIT'); return value; }
      catch (error) { raw.exec('ROLLBACK'); throw error; }
    }
  };
  const getFinanceByIdForUser = (userId, id) => raw.prepare('SELECT * FROM monthly_finances WHERE user_id = ? AND id = ?').get(userId,id);
  const deps = {
    db, isMonthClosed: (userId,month,year) => !!raw.prepare('SELECT 1 FROM closed_months WHERE user_id=? AND month=? AND year=?').get(userId,month,year),
    getFinanceByIdForUser,
    normalizeMonthlyFinanceCarryKey: (value) => String(value || '').trim(),
    getMonthLockMessage: () => 'Competência fechada.',
    nowIso: () => '2026-12-19T00:00:00Z',
    getFriendlyErrorMessage: (error) => error.message,
    getFriendlyErrorDetails: (error) => ({ status: 500, message: error.message })
  };
  const repository = createFinancesRepository(deps);
  const service = createFinancesService({ repository });
  const add = (id, month, year, amount=0, carry='family-a', mode='fixed') => raw.prepare(`
    INSERT INTO monthly_finances (id,user_id,month,year,type,amount_mode,carry_key,description,amount_cents,formula,is_paid)
    VALUES (?,1,?,?,'income',?,?,'Freela',?,'',0)
  `).run(id,month,year,mode,carry,amount);
  return { raw, repository, service, add, close: () => raw.close() };
}

test('8.0.9: matemática segura preserva centavos e suporta fórmulas e separadores brasileiros', () => {
  assert.equal(expressionToCents('1.234,56'), 123456);
  assert.equal(expressionToCents('2 * (120,50 + 5)'), 25100);
  assert.throws(() => expressionToCents('10/0'));
  assert.throws(() => expressionToCents('require("fs")'));
  assert.throws(() => expressionToCents('-1'));
});

test('8.0.9: somar, substituir e zerar valores únicos sem repetição nem edição de outro usuário', () => {
  const f=fixture();
  try {
    f.add(1, 1, 2026, 30000);
    const action=(act,expected,value,formula='') => f.service.fixedFinanceAmountAction(1,1,{
      action:act, expected_cents:expected, expected_formula:formula, value
    });
    assert.equal(action('add',30000,'100,25').body.amount_cents,40025);
    assert.equal(action('add',30000,'100,25').status,409);
    assert.equal(action('replace',40025,'2 * (100,25 + 5)','300.00 + (100,25)').body.amount_cents,21050);
    assert.equal(action('zero',21050,'','2 * (100,25 + 5)').body.amount_cents,0);
    assert.equal(f.service.fixedFinanceAmountAction(2,1, {action:'zero',expected_cents:0, expected_formula:''}).status,404);
  } finally { f.close(); }
});

test('8.0.9: exclusão em março preserva janeiro e fevereiro, remove março em diante e grava corte', () => {
  const f=fixture();
  try {
    f.add(1,1,2026,150000);f.add(2,2,2026);f.add(3,3,2026);f.add(4,4,2026);
    const preview=f.service.previewFinanceDeletion(1,3).body.preview;
    assert.equal(preview.future_count,1);
    assert.equal(f.service.deleteFinance(1,3,{expected_signature:preview.signature}).status,200);
    assert.deepEqual(f.raw.prepare('SELECT month FROM monthly_finances WHERE user_id=1 ORDER BY month').all().map(x=>x.month),[1,2]);
    assert.deepEqual(f.raw.prepare('SELECT month FROM monthly_finance_carry_exceptions WHERE user_id=1').all().map(x=>x.month),[3]);
    // A rotina de propagação tem de consultar todos os cortes anteriores ao mês em questão.
    const server=read('server.runtime.js');
    assert.match(server,/FROM monthly_finance_carry_exceptions\s+WHERE user_id = \? AND \(year < \? OR \(year = \? AND month <= \?\)\)/);
  } finally { f.close(); }
});

test('8.0.9: meses futuros fechados bloqueiam exclusão atômica (sem remoção parcial)', () => {
  const f=fixture();
  try {
    f.add(1,1,2026);f.add(2,2,2026);f.add(3,3,2026);
    f.raw.prepare('INSERT INTO closed_months VALUES (1,3,2026)').run();
    const preview=f.service.previewFinanceDeletion(1,2).body.preview;
    assert.deepEqual(preview.blocked_months,['03/2026']);
    assert.equal(f.service.deleteFinance(1,2,{expected_signature:preview.signature}).status,423);
    assert.equal(f.raw.prepare('SELECT COUNT(*) AS n FROM monthly_finances').get().n,3);
  } finally { f.close(); }
});

test('8.0.9: futuro preenchido exige confirmação expressa e prévia ainda válida', () => {
  const f=fixture();
  try {
    f.add(1,1,2026);f.add(2,2,2026,5000);f.add(3,3,2026);
    const preview=f.service.previewFinanceDeletion(1,1).body.preview;
    assert.equal(preview.populated_count,1);
    assert.equal(f.service.deleteFinance(1,1,{expected_signature:preview.signature}).status,409);
    f.raw.prepare('UPDATE monthly_finances SET amount_cents=7000 WHERE id=2').run();
    assert.equal(f.service.deleteFinance(1,1,{expected_signature:preview.signature,confirm_populated_future:true}).status,409);
    const latest=f.service.previewFinanceDeletion(1,1).body.preview;
    assert.equal(f.service.deleteFinance(1,1,{expected_signature:latest.signature,confirm_populated_future:true}).status,200);
  } finally { f.close(); }
});

test('8.0.9: alteração de valor recusada em competência fechada', () => {
  const f=fixture();
  try {
    f.add(1,1,2026,400);
    f.raw.prepare('INSERT INTO closed_months VALUES (1,1,2026)').run();
    assert.equal(f.service.fixedFinanceAmountAction(1,1,{action:'add', expected_cents:400,expected_formula:'',value:'100'}).status,423);
    assert.equal(f.raw.prepare('SELECT amount_cents FROM monthly_finances WHERE id=1').get().amount_cents,400);
  } finally { f.close(); }
});

test('8.0.9: cartões, compras e contas mostram instituição com fallback AcerttaPay; alertas ao final', () => {
  const view=read('views/detalhamento.ejs');
  const backend=read('server.runtime.js');
  const css=read('public/rebrand.css');
  assert.match(view,/card\.logo_path/);
  assert.match(view,/row\.logo_path/);
  assert.match(view,/account\.item_id/);
  assert.match(view,/this\.src='\/brand-mark\.svg'/);
  assert.match(backend,/dashboardLogoByCard/);
  assert.equal((view.match(/id="op-dashboard-alerts"/g)||[]).length,1);
  assert.ok(view.indexOf('id="op-dashboard-alerts"')<view.indexOf('id="financeDeleteModal"'),
    'na hierarquia aprovada, pendências precedem as ferramentas financeiras');
  assert.match(view,/dv80-attention-list/);
  assert.match(css,/ap-dashboard-institution-logo/);
});

test('8.0.9: editores distintos para valor único e lançamentos variáveis, inclusive data', () => {
  const view=read('views/detalhamento.ejs');
  assert.equal((view.match(/data-fixed-finance-value="/g)||[]).length,2);
  assert.match(view,/data-fixed-action="add"/);
  assert.match(view,/data-fixed-action="replace"/);
  assert.match(view,/data-fixed-action="zero"/);
  assert.match(view,/decorateVariableField\(dateInput, 'date'\)/);
  assert.match(view,/decorateVariableField\(amountInput, 'amount'\)/);
  assert.match(view,/data-variable-item-paid/);
  assert.match(view,/finance-save-btn/);
  assert.match(view,/finance-delete-future-confirm/);
  assert.doesNotMatch(view,/onblur="saveMath\(/);
});
