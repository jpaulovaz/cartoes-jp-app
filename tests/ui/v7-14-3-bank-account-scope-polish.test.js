'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const { titleCaseLoose, requestedAccountIds } = require('../../src/services/bankAccounts.service');

test('7.14.3: nomes de instituicoes sao normalizados apenas para exibicao', () => {
  assert.equal(titleCaseLoose('BANCO INTER'), 'Banco Inter');
  assert.equal(titleCaseLoose('BANCO CSF S/A'), 'Banco CSF S/A');
  assert.equal(titleCaseLoose('Mercado Pago'), 'Mercado Pago');
  assert.equal(titleCaseLoose('itau'), 'Itau');
  const service = read('src/services/bankAccounts.service.js');
  assert.match(service, /display_institution:titleCaseLoose\(row\.display_institution/);
});

test('7.14.3: rotulo de atualizacao usa Atualizado ate na distribuicao e nas contas', () => {
  const view = read('views/bank-account.ejs');
  assert.match(view, /Atualizado até/);
  assert.match(view, /ap-bank-distribution__name[\s\S]*pluggyUpdateLabel\(a\.institution_remote_updated_at\)/);
  assert.match(view, /ap-bank-account-updated[\s\S]*pluggyUpdateLabel\(a\.institution_remote_updated_at\)/);
});

test('7.14.3: saldo final fica alinhado a direita e icones KPI permanecem centralizados', () => {
  const css = read('public/rebrand.css');
  assert.match(css, /\.ap-bank-position__value \{ text-align:right; \}/);
  assert.match(css, /\.ap-bank-kpi span\.ap-bank-kpi__icon \{ display:grid; place-items:center;/);
  assert.match(css, /\.ap-bank-kpi__icon svg \{ display:block; margin:auto; \}/);
});

test('7.14.3: seletor multiconta e global ao modulo e substitui filtro unitario do extrato', () => {
  const view = read('views/bank-account.ejs');
  assert.match(view, /data-bank-account-scope/);
  assert.match(view, /type="checkbox" name="accounts"/);
  assert.match(view, /bank\.allAccounts/);
  assert.match(view, /bank\.selectedAccountIds/);
  assert.doesNotMatch(view, /select name="account" data-op-rich-select/);
  assert.match(view, /scopedAccountIds\.forEach/);
});

test('7.14.3: selecao de contas e validada e propagada para todos os agregados bancarios', () => {
  const service = read('src/services/bankAccounts.service.js');
  const repo = read('src/repositories/bankAccounts.repository.js');
  assert.deepEqual(requestedAccountIds(['69a41722-c111-4111-8111-111111111111', 'bad']), ['69a41722-c111-4111-8111-111111111111']);
  assert.match(service, /activePresentSummary\(userId,selectedAccountIds\)/);
  assert.match(service, /monthMetrics\(userId,month,selectedAccountIds\)/);
  assert.match(service, /listTransactions\(userId,\{month,accountIds:selectedAccountIds/);
  assert.match(service, /categories\(userId,month,4,selectedAccountIds\)/);
  assert.match(service, /dailyFlow\(userId,month,selectedAccountIds\)/);
  assert.match(service, /topDebits\(userId,month,5,selectedAccountIds\)/);
  assert.match(repo, /function accountScope\(alias, values, args\)/);
  assert.match(repo, /account_id IN/);
});

test('7.14.3: seletor persiste entre abas e meses por query mas reseta ao sair do modulo', () => {
  const view = read('views/bank-account.ejs');
  const runtime = read('server.runtime.js');
  const header = read('views/partials/header.ejs');
  const footer = read('views/partials/footer.ejs');
  assert.match(view, /bankScopeQuery/);
  assert.match(view, /bankTabHref/);
  assert.match(runtime, /safeBankAccounts/);
  assert.match(runtime, /accounts=\$\{encodeURIComponent\(accountId\)\}/);
  const controller = read('src/controllers/bankAccounts.controller.js');
  assert.match(view, /name="return_to" value="<%= bankTabHref\('accounts'\) %>"/);
  assert.match(controller, /requestedReturn/);
  assert.match(header, /href: `\/bank-account\/\$\{yNav\}\/\$\{mNav\}`/);
  assert.match(footer, /href="\/bank-account\/<%= yFoot %>\/<%= mFoot %>"/);
});
