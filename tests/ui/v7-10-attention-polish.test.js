'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('detalhamento usa metadados financeiros compactos no lugar dos chips legados', () => {
  const view = read('views/detalhamento.ejs');
  const css = read('public/rebrand.css');
  assert.match(view, /ap-finance-meta-row/);
  assert.match(view, /ap-finance-meta-paid__icon/);
  assert.match(view, /ap-finance-meta-action/);
  assert.doesNotMatch(view, /financeScheduleChipClasses/);
  assert.doesNotMatch(view, /financeScheduleButtonClasses/);
  assert.match(css, /\.ap-finance-meta-item,[\s\S]*\.ap-finance-meta-action,[\s\S]*\.ap-finance-meta-paid/);
  assert.match(css, /background:\s*transparent/);
  assert.match(css, /border:\s*0/);
});

test('atalho Pontos de atencao reserva espaco da topbar sticky ao rolar', () => {
  const view = read('views/detalhamento.ejs');
  const css = read('public/rebrand.css');
  assert.match(view, /id="op-dashboard-alerts"/);
  assert.match(view, /dv80-attention-list/);
  assert.match(view, /href="<%= alert.href %>"/);
  // A central fica logo após o saldo; não depende de um atalho no fim da página.
  assert.match(read('public/detalhamento-v80.css'), /dv80-attention[^)]*\)\{scroll-margin-top:95px/);
});

test('Modo claro/escuro alterna diretamente dentro de Mais, sem abrir modal externo', () => {
  const footer = read('views/partials/footer.ejs');
  const header = read('views/partials/header.ejs');
  const app = read('public/app.js');
  assert.match(footer, /data-mobile-theme-toggle/);
  assert.match(footer, /window\.toggleDarkMode\(\)/);
  assert.match(footer, /data-mobile-appearance-mode-label/);
  assert.doesNotMatch(header, /data-mobile-appearance-menu/);
  assert.doesNotMatch(app, /initMobileAppearanceMenu/);
});

test('migration adiciona preferencias e estado persistente dos lembretes sem remover dados', () => {
  const migration = read('scripts/migrate.js');
  const attentionMigration = read('src/db/attentionNotificationMigration.js');
  assert.match(migration, /pluggy_review_reminders INTEGER NOT NULL DEFAULT 1/);
  assert.match(migration, /unassigned_purchase_reminders INTEGER NOT NULL DEFAULT 1/);
  assert.match(migration, /attentionNotificationMigration/);
  assert.match(attentionMigration, /CREATE TABLE IF NOT EXISTS attention_notification_state/);
  assert.match(attentionMigration, /CREATE INDEX IF NOT EXISTS idx_attention_notification_state_open/);
});

test('confirmacao de importacao dispara descoberta imediata de compras sem pessoa', () => {
  const service = read('src/services/import.service.js');
  const runtime = read('server.runtime.js');
  assert.match(service, /deps\.onTransactionsPersisted/);
  assert.match(runtime, /onTransactionsPersisted:\s*\(\{ userId \}\)\s*=>\s*queueUnassignedPurchaseDiscovery\(userId\)/);
});
