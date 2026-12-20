'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const { currentBankMonth } = require('../../src/services/bankAccounts.service');
const { isFutureBankMonth, bankQuerySuffix } = require('../../src/controllers/bankAccounts.controller');

test('7.14.6: bank flow uses current balance plus posted inflow, outflow and net flow', () => {
  const view = read('views/bank-account.ejs');
  const repo = read('src/repositories/bankAccounts.repository.js');
  assert.match(view, />Saldo atual</);
  assert.match(view, />Fluxo l\u00edquido</);
  assert.doesNotMatch(view, /Saldo do m\u00eas|Varia\u00e7\u00e3o do saldo/);
  assert.match(repo, /t\.status='POSTED' AND t\.type='CREDIT'/);
  assert.match(repo, /t\.status='POSTED' AND t\.type='DEBIT'/);
  assert.match(view, /bank\.metrics\.rawNet/);
});

test('7.14.6: bank month is Sao Paulo current month and future months are rejected', () => {
  assert.equal(currentBankMonth(new Date('2027-01-01T01:00:00.000Z')), '2026-12');
  assert.equal(currentBankMonth(new Date('2027-01-01T04:00:00.000Z')), '2027-01');
  assert.equal(isFutureBankMonth('2027-01', '2026-12'), true);
  assert.equal(isFutureBankMonth('2026-12', '2026-12'), false);
  assert.equal(isFutureBankMonth('2026-11', '2026-12'), false);
  const runtime = read('server.runtime.js');
  const header = read('views/partials/header.ejs');
  assert.match(runtime, /page\.routeKey === 'bank-account'/);
  assert.match(runtime, /nextHref: bankAtCurrentMonth \? null/);
  assert.match(header, /ap-desktop-month-nav__button is-disabled/);
  assert.match(header, /<span class="is-disabled" aria-disabled="true">/);
});

test('7.14.6: future bank expenses are pending debits in the next 30 days and keep multicount scope', () => {
  const repo = read('src/repositories/bankAccounts.repository.js');
  const service = read('src/services/bankAccounts.service.js');
  assert.match(repo, /t\.status='PENDING' AND t\.type='DEBIT'/);
  assert.match(repo, /t\.transaction_date>\? AND t\.transaction_date<=\?/);
  const futureFn = repo.slice(repo.indexOf('function futurePending'), repo.indexOf('function ownerCardShare'));
  assert.doesNotMatch(futureFn, /is_future_pending/);
  assert.match(futureFn, /accountScope\('t',selectedAccountIds,args\)/);
  assert.match(service, /30\*24\*60\*60\*1000/);
  assert.match(service, /month===currentMonth/);
});

test('7.14.6: bank UI follows external section headings and mobile keeps two KPI columns', () => {
  const view = read('views/bank-account.ejs');
  const css = read('public/rebrand.css');
  for (const label of ['Distribui\u00e7\u00e3o do saldo','Posi\u00e7\u00e3o ap\u00f3s cart\u00f5es','Fluxo do m\u00eas','Principais categorias','Maiores gastos do m\u00eas','Extrato','Contas banc\u00e1rias']) {
    assert.match(view, new RegExp(`<div class="ap-bank-section-title[^>]*"><h2>${label}`));
  }
  assert.match(view, /<span>Fluxo do m\u00eas<\/span><dl>/);
  assert.match(css, /\.ap-bank-balance-grid \{ display:grid/);
  assert.match(css, /@media \(max-width: 360px\)[\s\S]*?\.ap-bank-kpis,[\s\S]*?grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
});

test('7.14.6: import and people use the approved compact hierarchy', () => {
  const importView = read('views/import.ejs');
  const jobs = read('views/partials/import-pdf-jobs.ejs');
  const profile = read('views/partials/people/my-profile-section.ejs');
  const network = read('views/partials/people/network-list-section.ejs');
  assert.match(importView, /<section class="op-import-section-block">[\s\S]*?<h2[^>]*>Nova importa\u00e7\u00e3o<\/h2>[\s\S]*?<div class="op-surface-card op-import-upload-card/);
  assert.match(jobs, /data-import-pdf-jobs-panel[\s\S]*?Importa\u00e7\u00f5es recentes[\s\S]*?op-surface-card op-import-jobs-card/);
  assert.match(profile, /peopleProfileEditButton/);
  assert.match(profile, /profileSignatureForm/);
  assert.match(network, /ap-people-social__contacts/);
  assert.match(read('public/people-social.css'), /grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(network, /op-people-card-menu/);
});

test('7.14.6: category rich-select reserves modal footer and tracks visual viewport', () => {
  const app = read('public/app.js');
  assert.match(app, /\[data-month-sheet-actions\],\[data-modal-actions\],\.op-modal-actions/);
  assert.match(app, /bottomBoundary=Math\.min\(bottomBoundary,actionsRect\.top-gap\)/);
  assert.match(app, /const openAbove=below<180&&above>below/);
  assert.match(app, /window\.visualViewport\?\.addEventListener\('resize',positionFloating/);
  assert.match(app, /window\.visualViewport\?\.addEventListener\('scroll',positionFloating/);
});

test('7.14.6: bank future redirect preserves only safe scope parameters', () => {
  const good = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const suffix = bankQuerySuffix({ tab: 'flow', accounts: [good, 'bad'], direction: 'debit', q: 'pix' });
  assert.match(suffix, /tab=flow/);
  assert.match(suffix, /accounts=aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa/);
  assert.match(suffix, /direction=debit/);
  assert.match(suffix, /q=pix/);
  assert.doesNotMatch(suffix, /bad/);
});
