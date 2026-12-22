'use strict';



const fs = require('fs');

const path = require('path');



const root = path.resolve(__dirname, '..');

const errors = [];

const exists = (rel) => fs.existsSync(path.join(root, rel));

const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

const fail = (condition, message) => { if (!condition) errors.push(message); };



const pkg = JSON.parse(read('package.json'));

const lock = JSON.parse(read('package-lock.json'));

fail(pkg.name === 'acerttapay-app', `package name inesperado: ${pkg.name}`);

fail(pkg.version === '8.0.84', `versao inesperada: ${pkg.version}`);

fail(lock?.packages?.['']?.version === pkg.version, 'package-lock nao corresponde a versao do package.json');

fail(lock?.packages?.['']?.dependencies?.nodemailer === pkg.dependencies.nodemailer, 'nodemailer diverge entre package.json e package-lock');

fail(lock?.packages?.['node_modules/nodemailer']?.version === '6.10.1', 'lock final deve usar nodemailer 6.10.1');



const required = [

  'server.js', 'server.runtime.js', 'scripts/migrate.js', 'scripts/cleanup-preprod.js',

  'scripts/remove-v7-legacy-automation.js', 'DELETE_FILES_7.0.0.txt',

  'src/pluggy/migrations.js', 'src/pluggy/schema-v74.js', 'src/pluggy/local-card-sharing-v74.js', 'src/pluggy/routes.js', 'src/pluggy/finance-l4.js', 'src/pluggy/identity-migration-l734.js', 'src/pluggy/schema-v734.js', 'scripts/reset-pluggy-preprod.js',

  'src/pluggy/schema-v713.js', 'src/pluggy/schema-v7131.js', 'src/repositories/pluggyWebhook.repository.js', 'src/repositories/pluggyWebhookConfig.repository.js', 'src/services/pluggyWebhook.service.js', 'src/services/pluggyWebhookConfig.service.js', 'src/controllers/pluggyWebhook.controller.js', 'src/controllers/pluggyWebhookConfig.controller.js', 'src/routes/pluggyWebhook.routes.js', 'src/routes/pluggyWebhookConfig.routes.js', 'tests/pluggy/v7-13-webhooks.test.js', 'tests/pluggy/v7-13-webhook-admin.test.js', 'tests/pluggy/v7-13-1-webhook-user-config.test.js',

  'src/pluggy/shared-finance-fin07c1.js', 'src/pluggy/competence-l79.js', 'src/pluggy/institution-resolver.js', 'src/pluggy/openfinance-directory.js', 'src/pluggy/schema-v56.js', 'src/pluggy/schema-v57.js', 'src/pluggy/schema-v61.js', 'src/pluggy/schema-v71.js', 'src/pluggy/schema-v780.js', 'src/pluggy/schema-v711.js', 'src/pluggy/categories-v711.js', 'src/pluggy/installments-v61.js',

  'scripts/backfill-pluggy-categories.js',

  'src/purchase-categories/schema-v712.js', 'src/routes/purchaseCategories.routes.js', 'src/controllers/purchaseCategories.controller.js', 'src/services/purchaseCategories.service.js',

  'views/partials/settings/categories-section.ejs', 'tests/ui/v7-12-category-settings-picklists.test.js', 'tests/ui/v7-12-2-settings-stack-modal-parity.test.js', 'tests/ui/v7-12-3-settings-refinements.test.js', 'tests/ui/v7-12-4-mobile-purchase-filters.test.js', 'tests/ui/v7-12-5-mobile-pluggy-alignment.test.js', 'tests/purchase-categories/v7-12-category-lifecycle.test.js', 'docs/releases/7.13.1.md',

  'src/bank-accounts/schema-v714.js', 'src/repositories/bankAccounts.repository.js', 'src/services/bankAccounts.service.js', 'src/controllers/bankAccounts.controller.js', 'src/routes/bankAccounts.routes.js', 'views/bank-account.ejs', 'tests/pluggy/v7-14-bank-accounts.test.js', 'tests/ui/v7-14-bank-account-ui.test.js', 'tests/ui/v7-14-2-bank-account-financial-position.test.js', 'tests/ui/v7-14-3-bank-account-scope-polish.test.js',

  'tests/ui/v7-14-5-consolidated-polish.test.js', 'docs/releases/7.14.5.md',

  'src/services/pluggyItemLifecycle.service.js', 'tests/pluggy/v7-14-6-webhook-item-lifecycle.test.js', 'docs/releases/7.14.6.md', 'docs/releases/7.16.0.md', 'docs/releases/7.16.1.md', 'docs/releases/8.0.0.md', 'docs/releases/8.0.1.md', 'docs/releases/8.0.2.md', 'docs/releases/8.0.3.md', 'docs/releases/8.0.4.md', 'docs/releases/8.0.5.md', 'docs/releases/8.0.6.md', 'docs/releases/8.0.7.md', 'docs/releases/8.0.8.md', 'docs/releases/8.0.9.md', 'docs/releases/8.0.10.md', 'tests/ui/v8-0-10-detail-polish.test.js', 'docs/releases/8.0.11.md', 'tests/ui/v8-0-11-detail-modal-rows.test.js', 'src/services/dashboardPreview.service.js', 'docs/releases/8.0.12.md', 'tests/ui/v8-0-12-detail-preview.test.js', 'docs/releases/8.0.14.md', 'docs/releases/8.0.15.md', 'docs/releases/8.0.18.md', 'docs/releases/8.0.19.md', 'docs/releases/8.0.20.md', 'docs/releases/8.0.21.md', 'tests/ui/v8-0-21-month-compact-batch.test.js', 'tests/finance/v8-0-19-geral-historical-summary-consistency.test.js', 'tests/ui/v8-0-16-geral-summary-cards.test.js', 'src/repositories/geralRadar.repository.js', 'src/services/geralRadar.service.js', 'views/partials/geral-month-card.ejs', 'views/partials/geral-month-cards.ejs', 'tests/ui/v8-0-15-geral-radar.test.js', 'tests/ui/v8-0-13-detail-descriptions.test.js', 'src/financeExpression.js', 'src/financeCarryDeletion.js', 'src/financeCarryRename.js', 'tests/ui/v8-0-14-finance-carry.test.js', 'scripts/repair-finance-carry-keys-v8-0-14.py', 'scripts/repair-finance-carry-keys-v8-0-14-manifest.json', 'tests/finance_carry_repair_v814_test.py', 'docs/releases/8.0.14.md', 'tests/ui/v8-0-9-detail-finance.test.js', 'tests/ui/v8-0-8-summary-payment-actions.test.js', 'tests/ui/v8-0-7-summary-mobile-vertical-center.test.js', 'tests/ui/v8-0-6-summary-mobile-visual.test.js', 'tests/ui/v8-0-5-summary-pending.test.js', 'tests/ui/v8-0-4-summary-desktop-polish.test.js', 'tests/ui/v8-0-2-month-sharing-avatar-ring.test.js', 'tests/ui/v8-0-3-summary-consolidation.test.js', 'tests/sharing/v8-0-1-delivery-status.test.js', 'tests/ui/v8-0-1-navigation-pin-modal.test.js', 'public/design-system.css', 'tests/ui/v7-16-visual-consolidation.test.js', 'tests/ui/v7-16-1-bank-account-reference-hotfix.test.js',

  'src/repositories/cards.repository.js', 'src/services/cards.service.js', 'src/services/purchaseAttention.service.js', 'src/db/attentionNotificationMigration.js', 'views/cards.ejs', 'views/partials/credit-card-front.ejs',

  'views/pluggy.ejs', 'views/pluggy-shares.ejs',

  'src/sharing/schema-v800.js', 'src/sharing/repository.js', 'src/sharing/service.js', 'src/controllers/purchaseSharing.controller.js', 'src/routes/purchaseSharing.routes.js',

  'views/sharing-duplicate.ejs', 'views/sharing-contest.ejs', 'views/sharing-resend.ejs', 'tests/sharing/v8-0-purchase-sharing.test.js', 'tests/sharing/v8-0-sharing-integration.test.js', 'docs/releases/8.0.0.md',

  'tests/pluggy/fin-07c1-shared-finance.test.js', 'tests/pluggy/v6-1-installment-groups.test.js', 'tests/pluggy/v7-1-category-backfill.test.js', 'tests/pluggy/v7-11-category-localization.test.js', 'tests/ui/ui-07bcd1-settings-layout.test.js', 'tests/ui/v6-1-navigation-installments.test.js'

];

required.forEach((rel) => fail(exists(rel), `arquivo essencial ausente: ${rel}`));



const obsolete = [

  'views/shared-debts.ejs', 'views/people-compras-comigo.ejs', 'import.ejs',

  'ARQUIVOS_ALTERADOS.txt', 'ARQUIVOS_DO_HOTFIX.txt', 'MANIFESTO_ALTERACOES.txt',

  'REMOVER_ARQUIVOS.txt', 'REMOVER_OBSOLETOS_V5.sh', 'pluggy_exportar_cartoes.sh',

  'scripts/run-tests-or-verify.js', 'scripts/reset-pluggy-lab-fin07b1.js',

  'scripts/reset-pluggy-lab-fin07b2.js', 'scripts/reset-pluggy-lab-l4a.js',

  'n8n', 'postman', 'views/admin-automation.ejs',

  'views/partials/settings/whatsapp-automation-section.ejs',

  'src/routes/automationApi.routes.js', 'src/routes/automationOperations.routes.js',

  'src/services/automationApi.service.js', 'src/services/automationOperations.service.js',

  'public/docs/guia-central-admin-acerttapay.pdf', 'public/docs/guia-central-admin-organizapay.pdf'

];

obsolete.forEach((rel) => fail(!exists(rel), `artefato obsoleto ainda presente: ${rel}`));



const cleanupPreprod = read('scripts/cleanup-preprod.js');

fail(cleanupPreprod.includes("pkg.version !== '8.0.0'"), 'cleanup-preprod nao corresponde a versao 8.0.0');



const migration = read('scripts/migrate.js');

fail(migration.includes('migratePluggyAll'), 'migracao oficial nao chama a trilha Pluggy consolidada');

fail(migration.includes('migratePurchaseSharingV800'), 'migration oficial nao chama o dominio de compartilhamento 8.0.0');

fail(read('src/sharing/schema-v800.js').includes('purchase_share_projections') && read('src/sharing/schema-v800.js').includes('purchase_share_pluggy_rules'), 'schema compartilhamento 8.0.0 incompleto');

fail(read('src/sharing/service.js').includes('function contest(') && read('src/sharing/service.js').includes('function previewReconcile('), 'service compartilhamento 8.0.0 incompleto');

fail(read('views/pluggy-shares.ejs').includes('Reconciliar compras') && !read('views/pluggy-shares.ejs').includes('Compartilhamento por cartão local'), 'Central Pluggy nao corresponde ao contrato 8.0.0');

fail(read('server.runtime.js').includes('createPurchaseSharingService') && read('src/routes/index.js').includes('registerPurchaseSharingRoutes'), 'motor de compartilhamento 8.0.0 nao registrado');

fail(read('src/pluggy/migrations.js').includes('schema-v734') && read('src/pluggy/migrations.js').includes('schema-v74') && read('src/pluggy/migrations.js').includes('schema-v780') && read('src/pluggy/migrations.js').includes('schema-v711'), 'migrations Pluggy consolidadas ausentes da trilha');

fail(read('src/pluggy/preview-l3.js').includes('PAGAMENTO_FATURA') && read('src/pluggy/preview-l3.js').includes('createCompetenceResolver'), 'resolucao de competencia/pagamento Pluggy 7.10.0 ausente');

fail(read('src/pluggy/finance-l4.js').includes('resolvedCompetence') && read('src/pluggy/sync-l5.js').includes('resolveCompetence'), 'auditoria/reconciliacao de competencia Pluggy 7.10.0 ausente');

fail(migration.includes('attentionNotificationMigration') && read('src/db/attentionNotificationMigration.js').includes('attention_notification_state'), 'migration de lembretes persistentes 7.10.0 ausente');

fail(read('src/services/purchaseAttention.service.js').includes('pluggy_duplicate_reminder') && read('src/services/purchaseAttention.service.js').includes('purchase_unassigned_reminder'), 'service de insistencia de pendencias 7.10.0 ausente');

fail(read('src/messageCatalog.js').includes('notification.pluggy.duplicate.reminder.single') && read('src/messageCatalog.js').includes('notification.purchase.unassigned.reminder.multi'), 'mensagens editaveis de lembrete 7.10.0 ausentes');

fail(read('views/partials/footer.ejs').includes("querySelectorAll('[data-mobile-theme-toggle]')") && read('views/partials/footer.ejs').includes('window.toggleDarkMode()') && !read('views/partials/header.ejs').includes('data-mobile-appearance-menu') && read('public/rebrand.css').includes('#op-dashboard-alerts'), 'polimentos UI 7.10.0 ou alternancia direta de tema 8.0.72 ausentes');

fail(read('src/pluggy/client.js').includes('async categories()') && read('src/pluggy/categories-v711.js').includes('description_translated'), 'catalogo oficial de categorias Pluggy 7.11.0 ausente');

fail(read('server.runtime.js').includes('resolvePluggyCategoryForUser') && read('src/pluggy/sync-l5.js').includes('refreshPluggyCategoryCatalog'), 'resolver/localizacao de categorias Pluggy 7.11.0 ausente');

fail(read('src/pluggy/reset-lab-l4a.js').includes('pluggy_category_mappings'), 'reset de Pre-Producao nao limpa mapeamentos de categoria 7.11.0');

fail(read('src/pluggy/migrations.js').includes("'7.13.1'") && read('src/pluggy/migrations.js').includes('schema-v7131') && read('src/pluggy/migrations.js').includes('migratePluggyV7131'), 'migration Pluggy 7.13.1 ausente da trilha');

fail(read('src/pluggy/schema-v713.js').includes('pluggy_webhook_events') && read('src/pluggy/schema-v713.js').includes('event_id TEXT NOT NULL UNIQUE'), 'schema persistente de webhooks 7.13.1 ausente');

fail(read('src/services/pluggyWebhook.service.js').includes("triggerKind: 'webhook'") && read('src/services/pluggyWebhook.service.js').includes("SIGNATURE_HEADER_NAME = 'x-pluggy-signature'"), 'pipeline webhook 7.13.1 ausente');

fail(read('src/routes/index.js').includes('registerPluggyWebhookRoutes') && read('server.runtime.js').includes('registerPluggyWebhookRoutes(app'), 'rota publica webhook 7.13.1 nao registrada');

fail(!read('src/appConfig.js').includes('PLUGGY_WEBHOOK_') && !read('.env.example').includes('PLUGGY_WEBHOOK_') && !read('env.minimal').includes('PLUGGY_WEBHOOK_'), 'configuracao global/.env de webhook ainda existe');

fail(read('src/pluggy/schema-v7131.js').includes('pluggy_webhook_configs') && read('src/repositories/pluggyWebhookConfig.repository.js').includes('encryptWebhookSecret'), 'configuracao pessoal criptografada de webhook ausente');

fail(read('views/partials/settings/pluggy-section.ejs').includes('Webhook da sua conta') && read('src/routes/pluggyWebhookConfig.routes.js').includes('ensureAuthenticated') && read('src/routes/pluggyWebhookConfig.routes.js').includes('csrfCheck'), 'configuracao de webhook nao esta protegida no Settings do usuario');

fail(read('server.runtime.js').includes('req.rawBodyBuffer = buf ? Buffer.from(buf)'), 'raw body para assinatura do webhook ausente');

fail(read('src/services/pluggyWebhook.service.js').includes("ITEM_LIFECYCLE_EVENTS = new Set(['item/created', 'item/deleted'])") && read('src/services/pluggyItemLifecycle.service.js').includes('markItemRemoteDeleted'), 'ciclo de vida item/created + item/deleted 7.14.6 ausente');

fail(read('src/messageCatalog.js').includes('notification.pluggy.item.created') && read('src/messageCatalog.js').includes('notification.pluggy.item.deleted'), 'mensagens editaveis do ciclo de vida Pluggy 7.14.6 ausentes');



fail(migration.includes('migrateBankAccountsV714') && read('src/bank-accounts/schema-v714.js').includes('pluggy_bank_item_state') && read('src/bank-accounts/schema-v714.js').includes('enabled INTEGER NOT NULL DEFAULT 0'), 'schema base da Conta Bancaria 7.14.0 ausente');

fail(read('src/pluggy/collector.js').includes('bankAccountService.processSnapshot') && read('src/pluggy/sync-l5.js').includes('pluggy_bank_accounts'), 'sync/fallback BANK ausente');

fail(read('views/partials/footer.ejs').includes('bottomBankAccountsEnabled') && read('views/detalhamento.ejs').includes('Contas hoje') && read('views/bank-account.ejs').includes('Cartões x entradas'), 'UI Conta Bancaria ausente');

const bankAccountView = read('views/bank-account.ejs');

fail(bankAccountView.includes('class="op-screen ap-bank-page mx-auto max-w-7xl space-y-4 pb-28" data-bank-account-v2'), 'Conta Bancaria nao corresponde a referencia visual aprovada');
fail(bankAccountView.includes('ap-bank-eyebrow') && bankAccountView.includes('ap-bank-kpi--featured') && read('views/partials/header.ejs').includes('/bank-account-v84.css?v=8.0.84') && read('public/sw.js').includes('/bank-account-v84.css?v=8.0.84'), 'layout /bank-account 8.0.84 ausente');

fail(!bankAccountView.includes('ap-ui-screen') && !bankAccountView.includes('ap-ui-card'), 'Conta Bancaria recebeu novamente o escopo visual extraido');

fail(read('public/sw.js').includes('v8.0.84-bank-account-redesign1') && read('public/sw.js').includes('/detalhamento-v80.css?v=8.0.80'), 'cache PWA 8.0.81 sem assets das telas novas');



fail(migration.includes('migratePurchaseCategoriesV712') && read('src/purchase-categories/schema-v712.js').includes('seed_key'), 'migration de identidade de categorias 7.12.0 ausente');

fail(read('views/settings.ejs').includes('id="apSettingsApp"') && read('public/settings-prototype.js').includes('data-modal="add-category"') && read('public/settings-prototype.js').includes('/purchase-categories') && read('src/controllers/purchaseCategories.controller.js').includes('res.json({ ok: true'), 'Categorias não estão integradas ao protótipo /settings');

fail(!read('views/month.ejs').includes('op-month-categories-card'), 'cadastro administrativo de categorias ainda polui /month');

fail(read('public/app.js').includes('bindAcerttaPayRichSelects') && read('views/month.ejs').includes('data-op-rich-select'), 'rich-select de compras 7.12.0 ausente');

fail(read('public/app.js').includes('positionFloating') && read('public/app.js').includes('closeOpRichSelectMenus') && read('public/app.css').includes('op-rich-select-menu--floating'), 'picklists flutuantes em modal 7.12.3 ausentes');

fail(read('views/partials/settings/categories-section.ejs').includes('purchaseCategoryManagerModal') && read('views/partials/settings/categories-section.ejs').includes('op-category-manager-modal__scroll'), 'modal dedicado de categorias 7.12.3 ausente');

fail(read('public/app.css').includes('.op-manual-purchase-core-fields') && read('public/app.css').includes('.op-settings-section-heading'), 'polimento de modal/Settings 7.12.3 ausente');

fail(!/body\.op-rebrand-v73 :is\([^)]*\.op-settings-content[^)]*\)\s*(?:>|\{|\[)/.test(read('public/rebrand.css')), 'wrapper de Settings voltou a herdar a superficie global');

fail(read('views/settings.ejs').includes('id="apSettingsModal"') && read('public/settings-prototype.js').includes('aria-modal="true"') && read('public/settings-prototype.css').includes('z-index:10080') && read('public/settings-prototype.js').includes('data-action="close-overlay"'), 'Modais do protótipo Settings sem camada e fechamento corretos');

fail(!read('views/partials/settings/profile-section.ejs').includes('op-settings-context-note rounded-xl border border-ap-accent-100') && !read('views/partials/settings/profile-section.ejs').includes('op-settings-photo-note'), 'placeholders vazios do Perfil 7.12.3 voltaram');

fail(read('views/partials/settings/pix-section.ejs').includes('ssv-card op-settings-pix-panel') && read('public/settings-social.css').includes('.ssv-form-grid') && read('views/partials/settings/pix-section.ejs').includes('name="pix_key_type"') && read('views/partials/settings/pix-section.ejs').includes('name="return_to"') && !read('views/partials/settings/pix-section.ejs').includes('op-settings-pix-switch-card'), 'formulario Pix 8.0.50 sem campos ou apresentacao canônica');

fail(read('public/settings-prototype.js').includes('async function submitCategory(form)') && read('public/settings-prototype.js').includes('X-Requested-With') && read('src/controllers/purchaseCategories.controller.js').includes('res.json({ ok: true'), 'Mutações das categorias precisam usar os contratos JSON reais');

fail(read('views/month.ejs').includes('op-mobile-pro-filter-state') && !read('views/month.ejs').includes('op-mobile-pro-chip-row') && read('public/app.css').includes('.op-mobile-pro-filter-btn.is-active'), 'filtros Mobile/PWA simplificados 7.13.1 ausentes');

fail(read('views/month.ejs').includes('op-month-card-number-mobile') && read('public/app.css').includes('.op-month-cell-card { display: block !important; grid-column: 1; grid-row: 2'), 'cartao/final nos cards Mobile/PWA 7.13.1 ausentes');

fail(read('views/month.ejs').includes('op-month-pluggy-status mt-1 flex items-center justify-start'), 'Status Pluggy Mobile/PWA 7.13.1 nao esta alinhado a esquerda');

for (const viewName of ['views/month.ejs', 'views/detalhamento.ejs', 'views/home.ejs']) {

  const view = read(viewName);

  for (const copy of ['Valor total (R$)', 'Vai cair em qual fatura?', 'Sugestão feita pela data da compra e pelo fechamento do cartão. Ajuste se necessário.', 'Opcional. Você pode classificar depois sem perder o lançamento.', 'Lançamento só meu', 'Use quando o lançamento não precisar ser dividido.', 'Indicado para despesas fixas. Disponível apenas com 1 parcela.']) {

    fail(view.includes(copy), `${viewName} divergiu do modal canonico Nova compra: ${copy}`);

  }

}





const dbPath = process.env.ORGANIZAPAY_DB_PATH || path.join(root, 'data', 'app.db');

if (fs.existsSync(dbPath)) {

  let Database;

  try { Database = require('better-sqlite3'); }

  catch (error) {

    errors.push(`better-sqlite3 nao pode ser carregado neste ambiente: ${error.message}`);

    Database = null;

  }

  const db = Database ? new Database(dbPath, { readonly: true, fileMustExist: true }) : null;

  if (db) try {

    const integrity = db.pragma('integrity_check', { simple: true });

    fail(integrity === 'ok', `SQLite integrity_check: ${integrity}`);

    const automationTables = db.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'automation_%'").all();

    fail(automationTables.length === 0, `tabelas automation_* ainda presentes: ${automationTables.map((row) => row.name).join(', ')}`);

    const automationSettings = db.prepare("SELECT COUNT(*) AS total FROM app_settings WHERE key LIKE 'AUTOMATION_%'").get();

    fail(Number(automationSettings?.total || 0) === 0, 'configuracoes AUTOMATION_* ainda presentes');

    const expectedTables = [

      'pluggy_credentials', 'pluggy_items', 'pluggy_transactions', 'pluggy_account_links',

      'pluggy_card_endings', 'pluggy_import_policies', 'pluggy_financial_links',

      'pluggy_duplicate_cases', 'pluggy_card_ending_shares', 'pluggy_shared_financial_links',

      'pluggy_openfinance_directory_meta', 'pluggy_openfinance_organisations', 'pluggy_institution_logo_cache',

      'pluggy_installment_groups', 'pluggy_installment_members', 'pluggy_installment_rules',

      'local_card_shares', 'local_card_share_entries', 'pluggy_overwrite_audit', 'attention_notification_state',

      'pluggy_category_catalog', 'pluggy_category_mappings',

      'pluggy_bank_item_state', 'pluggy_bank_accounts', 'pluggy_bank_transactions'

    ];

    for (const table of expectedTables) {

      const row = db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table);

      fail(!!row, `tabela esperada ausente: ${table}`);

    }

    fail(!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_pluggy_financial_bank_identity'").get(), 'indice de identidade Pluggy ausente: execute npm run migrate');

    const shareCols = db.prepare('PRAGMA table_info(pluggy_card_ending_shares)').all().map((r) => r.name);

    fail(shareCols.includes('recipient_card_id'), 'pluggy_card_ending_shares.recipient_card_id ausente');

    const itemCols = db.prepare('PRAGMA table_info(pluggy_items)').all().map((r) => r.name);

    for (const col of ['institution_cnpj','institution_legal_name','institution_friendly_name','institution_custom_name','institution_logo_url','institution_match_confidence','institution_manual_organisation_id','institution_manual_authorisation_server_id','institution_manual_registration_number','institution_manual_legal_name','institution_manual_friendly_name','institution_manual_logo_url']) {

      fail(itemCols.includes(col), `pluggy_items.${col} ausente`);

    }

    const txnCols = db.prepare('PRAGMA table_info(pluggy_transactions)').all().map((r) => r.name);

    for (const col of ['merchant_cnpj','merchant_name','merchant_business_name']) {

      fail(txnCols.includes(col), `pluggy_transactions.${col} ausente`);

    }

    const installmentGroupCols = db.prepare('PRAGMA table_info(pluggy_installment_groups)').all().map((r) => r.name);

    const installmentMemberCols = db.prepare('PRAGMA table_info(pluggy_installment_members)').all().map((r) => r.name);

    for (const col of ['card_last4','purchase_datetime']) {

      fail(installmentGroupCols.includes(col), `pluggy_installment_groups.${col} ausente`);

      fail(installmentMemberCols.includes(col), `pluggy_installment_members.${col} ausente`);

    }

    const accountCols = db.prepare('PRAGMA table_info(pluggy_accounts)').all().map((r) => r.name);

    fail(accountCols.includes('available_credit_limit_cents'), 'pluggy_accounts.available_credit_limit_cents ausente');

    const cardCols = db.prepare('PRAGMA table_info(cards)').all().map((r) => r.name);

    fail(cardCols.includes('last4'), 'cards.last4 ausente');

    const purchaseCategoryCols = db.prepare('PRAGMA table_info(purchase_categories)').all().map((r) => r.name);

    fail(purchaseCategoryCols.includes('seed_key'), 'purchase_categories.seed_key ausente: execute npm run migrate');

    fail(!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_purchase_categories_seed_key'").get(), 'indice seed_key de categorias ausente: execute npm run migrate');

    fail(!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_webhook_events'").get(), 'pluggy_webhook_events ausente: execute npm run migrate');

    fail(!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_pluggy_webhook_events_pending'").get(), 'indice de fila webhook ausente: execute npm run migrate');

    fail(!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_webhook_configs'").get(), 'pluggy_webhook_configs ausente: execute npm run migrate');

    fail(!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_pluggy_webhook_configs_enabled'").get(), 'indice de configuracao webhook ausente: execute npm run migrate');

    fail(!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_pluggy_bank_accounts_user_enabled'").get(), 'indice de contas bancarias ausente: execute npm run migrate');

    fail(!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='index' AND name='idx_pluggy_bank_transactions_user_date'").get(), 'indice de transacoes bancarias ausente: execute npm run migrate');

  } finally {

    db.close();

  }

}



if (errors.length) {

  console.error(`Falhas na verificacao de deploy (${errors.length}):`);

  errors.forEach((error) => console.error(`- ${error}`));

  process.exit(1);

}

console.log('OK - pacote 8.0.84 e schema de deploy coerentes.');

