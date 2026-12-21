'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const server = read('server.runtime.js');
const header = read('views/partials/header.ejs');
const footer = read('views/partials/footer.ejs');
const detail = read('views/detalhamento.ejs');
const summary = read('views/summary.ejs');
const cardsOverview = read('views/cards-overview.ejs');
const analytics = read('views/analytics.ejs');
const rebrand = read('public/rebrand.css');

test('7.8.0 persists the selected competence across app navigation and only brand reset uses root', () => {
  assert.match(server, /NAVIGATION_MONTH_PAGE_RE = \/\^\\\/\(detalhamento\|month\|summary\|analytics\|cards-overview\|bank-account\)/);
  assert.match(server, /req\.method === 'GET' && req\.path === '\/'[\s\S]*?delete req\.session\.monthNavigationContext/);
  assert.match(server, /res\.locals\.dashboardHref = `\/detalhamento\/\$\{navigationMonth\.year\}\/\$\{navigationMonth\.month\}`/);
  assert.match(header, /key: 'painel', href: defaultDashboardHref/);
  assert.match(footer, /bottomDashboardHref[\s\S]*?href="<%= bottomDashboardHref %>" data-nav-key="painel"/);
  assert.match(header, /<a href="\/" class="ap-desktop-brand"/);
  assert.match(header, /<a href="\/" class="op-mobile-pro-wordmark"/);
  assert.doesNotMatch(header, /class="ap-desktop-brand"[^>]*href="<%= defaultDashboardHref %>"/);
  assert.doesNotMatch(header, /class="op-mobile-pro-wordmark"[^>]*href="<%= defaultDashboardHref %>"/);
});

test('7.8.0 moves monthly desktop controls to the topbar and removes the old global shortcuts', () => {
  assert.match(header, /if \(safeMonthNavigation\)[\s\S]*?class="ap-desktop-month-nav"/);
  assert.match(header, /safeMonthNavigation\.previousHref[\s\S]*?>Anterior<\/a>/);
  assert.match(header, /safeMonthNavigation\.purchasesHref[\s\S]*?Compras · <%= safeMonthNavigation\.compactLabel %>/);
  assert.match(header, /safeMonthNavigation\.nextHref[\s\S]*?Pr&oacute;ximo<\/a>/);
  assert.doesNotMatch(header, /class="ap-desktop-period"/);
  assert.doesNotMatch(header, /class="ap-desktop-shortcut">Ver compras/);
  assert.doesNotMatch(detail, /ap-dashboard-finance-actions__period/);
  assert.doesNotMatch(analytics, /Mês anterior|Próximo mês/);
});

test('7.8.0 shares one mobile month selector across monthly pages', () => {
  assert.match(header, /class="ap-mobile-month-nav op-mobile-pro-periodbar"/);
  assert.match(header, /safeMonthNavigation\.previousHref/);
  assert.match(header, /safeMonthNavigation\.label/);
  assert.match(header, /safeMonthNavigation\.nextHref/);
  assert.doesNotMatch(detail, /op-mobile-pro-home__period/);
  assert.doesNotMatch(summary, /class="op-mobile-pro-periodbar"/);
  assert.doesNotMatch(cardsOverview, /class="op-mobile-pro-periodbar"/);
  assert.match(server, /buildMonthNavigationViewModel\(req\.path, navigationMonth, req\.query \|\| \{\}\)/);
});

test('7.8.0 keeps close-month and new-purchase actions side by side on phones in both orientations', () => {
  assert.match(detail, /dv80-header-actions[\s\S]*?toggleLock\('close'\)[\s\S]*?data-manual-modal-open/);
  assert.match(read('public/detalhamento-v80.css'), /dv80-header-actions\{display:flex/);
  assert.match(rebrand, /AcerttaPay 7\.7\.0 - persistent monthly navigation[\s\S]*?op-device-phone \.ap-dashboard-finance-actions \{[\s\S]*?display: flex/);
  assert.match(rebrand, /op-device-phone \.ap-dashboard-finance-actions__primary \{[\s\S]*?grid-template-columns: repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(rebrand, /@media \(orientation: landscape\)[\s\S]*?op-device-phone \.ap-mobile-month-nav/);
});
