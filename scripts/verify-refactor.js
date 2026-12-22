'use strict';

// Verificação estrutural da versão 8.0.46: independente do banco de produção.

// Não substitui testes de integração/UI com o aplicativo em execução.

const fs = require('fs');

const path = require('path');

const vm = require('vm');



const root = path.resolve(__dirname, '..');

const errors = [];

const rel = (p) => path.relative(root, p).replace(/\\/g, '/');

const file = (name) => path.join(root, name);

const exists = (name) => fs.existsSync(file(name));

const read = (name) => fs.readFileSync(file(name), 'utf8');

const requirePath = (caller, requested) => {

  const target = path.resolve(path.dirname(caller), requested);

  return [target, `${target}.js`, `${target}.json`, path.join(target, 'index.js')].some(fs.existsSync);

};

const fail = (when, msg) => { if (!when) errors.push(msg); };

function visit(folder, extensions, cb) {

  if (!fs.existsSync(folder)) return;

  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {

    if (entry.name === 'node_modules' || entry.name === 'data') continue;

    const full = path.join(folder, entry.name);

    if (entry.isDirectory()) visit(full, extensions, cb);

    else if (extensions.some((ext) => full.endsWith(ext))) cb(full);

  }

}



const required = [

  'server.js', 'server.runtime.js', 'src/routes/index.js',

  'src/services/purchaseAttention.service.js', 'src/db/attentionNotificationMigration.js',

  'src/routes/people.routes.js', 'views/people.ejs',

  'views/partials/people/friend-requests-section.ejs',

  'views/partials/people/network-list-section.ejs',

  'views/summary.ejs', 'views/month.ejs', 'views/analytics.ejs',

  'views/whatsapp.ejs', 'views/share.ejs', 'views/partials/settings/pix-section.ejs',

  'views/admin.ejs', 'views/admin-messages.ejs',

  'src/routes/monthTools.routes.js', 'src/services/monthTools.service.js', 'src/repositories/monthTools.repository.js', 'docs/releases/8.1.5.md',
  'src/pix.js', 'src/brazil-locations.js', 'src/routes/socialShare.routes.js',

  'src/messageCatalog.js', 'src/services/databaseMaintenance.service.js',

  'src/routes/adminCore.routes.js', 'src/services/adminCore.service.js', 'src/repositories/adminCore.repository.js',

  'scripts/migrate.js', 'scripts/migrate-v5-remove-sharing.js',

  'public/app.js', 'public/app.css', 'public/sw.js', 'README.md',

  'src/pluggy/institution-resolver.js', 'src/pluggy/openfinance-directory.js', 'src/pluggy/schema-v56.js', 'src/pluggy/schema-v57.js', 'src/pluggy/schema-v61.js', 'src/pluggy/installments-v61.js',

  'src/repositories/cards.repository.js', 'src/services/cards.service.js', 'views/cards.ejs',

  'src/purchase-categories/schema-v712.js', 'src/routes/purchaseCategories.routes.js', 'src/controllers/purchaseCategories.controller.js', 'src/services/purchaseCategories.service.js',

  'views/partials/settings/categories-section.ejs',

  'src/pluggy/schema-v7131.js', 'src/repositories/pluggyWebhookConfig.repository.js',

  'src/services/pluggyWebhookConfig.service.js', 'src/controllers/pluggyWebhookConfig.controller.js',

  'src/routes/pluggyWebhookConfig.routes.js', 'tests/pluggy/v7-13-1-webhook-user-config.test.js',

  'src/bank-accounts/schema-v714.js', 'src/repositories/bankAccounts.repository.js', 'src/services/bankAccounts.service.js',

  'src/controllers/bankAccounts.controller.js', 'src/routes/bankAccounts.routes.js', 'views/bank-account.ejs',

  'tests/pluggy/v7-14-bank-accounts.test.js', 'tests/ui/v7-14-bank-account-ui.test.js', 'tests/ui/v7-14-2-bank-account-financial-position.test.js', 'tests/ui/v7-14-3-bank-account-scope-polish.test.js',

  'tests/ui/v7-14-5-consolidated-polish.test.js', 'docs/releases/7.14.5.md',

  'src/services/pluggyItemLifecycle.service.js', 'tests/pluggy/v7-14-6-webhook-item-lifecycle.test.js', 'docs/releases/7.14.6.md',

  'public/design-system.css', 'tests/ui/v7-16-visual-consolidation.test.js', 'tests/ui/v7-16-1-bank-account-reference-hotfix.test.js', 'docs/releases/7.16.0.md', 'docs/releases/7.16.1.md', 'docs/releases/8.0.0.md', 'docs/releases/8.0.1.md', 'docs/releases/8.0.2.md', 'docs/releases/8.0.3.md', 'docs/releases/8.0.4.md', 'docs/releases/8.0.5.md', 'docs/releases/8.0.7.md', 'tests/ui/v8-0-6-summary-mobile-visual.test.js', 'tests/ui/v8-0-5-summary-pending.test.js', 'tests/ui/v8-0-4-summary-desktop-polish.test.js', 'tests/ui/v8-0-2-month-sharing-avatar-ring.test.js', 'tests/ui/v8-0-3-summary-consolidation.test.js', 'tests/sharing/v8-0-1-delivery-status.test.js', 'tests/ui/v8-0-1-navigation-pin-modal.test.js',

    'docs/releases/8.0.14.md',  'docs/releases/8.0.9.md', 'docs/releases/8.0.10.md', 'tests/ui/v8-0-10-detail-polish.test.js', 'docs/releases/8.0.11.md', 'tests/ui/v8-0-11-detail-modal-rows.test.js', 'src/services/dashboardPreview.service.js', 'docs/releases/8.0.12.md', 'tests/ui/v8-0-12-detail-preview.test.js', 'docs/releases/8.0.14.md', 'docs/releases/8.0.15.md', 'docs/releases/8.0.18.md', 'docs/releases/8.0.19.md', 'docs/releases/8.0.20.md', 'docs/releases/8.0.21.md', 'docs/releases/8.0.22.md', 'docs/releases/8.0.23.md', 'tests/ui/v8-0-22-cards-month-nav.test.js', 'tests/ui/v8-0-21-month-compact-batch.test.js', 'tests/finance/v8-0-19-geral-historical-summary-consistency.test.js', 'tests/ui/v8-0-16-geral-summary-cards.test.js', 'src/repositories/geralRadar.repository.js', 'src/services/geralRadar.service.js', 'tests/ui/v8-0-15-geral-radar.test.js', 'tests/ui/v8-0-13-detail-descriptions.test.js',

  'src/sharing/schema-v800.js', 'src/sharing/repository.js', 'src/sharing/service.js', 'src/controllers/purchaseSharing.controller.js', 'src/routes/purchaseSharing.routes.js',

  'views/sharing-duplicate.ejs', 'views/sharing-contest.ejs', 'views/sharing-resend.ejs', 'tests/sharing/v8-0-purchase-sharing.test.js', 'tests/sharing/v8-0-sharing-integration.test.js'

];

const deleted = [
  'src/routes/finances.routes.js', 'src/controllers/finances.controller.js', 'src/services/finances.service.js', 'src/repositories/finances.repository.js',
  'src/financeCarryDeletion.js', 'src/financeCarryRename.js', 'src/financeExpression.js',

  'views/shared-debts.ejs', 'views/people-compras-comigo.ejs',

  'src/routes/sharedDebts.routes.js', 'src/services/sharedDebts.service.js',

  'src/services/sharedPurchaseProjection.service.js', 'src/privateDebtReminders.js',

  'scripts/verify-shared-purchase-projections.js',

  'n8n', 'postman', 'docs/automation-workflows.md', 'views/admin-automation.ejs',

  'views/partials/settings/whatsapp-automation-section.ejs',

  'src/controllers/automationApi.controller.js', 'src/controllers/automationIntelligence.controller.js',

  'src/controllers/automationMonthClose.controller.js', 'src/controllers/automationMonthlyFinances.controller.js',

  'src/controllers/automationOperations.controller.js', 'src/controllers/automationPdfImports.controller.js',

  'src/controllers/automationQueries.controller.js', 'src/controllers/automationReceiptPurchases.controller.js',

  'src/controllers/automationReminders.controller.js',

  'src/repositories/automationApi.repository.js', 'src/repositories/automationIntelligence.repository.js',

  'src/repositories/automationMonthClose.repository.js', 'src/repositories/automationMonthlyFinances.repository.js',

  'src/repositories/automationOperations.repository.js', 'src/repositories/automationPdfImports.repository.js',

  'src/repositories/automationQueries.repository.js', 'src/repositories/automationReceiptPurchases.repository.js',

  'src/repositories/automationReminders.repository.js',

  'src/routes/automationApi.routes.js', 'src/routes/automationOperations.routes.js',

  'src/services/automationApi.service.js', 'src/services/automationIntelligence.service.js',

  'src/services/automationMonthClose.service.js', 'src/services/automationMonthlyFinances.service.js',

  'src/services/automationOperations.service.js', 'src/services/automationPdfImports.service.js',

  'src/services/automationQueries.service.js', 'src/services/automationReceiptPurchases.service.js',

  'src/services/automationReminders.service.js', 'src/services/purchaseCreation.service.js'

];

required.forEach((name) => fail(exists(name), `Arquivo essencial ausente: ${name}`));

deleted.forEach((name) => fail(!exists(name), `Arquivo descontinuado ainda existe: ${name}`));

if (errors.length) { console.error(errors.join('\n')); process.exit(1); }



const pkg = JSON.parse(read('package.json'));

fail(pkg.version === '8.1.5', `Versão incorreta: ${pkg.version}`);

const runtime = read('server.runtime.js');

const registry = read('src/routes/index.js');

const migration = read('scripts/migrate.js');

const migrationV5 = read('scripts/migrate-v5-remove-sharing.js');

const summary = read('views/summary.ejs');

const people = read('views/people.ejs');

const catalog = read('src/messageCatalog.js');

const appJs = read('public/app.js');

const config = read('src/appConfig.js');

const envExample = read('.env.example');

const socialRoutes = read('src/routes/socialShare.routes.js');

const admin = read('views/admin.ejs');

const legacyCleanup = read('src/db/legacyIntegrationCleanup.js');

const purchaseAttention = read('src/services/purchaseAttention.service.js');

const attentionMigration = read('src/db/attentionNotificationMigration.js');

const pluggyCategories = read('src/pluggy/categories-v711.js');

const pluggyClient = read('src/pluggy/client.js');



fail(purchaseAttention.includes('runPurchaseAttentionSweep') && purchaseAttention.includes('runUnassignedPurchaseDiscovery'), 'Service de pendencias 7.10.0 ausente');

fail(attentionMigration.includes('attention_notification_state'), 'Migration de estado de pendencias 7.10.0 ausente');

fail(catalog.includes('notification.pluggy.duplicate.reminder.single') && catalog.includes('notification.purchase.unassigned.reminder.multi'), 'Catalogo de mensagens persistentes 7.10.0 ausente');

fail(pluggyCategories.includes('description_translated') && pluggyCategories.includes('DEFAULT_CATEGORY_EQUIVALENTS'), 'Catalogo/mapeamento de categorias Pluggy 7.11.0 ausente');

fail(pluggyClient.includes('async categories()') && runtime.includes('resolvePluggyCategoryForUser'), 'Integracao de categorias oficiais Pluggy 7.11.0 ausente');

fail(read('src/pluggy/schema-v713.js').includes('pluggy_webhook_events') && read('src/pluggy/schema-v7131.js').includes('pluggy_webhook_configs') && read('src/pluggy/migrations.js').includes("'7.13.1'") && read('src/pluggy/migrations.js').includes('migratePluggyV7131'), 'Schema/migration de webhooks 7.13.1 ausentes');

fail(read('src/services/pluggyWebhook.service.js').includes("triggerKind: 'webhook'") && runtime.includes('pluggyWebhookService.startProcessor()'), 'Processador webhook 7.13.1 ausente');

fail(registry.includes('registerPluggyWebhookRoutes') && runtime.includes('registerPluggyWebhookRoutes(app'), 'Rota webhook 7.13.1 nao registrada');

fail(!config.includes('PLUGGY_WEBHOOK_HEADER_SECRET') && !config.includes('pluggyWebhook'), 'Webhook Pluggy ainda esta configurado globalmente no Admin');

fail(!envExample.includes('PLUGGY_WEBHOOK_'), '.env.example ainda contem secrets/config global de webhook');

fail(read('views/partials/settings/pluggy-section.ejs').includes('Webhook da sua conta') && read('src/repositories/pluggyWebhookConfig.repository.js').includes('encryptWebhookSecret'), 'Configuracao pessoal/criptografada de webhook 7.13.1 ausente');

fail(read('src/services/pluggyWebhook.service.js').includes('notifyOwnerForEvent') && !read('src/services/pluggyWebhook.service.js').includes('listAdmins'), 'Notificacao de webhook nao esta isolada no proprietario');



fail(migration.includes('migrateBankAccountsV714') && read('src/bank-accounts/schema-v714.js').includes('pluggy_bank_accounts') && read('src/bank-accounts/schema-v714.js').includes('enabled INTEGER NOT NULL DEFAULT 0'), 'Migration/opt-in base de Conta Bancaria 7.14.0 ausente');

fail(read('src/services/bankAccounts.service.js').includes('processSnapshot') && read('src/pluggy/collector.js').includes('bankAccountService.processSnapshot') && read('src/pluggy/sync-l5.js').includes('bankAccountService'), 'Pipeline BANK nao esta integrado ao sync L5');

fail(read('src/routes/index.js').includes('registerBankAccountsRoutes') && runtime.includes('registerBankAccountsRoutes(app') && read('src/routes/bankAccounts.routes.js').includes("'/bank-account'"), 'Rota Conta Bancaria nao registrada');

fail(read('views/bank-account.ejs').includes('Visão geral') && read('views/bank-account.ejs').includes('Fluxo') && read('views/bank-account.ejs').includes('Contas bancárias'), 'Pagina Conta Bancaria incompleta');

const bankAccountView = read('views/bank-account.ejs');

fail(bankAccountView.includes('class="op-screen ap-bank-page mx-auto max-w-7xl space-y-4 pb-28" data-bank-account-v2'), 'Conta Bancaria nao corresponde a referencia visual aprovada');

fail(!bankAccountView.includes('ap-ui-screen') && !bankAccountView.includes('ap-ui-card'), 'Conta Bancaria recebeu novamente o escopo visual extraido');

fail(read('views/detalhamento.ejs').includes('Contas hoje') && read('views/detalhamento.ejs').includes('dv80-bank-inner') && read('public/detalhamento-v80.css').includes('dv80-bank-accounts'), 'Resumo Contas hoje ausente do detalhamento');

fail(read('views/partials/header.ejs').includes('bankAccountsEnabled') && read('views/partials/footer.ejs').includes('bottomBankAccountsEnabled') && read('views/partials/footer.ejs').includes('/bank-account'), 'Navegacao condicional Conta Bancaria ausente');

fail(!/tax_number|document_number|payment_data_json|raw_payment_data/i.test(read('src/bank-accounts/schema-v714.js')), 'Schema bancario persiste dado sensivel desnecessario');



fail(read('src/purchase-categories/schema-v712.js').includes('seed_key') && migration.includes('migratePurchaseCategoriesV712'), 'Identidade estavel de categorias 7.12.0 ausente');

fail(read('views/settings.ejs').includes('id="apSettingsApp"') && read('public/settings-prototype.js').includes('data-modal="add-category"') && read('public/settings-prototype.js').includes('/purchase-categories') && read('src/controllers/purchaseCategories.controller.js').includes('res.json({ ok: true'), 'Categorias não estão integradas ao protótipo /settings');

fail(!read('views/month.ejs').includes('op-month-categories-card'), 'Cadastro de categorias nao deve permanecer em /month');

fail(appJs.includes('bindAcerttaPayRichSelects') && read('views/month.ejs').includes('data-op-rich-select'), 'Rich-select de compras 7.12.0 ausente');

fail(appJs.includes('positionFloating') && appJs.includes('closeOpRichSelectMenus') && read('public/app.css').includes('op-rich-select-menu--floating'), 'Picklists flutuantes em modal 7.12.3 ausentes');

fail(read('views/partials/settings/categories-section.ejs').includes('purchaseCategoryManagerModal') && read('views/partials/settings/categories-section.ejs').includes('op-category-manager-modal__scroll'), 'Modal dedicado de categorias 7.12.3 ausente');

fail(read('public/app.css').includes('.op-manual-purchase-core-fields') && read('public/app.css').includes('.op-settings-section-heading'), 'Polimento de modal/Settings 7.12.3 ausente');

fail(!/body\.op-rebrand-v73 :is\([^)]*\.op-settings-content[^)]*\)\s*(?:>|\{|\[)/.test(read('public/rebrand.css')), 'Wrapper de Settings voltou a herdar a superficie global');

fail(read('views/settings.ejs').includes('id="apSettingsModal"') && read('public/settings-prototype.js').includes('aria-modal="true"') && read('public/settings-prototype.css').includes('z-index:10080') && read('public/settings-prototype.js').includes('data-action="close-overlay"'), 'Modais Settings sem camada e fechamento corretos');

fail(!read('views/partials/settings/profile-section.ejs').includes('op-settings-context-note rounded-xl border border-ap-accent-100') && !read('views/partials/settings/profile-section.ejs').includes('op-settings-photo-note'), 'placeholders vazios do Perfil 7.12.3 voltaram');

fail(read('views/partials/settings/pix-section.ejs').includes('ssv-card op-settings-pix-panel') && read('public/settings-social.css').includes('.ssv-form-grid') && read('views/partials/settings/pix-section.ejs').includes('name="pix_key_type"') && read('views/partials/settings/pix-section.ejs').includes('name="return_to"') && !read('views/partials/settings/pix-section.ejs').includes('op-settings-pix-switch-card'), 'formulario Pix 8.0.50 sem campos ou apresentacao canônica');

fail(read('public/settings-prototype.js').includes('async function submitCategory(form)') && read('public/settings-prototype.js').includes('X-Requested-With') && read('src/controllers/purchaseCategories.controller.js').includes('res.json({ ok: true'), 'Mutações das categorias precisam usar os contratos JSON reais');

fail(read('views/month.ejs').includes('op-mobile-pro-filter-state') && !read('views/month.ejs').includes('op-mobile-pro-chip-row') && read('public/app.css').includes('.op-mobile-pro-filter-btn.is-active'), 'Filtros Mobile/PWA 7.13.1 nao estao simplificados');

fail(read('views/month.ejs').includes('op-month-card-number-mobile') && read('public/app.css').includes('.op-month-cell-number { display: block !important; grid-column: 2; grid-row: 2'), 'Cartao/final Mobile/PWA 7.13.1 ausentes');

fail(read('views/month.ejs').includes('op-month-pluggy-status mt-1 flex items-center justify-start'), 'Status Pluggy Mobile/PWA 7.13.1 nao esta alinhado a esquerda');

for (const viewName of ['views/month.ejs', 'views/detalhamento.ejs', 'views/home.ejs']) {

  const view = read(viewName);

  for (const copy of ['Valor total (R$)', 'Vai cair em qual fatura?', 'Sugestão feita pela data da compra e pelo fechamento do cartão. Ajuste se necessário.', 'Opcional. Você pode classificar depois sem perder o lançamento.', 'Lançamento só meu', 'Use quando o lançamento não precisar ser dividido.', 'Indicado para despesas fixas. Disponível apenas com 1 parcela.']) {

    fail(view.includes(copy), `${viewName} divergiu do modal canonico Nova compra: ${copy}`);

  }

}



fail(runtime.includes('registerPeopleRoutes'), 'Rotas de Pessoas devem permanecer');

fail(runtime.includes('isMonthClosed'), 'Bloqueio de competência fechada deve permanecer');

fail(runtime.includes('getVisiblePeopleForMonth'), 'Distribuição local por pessoa deve permanecer');

fail(runtime.includes('registerSocialShareRoutes'), 'Envio de resumo via WhatsApp deve permanecer');

fail(runtime.includes('buildPixPayload') && runtime.includes('whatsapp.summary.auto.second.pix_only'), 'Código Pix via WhatsApp precisa permanecer');

fail(socialRoutes.includes('/whatsapp/send-summary'), 'Endpoint direto de envio de resumo via WhatsApp ausente');

fail(config.includes('EVOLUTION_API_URL') && config.includes('EVOLUTION_API_KEY') && config.includes('EVOLUTION_INSTANCE_NAME'), 'Configuração Evolution API foi removida por engano');

fail(envExample.includes('EVOLUTION_API_URL=') && !/N8N|AUTOMATION_|REDIS_URL/.test(envExample), '.env.example ainda contém automação N8N ou perdeu Evolution API');

fail(!/registerAutomationApiRoutes|registerAutomationOperationsRoutes|createAutomationApiService/.test(runtime + registry), 'Runtime ainda registra a antiga API de automação');

fail(!/AUTOMATION_/.test(config), 'Configurações AUTOMATION_* ainda existem no appConfig');

fail(migration.includes('cleanupLegacyConversationalAutomation'), 'Migração 7.0.0 não chama a limpeza da automação legada');

fail(legacyCleanup.includes("LIKE 'automation_%'") && legacyCleanup.includes("key LIKE 'AUTOMATION_%'"), 'Limpeza 7.0.0 não remove completamente tabelas/settings da automação');

fail(!/CREATE TABLE IF NOT EXISTS automation_/i.test(migration), 'Migração continua recriando tabelas automation_*');

fail(runtime.includes('cleanupLegacyConversationalAutomation(db)'), 'Restauração de backup antigo não limpa o subsistema removido');



fail(migration.includes("'pix_enabled'") && migration.includes("'pix_key_value'"), 'Migração normal precisa preservar as chaves Pix');

fail(!migrationV5.includes("'pix_enabled', 'pix_key_type', 'pix_key_value'"), 'Migração v5 NÃO pode remover perfil Pix');

fail(catalog.includes('whatsapp.summary.open.caption') && catalog.includes('whatsapp.summary.auto.second.pix_only'), 'Modelos de resumo Pix via WhatsApp ausentes');

fail(read('src/routes/people.routes.js').includes("'/settings/pix'"), 'Salvar configurações Pix precisa continuar funcionando');

fail(!/registerSharedDebtsRoutes/.test(runtime + registry), 'Rotas de Acertos ainda registradas');

fail(!/\/shared-debts|\/acertos/.test(runtime + appJs), 'Caminho de Acertos ainda ativo');

fail(people.includes('friend-requests-section') && people.includes('network-list-section'), 'Amizades devem permanecer disponíveis');

fail(summary.includes('Distribuição por pessoa e cartão') && summary.includes('Faturas do período') && summary.includes('data-summary-cash-balance-value'), 'Layout de cartões, caixa e matriz de distribuição foi perdido');

fail(summary.includes('data-summary-person-paid') && summary.includes('data-summary-people-total-paid') && summary.includes('Acertos por pessoa'), 'Pagamento manual por pessoa deve permanecer no Resumo');

fail(!summary.includes('data-summary-person-auto') && !summary.includes('/shared-debts'), 'Resumo ainda contém confirmação automática ou Acertos');

fail(appJs.includes('data-summary-person-paid') && appJs.includes('[data-summary-payment-action]') && appJs.includes('data-summary-edit-save')

  && appJs.includes('async function save(editor, action') && appJs.includes('await postForm(submission.url, submission.payload)')

  && appJs.includes('expected_cents: expectedCents') && appJs.includes('payment-action'),

  'Editor de pagamentos precisa preservar as operações, confirmação e proteção contra concorrência');

fail(read('src/routes/summary.routes.js').includes('payment-action'), 'Rota de pagamento com ação atômica ausente');

fail(read('src/routes/summary.routes.js').includes("'/summary/:year/:month/people/async'"), 'Rota para salvar pagamento manual ausente');

fail(runtime.includes('upsertPersonPaymentsForMonth') && runtime.includes('getLocalPersonPaymentMap'), 'Funções de pagamento manual ausentes no backend');

fail(migration.includes('CREATE TABLE IF NOT EXISTS person_payments') && migration.includes('idx_payments_user'), 'Migração de restauração de pagamentos manuais ausente');

fail(exists('scripts/restore-local-payments.py'), 'Utilitário de recuperação de pagamentos históricos ausente');

fail(migration.includes("require('./migrate-v5-remove-sharing')(db)"), 'Migração v5 não é chamada');

fail(read('src/pluggy/migrations.js').includes('schema-v61'), 'Migração Pluggy 6.1 não está na trilha consolidada');

fail(read('src/pluggy/migrations.js').includes('schema-v71'), 'Migração Pluggy 7.1 não está na trilha consolidada');

fail(exists('scripts/backfill-pluggy-categories.js'), 'Backfill de categorias Pluggy 7.1 ausente');

fail(!migrationV5.includes("'person_payments'") && migrationV5.includes('DROP TABLE'), 'A migração v5 não pode apagar os pagamentos manuais');

fail(!/DROP TABLE[^\n]*(friendships|friend_requests|person_app_links)/i.test(migrationV5), 'Migração não deve apagar vínculos de amizade');



fail(admin.includes('partials/admin-v2/database') && read('views/partials/admin-v2/database.ejs').includes('/admin/database/optimize') && read('views/partials/admin-v2/database.ejs').includes('/admin/database/vacuum'), 'Admin novo não expõe manutenção do SQLite');

fail(!/Prontinho|Falta tempero|Banco de reservas/i.test(admin), 'Admin mantém linguagem antiga excessivamente lúdica');



let jsCount = 0; let ejsCount = 0; let jsonCount = 0;

visit(root, ['.js'], (name) => {

  const originalSource = fs.readFileSync(name, 'utf8'); jsCount++;

  // Node permite hashbang apenas na primeira linha do arquivo executavel.
  // Ao encapsular o codigo para o VM, removemos a diretiva sem alterar o script real.
  const source = originalSource.replace(/^#![^\n]*(?:\n|$)/, '');

  try { new vm.Script('(function(require,module,exports){\n' + source + '\n})', { filename: name }); }

  catch (e) { errors.push(`JS ${rel(name)}: ${e.message}`); }

  const requires = /\brequire\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g;

  for (let m; (m = requires.exec(source));) {

    if (!requirePath(name, m[1])) errors.push(`Importação quebrada em ${rel(name)}: ${m[1]}`);

  }

});

visit(root, ['.ejs'], (name) => {

  ejsCount++;

  const src = fs.readFileSync(name, 'utf8');

  const includes = /\binclude\s*\(\s*['"]([^'"]+)/g;

  for (let m; (m = includes.exec(src));) {

    const target = path.resolve(path.dirname(name), `${m[1]}.ejs`);

    if (!fs.existsSync(target) && !fs.existsSync(path.join(root, 'views', `${m[1]}.ejs`))) errors.push(`Include ausente em ${rel(name)}: ${m[1]}`);

  }

  const ejs = /<%([=#-]?)([\s\S]*?)%>/g;

  let code = 'function compiled(locals){with(locals){let out="";\n'; let last = 0;

  for (let m; (m = ejs.exec(src));) {

    code += `out+=${JSON.stringify(src.slice(last, m.index))};\n`;

    if (m[1] === '=' || m[1] === '-') code += `out+=(${m[2]});\n`;

    else if (m[1] !== '#') code += m[2] + '\n';

    last = m.index + m[0].length;

  }

  code += `out+=${JSON.stringify(src.slice(last))};\nreturn out;}}`;

  try { new vm.Script(code, { filename: name }); }

  catch (e) { errors.push(`EJS ${rel(name)}: ${e.message}`); }

});

visit(root, ['.json'], (name) => {

  jsonCount++;

  try { JSON.parse(fs.readFileSync(name, 'utf8')); }

  catch (e) { errors.push(`JSON ${rel(name)}: ${e.message}`); }

});



const catalogKeys = Array.from(catalog.matchAll(/messageKey:\s*['"]([^'"]+)['"]/g), (m) => m[1]);

fail(catalogKeys.some((x) => x.includes('friendship')), 'Notificações de amizade removidas por engano');

fail(!catalogKeys.some((x) => /shared_debt|private_debt|monthly_pix/i.test(x)), 'Catálogo mantém mensagens de cobranças');

if (errors.length) {

  console.error(`Falhas na versão 8.1.4 (${errors.length}):`);

  errors.forEach((x) => console.error('- ' + x));

  process.exit(1);

}

console.log(`OK - AcerttaPay ${pkg.version}: ${jsCount} JS, ${ejsCount} EJS, ${jsonCount} JSON; automação N8N removida e WhatsApp direto preservado.`);

console.log('Aviso: verificação estática; testes de integração reais dependem do ambiente instalado.');



require('./verify-summary-view-model');

require('./verify-summary-ui-restoration');

