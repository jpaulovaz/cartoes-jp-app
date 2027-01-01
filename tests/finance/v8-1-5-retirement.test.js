'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const { createMonthToolsService } = require('../../src/services/monthTools.service');
const { createMonthToolsRepository } = require('../../src/repositories/monthTools.repository');
const root = path.join(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const retired = [
  'src/routes/finances.routes.js', 'src/controllers/finances.controller.js',
  'src/services/finances.service.js', 'src/repositories/finances.repository.js',
  'src/financeCarryDeletion.js', 'src/financeCarryRename.js', 'src/financeExpression.js'
];

test('rotas antigas de finanças não permanecem registradas; ferramentas independentes permanecem', () => {
  for (const file of retired) assert.equal(fs.existsSync(path.join(root, file)), false, file);
  const runtime = read('server.runtime.js');
  assert.doesNotMatch(runtime, /registerFinancesRoutes\(|monthly_finance_items|monthly_finance_carry_exceptions|getMonthlyFinanceAnalytics\(/);
  assert.match(runtime, /registerMonthToolsRoutes\(app/);
  const registry = read('src/routes/index.js');
  assert.match(registry, /registerMonthToolsRoutes/);
  assert.doesNotMatch(registry, /registerFinancesRoutes/);
});

test('painel financeiro suspenso sem simular saldo zero e resumos de cartões preservados', () => {
  const detail = read('views/detalhamento.ejs');
  assert.match(detail, /Aguardando novos recebimentos/);
  assert.match(detail, /Aguardando novas despesas/);
  assert.match(detail, /Cartões · sua parte/);
  assert.match(detail, /bankAccountsToday/);
  assert.match(detail, /saveNotes\('text'/);
  assert.match(detail, /saveNotes\('math'/);
  assert.match(detail, /toggleLock\('close'\)/);
  assert.doesNotMatch(detail, /\/finances\//);
  const analytics = read('views/analytics.ejs');
  assert.match(analytics, /Fluxo financeiro em preparação/);
  assert.match(analytics, /Gastos por categoria/);
  assert.match(analytics, /Evolução das faturas/);
  assert.doesNotMatch(analytics, /flowTrend/);
});

test('o módulo Pluggy /bank-account permanece byte a byte igual à referência 8.1.4', () => {
  const expected = {
    'views/bank-account.ejs': '7c605eec5f0bcbcc762f83b9fa13034d77fef6dd85d0c48f714cb42d594c7518',
    'src/bank-accounts/schema-v714.js': 'd2d6ec44223e0492f167ce5f46cbe3ca8ca92c82d3d5456dedcc98d2337eee31',
    'src/services/bankAccounts.service.js': 'a559a4c532d776ffeaeea8d4bd882a0ed01973ddc75d4a9c4184b2767c3af37c',
    'src/repositories/bankAccounts.repository.js': 'cce9b2860ebe6377ce4267decfc04fdd42dca115d8bf429b2431ed31200762c1',
    'src/routes/bankAccounts.routes.js': 'f5be4c4087b04d1f50c5e391f3a6fd8a9de09fe6d8a64dd5b30587282da91bc8'
  };
  for (const [rel,sha] of Object.entries(expected)) {
    assert.equal(crypto.createHash('sha256').update(fs.readFileSync(path.join(root,rel))).digest('hex'),sha,rel);
  }
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.version, '8.1.5');
  assert.match(read('src/routes/index.js'), /registerBankAccountsRoutes/);
  assert.match(read('server.runtime.js'), /registerBankAccountsRoutes\(app/);
});

test('anotações respeitam usuário, competência, mês fechado e validação de entrada', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE scratchpad (user_id INTEGER, month INTEGER, year INTEGER, content_math TEXT, content_text TEXT, UNIQUE(user_id, month, year));
    CREATE TABLE closed_months (user_id INTEGER, month INTEGER, year INTEGER, PRIMARY KEY(user_id,month,year));`);
  const closed = (userId, month, year) => !!db.prepare('SELECT 1 FROM closed_months WHERE user_id=? AND month=? AND year=?').get(userId, month, year);
  const repo = createMonthToolsRepository({ db, isMonthClosed: closed });
  let pendingCalls = 0;
  const service = createMonthToolsService({ repository: repo, getMonthLockMessage: () => 'Mês fechado', purchaseSharingService: { applyPendingForUser: () => { pendingCalls++; } } });
  try {
    assert.equal(service.saveNotes(1, 2026, 12, { type: 'text', content: 'primeira anotação' }).status, 200);
    assert.equal(service.saveNotes(1, 2026, 12, { type: 'math', content: '1+2' }).status, 200);
    assert.equal(service.saveNotes(2, 2026, 12, { type: 'text', content: 'outro usuário' }).status, 200);
    assert.equal(db.prepare('SELECT content_text FROM scratchpad WHERE user_id=1').get().content_text, 'primeira anotação');
    assert.equal(service.saveNotes(1, 2026, 13, { type: 'text', content: 'invalida' }).status, 400);
    assert.equal(service.saveNotes(1, 2026, 12, { type: 'sql', content: '' }).status, 400);
    assert.equal(service.toggleClose(1, { month: 12, year: 2026, status: 'close' }).status, 200);
    assert.equal(service.saveNotes(1, 2026, 12, { type: 'text', content: 'não permitido' }).status, 423);
    assert.equal(service.saveNotes(2, 2026, 12, { type: 'text', content: 'permitido' }).status, 200);
    assert.equal(service.toggleClose(1, { month: 12, year: 2026, status: 'open' }).status, 200);
    assert.equal(pendingCalls, 1);
    assert.equal(service.saveNotes(1, 2026, 12, { type: 'text', content: 'final' }).status, 200);
    assert.equal(db.prepare('SELECT content_text FROM scratchpad WHERE user_id=1').get().content_text, 'final');
    assert.equal(db.prepare('SELECT content_text FROM scratchpad WHERE user_id=2').get().content_text, 'permitido');
  } finally { db.close(); }
});

test('resumo mensal por e-mail não recalcula saldo a partir do módulo retirado', () => {
  // Execute the real template source with its formatting dependency supplied in isolation;
  // CI without node_modules must not silently skip this regression.
  const source = read('src/emailMonthlySummaryTemplates.js');
  const sandbox = { module: { exports: {} }, Intl, Date, Number, String, Math, Array, Object,
    require(name) {
      if (name === './emailLayout') return require('../../src/emailLayout');
      assert.equal(name, './utils');
      return { formatBRLFromCents: (cents) => (Number(cents || 0) / 100).toLocaleString('pt-BR', {style:'currency',currency:'BRL'}) };
    }
  };
  vm.runInNewContext(source, sandbox, { filename:'src/emailMonthlySummaryTemplates.js', timeout:1000 });
  const { buildMonthlySummaryEmailTemplate } = sandbox.module.exports;
  const model = {
    year: 2026, month: 12, isClosed: false,
    analyticsCharts: { kpis: { totalSpentCents: 5000, totalRemainingCardsCents: 2000 }, categories: [], monthlyTrend: [] },
    cardsPanel: [{ card_name: 'Cartão', total_cents: 5000, paid_cents: 3000 }], personPanel: []
  };
  const summary = buildMonthlySummaryEmailTemplate({viewModel:model, recipientName:'Teste'});
  assert.match(summary.html, /Total das faturas/);
  assert.match(summary.html, /Sua parte nas compras e rateios/);
  assert.doesNotMatch(summary.text, /Saldo previsto|Entradas - despesas/);
});
