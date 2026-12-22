require('dotenv').config(); // Carrega as variáveis do .env
const path = require("path");
const fs = require("fs");
const fsp = fs.promises;
const os = require("os");
const crypto = require('crypto');
const express = require("express");
const multer = require("multer");
const axios = require('axios');
const dayjs = require("dayjs");
const utc = require('dayjs/plugin/utc');
const timezone = require('dayjs/plugin/timezone');
const BetterSqlite3 = require('better-sqlite3');
const {
  ORIGINAL_KEY: IMPORT_EDIT_ORIGIN_KEY,
  originalForTransaction,
  preserveOriginalImportedTransaction,
  originalIdentityKeys,
  previewItemIdentity
} = require('./src/importEditIdentity');

let webPush = null;
try {
  webPush = require('web-push');
} catch (err) {
  webPush = null;
}

let QRCode = null;
try {
  QRCode = require('qrcode');
} catch (err) {
  QRCode = null;
}

dayjs.extend(utc);
dayjs.extend(timezone);

// Novas dependências para Auth
const session = require('express-session');
const passport = require('passport');
const GoogleStrategy = require('passport-google-oauth20').Strategy;
const { createSessionStore } = require('./src/app/sessionStore');
const db = require("./src/db");
const { version: APP_VERSION } = require('./package.json');
const { createNotificationNavigationRepository } = require('./src/repositories/notificationNavigation.repository');
const { createNotificationNavigationService } = require('./src/services/notificationNavigation.service');
const { buildMonthTransactionHref, parseFocusedTransactionId } = require('./src/services/transactionNavigation.service');
const { calculateMonthPageKpis } = require('./src/services/monthPageKpis.service');
const { buildMonthFilterQuerySuffix } = require('./src/services/monthFilterNavigation.service');
const {
  BACKUP_FILE_PREFIX,
  BACKUP_MANIFEST_FILENAME,
  BACKUP_SIGNATURE,
  DEFAULT_PRIMARY_BACKUP_DIR,
  DEFAULT_SECONDARY_BACKUP_DIR,
  backupStatusTone,
  copyFileIfExists,
  createTempWorkspace,
  createZipFromDirectory,
  ensureDir,
  extractZip,
  formatBytes,
  hashFileSha256,
  listZipEntries,
  pruneBackupDirectory,
  resolveConfiguredDirectory,
  toDisplayPath,
  triggerLabel,
  validateZipEntries
} = require("./src/backupEngine");
const {
  SETTING_SECTIONS,
  SETTING_DEFINITIONS,
  getSettingDefinition,
  getSettingDefinitionsBySection,
  getSettingSection,
  getSectionTitle,
  buildSeedValue,
  parseBooleanSetting,
  parseIntegerSetting,
  sanitizeSettingValue
} = require("./src/appConfig");
const {
  DEFAULT_PHONE_COUNTRY,
  buildPhoneCountryOptions,
  normalizePhoneForStorage,
  normalizePhoneForWhatsapp,
  decoratePersonPhoneForView
} = require('./src/phone');
const {
  APP_PIN_MIN_LENGTH,
  APP_PIN_MAX_LENGTH,
  APP_PIN_DEFAULT_IDLE_SECONDS,
  APP_PIN_REAUTH_WINDOW_SECONDS,
  APP_PIN_MAX_ATTEMPTS_BEFORE_REAUTH,
  APP_PIN_IDLE_OPTIONS,
  validatePinInput,
  validateNewPinInput,
  normalizePinIdleSeconds,
  getPinIdleOptionLabel,
  buildStoredPinPayload,
  verifyStoredPin,
  getPinFailurePolicy,
  formatPinCooldownLabel
} = require('./src/pinSecurity');
const {
  PASSKEY_MAX_CREDENTIALS_PER_USER,
  PASSKEY_CHALLENGE_MAX_AGE_MS,
  PASSKEY_RUNTIME_AVAILABLE,
  buildPasskeyContext,
  buildPasskeyUserHandle,
  normalizePasskeyLabel,
  generatePasskeyRegistrationOptions,
  verifyPasskeyRegistrationResponse,
  generatePasskeyAuthenticationOptions,
  verifyPasskeyAuthenticationResponse
} = require('./src/passkeySecurity');
const {
  getEmailRuntimeStatus,
  logEmailRuntimeIssue,
  verifyEmailTransport,
  sendEmail
} = require('./src/emailService');
const {
  buildWelcomeEmailTemplate,
  buildTestEmailTemplate
} = require('./src/emailTemplates');
const { getMessageCatalog } = require('./src/messageCatalog');
const { resolveMessage } = require('./src/messageResolver');
const {
  listMessageTemplatesForAdmin,
  normalizeAdminMessageFilters,
  saveMessageTemplateCustomization,
  resetMessageTemplateCustomization
} = require('./src/messageAdminService');
const { buildMessagePreview, buildPushTestPayload } = require('./src/messagePreviewService');
const {
  buildMessageCsvExport,
  buildImportPreviewFromBuffer,
  applyImportPreview
} = require('./src/messageCsvService');
const { registerAuthRoutes, registerSecurityRoutes, registerNotificationsRoutes, registerAdminCoreRoutes, registerAdminMessagesRoutes, registerCardsRoutes, registerFinancesRoutes, registerImportRoutes, registerSummaryRoutes, registerPeopleRoutes, registerSocialShareRoutes, registerMonthlyEmailSummaryRoutes, registerPurchaseCategoriesRoutes, registerPluggyWebhookRoutes, registerPluggyWebhookConfigRoutes, registerBankAccountsRoutes, registerPurchaseSharingRoutes } = require('./src/routes');
const { createCardsService } = require('./src/services/cards.service');
const { applyMonthCardVisuals } = require('./src/services/monthCardVisuals.service');
const { selectDashboardCardPreview } = require('./src/services/dashboardPreview.service');
const { createBankAccountsService } = require('./src/services/bankAccounts.service');
const { createPurchaseAttentionService } = require('./src/services/purchaseAttention.service');
const { resolvePluggyCategoryForUser } = require('./src/pluggy/categories-v711');

// Migração oficial executada explicitamente pelo bootstrap do runtime.
// Seed opcional permanece fora do bootstrap automático.

const EMAIL_RUNTIME_STATUS = getEmailRuntimeStatus();
if (!EMAIL_RUNTIME_STATUS.available) {
  console.warn('[email-runtime]', {
    available: EMAIL_RUNTIME_STATUS.available,
    module: EMAIL_RUNTIME_STATUS.module,
    message: EMAIL_RUNTIME_STATUS.loadErrorMessage || 'nodemailer não carregou neste boot.',
    code: EMAIL_RUNTIME_STATUS.loadErrorCode || null,
    requireStack: EMAIL_RUNTIME_STATUS.requireStack
  });
}

function logEmailFlowError(action, error, extra = {}) {
  console.error('[email-error]', {
    action,
    message: error?.message || 'Erro de e-mail sem mensagem.',
    code: error?.code || null,
    ...extra
  }, error?.stack || error);
}

const CARD_BRAND_OPTIONS = [
  { value: 'visa', label: 'Visa', asset: '/card-brands/visa.svg' },
  { value: 'mastercard', label: 'Mastercard', asset: '/card-brands/mastercard.svg' },
  { value: 'elo', label: 'Elo', asset: '/card-brands/elo.svg' },
  { value: 'amex', label: 'American Express', asset: '/card-brands/amex.svg' },
  { value: 'hipercard', label: 'Hipercard', asset: '/card-brands/hipercard.svg' },
  { value: 'diners', label: 'Diners Club', asset: '/card-brands/diners.svg' },
  { value: 'discover', label: 'Discover', asset: '/card-brands/discover.svg' },
  { value: 'aura', label: 'Aura', asset: '/card-brands/aura.svg' }
];

const CARD_BRAND_ALIASES = new Map([
  ['', ''],
  ['visa', 'visa'],
  ['mastercard', 'mastercard'],
  ['master', 'mastercard'],
  ['master card', 'mastercard'],
  ['elo', 'elo'],
  ['amex', 'amex'],
  ['american express', 'amex'],
  ['americanexpress', 'amex'],
  ['hipercard', 'hipercard'],
  ['diners', 'diners'],
  ['diners club', 'diners'],
  ['dinersclub', 'diners'],
  ['discover', 'discover'],
  ['aura', 'aura']
]);

function normalizeCardBrand(value) {
  const cleaned = String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
  return CARD_BRAND_ALIASES.get(cleaned) || '';
}

function getCardBrandMeta(value) {
  const normalized = normalizeCardBrand(value);
  if (!normalized) return null;
  return CARD_BRAND_OPTIONS.find((option) => option.value === normalized) || null;
}

// Schema permanente fica exclusivamente na trilha oficial de migração (Fase 1B).
const { parseCsvByCardName } = require("./src/importers");
const { formatBRLFromCents, parseMonthYear, toISOFromBRDate, centsFromPtBrMoney } = require("./src/utils");
const { buildMonthTransactionsCsv } = require("./src/monthTransactionsCsv");
const { createDatabaseMaintenanceService } = require("./src/services/databaseMaintenance.service");
const {
  PIX_DEFAULT_STATE, PIX_DEFAULT_CITY, PIX_STATE_OPTIONS,
  PIX_CITY_SUGGESTIONS_BY_STATE, PIX_ALL_CITY_SUGGESTIONS,
  normalizePixState, guessPixStateByCity
} = require('./src/brazil-locations');
const {
  normalizePixKeyType, normalizePixKeyValue, formatPixKeyValueForInput,
  validatePixProfile, sanitizePixText, sanitizeTxid, buildPixPayload
} = require('./src/pix');

const formatDateBR = (dateStr) => { if (!dateStr) return "-"; return dayjs(dateStr).format("DD/MM/YYYY"); };
const { computeDueDate } = require("./src/dueDate");

const EFFECTIVE_DUE_MONTH_SQL = "COALESCE(t.due_month, i.month)";
const EFFECTIVE_DUE_YEAR_SQL = "COALESCE(t.due_year, i.year)";

const PROFILE_SIGNATURE_MAX_LENGTH = 60;
const PROFILE_SIGNATURE_VIBE_OPTIONS = Object.freeze([
  { code: 'paga_direitinho', label: 'Paga direitinho' },
  { code: 'cobra_com_jeitinho', label: 'Contas em ordem' },
  { code: 'topa_dividir', label: 'Topa dividir' },
  { code: 'sempre_organizado', label: 'Sempre organizado' },
  { code: 'acerta_rapidinho', label: 'Acerta rapidinho' },
  { code: 'divide_na_boa', label: 'Divide na boa' },
  { code: 'ta_em_dia', label: 'Tá em dia' },
  { code: 'bom_com_numeros', label: 'Bom com números' }
]);
const PROFILE_SIGNATURE_VIBE_MAP = new Map(PROFILE_SIGNATURE_VIBE_OPTIONS.map((option) => [option.code, option]));

function normalizeProfileSignatureText(value, { max = PROFILE_SIGNATURE_MAX_LENGTH } = {}) {
  return String(value || '')
    .replace(/[\r\n]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, Math.max(0, Number(max || 0)))
    .trim();
}

function normalizeProfileSignatureVibe(value) {
  const normalized = String(value || '').trim().toLowerCase();
  return PROFILE_SIGNATURE_VIBE_MAP.has(normalized) ? normalized : '';
}

function getProfileSignatureVibeMeta(value) {
  const normalized = normalizeProfileSignatureVibe(value);
  return normalized ? (PROFILE_SIGNATURE_VIBE_MAP.get(normalized) || null) : null;
}

function normalizeAllocationPersonIds(rawPersonIds, validPeople) {
  let personIds = rawPersonIds || [];
  if (!Array.isArray(personIds)) personIds = [personIds];
  const normalized = Array.from(new Set(personIds.map(Number).filter(Number.isInteger).filter(pid => pid > 0)));
  if (normalized.some(pid => !validPeople.has(pid))) {
    throw new Error('Uma das pessoas selecionadas não está disponível para novos rateios. Atualize a lista antes de salvar.');
  }
  return normalized;
}

function buildEqualShareMap(totalCents, personIds) {
  const normalizedIds = Array.from(new Set((personIds || []).map(Number).filter(Boolean)));
  const shareMap = {};
  if (!normalizedIds.length) return shareMap;

  const numericTotal = Number(totalCents || 0);
  const share = Math.floor(numericTotal / normalizedIds.length);
  const remainder = numericTotal - (share * normalizedIds.length);

  normalizedIds.forEach((pid, idx) => {
    const extra = idx < Math.abs(remainder) ? Math.sign(remainder) : 0;
    shareMap[pid] = share + extra;
  });

  return shareMap;
}

function buildWeightedShareMap(totalCents, personIds, weightMap) {
  const normalizedIds = Array.from(new Set((personIds || []).map(Number).filter(Boolean))).sort((a, b) => a - b);
  const shareMap = {};
  if (!normalizedIds.length) return shareMap;

  const numericTotal = Number(totalCents || 0);
  const sign = numericTotal < 0 ? -1 : 1;
  const targetAbs = Math.abs(numericTotal);
  const weighted = normalizedIds.map((personId) => ({
    personId,
    weight: Math.abs(Number(weightMap?.[personId] ?? weightMap?.[String(personId)] ?? 0))
  })).filter((row) => row.weight > 0);
  const totalWeight = weighted.reduce((sum, row) => sum + row.weight, 0);
  if (!weighted.length || totalWeight <= 0) return buildEqualShareMap(numericTotal, normalizedIds);

  const working = weighted.map((row) => {
    const exact = targetAbs * row.weight / totalWeight;
    const base = Math.floor(exact);
    return { ...row, base, fraction: exact - base };
  });
  let remainder = targetAbs - working.reduce((sum, row) => sum + row.base, 0);
  working.sort((a, b) => (b.fraction - a.fraction) || (a.personId - b.personId));
  for (let i = 0; i < working.length && remainder > 0; i += 1, remainder -= 1) working[i].base += 1;
  working.forEach((row) => { shareMap[row.personId] = sign * row.base; });
  return shareMap;
}

function inferAllocationMode(totalCents, allocationRows) {
  const rows = Array.isArray(allocationRows) ? allocationRows : [];
  const personIds = rows.map(row => Number(row.person_id || row.id || 0)).filter(Boolean);
  if (personIds.length <= 1) return 'equal';

  const actualValues = rows
    .map(row => Number(row.share_cents || 0))
    .sort((a, b) => a - b);
  const expectedValues = personIds
    .map(pid => Number(buildEqualShareMap(totalCents, personIds)[pid] || 0))
    .sort((a, b) => a - b);

  if (actualValues.length !== expectedValues.length) return 'exact';
  return actualValues.every((value, index) => value === expectedValues[index]) ? 'equal' : 'exact';
}

function normalizeShareAmountInput(rawValue) {
  if (rawValue === null || rawValue === undefined) return null;
  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) return Math.round(rawValue);

  const stringValue = String(rawValue).trim();
  if (!stringValue) return null;
  if (/^-?\d+$/.test(stringValue)) return Number(stringValue);

  const digits = stringValue.replace(/\D/g, '');
  if (!digits) return null;
  return Number(digits);
}

function parseAllocationPlan({
  rawPersonIds,
  validPeople,
  rawSplitMode,
  rawShareAmounts,
  targetRows,
  requireSplitModeSelection = false,
  allowProportionalExactAcrossDifferentAmounts = false
}) {
  const personIds = normalizeAllocationPersonIds(rawPersonIds, validPeople);
  if (!personIds.length) {
    return { personIds: [], splitMode: 'equal', shareMapsByTxnId: new Map() };
  }

  const rows = Array.isArray(targetRows) ? targetRows : [];
  const requestedMode = String(rawSplitMode || '').trim().toLowerCase();
  const mustChooseSplitMode = !!requireSplitModeSelection && personIds.length > 1;

  if (mustChooseSplitMode && requestedMode !== 'equal' && requestedMode !== 'exact') {
    throw new Error('Escolha como a compra será dividida antes de salvar.');
  }

  const splitMode = personIds.length > 1 && requestedMode === 'exact' ? 'exact' : 'equal';

  if (splitMode !== 'exact') {
    const shareMapsByTxnId = new Map();
    rows.forEach((targetTxn) => {
      shareMapsByTxnId.set(Number(targetTxn.id), buildEqualShareMap(Number(targetTxn.amount_cents || 0), personIds));
    });
    return { personIds, splitMode: 'equal', shareMapsByTxnId };
  }

  const baseAmount = Number(rows[0]?.amount_cents || 0);
  const differentAmountRow = rows.find(row => Number(row.amount_cents || 0) !== baseAmount);
  if (differentAmountRow && !allowProportionalExactAcrossDifferentAmounts) {
    throw new Error('O valor definido só funciona quando todas as compras escolhidas têm o mesmo valor. Use partes iguais ou aplique em uma compra por vez.');
  }

  const shareSource = rawShareAmounts && typeof rawShareAmounts === 'object' ? rawShareAmounts : {};
  const shareMap = {};
  const targetSign = baseAmount < 0 ? -1 : 1;

  for (const personId of personIds) {
    const rawValue = Object.prototype.hasOwnProperty.call(shareSource, personId)
      ? shareSource[personId]
      : shareSource[String(personId)];
    const cents = normalizeShareAmountInput(rawValue);
    if (cents === null || !Number.isFinite(cents)) {
      throw new Error('Revise os valores definidos. Cada pessoa marcada precisa ter um valor válido.');
    }

    const absoluteCents = Math.abs(Math.round(cents));
    shareMap[personId] = targetSign < 0 ? -absoluteCents : absoluteCents;
  }

  const targetAbs = Math.abs(baseAmount);
  const totalDefinedAbs = personIds.reduce((sum, personId) => sum + Math.abs(Number(shareMap[personId] || 0)), 0);
  if (totalDefinedAbs !== targetAbs) {
    const diff = Math.abs(targetAbs - totalDefinedAbs);
    const diffLabel = formatBRLFromCents(diff);
    if (totalDefinedAbs < targetAbs) {
      throw new Error(`Ainda falta ${diffLabel} para fechar o total da compra.`);
    }
    throw new Error(`Passou ${diffLabel} do total da compra. Dá uma aparada e tenta de novo.`);
  }

  const shareMapsByTxnId = new Map();
  rows.forEach((targetTxn) => {
    const targetAmount = Number(targetTxn.amount_cents || 0);
    const nextMap = targetAmount === baseAmount
      ? { ...shareMap }
      : buildWeightedShareMap(targetAmount, personIds, shareMap);
    shareMapsByTxnId.set(Number(targetTxn.id), nextMap);
  });

  return { personIds, splitMode: 'exact', shareMapsByTxnId };
}

function replaceAllocationsForTransactions(userId, targetRows, allocationPlan) {
  const del = db.prepare("DELETE FROM allocations WHERE transaction_id = ? AND user_id = ?");
  const ins = db.prepare("INSERT INTO allocations(user_id, transaction_id, person_id, share_cents, created_at) VALUES (?, ?, ?, ?, ?)");

  db.transaction(() => {
    (targetRows || []).forEach((targetTxn) => {
      del.run(targetTxn.id, userId);

      const shareMap = allocationPlan.shareMapsByTxnId.get(Number(targetTxn.id)) || {};
      (allocationPlan.personIds || []).forEach((personId) => {
        ins.run(userId, targetTxn.id, personId, Number(shareMap[personId] || 0), nowIso());
      });
    });
  })();
}


const app = express();
// Nao revelar a tecnologia do servidor e impedir interpretacao de arquivos como outro MIME.
app.disable('x-powered-by');
app.use((_req, res, next) => {
  res.set('X-Content-Type-Options', 'nosniff');
  next();
});

// CSV e PDF sao recebidos em memoria. Arquivos sem limite podem esgotar o processo Node.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024, files: 10 } });
const backupRestoreUpload = multer({
  dest: path.join(os.tmpdir(), 'acerttapay-restore-uploads'),
  limits: { fileSize: 250 * 1024 * 1024 }
});

const currentConfigTimestamp = () => dayjs().toISOString();
const appSettingsInsertIfMissing = db.prepare(`
  INSERT OR IGNORE INTO app_settings (key, value, updated_at, updated_by_user_id)
  VALUES (?, ?, ?, NULL)
`);
const appSettingsUpsert = db.prepare(`
  INSERT INTO app_settings (key, value, updated_at, updated_by_user_id)
  VALUES (?, ?, ?, ?)
  ON CONFLICT(key) DO UPDATE SET
    value = excluded.value,
    updated_at = excluded.updated_at,
    updated_by_user_id = excluded.updated_by_user_id
`);
const appSettingsSelectAll = db.prepare(`SELECT key, value, updated_at, updated_by_user_id FROM app_settings ORDER BY key ASC`);
const appSettingsSelectValueByKey = db.prepare(`SELECT value FROM app_settings WHERE key = ? LIMIT 1`);
const appSettingsDeleteByKey = db.prepare(`DELETE FROM app_settings WHERE key = ?`);
const APP_SETUP_COMPLETED_KEY = 'APP_SETUP_COMPLETED';
const GOOGLE_SETUP_KEYS = ['GOOGLE_CLIENT_ID', 'GOOGLE_CLIENT_SECRET', 'GOOGLE_CALLBACK_URL'];
const BACKUP_GOOGLE_REFRESH_TOKEN_KEY = 'BACKUP_GOOGLE_REFRESH_TOKEN';
const BACKUP_GOOGLE_CONNECTED_EMAIL_KEY = 'BACKUP_GOOGLE_CONNECTED_EMAIL';
const BACKUP_GOOGLE_CONNECTED_AT_KEY = 'BACKUP_GOOGLE_CONNECTED_AT';
const BACKUP_GOOGLE_FOLDER_ID_KEY = 'BACKUP_GOOGLE_FOLDER_ID';
const BACKUP_GOOGLE_SCOPE_KEY = 'BACKUP_GOOGLE_SCOPE';
const BACKUP_GOOGLE_FOLDER_NAME_META_KEY = 'BACKUP_GOOGLE_FOLDER_NAME_META';

const backupRunsInsert = db.prepare(`
  INSERT INTO backup_runs (
    backup_name, trigger_kind, status, size_bytes, local_primary_path, local_secondary_path,
    google_file_id, google_view_link, google_folder_id, manifest_json, message, created_by_user_id, started_at, finished_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const backupRunsSelectRecent = db.prepare(`SELECT * FROM backup_runs ORDER BY started_at DESC LIMIT ?`);
const backupRunsSelectById = db.prepare(`SELECT * FROM backup_runs WHERE id = ? LIMIT 1`);
const backupRestoresInsert = db.prepare(`
  INSERT INTO backup_restores (backup_name, uploaded_filename, status, message, safety_backup_run_id, restored_by_user_id, started_at, finished_at)
  VALUES (?, ?, ?, ?, ?, ?, ?, ?)
`);
const backupRestoresSelectRecent = db.prepare(`SELECT * FROM backup_restores ORDER BY started_at DESC LIMIT ?`);
const emailDeliveryEventsInsert = db.prepare(`
  INSERT INTO email_delivery_events (
    kind, target_user_id, recipient_email, subject, status, provider_message_id, error_message,
    attempt_no, payload_json, created_by_user_id, created_at, sent_at, updated_at
  ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
`);
const emailDeliveryEventsUpdateResult = db.prepare(`
  UPDATE email_delivery_events
     SET status = ?,
         provider_message_id = ?,
         error_message = ?,
         sent_at = ?,
         updated_at = ?,
         payload_json = COALESCE(?, payload_json)
   WHERE id = ?
`);
const emailDeliveryEventsSelectRecent = db.prepare(`
  SELECT e.*, creator.name AS created_by_name, creator.email AS created_by_email, target.name AS target_user_name
    FROM email_delivery_events e
    LEFT JOIN users creator ON creator.id = e.created_by_user_id
    LEFT JOIN users target ON target.id = e.target_user_id
   ORDER BY e.created_at DESC, e.id DESC
   LIMIT ?
`);
const emailDeliveryEventsCountAttemptsForUserKind = db.prepare(`
  SELECT COUNT(*) AS total
    FROM email_delivery_events
   WHERE kind = ?
     AND COALESCE(target_user_id, 0) = ?
`);
const emailDeliveryEventsSelectLatestWelcomeByUser = db.prepare(`
  SELECT e.*
    FROM email_delivery_events e
   WHERE e.kind = 'welcome'
     AND e.target_user_id = ?
   ORDER BY e.created_at DESC, e.id DESC
   LIMIT 1
`);
const emailDeliveryEventsSelectLatestWelcomeForUsers = db.prepare(`
  SELECT e.*
    FROM email_delivery_events e
    INNER JOIN (
      SELECT target_user_id, MAX(id) AS last_id
        FROM email_delivery_events
       WHERE kind = 'welcome'
         AND target_user_id IS NOT NULL
       GROUP BY target_user_id
    ) latest ON latest.last_id = e.id
`);

let runtimeSettingsCache = {};
let appSetupCompleted = false;
let pushRuntimeEnabled = false;
let googleAuthConfigured = false;
let scheduledDuePushSweepRunning = false;
let duePushSchedulerInitialHandle = null;
let duePushSchedulerIntervalHandle = null;
let scheduledMonthlyFinanceAlertSweepRunning = false;
let financeDateAlertSchedulerInitialHandle = null;
let financeDateAlertSchedulerIntervalHandle = null;
let purchaseAttentionSweepRunning = false;
let purchaseAttentionSchedulerInitialHandle = null;
let purchaseAttentionSchedulerIntervalHandle = null;
let recurringSweepRunning = false;
let recurringSchedulerInitialHandle = null;
let recurringSchedulerIntervalHandle = null;
let databaseMaintenanceRunning = false;
let databaseMaintenanceSchedulerInitialHandle = null;
let databaseMaintenanceSchedulerIntervalHandle = null;
let backupSchedulerHandle = null;
let backupSchedulerNextRunAt = null;
let backupJobRunning = false;
let backupRestoreRunning = false;
const RECURRING_SYNC_INITIAL_DELAY_MS = Math.max(1000, Number(process.env.RECURRING_SYNC_INITIAL_DELAY_MS || 10000) || 10000);
const RECURRING_SYNC_INTERVAL_MINUTES = Math.max(1, Number(process.env.RECURRING_SYNC_INTERVAL_MINUTES || 5) || 5);
const DB_MAINTENANCE_INITIAL_DELAY_MS = Math.max(5000, Number(process.env.DB_MAINTENANCE_INITIAL_DELAY_MS || 20000) || 20000);
const DB_MAINTENANCE_INTERVAL_MINUTES = Math.max(15, Number(process.env.DB_MAINTENANCE_INTERVAL_MINUTES || 60) || 60);
const databaseMaintenanceService = createDatabaseMaintenanceService({ db });

function seedAppSettingsFromBootstrap() {
  const now = currentConfigTimestamp();
  SETTING_DEFINITIONS.forEach((definition) => {
    appSettingsInsertIfMissing.run(definition.key, buildSeedValue(definition), now);
  });
}

function readRuntimeSettingsFromDb() {
  const rows = appSettingsSelectAll.all();
  const stored = new Map(rows.map((row) => [row.key, row.value == null ? '' : String(row.value)]));
  const next = {};
  SETTING_DEFINITIONS.forEach((definition) => {
    next[definition.key] = stored.has(definition.key)
      ? stored.get(definition.key)
      : buildSeedValue(definition);
  });
  return next;
}

function readSetupCompletedFlagFromDb() {
  const row = appSettingsSelectValueByKey.get(APP_SETUP_COMPLETED_KEY);
  return parseBooleanSetting(row?.value, false);
}

function isAppSetupCompleted() {
  return appSetupCompleted;
}

function getUsersCount() {
  return Number(db.prepare('SELECT COUNT(*) AS total FROM users').get()?.total || 0);
}

function isInitialSetupRequired() {
  return !isAppSetupCompleted() && getUsersCount() === 0;
}

function getSettingValue(key) {
  const definition = getSettingDefinition(key);
  const hasRuntimeValue = Object.prototype.hasOwnProperty.call(runtimeSettingsCache, key);
  const storedValue = hasRuntimeValue
    ? (runtimeSettingsCache[key] == null ? '' : String(runtimeSettingsCache[key]))
    : '';

  if (!isAppSetupCompleted() && definition && !String(storedValue || '').trim()) {
    return buildSeedValue(definition);
  }

  if (hasRuntimeValue) {
    return storedValue;
  }

  return definition ? buildSeedValue(definition) : '';
}

function getSettingText(key, fallback = '') {
  const value = String(getSettingValue(key) || '').trim();
  return value || fallback;
}

function getSettingBoolean(key, fallback = false) {
  const definition = getSettingDefinition(key);
  return parseBooleanSetting(
    getSettingValue(key),
    definition ? parseBooleanSetting(definition.defaultValue, fallback) : fallback
  );
}

function getSettingInt(key, fallback = 0) {
  const definition = getSettingDefinition(key);
  return parseIntegerSetting(
    getSettingValue(key),
    definition ? parseIntegerSetting(definition.defaultValue, fallback, {
      min: definition.min ?? null,
      max: definition.max ?? null
    }) : fallback,
    {
      min: definition?.min ?? null,
      max: definition?.max ?? null
    }
  );
}

function getInternalSettingValue(key, fallback = '') {
  const row = appSettingsSelectValueByKey.get(key);
  const value = row?.value == null ? '' : String(row.value);
  return value || fallback;
}

function setInternalSettings(entries, updatedByUserId = null) {
  const now = currentConfigTimestamp();
  db.transaction(() => {
    Object.entries(entries || {}).forEach(([key, value]) => {
      appSettingsUpsert.run(key, String(value ?? ''), now, updatedByUserId || null);
    });
  })();
}

function clearInternalSettings(keys, updatedByUserId = null) {
  const now = currentConfigTimestamp();
  db.transaction(() => {
    (keys || []).forEach((key) => {
      appSettingsDeleteByKey.run(key);
    });
    if (updatedByUserId) {
      appSettingsUpsert.run(APP_SETUP_COMPLETED_KEY, '1', now, updatedByUserId);
    }
  })();
}

function getPushInfrastructureRuntimeConfig() {
  return {
    publicKey: getSettingText('VAPID_PUBLIC_KEY'),
    privateKey: getSettingText('VAPID_PRIVATE_KEY'),
    subject: getSettingText('VAPID_SUBJECT', 'mailto:no-reply@acerttapay.local')
  };
}

function getAutomaticAlertScheduleRuntimeConfig() {
  return {
    timezone: getSettingText('CARD_DUE_PUSH_TIMEZONE', 'America/Sao_Paulo') || 'America/Sao_Paulo',
    hour: Math.max(0, Math.min(23, Number(getSettingInt('CARD_DUE_PUSH_HOUR', 10) || 10))),
    minute: Math.max(0, Math.min(59, Number(getSettingInt('CARD_DUE_PUSH_MINUTE', 0) || 0))),
    checkIntervalMinutes: Math.max(1, Number(getSettingInt('CARD_DUE_PUSH_CHECK_INTERVAL_MINUTES', 10) || 10))
  };
}

function getCardDueTodayPushRuntimeConfig() {
  return {
    ...getPushInfrastructureRuntimeConfig(),
    ...getAutomaticAlertScheduleRuntimeConfig(),
    duePushEnabled: getSettingBoolean('CARD_DUE_PUSH_ENABLED', true),
    maxSendsPerDay: Math.max(0, Number(getSettingInt('CARD_DUE_PUSH_MAX_SENDS_PER_DAY', 1) || 0)),
    repeatIntervalMinutes: Math.max(0, Number(getSettingInt('CARD_DUE_PUSH_REPEAT_INTERVAL_MINUTES', 0) || 0))
  };
}

function getMonthlyFinanceDateAlertRuntimeConfig() {
  return {
    enabled: getSettingBoolean('MONTHLY_FINANCE_DATE_ALERT_ENABLED', true),
    ...getAutomaticAlertScheduleRuntimeConfig()
  };
}

function getPushRuntimeConfig() {
  return getCardDueTodayPushRuntimeConfig();
}

function getEmailRuntimeConfig() {
  return {
    enabled: getSettingBoolean('WELCOME_EMAIL_ENABLED', true),
    host: getSettingText('MAIL_SMTP_HOST'),
    port: getSettingInt('MAIL_SMTP_PORT', 587),
    secure: getSettingBoolean('MAIL_SMTP_SECURE', false),
    requireTLS: getSettingBoolean('MAIL_SMTP_REQUIRE_TLS', true),
    trustSystemCA: getSettingBoolean('MAIL_SMTP_TRUST_SYSTEM_CA', false),
    allowSelfSigned: getSettingBoolean('MAIL_SMTP_ALLOW_SELF_SIGNED', false),
    servername: getSettingText('MAIL_SMTP_SERVERNAME'),
    caCert: String(getSettingValue('MAIL_SMTP_CA_CERT') || ''),
    user: getSettingText('MAIL_SMTP_USER'),
    pass: getSettingText('MAIL_SMTP_PASS'),
    fromEmail: getSettingText('MAIL_FROM_EMAIL'),
    fromName: getSettingText('MAIL_FROM_NAME', 'AcerttaPay') || 'AcerttaPay',
    replyTo: getSettingText('MAIL_REPLY_TO'),
    welcomeSubject: getSettingText('WELCOME_EMAIL_SUBJECT', 'Seu acesso ao AcerttaPay foi liberado') || 'Seu acesso ao AcerttaPay foi liberado',
    loginUrl: getSettingText('WELCOME_EMAIL_LOGIN_URL')
  };
}

function isEmailConfigured(config = getEmailRuntimeConfig()) {
  return !!(config.host && Number(config.port || 0) > 0 && config.user && config.pass && config.fromEmail);
}

function getEmailConnectionModeLabel(config = getEmailRuntimeConfig()) {
  return config.secure ? 'SMTPS' : (config.requireTLS ? 'STARTTLS' : 'SMTP');
}

function buildEmailTransportLogContext(config = getEmailRuntimeConfig()) {
  const safeConfig = config && typeof config === 'object' ? config : {};
  return {
    host: safeConfig.host || null,
    port: safeConfig.port || null,
    secure: !!safeConfig.secure,
    requireTLS: !!safeConfig.requireTLS,
    trustSystemCA: !!safeConfig.trustSystemCA,
    allowSelfSigned: !!safeConfig.allowSelfSigned,
    servername: safeConfig.servername || null,
    customCAConfigured: !!String(safeConfig.caCert || '').trim()
  };
}

function buildAppOriginFromRequest(req) {
  const forwardedProto = String(req?.get?.('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase();
  const forwardedHost = String(req?.get?.('x-forwarded-host') || '').split(',')[0].trim();
  const protocol = forwardedProto || (req?.secure ? 'https' : (req?.protocol ? String(req.protocol).trim().toLowerCase() : 'http'));
  const host = forwardedHost || String(req?.get?.('host') || '').trim();
  if (!host) return '';
  return `${protocol}://${host}`;
}

function buildLoginUrl(req) {
  const explicit = getSettingText('WELCOME_EMAIL_LOGIN_URL');
  if (explicit) return explicit;
  const origin = buildAppOriginFromRequest(req);
  return origin ? `${origin}/login` : '/login';
}

function buildAppUrl(req, targetPath = '/') {
  const rawPath = String(targetPath || '/').trim();
  const safePath = rawPath.startsWith('/') ? rawPath : `/${rawPath}`;
  const origin = buildAppOriginFromRequest(req);
  return origin ? `${origin}${safePath}` : safePath;
}

function sanitizeAdminEmailMessage(value) {
  return String(value || '').trim().slice(0, 280);
}

function summarizeEmailPayload(payload = {}) {
  const safe = payload && typeof payload === 'object' ? payload : {};
  const period = safe.period && typeof safe.period === 'object'
    ? { month: Number(safe.period.month || 0) || null, year: Number(safe.period.year || 0) || null }
    : null;
  const sections = safe.sections && typeof safe.sections === 'object'
    ? Object.fromEntries(Object.entries(safe.sections).map(([key, value]) => [key, !!value]))
    : null;
  const attachments = safe.attachments && typeof safe.attachments === 'object'
    ? {
        transactionsCsv: !!safe.attachments.transactionsCsv,
        csvFilename: String(safe.attachments.csvFilename || '').trim(),
        csvRowCount: Number(safe.attachments.csvRowCount || 0) || 0,
        csvByteLength: Number(safe.attachments.csvByteLength || 0) || 0
      }
    : null;
  const urls = safe.urls && typeof safe.urls === 'object'
    ? {
        appUrl: String(safe.urls.appUrl || '').trim(),
        analyticsUrl: String(safe.urls.analyticsUrl || '').trim()
      }
    : null;

  return JSON.stringify({
    loginUrl: String(safe.loginUrl || '').trim(),
    subject: String(safe.subject || '').trim(),
    preview: String(safe.preview || '').trim(),
    customMessage: sanitizeAdminEmailMessage(safe.customMessage || ''),
    period,
    sections,
    attachments,
    urls,
    accepted: Array.isArray(safe.accepted) ? safe.accepted.slice(0, 5) : [],
    rejected: Array.isArray(safe.rejected) ? safe.rejected.slice(0, 5) : [],
    response: String(safe.response || '').trim()
  });
}

function createEmailDeliveryEvent({ kind, targetUserId = null, recipientEmail, subject, attemptNo = 1, status = 'pending', payload = null, createdByUserId = null }) {
  const now = currentConfigTimestamp();
  const result = emailDeliveryEventsInsert.run(
    String(kind || 'welcome').trim() || 'welcome',
    targetUserId ? Number(targetUserId) : null,
    String(recipientEmail || '').trim(),
    String(subject || '').trim(),
    String(status || 'pending').trim() || 'pending',
    null,
    null,
    Math.max(1, Number(attemptNo || 1) || 1),
    payload ? summarizeEmailPayload(payload) : null,
    createdByUserId ? Number(createdByUserId) : null,
    now,
    null,
    now
  );
  return Number(result.lastInsertRowid || 0);
}

function finalizeEmailDeliveryEvent(eventId, { status, providerMessageId = '', errorMessage = '', payload = null } = {}) {
  const now = currentConfigTimestamp();
  const normalizedStatus = String(status || 'error').trim() || 'error';
  const sentAt = normalizedStatus === 'sent' ? now : null;
  emailDeliveryEventsUpdateResult.run(
    normalizedStatus,
    String(providerMessageId || '').trim() || null,
    String(errorMessage || '').trim() || null,
    sentAt,
    now,
    payload ? summarizeEmailPayload(payload) : null,
    Number(eventId || 0)
  );
}

function getNextEmailAttemptNo(kind, targetUserId) {
  const safeKind = String(kind || '').trim() || 'welcome';
  const safeUserId = Number(targetUserId || 0);
  if (!safeUserId) return 1;
  const row = emailDeliveryEventsCountAttemptsForUserKind.get(safeKind, safeUserId);
  return Math.max(1, Number(row?.total || 0) + 1);
}

function getNextWelcomeEmailAttemptNo(targetUserId) {
  return getNextEmailAttemptNo('welcome', targetUserId);
}

function getLatestWelcomeEmailStatusMap() {
  const rows = emailDeliveryEventsSelectLatestWelcomeForUsers.all();
  const map = new Map();
  rows.forEach((row) => {
    map.set(Number(row.target_user_id || 0), row);
  });
  return map;
}

function mapEmailDeliveryStatus(row, { timeZone = 'America/Sao_Paulo' } = {}) {
  if (!row) {
    return {
      key: 'never',
      label: 'Nunca enviado',
      tone: 'muted',
      detail: 'Ainda não saiu nenhum boas-vindas daqui.',
      sentAtLabel: '',
      errorMessage: ''
    };
  }

  const status = String(row.status || '').trim().toLowerCase();
  if (status === 'sent') {
    return {
      key: row.attempt_no > 1 ? 'resent' : 'sent',
      label: row.attempt_no > 1 ? 'Reenviado' : 'Enviado',
      tone: 'success',
      detail: row.sent_at ? `Última saída em ${formatAdminDateTime(row.sent_at, timeZone)}.` : 'Mensagem enviada com sucesso.',
      sentAtLabel: row.sent_at ? formatAdminDateTime(row.sent_at, timeZone) : '',
      errorMessage: ''
    };
  }

  if (status === 'pending') {
    return {
      key: 'pending',
      label: 'Na fila',
      tone: 'warning',
      detail: 'O disparo foi armado, mas ainda não confirmou a saída.',
      sentAtLabel: '',
      errorMessage: ''
    };
  }

  return {
    key: 'failed',
    label: 'Falhou',
    tone: 'warning',
    detail: row.error_message || 'Não consegui mandar esse e-mail agora.',
    sentAtLabel: '',
    errorMessage: row.error_message || ''
  };
}

function mapEmailDeliveryEventForAdmin(row, { timeZone = 'America/Sao_Paulo' } = {}) {
  const status = mapEmailDeliveryStatus(row, { timeZone });
  return {
    ...row,
    statusTone: status.tone,
    statusLabel: status.label,
    targetName: row.target_user_name || row.recipient_email || 'Destino',
    createdByLabel: row.created_by_name || row.created_by_email || 'Admin',
    createdAtLabel: formatAdminDateTime(row.created_at, timeZone),
    sentAtLabel: row.sent_at ? formatAdminDateTime(row.sent_at, timeZone) : '',
    errorMessage: row.error_message || ''
  };
}

async function sendWelcomeEmailToUser({ targetUser, createdByUser, customMessage = '', req }) {
  const emailConfig = getEmailRuntimeConfig();
  if (!isEmailConfigured(emailConfig)) {
    throw new Error('O SMTP ainda não está redondo. Preencha host, porta, usuário, senha e remetente antes de mandar o boas-vindas.');
  }

  const safeTarget = targetUser && typeof targetUser === 'object' ? targetUser : {};
  const safeRecipientEmail = normalizeEmail(safeTarget.email);
  if (!safeRecipientEmail) {
    throw new Error('Esse acesso ainda está sem e-mail válido para receber o boas-vindas.');
  }

  const template = buildWelcomeEmailTemplate({
    appName: 'AcerttaPay',
    recipientName: safeTarget.name || safeRecipientEmail.split('@')[0],
    adminName: createdByUser?.name || createdByUser?.email || '',
    loginUrl: buildLoginUrl(req),
    role: safeTarget.role || 'user',
    customMessage: sanitizeAdminEmailMessage(customMessage),
    subject: emailConfig.welcomeSubject
  });
  const attemptNo = getNextWelcomeEmailAttemptNo(safeTarget.id);
  const eventId = createEmailDeliveryEvent({
    kind: 'welcome',
    targetUserId: safeTarget.id,
    recipientEmail: safeRecipientEmail,
    subject: template.subject,
    attemptNo,
    payload: {
      loginUrl: buildLoginUrl(req),
      preview: template.preview,
      customMessage: sanitizeAdminEmailMessage(customMessage),
      subject: template.subject
    },
    createdByUserId: createdByUser?.id || null
  });

  try {
    const sendResult = await sendEmail(emailConfig, {
      to: safeRecipientEmail,
      subject: template.subject,
      html: template.html,
      text: template.text
    });

    finalizeEmailDeliveryEvent(eventId, {
      status: 'sent',
      providerMessageId: sendResult.messageId,
      payload: {
        loginUrl: buildLoginUrl(req),
        preview: template.preview,
        customMessage: sanitizeAdminEmailMessage(customMessage),
        subject: template.subject,
        accepted: sendResult.accepted,
        rejected: sendResult.rejected,
        response: sendResult.response
      }
    });

    return {
      eventId,
      attemptNo,
      sent: true,
      messageId: sendResult.messageId,
      subject: template.subject
    };
  } catch (error) {
    logEmailFlowError('welcome-send', error, {
      targetUserId: safeTarget.id || null,
      recipientEmail: safeRecipientEmail,
      subject: template.subject,
      ...buildEmailTransportLogContext(emailConfig)
    });
    finalizeEmailDeliveryEvent(eventId, {
      status: 'error',
      errorMessage: error?.message || 'Não consegui mandar esse e-mail agora.',
      payload: {
        loginUrl: buildLoginUrl(req),
        preview: template.preview,
        customMessage: sanitizeAdminEmailMessage(customMessage),
        subject: template.subject
      }
    });
    throw error;
  }
}

async function sendAdminTestEmail({ recipientEmail, createdByUser, req }) {
  const emailConfig = getEmailRuntimeConfig();
  if (!isEmailConfigured(emailConfig)) {
    throw new Error('Complete host, porta, usuário, senha e remetente antes de testar o e-mail.');
  }

  const safeRecipientEmail = normalizeEmail(recipientEmail);
  if (!safeRecipientEmail) {
    throw new Error('Me passa um e-mail de teste válido para eu acertar o alvo.');
  }

  const template = buildTestEmailTemplate({
    appName: 'AcerttaPay',
    recipientName: createdByUser?.name || safeRecipientEmail.split('@')[0],
    adminName: createdByUser?.name || createdByUser?.email || '',
    loginUrl: buildLoginUrl(req)
  });
  const eventId = createEmailDeliveryEvent({
    kind: 'test',
    recipientEmail: safeRecipientEmail,
    subject: template.subject,
    attemptNo: 1,
    payload: {
      loginUrl: buildLoginUrl(req),
      preview: template.preview,
      subject: template.subject
    },
    createdByUserId: createdByUser?.id || null
  });

  try {
    const sendResult = await sendEmail(emailConfig, {
      to: safeRecipientEmail,
      subject: template.subject,
      html: template.html,
      text: template.text
    });

    finalizeEmailDeliveryEvent(eventId, {
      status: 'sent',
      providerMessageId: sendResult.messageId,
      payload: {
        loginUrl: buildLoginUrl(req),
        preview: template.preview,
        subject: template.subject,
        accepted: sendResult.accepted,
        rejected: sendResult.rejected,
        response: sendResult.response
      }
    });

    return {
      eventId,
      messageId: sendResult.messageId,
      subject: template.subject
    };
  } catch (error) {
    finalizeEmailDeliveryEvent(eventId, {
      status: 'error',
      errorMessage: error?.message || 'Não consegui mandar esse e-mail de teste agora.',
      payload: {
        loginUrl: buildLoginUrl(req),
        preview: template.preview,
        subject: template.subject
      }
    });
    throw error;
  }
}

function getInactivityTimeoutMs() {
  const minutes = getSettingInt('INACTIVITY_TIMEOUT_MINUTES', 0);
  return minutes > 0 ? Math.round(minutes * 60 * 1000) : 0;
}

function isPushConfigured() {
  return pushRuntimeEnabled;
}

function getPushPublicKey() {
  return isPushConfigured() ? getSettingText('VAPID_PUBLIC_KEY') : '';
}

function applyPushRuntimeConfig() {
  const config = getPushInfrastructureRuntimeConfig();
  pushRuntimeEnabled = false;

  if (!webPush) {
    return false;
  }

  if (config.publicKey && config.privateKey) {
    try {
      webPush.setVapidDetails(config.subject, config.publicKey, config.privateKey);
      pushRuntimeEnabled = true;
    } catch (err) {
      pushRuntimeEnabled = false;
      console.warn('⚠️  Push Web configurado de forma inválida. Verifique VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY e VAPID_SUBJECT.');
    }
  } else if (config.publicKey || config.privateKey) {
    console.warn('⚠️  Push Web desativado: faltam dependência web-push ou variáveis VAPID completas.');
  }

  return pushRuntimeEnabled;
}

function configureGoogleStrategy() {
  if (typeof passport.unuse === 'function') {
    try { passport.unuse('google'); } catch (err) { }
  }

  googleAuthConfigured = false;

  const clientID = getSettingText('GOOGLE_CLIENT_ID');
  const clientSecret = getSettingText('GOOGLE_CLIENT_SECRET');
  const callbackURL = getSettingText('GOOGLE_CALLBACK_URL', 'http://localhost:3001/auth/google/callback');

  if (!clientID || !clientSecret) {
    console.warn('⚠️  Google OAuth não configurado. Ajuste a seção Login com Google na área Admin.');
    return false;
  }

  passport.use(new GoogleStrategy({
    clientID,
    clientSecret,
    callbackURL
  }, (accessToken, refreshToken, profile, done) => {
    const email = normalizeEmail(profile.emails?.[0]?.value);
    const googleId = String(profile.id || profile?._json?.sub || '').trim();
    const profileName = String(profile.displayName || '').trim();
    const googlePhotoUrl = extractGoogleProfilePhotoUrl(profile);

    if (!email) {
      return done(null, false, { message: 'Email não encontrado no perfil Google.' });
    }

    if (!googleId) {
      return done(null, false, { message: 'Não consegui validar a identidade estável dessa conta Google.' });
    }

    try {
      let authorizedUser = db.prepare(`SELECT * FROM users WHERE google_id = ? AND COALESCE(status, 'active') <> 'deleted' LIMIT 1`).get(googleId);
      const emailMatchedUser = db.prepare(`SELECT * FROM users WHERE email = ? AND COALESCE(status, 'active') <> 'deleted' LIMIT 1`).get(email);

      if (!authorizedUser) {
        if (!emailMatchedUser) {
          return done(null, false, { message: 'Email não autorizado. Entre em contato com o administrador.' });
        }

        if (emailMatchedUser.google_id && String(emailMatchedUser.google_id).trim() !== googleId) {
          return done(null, false, { message: 'Essa conta do Google não combina com o acesso autorizado por aqui.' });
        }

        const loginAt = nowIso();
        db.prepare(`
          UPDATE users
          SET google_id = ?,
              last_login = ?,
              last_seen_at = ?,
              name = COALESCE(NULLIF(name, ''), ?),
              email = ?,
              google_photo_url = CASE WHEN ? IS NOT NULL AND trim(?) <> '' THEN ? ELSE google_photo_url END
          WHERE id = ?
        `).run(googleId, loginAt, loginAt, profileName || emailMatchedUser.name || email.split('@')[0], email, googlePhotoUrl, googlePhotoUrl, googlePhotoUrl, emailMatchedUser.id);

        authorizedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(emailMatchedUser.id);
      } else {
        if (emailMatchedUser && Number(emailMatchedUser.id || 0) !== Number(authorizedUser.id || 0)) {
          return done(null, false, { message: 'Esse e-mail do Google está ligado a outro acesso por aqui. Bora ajustar isso antes de continuar.' });
        }

        const loginAt = nowIso();
        db.prepare(`
          UPDATE users
          SET last_login = ?,
              last_seen_at = ?,
              name = COALESCE(NULLIF(name, ''), ?),
              email = CASE WHEN ? IS NOT NULL AND trim(?) <> '' THEN ? ELSE email END,
              google_photo_url = CASE WHEN ? IS NOT NULL AND trim(?) <> '' THEN ? ELSE google_photo_url END
          WHERE id = ?
        `).run(loginAt, loginAt, profileName || authorizedUser.name || email.split('@')[0], email, email, email, googlePhotoUrl, googlePhotoUrl, googlePhotoUrl, authorizedUser.id);

        authorizedUser = db.prepare('SELECT * FROM users WHERE id = ?').get(authorizedUser.id);
      }

      ensureSelfPerson(authorizedUser.id, profileName || authorizedUser.name || email.split('@')[0], authorizedUser.email || email);
      ensurePurchaseCategoriesForUser(authorizedUser.id);

      return done(null, {
        id: authorizedUser.id,
        email: authorizedUser.email || email,
        name: authorizedUser.name || profileName || email.split('@')[0],
        role: authorizedUser.role,
        can_import: Number(authorizedUser.can_import ?? 1),
        google_photo_url: authorizedUser.google_photo_url || googlePhotoUrl || '',
        profile_photo_url: authorizedUser.profile_photo_url || '',
        profile_photo_mode: authorizedUser.profile_photo_mode || 'default'
      });
    } catch (error) {
      return done(error);
    }
  }));

  googleAuthConfigured = true;
  return true;
}

function isGoogleAuthConfigured() {
  return googleAuthConfigured;
}

function getBackupRuntimeConfig() {
  const fallbackTimeZone = 'America/Sao_Paulo';
  const configuredTimeZone = getSettingText('BACKUP_TIMEZONE', fallbackTimeZone) || fallbackTimeZone;
  const safeTimeZone = (() => {
    try {
      Intl.DateTimeFormat('pt-BR', { timeZone: configuredTimeZone }).format(new Date());
      return configuredTimeZone;
    } catch (error) {
      return fallbackTimeZone;
    }
  })();

  return {
    enabled: getSettingBoolean('BACKUP_ENABLED', true),
    frequency: getSettingText('BACKUP_FREQUENCY', 'daily') || 'daily',
    timeZone: safeTimeZone,
    hour: getSettingInt('BACKUP_HOUR', 3),
    minute: getSettingInt('BACKUP_MINUTE', 30),
    weekday: getSettingInt('BACKUP_WEEKDAY', 0),
    keepCount: getSettingInt('BACKUP_KEEP_COUNT', 15),
    localPrimaryDir: resolveConfiguredDirectory(__dirname, getSettingText('BACKUP_LOCAL_PRIMARY_DIR', DEFAULT_PRIMARY_BACKUP_DIR), DEFAULT_PRIMARY_BACKUP_DIR),
    localSecondaryDir: resolveConfiguredDirectory(__dirname, getSettingText('BACKUP_LOCAL_SECONDARY_DIR', DEFAULT_SECONDARY_BACKUP_DIR), DEFAULT_SECONDARY_BACKUP_DIR),
    googleEnabled: getSettingBoolean('BACKUP_GOOGLE_ENABLED', false),
    googleFolderName: getSettingText('BACKUP_GOOGLE_FOLDER_NAME', 'AcerttaPay Backups') || 'AcerttaPay Backups',
    googleRefreshToken: getInternalSettingValue(BACKUP_GOOGLE_REFRESH_TOKEN_KEY),
    googleConnectedEmail: getInternalSettingValue(BACKUP_GOOGLE_CONNECTED_EMAIL_KEY),
    googleConnectedAt: getInternalSettingValue(BACKUP_GOOGLE_CONNECTED_AT_KEY),
    googleFolderId: getInternalSettingValue(BACKUP_GOOGLE_FOLDER_ID_KEY),
    googleScope: getInternalSettingValue(BACKUP_GOOGLE_SCOPE_KEY),
    googleFolderNameMeta: getInternalSettingValue(BACKUP_GOOGLE_FOLDER_NAME_META_KEY)
  };
}

function formatAdminDateTime(dateValue, timeZone = 'America/Sao_Paulo') {
  if (!dateValue) return '-';
  try {
    return dayjs(dateValue).tz(timeZone).format('DD/MM/YYYY HH:mm');
  } catch (error) {
    return dayjs(dateValue).format('DD/MM/YYYY HH:mm');
  }
}

function getBackupFrequencyLabel(frequency) {
  const labels = {
    manual: 'Só manual',
    hourly: 'A cada hora',
    daily: 'Todo dia',
    weekly: 'Toda semana'
  };
  return labels[String(frequency || '').trim()] || 'Manual';
}

function assertBackupDirectories(config) {
  if (!config.localPrimaryDir || !config.localSecondaryDir) {
    throw new Error('As duas pastas locais do backup precisam estar definidas.');
  }

  if (path.resolve(config.localPrimaryDir) === path.resolve(config.localSecondaryDir)) {
    throw new Error('As duas pastas locais do backup precisam ser diferentes para o espelho ter graça de verdade.');
  }
}

function getGoogleBackupRedirectUri() {
  const callbackUrl = getSettingText('GOOGLE_CALLBACK_URL');
  if (!callbackUrl) return '';

  try {
    const url = new URL(callbackUrl);
    url.pathname = '/admin/backup/google/callback';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch (error) {
    return '';
  }
}

function buildGoogleBackupAuthUrl(req) {
  const clientId = getSettingText('GOOGLE_CLIENT_ID');
  const clientSecret = getSettingText('GOOGLE_CLIENT_SECRET');
  const redirectUri = getGoogleBackupRedirectUri();

  if (!clientId || !clientSecret || !redirectUri) {
    throw new Error('Antes de conectar o Google Drive, preencha Client ID, Client secret e a URL de retorno do login com Google.');
  }

  const state = crypto.randomBytes(24).toString('hex');
  if (req.session) {
    req.session.backupGoogleAuthState = state;
    req.session.backupGoogleAuthCreatedAt = Date.now();
  }

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: 'code',
    access_type: 'offline',
    prompt: 'consent',
    include_granted_scopes: 'true',
    scope: ['openid', 'email', 'https://www.googleapis.com/auth/drive.file'].join(' '),
    state
  });

  return `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`;
}

async function exchangeGoogleBackupCodeForTokens(code) {
  const clientId = getSettingText('GOOGLE_CLIENT_ID');
  const clientSecret = getSettingText('GOOGLE_CLIENT_SECRET');
  const redirectUri = getGoogleBackupRedirectUri();
  const body = new URLSearchParams({
    client_id: clientId,
    client_secret: clientSecret,
    code,
    grant_type: 'authorization_code',
    redirect_uri: redirectUri
  });

  const response = await axios.post('https://oauth2.googleapis.com/token', body.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 20000
  });

  return response.data || {};
}

async function refreshGoogleBackupAccessToken(refreshToken) {
  const token = String(refreshToken || '').trim();
  if (!token) {
    throw new Error('Conecte uma conta Google antes de tentar enviar backup para o Drive.');
  }

  const body = new URLSearchParams({
    client_id: getSettingText('GOOGLE_CLIENT_ID'),
    client_secret: getSettingText('GOOGLE_CLIENT_SECRET'),
    refresh_token: token,
    grant_type: 'refresh_token'
  });

  const response = await axios.post('https://oauth2.googleapis.com/token', body.toString(), {
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    timeout: 20000
  });

  const accessToken = String(response.data?.access_token || '').trim();
  if (!accessToken) {
    throw new Error('O Google não devolveu um access token para o backup agora.');
  }

  return accessToken;
}

async function fetchGoogleBackupProfile(accessToken) {
  const response = await axios.get('https://openidconnect.googleapis.com/v1/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
    timeout: 20000
  });
  return response.data || {};
}

async function googleDriveRequest({ method = 'GET', url, accessToken, params, data, headers = {} }) {
  const response = await axios({
    method,
    url,
    params,
    data,
    timeout: 45000,
    maxContentLength: Infinity,
    maxBodyLength: Infinity,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      ...headers
    }
  });

  return response.data || {};
}

function escapeDriveQueryValue(value) {
  return String(value || '')
    .replace(/\\/g, '\\\\')
    .replace(/'/g, "\\'");
}

async function ensureGoogleBackupFolder(accessToken, config, updatedByUserId = null) {
  const configuredFolderId = String(config.googleFolderId || '').trim();
  if (configuredFolderId) {
    try {
      const folder = await googleDriveRequest({
        url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(configuredFolderId)}`,
        accessToken,
        params: { fields: 'id,name,mimeType,webViewLink' }
      });
      if (folder && folder.id && folder.mimeType === 'application/vnd.google-apps.folder') {
        if (folder.name && folder.name !== getInternalSettingValue(BACKUP_GOOGLE_FOLDER_NAME_META_KEY)) {
          setInternalSettings({ [BACKUP_GOOGLE_FOLDER_NAME_META_KEY]: folder.name }, updatedByUserId);
        }
        return folder;
      }
    } catch (error) {
      // Segue para busca/criação por nome.
    }
  }

  const folderName = String(config.googleFolderName || 'AcerttaPay Backups').trim() || 'AcerttaPay Backups';
  const found = await googleDriveRequest({
    url: 'https://www.googleapis.com/drive/v3/files',
    accessToken,
    params: {
      q: `mimeType='application/vnd.google-apps.folder' and trashed=false and name='${escapeDriveQueryValue(folderName)}'`,
      pageSize: 1,
      fields: 'files(id,name,mimeType,webViewLink)',
      spaces: 'drive'
    }
  });

  let folder = Array.isArray(found.files) ? found.files[0] : null;

  if (!folder) {
    folder = await googleDriveRequest({
      method: 'POST',
      url: 'https://www.googleapis.com/drive/v3/files',
      accessToken,
      params: { fields: 'id,name,mimeType,webViewLink' },
      data: {
        name: folderName,
        mimeType: 'application/vnd.google-apps.folder'
      },
      headers: { 'Content-Type': 'application/json; charset=UTF-8' }
    });
  }

  if (!folder?.id) {
    throw new Error('Não consegui preparar a pasta do Google Drive para os backups.');
  }

  setInternalSettings({
    [BACKUP_GOOGLE_FOLDER_ID_KEY]: folder.id,
    [BACKUP_GOOGLE_FOLDER_NAME_META_KEY]: folder.name || folderName
  }, updatedByUserId);

  return folder;
}

async function uploadBackupZipToGoogle({ filePath, fileName, config, updatedByUserId = null }) {
  const accessToken = await refreshGoogleBackupAccessToken(config.googleRefreshToken);
  const folder = await ensureGoogleBackupFolder(accessToken, config, updatedByUserId);
  const fileBuffer = await fsp.readFile(filePath);
  const boundary = `acerttapay-${crypto.randomBytes(12).toString('hex')}`;
  const metadata = {
    name: fileName,
    parents: [folder.id]
  };

  const prefix = Buffer.from(
    `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n` +
    `--${boundary}\r\nContent-Type: application/zip\r\n\r\n`
  );
  const suffix = Buffer.from(`\r\n--${boundary}--`);
  const payload = Buffer.concat([prefix, fileBuffer, suffix]);

  const uploaded = await googleDriveRequest({
    method: 'POST',
    url: 'https://www.googleapis.com/upload/drive/v3/files',
    accessToken,
    params: {
      uploadType: 'multipart',
      fields: 'id,name,webViewLink,webContentLink,createdTime,size,parents'
    },
    data: payload,
    headers: {
      'Content-Type': `multipart/related; boundary=${boundary}`
    }
  });

  return {
    fileId: uploaded.id || '',
    viewLink: uploaded.webViewLink || (uploaded.id ? `https://drive.google.com/file/d/${uploaded.id}/view` : ''),
    folderId: folder.id,
    folderName: folder.name || config.googleFolderName,
    accessToken
  };
}

async function pruneGoogleBackupFiles({ accessToken, folderId, keepCount }) {
  if (!accessToken || !folderId) return;
  const keep = Math.max(1, Number(keepCount || 1));
  const listed = await googleDriveRequest({
    url: 'https://www.googleapis.com/drive/v3/files',
    accessToken,
    params: {
      q: `'${escapeDriveQueryValue(folderId)}' in parents and trashed=false and name contains '${BACKUP_FILE_PREFIX}'`,
      orderBy: 'createdTime desc',
      pageSize: Math.max(keep + 10, 50),
      fields: 'files(id,name,createdTime)'
    }
  });

  const extras = (Array.isArray(listed.files) ? listed.files : []).slice(keep);
  for (const file of extras) {
    if (!file?.id) continue;
    try {
      await googleDriveRequest({
        method: 'DELETE',
        url: `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(file.id)}`,
        accessToken
      });
    } catch (error) {
      console.warn('Falha ao limpar backup antigo do Google Drive:', error?.response?.data?.error?.message || error?.message || error);
    }
  }
}

function buildBackupFileName({ triggerKind = 'manual', timeZone = 'America/Sao_Paulo' } = {}) {
  const stamp = dayjs().tz(timeZone).format('YYYYMMDD-HHmmss');
  const normalizedTrigger = String(triggerKind || 'manual').replace(/[^a-z0-9_-]/gi, '-').toLowerCase();
  return `${BACKUP_FILE_PREFIX}-${stamp}-${normalizedTrigger}.zip`;
}

async function collectBackupManifestEntries(filesRoot, backupName) {
  const manifestFiles = [];

  async function walk(relativeDir = '') {
    const absoluteDir = path.join(filesRoot, relativeDir);
    const entries = await fsp.readdir(absoluteDir, { withFileTypes: true });
    for (const entry of entries) {
      const nextRelative = relativeDir ? path.join(relativeDir, entry.name) : entry.name;
      const absolutePath = path.join(filesRoot, nextRelative);
      if (entry.isDirectory()) {
        await walk(nextRelative);
        continue;
      }
      const stat = await fsp.stat(absolutePath);
      manifestFiles.push({
        logicalPath: nextRelative.replace(/\\/g, '/'),
        sizeBytes: stat.size,
        sha256: await hashFileSha256(absolutePath)
      });
    }
  }

  await walk();
  manifestFiles.sort((a, b) => a.logicalPath.localeCompare(b.logicalPath));

  return {
    signature: BACKUP_SIGNATURE,
    app: 'AcerttaPay',
    backupName,
    createdAt: currentConfigTimestamp(),
    files: manifestFiles
  };
}

async function runBackupRetention(config) {
  await pruneBackupDirectory(config.localPrimaryDir, BACKUP_FILE_PREFIX, config.keepCount);
  await pruneBackupDirectory(config.localSecondaryDir, BACKUP_FILE_PREFIX, config.keepCount);
}

async function createServerBackup({ triggerKind = 'manual', createdByUserId = null, messagePrefix = '' } = {}) {
  if (backupJobRunning || backupRestoreRunning) {
    throw new Error('Já tem uma operação de backup ou restauração rodando. Deixa essa terminar antes de chamar outra.');
  }

  backupJobRunning = true;
  const startedAt = currentConfigTimestamp();
  const config = getBackupRuntimeConfig();
  let workspace = null;
  let backupName = buildBackupFileName({ triggerKind, timeZone: config.timeZone });
  let localPrimaryPath = '';
  let localSecondaryPath = '';
  let googleFileId = '';
  let googleViewLink = '';
  let googleFolderId = config.googleFolderId || '';
  let sizeBytes = 0;
  let manifestJson = '';
  let finalStatus = 'success';
  let finalMessage = messagePrefix ? String(messagePrefix).trim() : 'Backup criado direitinho.';

  try {
    assertBackupDirectories(config);
    workspace = await createTempWorkspace('acerttapay-backup-');
    const payloadRoot = path.join(workspace, 'payload');
    const filesRoot = path.join(payloadRoot, 'files');
    const dbSnapshotPath = path.join(filesRoot, 'data', 'app.db');
    await ensureDir(path.dirname(dbSnapshotPath));
    await db.backup(dbSnapshotPath);

    await copyFileIfExists(path.join(__dirname, '.env'), path.join(filesRoot, '.env'));

    const sessionFiles = ['sessions.sqlite', 'sessions.sqlite-shm', 'sessions.sqlite-wal'];
    for (const fileName of sessionFiles) {
      await copyFileIfExists(path.join(__dirname, fileName), path.join(filesRoot, fileName));
    }

    const manifest = await collectBackupManifestEntries(filesRoot, backupName);
    manifest.triggerKind = triggerKind;
    manifest.createdByUserId = createdByUserId || null;
    manifestJson = JSON.stringify(manifest);
    await fsp.writeFile(path.join(payloadRoot, BACKUP_MANIFEST_FILENAME), JSON.stringify(manifest, null, 2), 'utf8');

    const zipPath = path.join(workspace, backupName);
    await createZipFromDirectory(payloadRoot, zipPath);
    const zipStat = await fsp.stat(zipPath);
    sizeBytes = zipStat.size;

    await ensureDir(config.localPrimaryDir);
    await ensureDir(config.localSecondaryDir);

    localPrimaryPath = path.join(config.localPrimaryDir, backupName);
    localSecondaryPath = path.join(config.localSecondaryDir, backupName);

    await fsp.copyFile(zipPath, localPrimaryPath);
    await fsp.copyFile(zipPath, localSecondaryPath);
    await runBackupRetention(config);

    if (config.googleEnabled) {
      if (!config.googleRefreshToken) {
        finalStatus = 'warning';
        finalMessage = `${finalMessage} As cópias locais foram salvas, mas o Google Drive ainda não está conectado.`.trim();
      } else {
        try {
          const googleResult = await uploadBackupZipToGoogle({
            filePath: zipPath,
            fileName: backupName,
            config,
            updatedByUserId: createdByUserId
          });
          googleFileId = googleResult.fileId || '';
          googleViewLink = googleResult.viewLink || '';
          googleFolderId = googleResult.folderId || googleFolderId;
          await pruneGoogleBackupFiles({
            accessToken: googleResult.accessToken,
            folderId: googleResult.folderId,
            keepCount: config.keepCount
          });
        } catch (error) {
          finalStatus = 'warning';
          finalMessage = `${finalMessage} As cópias locais ficaram salvas, mas o envio ao Google Drive tropeçou: ${error?.response?.data?.error?.message || error?.message || error}`;
        }
      }
    }

    const finishedAt = currentConfigTimestamp();
    const result = backupRunsInsert.run(
      backupName,
      triggerKind,
      finalStatus,
      sizeBytes,
      localPrimaryPath || null,
      localSecondaryPath || null,
      googleFileId || null,
      googleViewLink || null,
      googleFolderId || null,
      manifestJson || null,
      finalMessage || null,
      createdByUserId || null,
      startedAt,
      finishedAt
    );

    return {
      id: Number(result.lastInsertRowid),
      backupName,
      status: finalStatus,
      message: finalMessage,
      sizeBytes,
      localPrimaryPath,
      localSecondaryPath,
      googleFileId,
      googleViewLink,
      googleFolderId,
      startedAt,
      finishedAt
    };
  } catch (error) {
    const finishedAt = currentConfigTimestamp();
    const message = error?.response?.data?.error?.message || error?.message || 'Não consegui criar o backup agora.';
    const result = backupRunsInsert.run(
      backupName,
      triggerKind,
      'error',
      sizeBytes || 0,
      localPrimaryPath || null,
      localSecondaryPath || null,
      googleFileId || null,
      googleViewLink || null,
      googleFolderId || null,
      manifestJson || null,
      message,
      createdByUserId || null,
      startedAt,
      finishedAt
    );
    const enrichedError = new Error(message);
    enrichedError.backupRunId = Number(result.lastInsertRowid);
    throw enrichedError;
  } finally {
    backupJobRunning = false;
    if (workspace) {
      await fsp.rm(workspace, { recursive: true, force: true }).catch(() => { });
    }
  }
}

async function restoreServerBackupFromZip({ zipPath, uploadedFilename, restoredByUserId = null }) {
  if (backupJobRunning || backupRestoreRunning) {
    throw new Error('Tem outra operação de backup ou restauração em andamento. Vamos por partes para não tropeçar na própria extensão.');
  }

  backupRestoreRunning = true;
  const startedAt = currentConfigTimestamp();
  let workspace = null;
  let backupName = null;
  let safetyBackupRunId = null;

  try {
    workspace = await createTempWorkspace('acerttapay-restore-');
    const entries = await listZipEntries(zipPath);
    validateZipEntries(entries);
    await extractZip(zipPath, workspace);

    const manifestPath = path.join(workspace, BACKUP_MANIFEST_FILENAME);
    const manifest = JSON.parse(await fsp.readFile(manifestPath, 'utf8'));
    const backupSignature = String(manifest?.signature || '').trim();
    const looksLikeLegacyBackup = backupSignature.endsWith('-backup-v1');
    if (!manifest || (!looksLikeLegacyBackup && backupSignature !== BACKUP_SIGNATURE)) {
      throw new Error('O arquivo enviado não tem a assinatura oficial de backup do AcerttaPay.');
    }

    backupName = String(manifest.backupName || '').trim() || path.basename(zipPath);
    const sourceDbPath = path.join(workspace, 'files', 'data', 'app.db');
    const sourceDbStat = await fsp.stat(sourceDbPath).catch(() => null);
    if (!sourceDbStat || !sourceDbStat.isFile()) {
      throw new Error('Esse backup não trouxe a cópia do banco principal. A restauração foi cancelada.');
    }

    const safetyBackup = await createServerBackup({
      triggerKind: 'before_restore',
      createdByUserId: restoredByUserId,
      messagePrefix: 'Backup de segurança criado antes da restauração.'
    });
    safetyBackupRunId = safetyBackup.id;

    try {
      db.pragma('wal_checkpoint(TRUNCATE)');
    } catch (error) {
      // Segue o baile se o checkpoint não rolar.
    }

    const sourceDb = new BetterSqlite3(sourceDbPath, { fileMustExist: true });
    try {
      await sourceDb.backup(path.join(__dirname, 'data', 'app.db'));
    } finally {
      sourceDb.close();
    }

    const restorableFiles = ['sessions.sqlite', 'sessions.sqlite-shm', 'sessions.sqlite-wal', '.env'];
    for (const fileName of restorableFiles) {
      const sourcePath = path.join(workspace, 'files', fileName);
      const targetPath = path.join(__dirname, fileName);
      const exists = await copyFileIfExists(sourcePath, targetPath);
      if (exists && fileName.startsWith('sessions.sqlite')) {
        // Nada além de copiar. Sessões antigas podem precisar de restart para valerem de vez.
      }
    }

    // Backups antigos podem conter o subsistema removido na 7.0.0; elimine-o também após restauração.
    cleanupLegacyConversationalAutomation(db);
    refreshRuntimeSettings();

    const finishedAt = currentConfigTimestamp();
    backupRestoresInsert.run(
      backupName,
      uploadedFilename || path.basename(zipPath),
      'success',
      'Backup restaurado direitinho. O banco voltou para a foto salva no zip.',
      safetyBackupRunId || null,
      restoredByUserId || null,
      startedAt,
      finishedAt
    );

    return {
      backupName,
      safetyBackupRunId,
      message: 'Backup restaurado direitinho. O banco voltou para a foto salva no zip.'
    };
  } catch (error) {
    const finishedAt = currentConfigTimestamp();
    const message = error?.response?.data?.error?.message || error?.message || 'Não consegui restaurar o backup agora.';
    backupRestoresInsert.run(
      backupName || null,
      uploadedFilename || path.basename(zipPath),
      'error',
      message,
      safetyBackupRunId || null,
      restoredByUserId || null,
      startedAt,
      finishedAt
    );
    throw new Error(message);
  } finally {
    backupRestoreRunning = false;
    if (workspace) {
      await fsp.rm(workspace, { recursive: true, force: true }).catch(() => { });
    }
  }
}

function getNextBackupRunAt(config = getBackupRuntimeConfig(), fromDate = dayjs()) {
  if (!config.enabled || !config.frequency || config.frequency === 'manual') return null;

  const now = fromDate.tz(config.timeZone);
  if (config.frequency === 'hourly') {
    let next = now.startOf('hour').minute(config.minute).second(0).millisecond(0);
    if (!next.isAfter(now)) next = next.add(1, 'hour');
    return next;
  }

  if (config.frequency === 'daily') {
    let next = now.hour(config.hour).minute(config.minute).second(0).millisecond(0);
    if (!next.isAfter(now)) next = next.add(1, 'day');
    return next;
  }

  if (config.frequency === 'weekly') {
    let next = now.hour(config.hour).minute(config.minute).second(0).millisecond(0);
    const today = next.day();
    let daysAhead = (Number(config.weekday) - today + 7) % 7;
    if (daysAhead === 0 && !next.isAfter(now)) daysAhead = 7;
    next = next.add(daysAhead, 'day');
    return next;
  }

  return null;
}

function clearBackupScheduler() {
  if (backupSchedulerHandle) {
    clearTimeout(backupSchedulerHandle);
    backupSchedulerHandle = null;
  }
  backupSchedulerNextRunAt = null;
}

function restartBackupScheduler() {
  clearBackupScheduler();

  const config = getBackupRuntimeConfig();
  if (!config.enabled || config.frequency === 'manual') {
    return;
  }

  let nextRun = null;
  try {
    assertBackupDirectories(config);
    nextRun = getNextBackupRunAt(config);
  } catch (error) {
    console.warn('Backup automático não foi agendado:', error?.message || error);
    return;
  }

  if (!nextRun) return;

  backupSchedulerNextRunAt = nextRun.toISOString();
  const delayMs = Math.max(1000, Math.min(nextRun.diff(dayjs()), 2147483647));

  backupSchedulerHandle = setTimeout(async () => {
    try {
      const result = await createServerBackup({ triggerKind: 'scheduled' });
      if (result.status !== 'success') {
        console.warn('Backup automático finalizado com aviso:', result.message);
      }
    } catch (error) {
      console.error('Falha no backup automático:', error?.message || error);
    } finally {
      restartBackupScheduler();
    }
  }, delayMs);
}

function mapBackupRunForAdmin(row, timeZone) {
  if (!row) return null;
  return {
    ...row,
    triggerLabel: triggerLabel(row.trigger_kind),
    statusTone: backupStatusTone(row.status),
    startedAtLabel: formatAdminDateTime(row.started_at, timeZone),
    finishedAtLabel: formatAdminDateTime(row.finished_at, timeZone),
    sizeLabel: formatBytes(row.size_bytes),
    localPrimaryAvailable: !!(row.local_primary_path && fs.existsSync(row.local_primary_path)),
    localSecondaryAvailable: !!(row.local_secondary_path && fs.existsSync(row.local_secondary_path)),
    googleAvailable: !!row.google_file_id,
    googleViewLink: row.google_view_link || (row.google_file_id ? `https://drive.google.com/file/d/${row.google_file_id}/view` : ''),
    message: row.message || ''
  };
}

function buildBackupAdminState() {
  const config = getBackupRuntimeConfig();
  const recentRuns = backupRunsSelectRecent.all(8).map((row) => mapBackupRunForAdmin(row, config.timeZone));
  const recentRestores = backupRestoresSelectRecent.all(6).map((row) => ({
    ...row,
    statusTone: backupStatusTone(row.status),
    startedAtLabel: formatAdminDateTime(row.started_at, config.timeZone),
    finishedAtLabel: formatAdminDateTime(row.finished_at, config.timeZone)
  }));
  const nextRunAt = backupSchedulerNextRunAt ? dayjs(backupSchedulerNextRunAt).tz(config.timeZone) : null;

  return {
    config,
    googleConnected: !!config.googleRefreshToken,
    googleReadyForAuth: !!(getSettingText('GOOGLE_CLIENT_ID') && getSettingText('GOOGLE_CLIENT_SECRET') && getGoogleBackupRedirectUri()),
    googleRedirectUri: getGoogleBackupRedirectUri(),
    googleEmail: config.googleConnectedEmail || '',
    googleFolderId: config.googleFolderId || '',
    googleFolderName: config.googleFolderNameMeta || config.googleFolderName,
    nextRunAtIso: nextRunAt ? nextRunAt.toISOString() : '',
    nextRunAtLabel: nextRunAt ? formatAdminDateTime(nextRunAt.toISOString(), config.timeZone) : 'Sem agendamento ativo',
    frequencyLabel: getBackupFrequencyLabel(config.frequency),
    localPrimaryDisplay: toDisplayPath(__dirname, config.localPrimaryDir),
    localSecondaryDisplay: toDisplayPath(__dirname, config.localSecondaryDir),
    keepCountLabel: `${config.keepCount} pacote(s)`,
    recentRuns,
    recentRestores,
    running: backupJobRunning,
    restoring: backupRestoreRunning,
    guideUrl: '/admin/backup/guide'
  };
}

function buildEmailAdminState(req, { timeZone = 'America/Sao_Paulo' } = {}) {
  const config = getEmailRuntimeConfig();
  const configured = isEmailConfigured(config);
  const recentEvents = emailDeliveryEventsSelectRecent.all(8).map((row) => mapEmailDeliveryEventForAdmin(row, { timeZone }));
  const latestEvent = recentEvents[0] || null;
  const testRecipient = normalizeEmail(req?.user?.email) || config.fromEmail || '';

  const tlsHints = [];
  if (config.trustSystemCA) tlsHints.push('CA do sistema');
  if (String(config.caCert || '').trim()) tlsHints.push('CA extra');
  if (config.allowSelfSigned) tlsHints.push('self-signed liberado');
  if (config.servername) tlsHints.push(`SNI ${config.servername}`);

  return {
    config,
    configured,
    enabled: !!config.enabled,
    active: !!config.enabled && configured,
    hostLabel: config.host || 'Host não definido',
    connectionLabel: `${getEmailConnectionModeLabel(config)} · porta ${config.port || (config.secure ? 465 : 587)}${tlsHints.length ? ` · ${tlsHints.join(' · ')}` : ''}`,
    fromLabel: config.fromEmail ? `${config.fromName || 'AcerttaPay'} <${config.fromEmail}>` : 'Remetente não definido',
    loginUrl: buildLoginUrl(req),
    testRecipient,
    recentEvents,
    latestEvent,
    helperStatus: !config.enabled
      ? 'O SMTP pode estar configurado, mas o envio automático de boas-vindas está desativado.'
      : configured
        ? 'SMTP configurado para boas-vindas, testes e reenvios.'
        : 'A configuração SMTP está incompleta.'
  };
}

function buildAdminUsers() {
  const users = getAllUsers();
  const statusMap = getLatestWelcomeEmailStatusMap();
  return users.map((row) => {
    const latestWelcome = statusMap.get(Number(row.id || 0)) || null;
    return {
      ...row,
      welcomeEmailStatus: mapEmailDeliveryStatus(latestWelcome),
      welcomeEmailEvent: latestWelcome
    };
  });
}


function clearCardDueTodayPushScheduler() {
  if (duePushSchedulerInitialHandle) {
    clearTimeout(duePushSchedulerInitialHandle);
    duePushSchedulerInitialHandle = null;
  }
  if (duePushSchedulerIntervalHandle) {
    clearInterval(duePushSchedulerIntervalHandle);
    duePushSchedulerIntervalHandle = null;
  }
}

function clearFinanceDateAlertScheduler() {
  if (financeDateAlertSchedulerInitialHandle) clearTimeout(financeDateAlertSchedulerInitialHandle);
  if (financeDateAlertSchedulerIntervalHandle) clearInterval(financeDateAlertSchedulerIntervalHandle);
  financeDateAlertSchedulerInitialHandle = null;
  financeDateAlertSchedulerIntervalHandle = null;
}

function restartFinanceDateAlertScheduler() {
  clearFinanceDateAlertScheduler();
  if (!getMonthlyFinanceDateAlertRuntimeConfig().enabled) return;
  const cadence = getAutomaticAlertScheduleRuntimeConfig();
  const intervalMs = Math.max(1, cadence.checkIntervalMinutes) * 60 * 1000;
  financeDateAlertSchedulerInitialHandle = setTimeout(() => {
    runMonthlyFinanceDateAlertSweep().catch((error) => console.error('[finance-date]', error.message));
  }, 15000);
  financeDateAlertSchedulerIntervalHandle = setInterval(() => {
    runMonthlyFinanceDateAlertSweep().catch((error) => console.error('[finance-date]', error.message));
  }, intervalMs);
}

function clearPurchaseAttentionScheduler() {
  if (purchaseAttentionSchedulerInitialHandle) clearTimeout(purchaseAttentionSchedulerInitialHandle);
  if (purchaseAttentionSchedulerIntervalHandle) clearInterval(purchaseAttentionSchedulerIntervalHandle);
  purchaseAttentionSchedulerInitialHandle = null;
  purchaseAttentionSchedulerIntervalHandle = null;
}

function restartPurchaseAttentionScheduler() {
  clearPurchaseAttentionScheduler();
  const cadence = getAutomaticAlertScheduleRuntimeConfig();
  const intervalMs = Math.max(1, cadence.checkIntervalMinutes) * 60 * 1000;
  purchaseAttentionSchedulerInitialHandle = setTimeout(() => {
    runPurchaseAttentionSweep().catch((error) => console.error('[purchase-attention]', error.message));
  }, 15000);
  purchaseAttentionSchedulerIntervalHandle = setInterval(() => {
    runPurchaseAttentionSweep().catch((error) => console.error('[purchase-attention]', error.message));
  }, intervalMs);
}

function clearRecurringScheduler() {
  if (recurringSchedulerInitialHandle) {
    clearTimeout(recurringSchedulerInitialHandle);
    recurringSchedulerInitialHandle = null;
  }
  if (recurringSchedulerIntervalHandle) {
    clearInterval(recurringSchedulerIntervalHandle);
    recurringSchedulerIntervalHandle = null;
  }
}

function clearDatabaseMaintenanceScheduler() {
  if (databaseMaintenanceSchedulerInitialHandle) {
    clearTimeout(databaseMaintenanceSchedulerInitialHandle);
    databaseMaintenanceSchedulerInitialHandle = null;
  }
  if (databaseMaintenanceSchedulerIntervalHandle) {
    clearInterval(databaseMaintenanceSchedulerIntervalHandle);
    databaseMaintenanceSchedulerIntervalHandle = null;
  }
}

async function runDatabaseMaintenanceSweep() {
  if (databaseMaintenanceRunning) return null;
  databaseMaintenanceRunning = true;
  try {
    const result = databaseMaintenanceService.run({ vacuum: false });
    return result;
  } catch (error) {
    console.error('[db-maintenance] Falha na manutenção automática:', error?.message || error);
    return null;
  } finally {
    databaseMaintenanceRunning = false;
  }
}

function restartDatabaseMaintenanceScheduler() {
  clearDatabaseMaintenanceScheduler();
  const intervalMs = DB_MAINTENANCE_INTERVAL_MINUTES * 60 * 1000;
  databaseMaintenanceSchedulerInitialHandle = setTimeout(() => {
    runDatabaseMaintenanceSweep().catch((error) => console.error('[db-maintenance]', error?.message || error));
  }, DB_MAINTENANCE_INITIAL_DELAY_MS);
  databaseMaintenanceSchedulerIntervalHandle = setInterval(() => {
    runDatabaseMaintenanceSweep().catch((error) => console.error('[db-maintenance]', error?.message || error));
  }, intervalMs);
}

async function runRecurringTransactionSweep(referenceDate = dayjs()) {
  if (recurringSweepRunning) return;
  recurringSweepRunning = true;

  try {
    const currentDate = dayjs(referenceDate);
    if (!currentDate.isValid()) return;

    const users = db.prepare(`
      SELECT DISTINCT r.user_id
      FROM recurring_rules r
      JOIN cards c ON c.id = r.card_id AND c.user_id = r.user_id
      WHERE r.status = 'active' AND COALESCE(c.active, 1) = 1
      ORDER BY r.user_id
    `).all();

    users.forEach((row) => {
      const targetUserId = Number(row?.user_id || 0);
      if (!targetUserId) return;
      try {
        syncRecurringTransactionsForUserOpenPeriod(targetUserId, currentDate);
        // Novas ocorrencias recorrentes entram no motor unico de compartilhamento por compra.
        if (typeof purchaseSharingService !== 'undefined') purchaseSharingService.syncRecipientProjectionsForOwner(targetUserId, null, { notifyDuplicates: true });
      } catch (error) {
        console.error(`[recurring-scheduler] Falha ao sincronizar o usuario ${targetUserId}:`, error?.message || error);
      }
    });
  } finally {
    recurringSweepRunning = false;
  }
}

function restartRecurringScheduler() {
  clearRecurringScheduler();

  const intervalMs = RECURRING_SYNC_INTERVAL_MINUTES * 60 * 1000;

  recurringSchedulerInitialHandle = setTimeout(() => {
    runRecurringTransactionSweep().catch((err) => console.error('Falha no aquecimento das recorrentes do mês:', err?.message || err));
  }, RECURRING_SYNC_INITIAL_DELAY_MS);

  recurringSchedulerIntervalHandle = setInterval(() => {
    runRecurringTransactionSweep().catch((err) => console.error('Falha no job automático das recorrentes do mês:', err?.message || err));
  }, intervalMs);
}

function restartCardDueTodayPushScheduler() {
  clearCardDueTodayPushScheduler();

  const config = getCardDueTodayPushRuntimeConfig();
  if (!isPushConfigured() || !config.duePushEnabled || config.maxSendsPerDay <= 0) {
    return;
  }

  const intervalMs = Math.max(1, config.checkIntervalMinutes) * 60 * 1000;
  duePushSchedulerInitialHandle = setTimeout(() => {
    runCardDueTodayPushSweep().catch(err => console.error('Falha no agendamento inicial de push de vencimento:', err?.message || err));
  }, 15000);

  duePushSchedulerIntervalHandle = setInterval(() => {
    runCardDueTodayPushSweep().catch(err => console.error('Falha no agendamento recorrente de push de vencimento:', err?.message || err));
  }, intervalMs);
}

function refreshRuntimeSettings({ restartScheduler = true } = {}) {
  runtimeSettingsCache = readRuntimeSettingsFromDb();
  appSetupCompleted = readSetupCompletedFlagFromDb();
  applyPushRuntimeConfig();
  configureGoogleStrategy();
  if (restartScheduler) {
    restartCardDueTodayPushScheduler();
    restartFinanceDateAlertScheduler();
    restartPurchaseAttentionScheduler();
    restartRecurringScheduler();
    restartDatabaseMaintenanceScheduler();
    restartBackupScheduler();
  }
  return runtimeSettingsCache;
}

function markAppSetupCompleted(value, updatedByUserId = null) {
  appSettingsUpsert.run(APP_SETUP_COMPLETED_KEY, value ? '1' : '0', currentConfigTimestamp(), updatedByUserId || null);
}

function updateAppSettings(entries, updatedByUserId = null) {
  const now = currentConfigTimestamp();
  const rows = Object.entries(entries || {});
  db.transaction(() => {
    rows.forEach(([key, value]) => {
      appSettingsUpsert.run(key, String(value ?? ''), now, updatedByUserId || null);
    });
    if (updatedByUserId) {
      appSettingsUpsert.run(APP_SETUP_COMPLETED_KEY, '1', now, updatedByUserId);
    }
  })();
  return refreshRuntimeSettings();
}

function formatAdminHourMinuteLabel(hour, minute) {
  return `${String(Math.max(0, Number(hour || 0))).padStart(2, '0')}:${String(Math.max(0, Number(minute || 0))).padStart(2, '0')}`;
}

function buildPushAdminState() {
  const infrastructureConfig = getPushInfrastructureRuntimeConfig();
  const scheduleConfig = getAutomaticAlertScheduleRuntimeConfig();
  const cardDueConfig = getCardDueTodayPushRuntimeConfig();
  const monthlyFinanceConfig = getMonthlyFinanceDateAlertRuntimeConfig();
  const pushReady = isPushConfigured();

  const buildRoutineMeta = ({ key, title, description, scopeLabel, enabled, usesInternalNotification, channelLabel, helperText, fieldKeys }) => {
    let status = 'Pausada';
    let tone = 'muted';

    if (enabled) {
      if (pushReady) {
        status = 'Ligada';
        tone = 'success';
      } else if (usesInternalNotification) {
        status = 'Ligada no app';
        tone = 'success';
      } else {
        status = 'Sem canal';
        tone = 'warning';
      }
    }

    return {
      key,
      title,
      description,
      scopeLabel,
      enabled,
      usesInternalNotification,
      channelLabel: pushReady ? channelLabel : (usesInternalNotification ? 'Aviso interno' : 'Push web'),
      helperText,
      fieldKeys,
      status,
      tone
    };
  };

  const cardDueEnabled = !!cardDueConfig.duePushEnabled && Number(cardDueConfig.maxSendsPerDay || 0) > 0;
  const cardDueHelper = !cardDueConfig.duePushEnabled
    ? 'A rotina da fatura está pausada pelo interruptor principal.'
    : Number(cardDueConfig.maxSendsPerDay || 0) <= 0
      ? 'O máximo diário ficou zerado, então a rotina não dispara nenhum lembrete.'
      : Number(cardDueConfig.maxSendsPerDay || 0) > 1
        ? `Até ${cardDueConfig.maxSendsPerDay} envios por dia, com repetição a cada ${cardDueConfig.repeatIntervalMinutes} minuto(s).`
        : 'Até 1 envio por dia no horário base configurado.';

  const routines = [
    buildRoutineMeta({
      key: 'card_due_today',
      title: 'Vencimento da fatura',
      description: 'Avisa quando existe fatura vencendo hoje.',
      scopeLabel: 'Faturas vencendo hoje',
      enabled: cardDueEnabled,
      usesInternalNotification: false,
      channelLabel: 'Push web',
      helperText: cardDueHelper,
      fieldKeys: ['CARD_DUE_PUSH_ENABLED', 'CARD_DUE_PUSH_MAX_SENDS_PER_DAY', 'CARD_DUE_PUSH_REPEAT_INTERVAL_MINUTES']
    }),
    buildRoutineMeta({
      key: 'monthly_finance_date',
      title: 'Datas do mês',
      description: 'Lembra o dia marcado da grana que entra e da grana que sai.',
      scopeLabel: 'Entradas e saídas do mês',
      enabled: !!monthlyFinanceConfig.enabled,
      usesInternalNotification: true,
      channelLabel: 'Aviso interno + push web',
      helperText: pushReady
        ? 'Usa a agenda automática e envia push web quando o navegador estiver disponível.'
        : 'Sem VAPID, os avisos internos do aplicativo continuam disponíveis.',
      fieldKeys: ['MONTHLY_FINANCE_DATE_ALERT_ENABLED']
    }),
    buildRoutineMeta({
      key: 'pluggy_review_reminders',
      title: 'Revisões Pluggy pendentes',
      description: 'Relembra possíveis duplicidades enquanto ainda houver decisão pendente.',
      scopeLabel: 'Compras Pluggy para revisar',
      enabled: true,
      usesInternalNotification: true,
      channelLabel: 'Aviso interno + push web',
      helperText: 'O primeiro aviso sai ao detectar a pendência; depois, no máximo 1 lembrete por dia no horário base.',
      fieldKeys: []
    }),
    buildRoutineMeta({
      key: 'unassigned_purchase_reminders',
      title: 'Compras sem pessoas',
      description: 'Avisa novas compras sem pessoa definida e relembra enquanto continuarem pendentes.',
      scopeLabel: 'Compras sem distribuição',
      enabled: true,
      usesInternalNotification: true,
      channelLabel: 'Aviso interno + push web',
      helperText: 'O primeiro aviso sai ao detectar a compra; depois, no máximo 1 lembrete por dia no horário base.',
      fieldKeys: []
    })

  ];

  const activeCount = routines.filter((routine) => routine.enabled).length;
  const inAppFallbackCount = routines.filter((routine) => routine.enabled && routine.usesInternalNotification && !pushReady).length;

  return {
    infrastructure: {
      configured: pushReady,
      status: pushReady ? 'Configurado' : 'Pendente',
      tone: pushReady ? 'success' : 'warning',
      subject: infrastructureConfig.subject || 'mailto:no-reply@acerttapay.local',
      helperText: pushReady
        ? 'Com as chaves VAPID válidas, o navegador pode receber push web sem mistério.'
        : 'Sem o trio VAPID completo, nenhum push web toca neste navegador.'
    },
    schedule: {
      timezone: scheduleConfig.timezone,
      hour: scheduleConfig.hour,
      minute: scheduleConfig.minute,
      checkIntervalMinutes: scheduleConfig.checkIntervalMinutes,
      label: `${formatAdminHourMinuteLabel(scheduleConfig.hour, scheduleConfig.minute)} em ${scheduleConfig.timezone}`,
      helperText: 'Esse relógio move as rotinas automáticas de fatura, datas do mês e lembretes de pendências de compras.'
    },
    routines,
    activeCount,
    totalCount: routines.length,
    inAppFallbackCount,
    hasInAppFallback: inAppFallbackCount > 0,
    pushTestHref: '/admin/messages'
  };
}

function buildAdminStatusCards(pushPanelState = null) {
  const googleReady = isGoogleAuthConfigured();
  const whatsappReady = !!(getSettingText('EVOLUTION_API_URL') && getSettingText('EVOLUTION_API_KEY') && getSettingText('EVOLUTION_INSTANCE_NAME'));
  const emailConfig = getEmailRuntimeConfig();
  const emailConfigured = isEmailConfigured(emailConfig);
  const pushPanel = pushPanelState || buildPushAdminState();
  const timeoutMinutes = getSettingInt('INACTIVITY_TIMEOUT_MINUTES', 0);
  const backupConfig = getBackupRuntimeConfig();
  const lastBackup = backupRunsSelectRecent.all(1).map((row) => mapBackupRunForAdmin(row, backupConfig.timeZone))[0] || null;
  const backupConnectedToGoogle = !!backupConfig.googleRefreshToken;
  const backupTone = !backupConfig.enabled
    ? 'muted'
    : lastBackup?.status === 'error'
      ? 'warning'
      : 'success';
  const backupStatus = !backupConfig.enabled
    ? 'Manual'
    : backupConfig.googleEnabled && !backupConnectedToGoogle
      ? 'Local ok, Google pendente'
      : lastBackup
        ? (lastBackup.status === 'success' ? 'Protegido' : 'Com aviso')
        : 'Agendado';
  const backupText = !backupConfig.enabled
    ? 'O backup automático está pausado; o backup manual continua disponível.'
    : lastBackup
      ? `${lastBackup.triggerLabel} em ${lastBackup.startedAtLabel}. ${lastBackup.message}`
      : 'A rotina automática está armada e esperando a próxima janela para salvar a memória do app.';

  const pushTone = pushPanel.infrastructure.configured
    ? (pushPanel.activeCount > 0 ? 'success' : 'muted')
    : 'warning';
  const pushStatus = pushPanel.infrastructure.configured
    ? `${pushPanel.activeCount}/${pushPanel.totalCount} ativas`
    : (pushPanel.hasInAppFallback ? 'Push parcial' : 'Push pendente');
  const pushText = pushPanel.infrastructure.configured
    ? (pushPanel.activeCount > 0
      ? `Push web pronto. Agenda automática em ${pushPanel.schedule.label} e ${pushPanel.activeCount} de ${pushPanel.totalCount} rotinas ligadas.`
      : `Push web pronto, mas nenhuma das ${pushPanel.totalCount} rotinas automáticas está ligada agora.`)
    : (pushPanel.hasInAppFallback
      ? `O push web ainda está sem VAPID completo, mas a agenda ${pushPanel.schedule.label} continua valendo para ${pushPanel.inAppFallbackCount} rotina(s) que também viram aviso interno.`
      : 'As chaves VAPID estão incompletas; o push web está indisponível.');

  return [
    {
      key: 'google',
      title: 'Login Google',
      tone: googleReady ? 'success' : 'muted',
      status: googleReady ? 'Configurado' : 'Pendente',
      text: googleReady
        ? 'Credenciais OAuth configuradas.'
        : 'Credenciais OAuth incompletas.'
    },
    {
      key: 'whatsapp',
      title: 'Envio por WhatsApp',
      tone: whatsappReady ? 'success' : 'muted',
      status: whatsappReady ? 'Configurado' : 'Pendente',
      text: whatsappReady
        ? 'Evolution API configurada para envio de resumos.'
        : 'Faltam URL, chave ou instância da Evolution API.'
    },
    {
      key: 'email',
      title: 'E-mail de boas-vindas',
      tone: emailConfigured ? (emailConfig.enabled ? 'success' : 'muted') : 'warning',
      status: !emailConfigured ? 'Pendente' : (emailConfig.enabled ? 'Ativo' : 'Pausado'),
      text: !emailConfigured
        ? 'Configuração SMTP incompleta.'
        : emailConfig.enabled
          ? 'SMTP configurado e ativo.'
          : 'SMTP configurado, com envio automático pausado.'
    },
    {
      key: 'push',
      title: 'Alertas automáticos',
      tone: pushTone,
      status: pushStatus,
      text: pushText
    },
    {
      key: 'backup',
      title: 'Backup do servidor',
      tone: backupTone,
      status: backupStatus,
      text: backupText
    },
    {
      key: 'session',
      title: 'Sessão do app',
      tone: timeoutMinutes > 0 ? 'success' : 'muted',
      status: timeoutMinutes > 0 ? `${timeoutMinutes} min` : 'Sem timeout',
      text: timeoutMinutes > 0
        ? 'Sessão expira após o período de inatividade configurado.'
        : 'Sem expiração adicional por inatividade.'
    }
  ];
}

function buildAdminSettingsSections(sectionKeys = null) {
  const allowedKeys = Array.isArray(sectionKeys) ? new Set(sectionKeys.map(String)) : null;
  return SETTING_SECTIONS
    .filter((section) => !allowedKeys || allowedKeys.has(section.key))
    .map((section) => ({
      ...section,
      fields: getSettingDefinitionsBySection(section.key).map((definition) => {
        const storedValue = getSettingValue(definition.key);
        return {
          ...definition,
          value: definition.maskedInAdmin ? '' : storedValue,
          secretConfigured: definition.maskedInAdmin ? !!String(storedValue || '').trim() : false,
          boolValue: getSettingBoolean(definition.key),
          appliesLabel: definition.restartRequired ? 'Requer reinício' : 'Aplicação imediata'
        };
      })
    }));
}

function normalizeAdminSectionKey(value) {
  const requested = String(value || 'overview').trim();
  const allowed = new Set(['overview', 'access', 'database', ...SETTING_SECTIONS.map((section) => section.key)]);
  return allowed.has(requested) ? requested : 'overview';
}

function buildAdminNavigation() {
  return [
    { key: 'overview', title: 'Visão geral', description: 'Estado dos principais serviços.', group: 'Operação' },
    { key: 'access', title: 'Acessos', description: 'Usuários, permissões e convites.', group: 'Operação' },
    ...SETTING_SECTIONS.map((section) => ({
      key: section.key,
      title: section.title,
      description: section.shortDescription || section.description || 'Configuração',
      group: section.group === 'identity' ? 'Acesso e segurança'
        : section.group === 'messaging' ? 'Comunicação'
          : section.group === 'operations' ? 'Operação'
            : 'Sistema'
    })),
    { key: 'database', title: 'Banco e manutenção', description: 'Estado e manutenção do SQLite.', group: 'Sistema' }
  ];
}

function buildAdminOverviewStats() {
  const rows = getAllUsers();
  return {
    activeUsers: rows.length,
    adminUsers: rows.filter((row) => String(row.role || '') === 'admin').length,
    importEnabledUsers: rows.filter((row) => Number(row.can_import ?? 1) !== 0).length
  };
}

function buildDatabaseAdminState() {
  const state = databaseMaintenanceService.getState();
  return {
    ...state,
    fileSizeLabel: formatBytes(state.fileSizeBytes || 0),
    reusableLabel: formatBytes(state.reusableBytes || 0),
    lastOptimizeLabel: state.lastOptimizeAt ? dayjs(state.lastOptimizeAt).format('DD/MM/YYYY HH:mm') : 'Ainda não registrado',
    lastVacuumLabel: state.lastVacuumAt ? dayjs(state.lastVacuumAt).format('DD/MM/YYYY HH:mm') : 'Ainda não registrado'
  };
}

seedAppSettingsFromBootstrap();
refreshRuntimeSettings({ restartScheduler: false });

const BOOTSTRAP_SESSION_SECRET = getSettingText('SESSION_SECRET', 'chave-secreta-padrao');
const BOOTSTRAP_PORT = getSettingInt('PORT', 3000);
const DEFAULT_FINANCE_CATEGORIES = ['Prestação Apartamento', 'Luz', 'Internet', 'Condomínio', 'Tim'];
const DEFAULT_PURCHASE_CATEGORIES = [
  'Mercado',
  'Açougue',
  'Padaria',
  'Restaurante',
  'Lanche / Café',
  'Farmácia',
  'Saúde',
  'Transporte',
  'Combustível',
  'Casa',
  'Assinaturas',
  'Educação',
  'Vestuário',
  'Trabalho',
  'Lazer',
  'Pets',
  'Presentes',
  'Serviços',
  'Viagem',
  'Outros'
];

function normalizeLifecycleStatus(value, fallback = 'active') {
  const normalized = String(value || fallback || 'active').trim().toLowerCase();
  if (['active', 'inactive', 'deleted'].includes(normalized)) return normalized;
  return fallback || 'active';
}

function personLifecycleStatus(row) {
  const fallback = Number(row?.active ?? 1) === 0 ? 'inactive' : 'active';
  return normalizeLifecycleStatus(row?.status, fallback);
}

function isDeletedPersonRow(row) {
  return personLifecycleStatus(row) === 'deleted';
}

function isDeletedUserRow(row) {
  return normalizeLifecycleStatus(row?.status, 'active') === 'deleted';
}

function userNotDeletedSql(alias = 'u') {
  return `COALESCE(${alias}.status, 'active') <> 'deleted'`;
}

function personNotDeletedSql(alias = 'p') {
  return `COALESCE(${alias}.status, CASE WHEN COALESCE(${alias}.active, 1) = 0 THEN 'inactive' ELSE 'active' END) <> 'deleted'`;
}

function buildDeletedPersonLabel(personId) {
  const safeId = Number(personId || 0) || 'x';
  return `Contato removido ${safeId}`;
}

// A suffix frees the original name while keeping the existing UNIQUE(user_id, name).
// Only the technical name changes; the display name is the original historical name.
function getDeletedPersonDisplayName(person) {
  const raw = String(person?.name || '').trim();
  const match = raw.match(/\s+\[excluído #(\d+)(?:-\d+)?\]$/i);
  return match && Number(match[1]) === Number(person?.id)
    ? raw.slice(0, match.index).trim()
    : raw;
}

function buildDeletedPersonTechnicalName(userId, personId, currentName) {
  const base = String(currentName || '').trim() || buildDeletedPersonLabel(personId);
  const exists = db.prepare('SELECT id FROM people WHERE user_id = ? AND name = ? AND id <> ? LIMIT 1');
  for (let counter = 0; counter < 1000; counter += 1) {
    const suffix = `[excluído #${Number(personId)}${counter ? `-${counter}` : ''}]`;
    const candidate = `${base} ${suffix}`;
    if (!exists.get(userId, candidate, personId)) return candidate;
  }
  throw new Error('Não foi possível reservar um identificador histórico para este contato.');
}

function buildDeletedUserLabel(userId) {
  const safeId = Number(userId || 0) || 'x';
  return `Acesso removido ${safeId}`;
}

function buildDeletedUserEmail(userId) {
  return `deleted-user-${Number(userId || 0)}-${Date.now()}@acerttapay.local`;
}

function getUserRecord(userId, { includeDeleted = true } = {}) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) return null;
  return db.prepare(`
    SELECT id, email, name, role, can_import, created_at, last_login, last_seen_at,
           google_id, google_photo_url, profile_photo_url, profile_photo_mode,
           profile_signature_text, profile_signature_vibe, profile_signature_updated_at,
           COALESCE(status, 'active') AS status, deleted_at, deleted_label
    FROM users
    WHERE id = ? ${includeDeleted ? '' : "AND COALESCE(status, 'active') <> 'deleted'"}
    LIMIT 1
  `).get(safeUserId);
}

function getAllUsers({ includeDeleted = false } = {}) {
  return db.prepare(`
    SELECT id, email, name, role, can_import, created_at, last_login, last_seen_at, COALESCE(status, 'active') AS status, deleted_at, deleted_label
    FROM users
    ${includeDeleted ? '' : "WHERE COALESCE(status, 'active') <> 'deleted'"}
    ORDER BY created_at DESC, id DESC
  `).all();
}

function isAdminUser(userId) {
  return getUserRecord(userId, { includeDeleted: false })?.role === 'admin';
}

function canUserImport(userId) {
  return Number(getUserRecord(userId, { includeDeleted: false })?.can_import ?? 1) !== 0;
}

function normalizeNameForIdentity(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function normalizePurchaseCategoryName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function sanitizePurchaseCategoryLabel(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, 60);
}

function ensurePurchaseCategoriesForUser(userId) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) return [];

  const existingRows = db.prepare(`
    SELECT id, normalized_name, seed_key, active, sort_order
    FROM purchase_categories
    WHERE user_id = ?
  `).all(safeUserId);

  const existingByNormalized = new Map(existingRows.map((row) => [normalizePurchaseCategoryName(row.seed_key || row.normalized_name || ''), row]));
  const insertCategory = db.prepare(`
    INSERT OR IGNORE INTO purchase_categories (user_id, name, normalized_name, kind, active, sort_order, created_at, updated_at, seed_key)
    VALUES (?, ?, ?, 'default', 1, ?, ?, ?, ?)
  `);

  const now = nowIso();
  DEFAULT_PURCHASE_CATEGORIES.forEach((categoryName, index) => {
    const normalized = normalizePurchaseCategoryName(categoryName);
    if (!normalized || existingByNormalized.has(normalized)) return;
    insertCategory.run(safeUserId, categoryName, normalized, index + 1, now, now, normalized);
  });

  return db.prepare(`
    SELECT id, user_id, name, normalized_name, seed_key, kind, active, sort_order, created_at, updated_at
    FROM purchase_categories
    WHERE user_id = ?
    ORDER BY CASE WHEN active = 1 THEN 0 ELSE 1 END,
             CASE kind WHEN 'default' THEN 0 ELSE 1 END,
             sort_order ASC,
             lower(name) ASC,
             id ASC
  `).all(safeUserId);
}

function getPurchaseCategories(userId, { includeInactive = false, includeIds = [] } = {}) {
  ensurePurchaseCategoriesForUser(userId);

  const safeUserId = Number(userId || 0);
  if (!safeUserId) return [];

  const extraIds = Array.from(new Set((includeIds || []).map(Number).filter((value) => Number.isInteger(value) && value > 0)));
  const params = [safeUserId];
  let where = 'user_id = ?';

  if (!includeInactive) {
    if (extraIds.length) {
      where += ` AND (active = 1 OR id IN (${extraIds.map(() => '?').join(', ')}))`;
      params.push(...extraIds);
    } else {
      where += ' AND active = 1';
    }
  }

  return db.prepare(`
    SELECT id, user_id, name, normalized_name, seed_key, kind, active, sort_order, created_at, updated_at
    FROM purchase_categories
    WHERE ${where}
    ORDER BY CASE WHEN active = 1 THEN 0 ELSE 1 END,
             CASE kind WHEN 'default' THEN 0 ELSE 1 END,
             sort_order ASC,
             lower(name) ASC,
             id ASC
  `).all(...params);
}

function getPurchaseCategoryById(userId, categoryId, { includeInactive = false } = {}) {
  const safeCategoryId = Number(categoryId || 0);
  if (!safeCategoryId) return null;
  return db.prepare(`
    SELECT id, user_id, name, normalized_name, seed_key, kind, active, sort_order, created_at, updated_at
    FROM purchase_categories
    WHERE id = ? AND user_id = ? ${includeInactive ? '' : 'AND active = 1'}
    LIMIT 1
  `).get(safeCategoryId, Number(userId || 0));
}

function createOrReusePurchaseCategory(userId, rawName, { reactivateInactive = true } = {}) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) throw new Error('Não encontrei essa pessoa para criar a categoria.');

  ensurePurchaseCategoriesForUser(safeUserId);

  const label = sanitizePurchaseCategoryLabel(rawName);
  if (!label) {
    throw new Error('Escreva o nome da categoria antes de salvar.');
  }

  const normalized = normalizePurchaseCategoryName(label);
  if (!normalized) {
    throw new Error('Não consegui entender o nome dessa categoria.');
  }

  let existing = db.prepare(`
    SELECT id, name, active, seed_key
    FROM purchase_categories
    WHERE user_id = ? AND normalized_name = ?
    LIMIT 1
  `).get(safeUserId, normalized);

  if (!existing && DEFAULT_PURCHASE_CATEGORIES.some((categoryName) => normalizePurchaseCategoryName(categoryName) === normalized)) {
    existing = db.prepare(`
      SELECT id, name, active, seed_key
      FROM purchase_categories
      WHERE user_id = ? AND seed_key = ?
      LIMIT 1
    `).get(safeUserId, normalized);
  }

  if (existing) {
    if (Number(existing.active || 0) === 0) {
      if (!reactivateInactive) return null;
      db.prepare(`
        UPDATE purchase_categories
        SET active = 1, updated_at = ?
        WHERE id = ? AND user_id = ?
      `).run(nowIso(), existing.id, safeUserId);
    }
    return getPurchaseCategoryById(safeUserId, existing.id, { includeInactive: true });
  }

  const nextSortOrder = Number(db.prepare(`
    SELECT COALESCE(MAX(sort_order), 0) AS total
    FROM purchase_categories
    WHERE user_id = ?
  `).get(safeUserId)?.total || 0) + 1;

  const info = db.prepare(`
    INSERT INTO purchase_categories (user_id, name, normalized_name, kind, active, sort_order, created_at, updated_at, seed_key)
    VALUES (?, ?, ?, 'custom', 1, ?, ?, ?, NULL)
  `).run(safeUserId, label, normalized, nextSortOrder, nowIso(), nowIso());

  return getPurchaseCategoryById(safeUserId, info.lastInsertRowid, { includeInactive: true });
}

function resolvePluggyPurchaseCategoryId(userId, rawCategoryName, rawCategoryId) {
  return resolvePluggyCategoryForUser(db, {
    userId,
    rawCategoryName,
    rawCategoryId,
    createOrReusePurchaseCategory,
    getPurchaseCategoryById
  });
}

function resolvePurchaseCategorySelection(userId, rawCategoryId, rawCustomName, { allowInactiveIds = [] } = {}) {
  const selectedValue = String(rawCategoryId || '').trim();
  const safeAllowInactiveIds = new Set((allowInactiveIds || []).map(Number).filter((value) => Number.isInteger(value) && value > 0));

  if (!selectedValue) return null;

  if (selectedValue === '__new__') {
    return Number(createOrReusePurchaseCategory(userId, rawCustomName)?.id || 0) || null;
  }

  const categoryId = Number(selectedValue);
  if (!Number.isInteger(categoryId) || categoryId <= 0) {
    throw new Error('Categoria inválida. Escolha uma opção válida.');
  }

  const category = getPurchaseCategoryById(userId, categoryId, { includeInactive: true });
  if (!category) {
    throw new Error('Não achei essa categoria por aqui.');
  }

  if (Number(category.active || 0) === 0 && !safeAllowInactiveIds.has(categoryId)) {
    throw new Error('Essa categoria foi removida dos novos lançamentos. Escolha outra ou crie-a novamente nas Configurações.');
  }

  return categoryId;
}

function setPurchaseCategoryActiveState(userId, categoryId, active) {
  const category = getPurchaseCategoryById(userId, categoryId, { includeInactive: true });
  if (!category) throw new Error('Não achei essa categoria por aqui.');

  db.prepare(`
    UPDATE purchase_categories
    SET active = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(active ? 1 : 0, nowIso(), category.id, Number(userId || 0));

  return getPurchaseCategoryById(userId, category.id, { includeInactive: true });
}

function renamePurchaseCategory(userId, categoryId, rawName) {
  const safeUserId = Number(userId || 0);
  const category = getPurchaseCategoryById(safeUserId, categoryId, { includeInactive: true });
  if (!category) throw new Error('Não achei essa categoria por aqui.');

  const label = sanitizePurchaseCategoryLabel(rawName);
  if (!label) throw new Error('Informe o novo nome da categoria.');
  const normalized = normalizePurchaseCategoryName(label);
  if (!normalized) throw new Error('Não consegui entender o novo nome dessa categoria.');

  const conflict = db.prepare(`
    SELECT id
    FROM purchase_categories
    WHERE user_id = ? AND normalized_name = ? AND id <> ?
    LIMIT 1
  `).get(safeUserId, normalized, category.id);
  if (conflict) throw new Error('Já existe uma categoria com esse nome.');

  db.prepare(`
    UPDATE purchase_categories
    SET name = ?, normalized_name = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `).run(label, normalized, nowIso(), category.id, safeUserId);

  return getPurchaseCategoryById(safeUserId, category.id, { includeInactive: true });
}

function getPurchaseCategorySettingsViewModel(userId) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) return [];
  const categories = getPurchaseCategories(safeUserId).filter((category) => Number(category.active || 0) !== 0);
  const txnCounts = new Map(db.prepare(`
    SELECT purchase_category_id AS category_id, COUNT(*) AS total
    FROM transactions
    WHERE user_id = ? AND purchase_category_id IS NOT NULL
    GROUP BY purchase_category_id
  `).all(safeUserId).map((row) => [Number(row.category_id || 0), Number(row.total || 0)]));
  const recurringCounts = new Map(db.prepare(`
    SELECT purchase_category_id AS category_id, COUNT(*) AS total
    FROM recurring_rules
    WHERE user_id = ? AND purchase_category_id IS NOT NULL AND status <> 'ended'
    GROUP BY purchase_category_id
  `).all(safeUserId).map((row) => [Number(row.category_id || 0), Number(row.total || 0)]));

  let mappingCounts = new Map();
  try {
    mappingCounts = new Map(db.prepare(`
      SELECT purchase_category_id AS category_id, COUNT(*) AS total
      FROM pluggy_category_mappings
      WHERE user_id = ?
      GROUP BY purchase_category_id
    `).all(safeUserId).map((row) => [Number(row.category_id || 0), Number(row.total || 0)]));
  } catch (_) {}

  return categories.map((category) => ({
    ...category,
    transaction_count: txnCounts.get(Number(category.id)) || 0,
    recurring_count: recurringCounts.get(Number(category.id)) || 0,
    pluggy_mapping_count: mappingCounts.get(Number(category.id)) || 0
  }));
}

function removePurchaseCategory(userId, categoryId) {
  const safeUserId = Number(userId || 0);
  const category = getPurchaseCategoryById(safeUserId, categoryId, { includeInactive: true });
  if (!category) throw new Error('Não achei essa categoria por aqui.');

  const result = db.transaction(() => {
    const txnCount = Number(db.prepare(`SELECT COUNT(*) AS total FROM transactions WHERE user_id = ? AND purchase_category_id = ?`).get(safeUserId, category.id)?.total || 0);
    const recurringCount = Number(db.prepare(`SELECT COUNT(*) AS total FROM recurring_rules WHERE user_id = ? AND purchase_category_id = ? AND status <> 'ended'`).get(safeUserId, category.id)?.total || 0);
    let mappingsRemoved = 0;
    try {
      mappingsRemoved = Number(db.prepare(`DELETE FROM pluggy_category_mappings WHERE user_id = ? AND purchase_category_id = ?`).run(safeUserId, category.id)?.changes || 0);
    } catch (_) {}
    db.prepare(`UPDATE purchase_categories SET active = 0, updated_at = ? WHERE id = ? AND user_id = ?`).run(nowIso(), category.id, safeUserId);
    return { category: getPurchaseCategoryById(safeUserId, category.id, { includeInactive: true }), txnCount, recurringCount, mappingsRemoved };
  })();

  return result;
}

function normalizeProfileKind(value, isOwner = false) {
  const normalized = String(value || '').trim().toLowerCase();
  if (normalized === 'self') return 'self';
  if (normalized === 'contact') return 'contact';
  return isOwner ? 'self' : 'contact';
}

function isSelfPersonRow(person) {
  return normalizeProfileKind(person?.profile_kind, Number(person?.is_owner || 0) !== 0) === 'self';
}

function buildUniqueSelfPersonName(userId, preferredName) {
  const base = String(preferredName || '').trim() || 'Meu perfil';
  const candidates = [base, `${base} (perfil)`, `${base} AcerttaPay`, `${base} Minha conta`];

  for (const candidate of candidates) {
    const exists = db.prepare(`
      SELECT id
      FROM people
      WHERE user_id = ? AND lower(name) = lower(?)
      LIMIT 1
    `).get(userId, candidate);
    if (!exists) return candidate;
  }

  let suffix = 2;
  while (suffix < 1000) {
    const candidate = `${base} (${suffix})`;
    const exists = db.prepare(`
      SELECT id
      FROM people
      WHERE user_id = ? AND lower(name) = lower(?)
      LIMIT 1
    `).get(userId, candidate);
    if (!exists) return candidate;
    suffix += 1;
  }

  return `${base} (${Date.now()})`;
}

function personHasStrongContactSignalsForUser(userId, personId) {
  const usage = db.prepare(`
    SELECT
      EXISTS(SELECT 1 FROM person_app_links WHERE owner_user_id = ? AND person_id = ?) AS has_app_link,
      EXISTS(SELECT 1 FROM friend_requests WHERE requester_user_id = ? AND source_person_id = ?) AS has_friend_history
  `).get(userId, personId, userId, personId);

  return Number(usage?.has_app_link || 0) !== 0 || Number(usage?.has_friend_history || 0) !== 0;
}

function findExistingSelfPersonCandidate(userId, preferredName, preferredEmail = null) {
  const safeEmail = normalizeEmail(preferredEmail);
  const safeNameKey = normalizeNameForIdentity(preferredName || '');
  const rows = db.prepare(`
    SELECT id, name, email, COALESCE(active, 1) AS active, COALESCE(is_owner, 0) AS is_owner, profile_kind
    FROM people
    WHERE user_id = ?
    ORDER BY COALESCE(is_owner, 0) DESC, COALESCE(active, 1) DESC, id ASC
  `).all(userId);

  const existingSelf = rows.find((row) => isSelfPersonRow(row));
  if (existingSelf) return existingSelf;

  const ownerByEmail = rows.find((row) => Number(row.is_owner || 0) !== 0 && safeEmail && normalizeEmail(row.email) === safeEmail);
  if (ownerByEmail) return ownerByEmail;

  const safeOwnerByName = rows.find((row) => {
    if (Number(row.is_owner || 0) === 0) return false;
    if (personHasStrongContactSignalsForUser(userId, row.id)) return false;
    return safeNameKey && normalizeNameForIdentity(row.name) === safeNameKey;
  });
  if (safeOwnerByName) return safeOwnerByName;

  const ownerRows = rows.filter((row) => Number(row.is_owner || 0) !== 0);
  if (ownerRows.length === 1 && !personHasStrongContactSignalsForUser(userId, ownerRows[0].id)) {
    return ownerRows[0];
  }

  return null;
}

function ensureSelfPerson(userId, preferredName, preferredEmail = null) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) return null;

  const safeEmail = normalizeEmail(preferredEmail);
  const safeName = String(preferredName || '').trim() || (safeEmail ? safeEmail.split('@')[0] : 'Meu perfil');

  db.transaction(() => {
    let target = findExistingSelfPersonCandidate(safeUserId, safeName, safeEmail);

    if (!target) {
      const createdAt = nowIso();
      const targetName = buildUniqueSelfPersonName(safeUserId, safeName);
      const inserted = db.prepare(`
        INSERT INTO people (user_id, name, phone, email, active, is_owner, profile_kind, created_at)
        VALUES (?, ?, NULL, ?, 1, 1, 'self', ?)
      `).run(safeUserId, targetName, safeEmail, createdAt);

      target = {
        id: Number(inserted.lastInsertRowid || 0),
        name: targetName,
        email: safeEmail,
        profile_kind: 'self',
        is_owner: 1
      };
    }

    db.prepare(`
      UPDATE people
      SET is_owner = 0,
          profile_kind = 'contact'
      WHERE user_id = ? AND id <> ?
    `).run(safeUserId, target.id);

    db.prepare(`
      UPDATE people
      SET active = 1,
          is_owner = 1,
          profile_kind = 'self',
          email = CASE WHEN trim(COALESCE(email, '')) = '' AND ? IS NOT NULL THEN ? ELSE email END,
          name = CASE WHEN trim(COALESCE(name, '')) = '' THEN ? ELSE name END
      WHERE id = ? AND user_id = ?
    `).run(safeEmail, safeEmail, safeName, target.id, safeUserId);
  })();

  return getSelfPerson(safeUserId);
}

function ensureDefaultOwnerPerson(userId, preferredName, preferredEmail = null) {
  return ensureSelfPerson(userId, preferredName, preferredEmail);
}

function renderAdmin(res, { error = null, success = null, activeSection = 'overview' } = {}) {
  const sectionKey = normalizeAdminSectionKey(activeSection);
  const isSettingsSection = SETTING_SECTIONS.some((section) => section.key === sectionKey);
  const needsEmailPanel = sectionKey === 'email' || sectionKey === 'access';
  const overviewPushPanel = sectionKey === 'overview' ? buildPushAdminState() : null;

  return safeRenderView(res, 'admin', {
    title: 'AcerttaPay | Administração',
    error,
    success,
    activeSection: sectionKey,
    adminNavigation: buildAdminNavigation(),
    overviewStats: sectionKey === 'overview' ? buildAdminOverviewStats() : null,
    users: sectionKey === 'access' ? buildAdminUsers() : [],
    settingsSections: isSettingsSection ? buildAdminSettingsSections([sectionKey]) : [],
    statusCards: sectionKey === 'overview' ? buildAdminStatusCards(overviewPushPanel) : [],
    backupPanel: sectionKey === 'backup' ? buildBackupAdminState() : null,
    emailState: needsEmailPanel ? buildEmailAdminState(res?.req, { timeZone: getBackupRuntimeConfig().timeZone }) : null,
    pushPanel: sectionKey === 'push' ? buildPushAdminState() : null,
    databasePanel: sectionKey === 'database' ? buildDatabaseAdminState() : null,
    totalConfigItems: SETTING_DEFINITIONS.length,
    autoReloadCount: SETTING_DEFINITIONS.filter((item) => !item.restartRequired).length,
    restartRequiredCount: SETTING_DEFINITIONS.filter((item) => item.restartRequired).length
  });
}


const ADMIN_MESSAGE_PUSH_TEST_RATE_LIMIT_MS = 12000;
const adminMessagePushTestRateLimit = new Map();

function normalizeAdminMessageActionFilters(source = {}) {
  return normalizeAdminMessageFilters({
    q: source.q,
    channel: source.channel,
    category: source.category,
    status: source.status
  });
}

function buildAdminMessagesQueryString(filters = {}, extra = {}) {
  const params = new URLSearchParams();
  const merged = { ...normalizeAdminMessageActionFilters(filters), ...extra };

  if (merged.q) params.set('q', merged.q);
  if (merged.channel && merged.channel !== 'all') params.set('channel', merged.channel);
  if (merged.category && merged.category !== 'all') params.set('category', merged.category);
  if (merged.status && merged.status !== 'all') params.set('status', merged.status);
  if (merged.open) params.set('open', merged.open);

  return params.toString();
}

function buildAdminMessagesPath(filters = {}, extra = {}) {
  const query = buildAdminMessagesQueryString(filters, extra);
  return query ? `/admin/messages?${query}` : '/admin/messages';
}

function formatAdminMessageUpdatedAt(value) {
  const parsed = dayjs(value);
  if (!value || !parsed.isValid()) return 'Ainda sem edição manual';
  return parsed.format('DD/MM/YYYY [às] HH:mm');
}



function renderAdminMessages(res, { error = null, success = null, filters = {}, openMessageKey = '', draftByMessageKey = {}, importPreview = null } = {}) {
  const pageData = listMessageTemplatesForAdmin(filters, { draftByMessageKey });

  return safeRenderView(res, 'admin-messages', {
    title: 'AcerttaPay | Mensagens do app',
    error,
    success,
    filters: pageData.filters,
    messageItems: pageData.items,
    messageFilterOptions: pageData.filterOptions,
    messageStats: pageData.stats,
    migratedMessageCount: getMessageCatalog().length,
    openMessageKey: String(openMessageKey || '').trim(),
    importPreview,
    buildAdminMessagesPath,
    formatAdminMessageUpdatedAt,
    pushConfigured: isPushConfigured(),
    pushTestRateLimitSeconds: Math.round(ADMIN_MESSAGE_PUSH_TEST_RATE_LIMIT_MS / 1000)
  });
}

function getAdminMessageImportPreview(req) {
  return req?.session?.adminMessageImportPreview || null;
}

function setAdminMessageImportPreview(req, preview) {
  if (!req?.session) return;
  req.session.adminMessageImportPreview = preview || null;
}

function clearAdminMessageImportPreview(req) {
  if (!req?.session || !Object.prototype.hasOwnProperty.call(req.session, 'adminMessageImportPreview')) return;
  delete req.session.adminMessageImportPreview;
}

function buildSetupFormSeed(overrides = {}) {
  return {
    admin_name: String(overrides.admin_name || '').trim(),
    admin_email: String(overrides.admin_email || '').trim(),
    GOOGLE_CLIENT_ID: String(overrides.GOOGLE_CLIENT_ID ?? getSettingValue('GOOGLE_CLIENT_ID') ?? '').trim(),
    GOOGLE_CLIENT_SECRET: '', // Never render the stored or submitted secret back into HTML.
    GOOGLE_CALLBACK_URL: String(overrides.GOOGLE_CALLBACK_URL ?? getSettingValue('GOOGLE_CALLBACK_URL') ?? '').trim()
  };
}

function renderSetup(res, { error = null, success = null, form = {} } = {}) {
  return safeRenderView(res, 'setup', {
    title: 'AcerttaPay | Primeira configuração',
    error,
    success,
    form: buildSetupFormSeed(form),
    googleReady: isGoogleAuthConfigured(),
    setupSecretConfigured: !!String(getSettingValue('GOOGLE_CLIENT_SECRET') || '').trim(),
    setupRequired: isInitialSetupRequired()
  });
}

function setFlash(req, type, message) {
  if (!req.session) return;
  req.session.flash = { type, message };
}

function setImportReport(req, report) {
  if (!req.session) return;
  req.session.importReport = report || null;
}

function setImportFormSeed(req, seed) {
  if (!req.session) return;
  req.session.importFormSeed = seed || null;
}

function setImportPreview(req, preview) {
  if (!req.session) return;
  req.session.importPreview = preview || null;
}

function clearImportPreview(req) {
  if (!req.session) return;
  delete req.session.importPreview;
}

function setNoStoreHeaders(res) {
  if (!res || typeof res.set !== 'function') return;
  if (res.headersSent || res.writableEnded) return;
  res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');
  res.set('Pragma', 'no-cache');
  res.set('Expires', '0');
}

function safeRenderView(res, view, locals = {}) {
  if (!res || typeof res.render !== 'function') return null;
  if (res.headersSent || res.writableEnded) return null;
  return res.render(view, locals);
}

const USER_NOTIFICATION_PREFERENCE_GROUPS = Object.freeze([
  { key: 'friendship_activity', title: 'Amizades', description: 'Convites, aceitações e novidades de amizades.' },
  { key: 'card_due_today', title: 'Vencimento da fatura', description: 'Lembretes no dia do vencimento.' },
  { key: 'finance_date_alerts', title: 'Datas do mês', description: 'Avisos sobre suas entradas e saídas.' },
  { key: 'pluggy_review_reminders', title: 'Compras Pluggy para revisar', description: 'Novas possíveis duplicidades e lembrete diário enquanto houver revisão pendente.' },
  { key: 'unassigned_purchase_reminders', title: 'Compras sem pessoas', description: 'Avisa quando uma compra fica sem pessoa e relembra diariamente até você distribuir.' }
]);

const USER_NOTIFICATION_PREFERENCE_KEYS = USER_NOTIFICATION_PREFERENCE_GROUPS.map((group) => group.key);
const USER_NOTIFICATION_PREFERENCE_DEFAULTS = Object.freeze(USER_NOTIFICATION_PREFERENCE_KEYS.reduce((acc, key) => {
  acc[key] = 1;
  return acc;
}, {}));

function getDefaultUserNotificationPreferences(userId = null) {
  return {
    user_id: Number(userId || 0) || null,
    ...USER_NOTIFICATION_PREFERENCE_DEFAULTS,
    updated_at: null
  };
}

function normalizeNotificationPreferenceToggle(value) {
  if (value === true || value === 1) return 1;
  const normalized = String(value ?? '').trim().toLowerCase();
  return ['1', 'true', 'on', 'yes', 'sim'].includes(normalized) ? 1 : 0;
}

function getUserNotificationPreferences(userId) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) return getDefaultUserNotificationPreferences(null);

  const row = db.prepare(`
    SELECT user_id, friendship_activity, card_due_today, finance_date_alerts,
           pluggy_review_reminders, unassigned_purchase_reminders, updated_at
    FROM user_notification_preferences
    WHERE user_id = ?
    LIMIT 1
  `).get(safeUserId);

  if (!row) return getDefaultUserNotificationPreferences(safeUserId);

  const merged = {
    ...getDefaultUserNotificationPreferences(safeUserId),
    ...row
  };

  USER_NOTIFICATION_PREFERENCE_KEYS.forEach((key) => {
    merged[key] = normalizeNotificationPreferenceToggle(merged[key]);
  });

  return merged;
}

function upsertUserNotificationPreferences(userId, overrides = {}) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) throw new Error('Não encontrei essa pessoa para salvar as preferências de alerta.');

  const current = getUserNotificationPreferences(safeUserId);
  const next = {
    ...current,
    ...overrides,
    user_id: safeUserId,
    updated_at: nowIso()
  };

  USER_NOTIFICATION_PREFERENCE_KEYS.forEach((key) => {
    next[key] = normalizeNotificationPreferenceToggle(next[key]);
  });

  db.prepare(`
    INSERT INTO user_notification_preferences (
      user_id, friendship_activity, card_due_today, finance_date_alerts,
      pluggy_review_reminders, unassigned_purchase_reminders, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      friendship_activity = excluded.friendship_activity,
      card_due_today = excluded.card_due_today,
      finance_date_alerts = excluded.finance_date_alerts,
      pluggy_review_reminders = excluded.pluggy_review_reminders,
      unassigned_purchase_reminders = excluded.unassigned_purchase_reminders,
      updated_at = excluded.updated_at
  `).run(
    next.user_id,
    next.friendship_activity,
    next.card_due_today,
    next.finance_date_alerts,
    next.pluggy_review_reminders,
    next.unassigned_purchase_reminders,
    next.updated_at
  );

  return next;
}

function buildUserNotificationPreferenceViewModel(userId) {
  const preferences = getUserNotificationPreferences(userId);
  const groups = USER_NOTIFICATION_PREFERENCE_GROUPS.map((group) => ({
    ...group,
    enabled: Number(preferences[group.key] || 0) !== 0
  }));

  return {
    updatedAt: preferences.updated_at || null,
    enabledCount: groups.filter((group) => group.enabled).length,
    totalCount: groups.length,
    groups
  };
}

function resolveNotificationPreferenceGroupKey({ groupKey = null, type = null, title = null, relatedType = null } = {}) {
  const explicitKey = String(groupKey || '').trim();
  if (USER_NOTIFICATION_PREFERENCE_KEYS.includes(explicitKey)) return explicitKey;

  const safeType = String(type || '').trim();
  const safeRelatedType = String(relatedType || '').trim();
  const safeTitle = String(title || '').trim().toLowerCase();

  if (safeType === 'friend_request' || safeType === 'friendship_update') return 'friendship_activity';
  if (safeType === 'monthly_finance_date' || safeRelatedType === 'monthly_finance') return 'finance_date_alerts';
  if (safeType === 'pluggy_duplicate_review' || safeType === 'pluggy_duplicate_reminder') return 'pluggy_review_reminders';
  if (safeType === 'purchase_unassigned_new' || safeType === 'purchase_unassigned_reminder') return 'unassigned_purchase_reminders';

  return null;
}

function isUserNotificationGroupEnabled(userId, groupKey) {
  const resolvedKey = resolveNotificationPreferenceGroupKey({ groupKey });
  if (!resolvedKey) return true;
  const preferences = getUserNotificationPreferences(userId);
  return Number(preferences[resolvedKey] || 0) !== 0;
}

function getPinPepper() {
  return String(BOOTSTRAP_SESSION_SECRET || 'acerttapay-app-lock').trim() || 'acerttapay-app-lock';
}

function getDefaultUserSecuritySettings(userId = null) {
  return {
    user_id: Number(userId || 0) || null,
    pin_enabled: 0,
    pin_hash: '',
    pin_salt: '',
    pin_kdf: 'scrypt-v1',
    pin_idle_seconds: APP_PIN_DEFAULT_IDLE_SECONDS,
    failed_attempts: 0,
    locked_until: null,
    last_changed_at: null,
    updated_at: null
  };
}

function getUserSecuritySettings(userId) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) return getDefaultUserSecuritySettings(null);

  const row = db.prepare(`
    SELECT user_id,
           COALESCE(pin_enabled, 0) AS pin_enabled,
           pin_hash,
           pin_salt,
           COALESCE(pin_kdf, 'scrypt-v1') AS pin_kdf,
           COALESCE(pin_idle_seconds, ${APP_PIN_DEFAULT_IDLE_SECONDS}) AS pin_idle_seconds,
           COALESCE(failed_attempts, 0) AS failed_attempts,
           locked_until,
           last_changed_at,
           updated_at
    FROM user_security_settings
    WHERE user_id = ?
    LIMIT 1
  `).get(safeUserId);

  if (!row) {
    return getDefaultUserSecuritySettings(safeUserId);
  }

  return {
    user_id: safeUserId,
    pin_enabled: Number(row.pin_enabled || 0) !== 0 ? 1 : 0,
    pin_hash: String(row.pin_hash || '').trim(),
    pin_salt: String(row.pin_salt || '').trim(),
    pin_kdf: String(row.pin_kdf || 'scrypt-v1').trim() || 'scrypt-v1',
    pin_idle_seconds: normalizePinIdleSeconds(row.pin_idle_seconds),
    failed_attempts: Number(row.failed_attempts || 0) || 0,
    locked_until: row.locked_until || null,
    last_changed_at: row.last_changed_at || null,
    updated_at: row.updated_at || null
  };
}

function upsertUserSecuritySettings(userId, overrides = {}) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) throw new Error('Não encontrei essa pessoa para salvar a segurança do app.');

  const current = getUserSecuritySettings(safeUserId);
  const next = {
    ...current,
    ...overrides
  };

  next.user_id = safeUserId;
  next.pin_enabled = Number(next.pin_enabled || 0) !== 0 ? 1 : 0;
  next.pin_hash = next.pin_hash ? String(next.pin_hash).trim() : null;
  next.pin_salt = next.pin_salt ? String(next.pin_salt).trim() : null;
  next.pin_kdf = String(next.pin_kdf || 'scrypt-v1').trim() || 'scrypt-v1';
  next.pin_idle_seconds = normalizePinIdleSeconds(next.pin_idle_seconds);
  next.failed_attempts = Math.max(0, Number(next.failed_attempts || 0) || 0);
  next.locked_until = next.locked_until || null;
  next.last_changed_at = next.last_changed_at || current.last_changed_at || null;
  next.updated_at = next.updated_at || nowIso();

  db.prepare(`
    INSERT INTO user_security_settings (
      user_id, pin_enabled, pin_hash, pin_salt, pin_kdf, pin_idle_seconds,
      failed_attempts, locked_until, last_changed_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_id) DO UPDATE SET
      pin_enabled = excluded.pin_enabled,
      pin_hash = excluded.pin_hash,
      pin_salt = excluded.pin_salt,
      pin_kdf = excluded.pin_kdf,
      pin_idle_seconds = excluded.pin_idle_seconds,
      failed_attempts = excluded.failed_attempts,
      locked_until = excluded.locked_until,
      last_changed_at = excluded.last_changed_at,
      updated_at = excluded.updated_at
  `).run(
    next.user_id,
    next.pin_enabled,
    next.pin_hash,
    next.pin_salt,
    next.pin_kdf,
    next.pin_idle_seconds,
    next.failed_attempts,
    next.locked_until,
    next.last_changed_at,
    next.updated_at
  );

  return getUserSecuritySettings(safeUserId);
}

function buildAppPinViewModel(settings = null, { reauthFresh = false } = {}) {
  const source = settings || getDefaultUserSecuritySettings(null);
  const idleSeconds = normalizePinIdleSeconds(source.pin_idle_seconds);
  return {
    enabled: Number(source.pin_enabled || 0) !== 0,
    idleSeconds,
    idleLabel: getPinIdleOptionLabel(idleSeconds),
    idleOptions: APP_PIN_IDLE_OPTIONS.map((option) => ({
      value: Number(option.value),
      label: option.label,
      selected: Number(option.value) === idleSeconds
    })),
    minLength: APP_PIN_MIN_LENGTH,
    maxLength: APP_PIN_MAX_LENGTH,
    reauthFresh: !!reauthFresh
  };
}

function enableUserAppPin(userId, pin, idleSeconds) {
  const preparedPin = validateNewPinInput(pin);
  if (!preparedPin.ok) {
    throw new Error(preparedPin.reason || 'Não consegui preparar esse PIN agora.');
  }

  const now = nowIso();
  const stored = buildStoredPinPayload(preparedPin.value, { pepper: getPinPepper() });
  return upsertUserSecuritySettings(userId, {
    pin_enabled: 1,
    pin_hash: stored.hash,
    pin_salt: stored.salt,
    pin_kdf: stored.kdf,
    pin_idle_seconds: normalizePinIdleSeconds(idleSeconds),
    failed_attempts: 0,
    locked_until: null,
    last_changed_at: now,
    updated_at: now
  });
}

function disableUserAppPin(userId) {
  const now = nowIso();
  const current = getUserSecuritySettings(userId);
  return upsertUserSecuritySettings(userId, {
    pin_enabled: 0,
    pin_hash: null,
    pin_salt: null,
    pin_kdf: 'scrypt-v1',
    pin_idle_seconds: normalizePinIdleSeconds(current.pin_idle_seconds),
    failed_attempts: 0,
    locked_until: null,
    last_changed_at: now,
    updated_at: now
  });
}

function verifyUserAppPin(userId, pin) {
  const settings = getUserSecuritySettings(userId);
  if (!settings.pin_enabled || !settings.pin_hash || !settings.pin_salt) {
    return false;
  }
  return verifyStoredPin(pin, { hash: settings.pin_hash, salt: settings.pin_salt }, { pepper: getPinPepper() });
}

function getUserAppPinGuardState(userId) {
  const settings = getUserSecuritySettings(userId);
  const failedAttempts = Math.max(0, Number(settings.failed_attempts || 0) || 0);
  const policy = getPinFailurePolicy(failedAttempts);
  const lockedUntilMs = settings.locked_until ? Date.parse(settings.locked_until) : 0;
  const safeLockedUntilMs = Number.isFinite(lockedUntilMs) ? lockedUntilMs : 0;
  const cooldownActive = !policy.requiresReauth && safeLockedUntilMs > Date.now();
  const cooldownSeconds = cooldownActive ? Math.max(1, Math.ceil((safeLockedUntilMs - Date.now()) / 1000)) : 0;

  if (!policy.requiresReauth && settings.locked_until && !cooldownActive) {
    upsertUserSecuritySettings(userId, {
      locked_until: null,
      updated_at: nowIso()
    });
    settings.locked_until = null;
  }

  return {
    settings,
    failedAttempts,
    cooldownActive,
    cooldownSeconds,
    cooldownLabel: cooldownSeconds > 0 ? formatPinCooldownLabel(cooldownSeconds) : '',
    requiresReauth: policy.requiresReauth,
    attemptsUntilPause: failedAttempts >= 5 ? 0 : Math.max(0, 5 - failedAttempts),
    policy
  };
}

function buildUserAppPinFailureMessage(guardState) {
  if (guardState?.requiresReauth) {
    return 'Por segurança, esse PIN entrou em pausa depois de muitas tentativas. Confirma sua conta Google para trocar ou desligar a proteção.';
  }
  if (guardState?.cooldownActive) {
    return `PIN não bateu por aqui. Agora vou te dar ${guardState.cooldownLabel} antes da próxima tentativa.`;
  }
  if (Number(guardState?.attemptsUntilPause || 0) === 1) {
    return 'PIN não bateu por aqui. Mais uma tentativa errada e eu dou uma pausa curtinha de 30 segundos.';
  }
  return 'PIN não bateu por aqui. Confere os números e tenta de novo.';
}

function buildAppPinGuardViewModel(userId) {
  const guardState = getUserAppPinGuardState(userId);
  let noticeTone = 'neutral';
  let noticeTitle = '';
  let noticeMessage = '';

  if (guardState.requiresReauth) {
    noticeTone = 'danger';
    noticeTitle = 'Confirmação extra pedida';
    noticeMessage = 'Depois de várias tentativas, eu pedi um reforço de segurança. Confirma sua conta Google para trocar ou desligar o PIN.';
  } else if (guardState.cooldownActive) {
    noticeTone = 'warning';
    noticeTitle = 'Hora de dar uma respirada';
    noticeMessage = `Vou segurar novas tentativas por ${guardState.cooldownLabel}. Assim a proteção continua firme, sem pressa.`;
  } else if (Number(guardState.attemptsUntilPause || 0) === 1) {
    noticeTone = 'caution';
    noticeTitle = 'Só mais uma antes da pausinha';
    noticeMessage = 'Se a próxima tentativa também escapar, eu faço uma pausa curtinha de 30 segundos antes de liberar de novo.';
  }

  return {
    failedAttempts: guardState.failedAttempts,
    cooldownActive: guardState.cooldownActive,
    cooldownRemainingSeconds: guardState.cooldownSeconds,
    cooldownRemainingLabel: guardState.cooldownLabel,
    requiresReauth: guardState.requiresReauth,
    attemptsUntilPause: guardState.attemptsUntilPause,
    maxAttemptsBeforeReauth: APP_PIN_MAX_ATTEMPTS_BEFORE_REAUTH,
    noticeTone,
    noticeTitle,
    noticeMessage
  };
}

function registerUserAppPinFailure(userId) {
  const settings = getUserSecuritySettings(userId);
  const nextFailedAttempts = Math.max(0, Number(settings.failed_attempts || 0) || 0) + 1;
  const policy = getPinFailurePolicy(nextFailedAttempts);
  const nextLockedUntil = policy.requiresReauth || policy.cooldownSeconds <= 0
    ? null
    : new Date(Date.now() + (policy.cooldownSeconds * 1000)).toISOString();

  upsertUserSecuritySettings(userId, {
    failed_attempts: nextFailedAttempts,
    locked_until: nextLockedUntil,
    updated_at: nowIso()
  });

  return getUserAppPinGuardState(userId);
}

function resetUserAppPinFailures(userId) {
  const settings = getUserSecuritySettings(userId);
  if (!Number(settings.failed_attempts || 0) && !settings.locked_until) return;
  upsertUserSecuritySettings(userId, {
    failed_attempts: 0,
    locked_until: null,
    updated_at: nowIso()
  });
}

function sanitizeInternalRedirectTarget(rawValue, fallback = '/') {
  const raw = String(rawValue || '').trim();
  const safeFallback = String(fallback || '/').trim() || '/';

  if (!raw) return safeFallback;
  if (!raw.startsWith('/')) return safeFallback;
  if (raw.startsWith('//')) return safeFallback;
  if (/^\/auth\/google(?:\/callback)?/i.test(raw)) return safeFallback;
  if (/^\/logout/i.test(raw)) return safeFallback;
  if (/^\/lock(?:$|\?)/i.test(raw)) return safeFallback;
  return raw;
}

function ensureAppLockSession(req) {
  if (!req.session) return null;
  if (!req.session.appLock || typeof req.session.appLock !== 'object') {
    req.session.appLock = {
      unlocked: false,
      lastActiveAt: 0,
      unlockedAt: 0,
      lockedAt: 0,
      reason: '',
      returnTo: ''
    };
  }
  return req.session.appLock;
}

function clearAppLockSession(req) {
  if (!req.session) return;
  delete req.session.appLock;
}

function persistSessionState(req) {
  return new Promise((resolve, reject) => {
    if (!req.session || typeof req.session.save !== 'function') {
      resolve();
      return;
    }
    req.session.save((error) => {
      if (error) {
        reject(error);
        return;
      }
      resolve();
    });
  });
}

function lockAppSession(req, { reason = 'manual', returnTo = '' } = {}) {
  const state = ensureAppLockSession(req);
  if (!state) return null;
  state.unlocked = false;
  state.lastActiveAt = 0;
  state.unlockedAt = 0;
  state.lockedAt = Date.now();
  state.reason = String(reason || 'manual').trim() || 'manual';
  state.returnTo = sanitizeInternalRedirectTarget(returnTo, '');
  return state;
}

function unlockAppSession(req, { clearReturnTo = false } = {}) {
  const state = ensureAppLockSession(req);
  if (!state) return null;
  const now = Date.now();
  state.unlocked = true;
  state.lastActiveAt = now;
  state.unlockedAt = now;
  state.lockedAt = 0;
  state.reason = '';
  if (clearReturnTo) {
    state.returnTo = '';
  }
  return state;
}

function touchAppSession(req) {
  const state = ensureAppLockSession(req);
  if (!state || !state.unlocked) return state;
  state.lastActiveAt = Date.now();
  return state;
}

function getAppSessionState(req) {
  const state = ensureAppLockSession(req);
  return state || { unlocked: false, lastActiveAt: 0, unlockedAt: 0, lockedAt: 0, reason: '', returnTo: '' };
}

function clearPinReauthSession(req) {
  if (!req.session) return;
  delete req.session.appPinReauth;
  delete req.session.appPinReauthFlow;
}

function startPinReauthSession(req, { returnTo = '/lock?mode=recover' } = {}) {
  if (!req.session || !req.user?.id) return;
  req.session.appPinReauthFlow = {
    userId: Number(req.user.id || 0),
    returnTo: sanitizeInternalRedirectTarget(returnTo, '/lock?mode=recover'),
    startedAt: Date.now()
  };
}

function grantPinReauthSession(req, userId, { returnTo = '/lock?mode=recover' } = {}) {
  if (!req.session) return;
  req.session.appPinReauth = {
    userId: Number(userId || 0),
    returnTo: sanitizeInternalRedirectTarget(returnTo, '/lock?mode=recover'),
    grantedAt: Date.now(),
    expiresAt: Date.now() + (APP_PIN_REAUTH_WINDOW_SECONDS * 1000)
  };
  delete req.session.appPinReauthFlow;
}

function hasFreshPinReauthSession(req, userId) {
  const payload = req.session?.appPinReauth;
  if (!payload) return false;
  if (Number(payload.userId || 0) !== Number(userId || 0)) return false;
  return Number(payload.expiresAt || 0) > Date.now();
}

function clearExpiredPinReauthSession(req, userId) {
  if (!req.session?.appPinReauth) return;
  if (!hasFreshPinReauthSession(req, userId)) {
    delete req.session.appPinReauth;
  }
}

function buildAppLockRedirectUrl(req, { reason = 'locked', returnTo = null } = {}) {
  const params = new URLSearchParams();
  const target = sanitizeInternalRedirectTarget(returnTo || req.originalUrl || req.path || '/', '');
  if (reason) params.set('reason', String(reason));
  if (target) params.set('next', target);
  const suffix = params.toString();
  return suffix ? `/lock?${suffix}` : '/lock';
}

function buildAppLockRecoveryUrl(req, { reason = 'locked', returnTo = null } = {}) {
  const params = new URLSearchParams();
  const target = sanitizeInternalRedirectTarget(returnTo || req.originalUrl || req.path || '/', '');
  params.set('mode', 'recover');
  if (reason) params.set('reason', String(reason));
  if (target) params.set('next', target);
  return `/lock?${params.toString()}`;
}

function pinLockMessageForReason(reason) {
  const safeReason = String(reason || '').trim().toLowerCase();
  if (safeReason === 'idle' || safeReason === 'background') {
    return 'Travei o app por inatividade. Digite seu PIN para voltar a ver seus dados.';
  }
  if (safeReason === 'reauth-mismatch') {
    return 'Para redefinir o PIN, confirme com a mesma conta Google que está usando aqui no app.';
  }
  if (safeReason === 'manual') {
    return 'App bloqueado como você pediu. Digite seu PIN e seguimos o baile.';
  }
  return 'Seu app está protegido por PIN. Digite os números para destravar.';
}

function getAppLockRequestReturnTarget(req, fallback = '') {
  const supplied = typeof req.get === 'function' ? req.get('X-App-Return-To') : '';
  const fromPage = sanitizeInternalRedirectTarget(supplied, '');
  if (fromPage) return fromPage;
  // AJAX touches, API calls and submissions are not pages of the application.
  if (isAjaxLikeRequest(req)) return '';
  return sanitizeInternalRedirectTarget(req.originalUrl || req.path || fallback, '');
}

function respondWithAppLock(req, res, { reason = 'locked', returnTo = null } = {}) {
  const state = getAppSessionState(req);
  const wasLocked = !state.unlocked && Number(state.lockedAt || 0) > 0;
  const previousTarget = sanitizeInternalRedirectTarget(state.returnTo, '');
  const requestTarget = getAppLockRequestReturnTarget(req, returnTo || '');
  const isDocumentNavigation = req.method === 'GET' && !isAjaxLikeRequest(req) &&
    /^text\/html/i.test(typeof req.get === 'function' ? req.get('Accept') || '' : '');
  // Uma resposta assincrona atrasada nao pode sobrescrever o destino, mas
  // uma navegacao HTML explicita durante o bloqueio deve abrir a pagina pedida.
  const target = (wasLocked && previousTarget && !isDocumentNavigation)
    ? previousTarget
    : requestTarget || previousTarget || '/';
  if (!wasLocked) lockAppSession(req, { reason, returnTo: target });
  else if (isDocumentNavigation && requestTarget) state.returnTo = target;
  const redirectUrl = buildAppLockRedirectUrl(req, { reason: state.reason || reason, returnTo: target });
  const message = pinLockMessageForReason(reason);

  setNoStoreHeaders(res);

  if (isAjaxLikeRequest(req)) {
    res.set('X-App-Locked', '1');
    res.set('X-App-Lock-Redirect', redirectUrl);
    return res.status(423).json({
      ok: false,
      appLocked: true,
      redirect: redirectUrl,
      message
    });
  }

  return res.redirect(redirectUrl);
}

function handleAppPinGate(req, res, settings) {
  if (!settings || !settings.pin_enabled) {
    clearAppLockSession(req);
    clearExpiredPinReauthSession(req, req.user?.id);
    return null;
  }

  clearExpiredPinReauthSession(req, req.user?.id);

  const state = getAppSessionState(req);
  const idleSeconds = normalizePinIdleSeconds(settings.pin_idle_seconds);
  const idleMs = idleSeconds > 0 ? idleSeconds * 1000 : 0;
  const lastActiveAt = Number(state.lastActiveAt || 0);

  if (state.unlocked && idleMs > 0 && lastActiveAt && (Date.now() - lastActiveAt) >= idleMs) {
    respondWithAppLock(req, res, { reason: 'idle', returnTo: req.originalUrl || req.path || '' });
    return true;
  }

  if (!state.unlocked) {
    respondWithAppLock(req, res, { reason: state.reason || 'locked', returnTo: req.originalUrl || req.path || '' });
    return true;
  }

  touchAppSession(req);
  return null;
}

function normalizePinConfirmationPayload(newPinValue, confirmPinValue) {
  const preparedPin = validatePinInput(newPinValue);
  if (!preparedPin.ok) return preparedPin;

  const preparedConfirm = validatePinInput(confirmPinValue);
  if (!preparedConfirm.ok) {
    return { ok: false, value: '', reason: 'Preciso da confirmação do PIN para garantir que vocês dois estão combinando.' };
  }

  if (preparedPin.value !== preparedConfirm.value) {
    return { ok: false, value: '', reason: 'Os dois PINs não bateram. Digita de novo que eu confiro daqui.' };
  }

  return { ok: true, value: preparedPin.value };
}

function normalizePinMode(value) {
  const safeValue = String(value || '').trim().toLowerCase();
  if (safeValue === 'change') return 'change';
  return 'create';
}

function saveUserAppPinFromRequest(userId, req, { allowReauthOverride = false } = {}) {
  const settings = getUserSecuritySettings(userId);
  const mode = normalizePinMode(req.body.mode || (settings.pin_enabled ? 'change' : 'create'));
  const confirmation = normalizePinConfirmationPayload(req.body.pin, req.body.pin_confirm);
  if (!confirmation.ok) {
    throw new Error(confirmation.reason || 'Não consegui validar esse PIN agora.');
  }

  const idleSeconds = normalizePinIdleSeconds(req.body.pin_idle_seconds);
  const canBypassCurrentPin = allowReauthOverride && hasFreshPinReauthSession(req, userId);

  if (settings.pin_enabled && mode === 'change' && !canBypassCurrentPin) {
    const currentPinCheck = validatePinInput(req.body.current_pin);
    if (!currentPinCheck.ok || !verifyUserAppPin(userId, currentPinCheck.value)) {
      throw new Error('Para trocar o PIN, me confirma o PIN atual primeiro.');
    }
  }

  const saved = enableUserAppPin(userId, confirmation.value, idleSeconds);
  resetUserAppPinFailures(userId);
  unlockAppSession(req);
  if (allowReauthOverride) {
    clearPinReauthSession(req);
  }
  return saved;
}


function updateUserAppPinIdleSecondsFromRequest(userId, req, { allowReauthOverride = false } = {}) {
  const settings = getUserSecuritySettings(userId);
  if (!settings.pin_enabled) {
    throw new Error('Primeiro liga o PIN. Aí eu consigo salvar o tempo de bloqueio.');
  }

  const idleSeconds = normalizePinIdleSeconds(req.body.pin_idle_seconds);
  const canBypassCurrentPin = allowReauthOverride && hasFreshPinReauthSession(req, userId);

  if (!canBypassCurrentPin) {
    const currentPinCheck = validatePinInput(req.body.current_pin);
    if (!currentPinCheck.ok || !verifyUserAppPin(userId, currentPinCheck.value)) {
      throw new Error('Para mudar o tempo de bloqueio, me confirma o PIN atual primeiro.');
    }
  }

  const updated = upsertUserSecuritySettings(userId, {
    pin_idle_seconds: idleSeconds,
    failed_attempts: 0,
    locked_until: null,
    updated_at: nowIso()
  });

  resetUserAppPinFailures(userId);
  touchAppSession(req);
  if (allowReauthOverride) {
    clearPinReauthSession(req);
  }
  return updated;
}

function disableUserAppPinFromRequest(userId, req, { allowReauthOverride = false } = {}) {
  const settings = getUserSecuritySettings(userId);
  if (!settings.pin_enabled) {
    clearAppLockSession(req);
    if (allowReauthOverride) clearPinReauthSession(req);
    return settings;
  }

  const canBypassCurrentPin = allowReauthOverride && hasFreshPinReauthSession(req, userId);
  if (!canBypassCurrentPin) {
    const currentPinCheck = validatePinInput(req.body.current_pin);
    if (!currentPinCheck.ok || !verifyUserAppPin(userId, currentPinCheck.value)) {
      throw new Error('Para desligar o PIN, me confirma o PIN atual antes.');
    }
  }

  const updated = disableUserAppPin(userId);
  clearAppLockSession(req);
  clearPinReauthSession(req);
  return updated;
}

function ensurePasskeySessionState(req) {
  if (!req?.session) return null;
  if (!req.session.appPasskey) {
    req.session.appPasskey = {};
  }
  return req.session.appPasskey;
}

function clearExpiredPasskeySessionFlow(req, key) {
  const state = ensurePasskeySessionState(req);
  if (!state || !state[key]) return null;
  const createdAt = Number(state[key].createdAt || 0) || 0;
  if (createdAt && (Date.now() - createdAt) <= PASSKEY_CHALLENGE_MAX_AGE_MS) {
    return state[key];
  }
  delete state[key];
  return null;
}

function setPasskeySessionFlow(req, key, payload) {
  const state = ensurePasskeySessionState(req);
  if (!state) return null;
  state[key] = {
    ...payload,
    createdAt: Date.now()
  };
  return state[key];
}

function consumePasskeySessionFlow(req, key) {
  const state = ensurePasskeySessionState(req);
  if (!state) return null;
  const entry = clearExpiredPasskeySessionFlow(req, key);
  delete state[key];
  return entry || null;
}

function listUserPasskeys(userId) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) return [];
  return db.prepare(`
    SELECT id, user_id, label, public_key, counter, device_type, backed_up, transports, aaguid,
           created_at, updated_at, last_used_at, last_used_origin
    FROM user_passkeys
    WHERE user_id = ?
    ORDER BY COALESCE(last_used_at, created_at) DESC, created_at DESC
  `).all(safeUserId).map((row) => ({
    id: String(row.id || '').trim(),
    user_id: safeUserId,
    label: normalizePasskeyLabel(row.label || '', 'Este aparelho'),
    public_key: String(row.public_key || '').trim(),
    counter: Number(row.counter || 0) || 0,
    device_type: String(row.device_type || '').trim(),
    backed_up: Number(row.backed_up || 0) !== 0 ? 1 : 0,
    transports: row.transports ? (() => { try { return JSON.parse(row.transports); } catch (_error) { return []; } })() : [],
    aaguid: String(row.aaguid || '').trim(),
    created_at: row.created_at || null,
    updated_at: row.updated_at || null,
    last_used_at: row.last_used_at || null,
    last_used_origin: row.last_used_origin || null
  }));
}

function getUserPasskey(userId, credentialId) {
  const safeId = String(credentialId || '').trim();
  if (!safeId) return null;
  return listUserPasskeys(userId).find((entry) => entry.id === safeId) || null;
}

function saveUserPasskey(userId, payload) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) {
    throw new Error('Não encontrei quem vai receber esse desbloqueio pelo aparelho.');
  }

  const safeId = String(payload?.id || payload?.credential_id || payload?.credentialId || '').trim();
  const safePublicKey = String(payload?.public_key || payload?.publicKey || '').trim();
  if (!safeId || !safePublicKey) {
    throw new Error('Não consegui guardar esse aparelho agora.');
  }

  const safeDeviceType = String(payload?.device_type || payload?.deviceType || '').trim() || null;
  const safeBackedUp = Number(payload?.backed_up ?? payload?.backedUp ?? 0) !== 0 ? 1 : 0;

  const now = nowIso();
  db.prepare(`
    INSERT INTO user_passkeys (
      id, user_id, label, public_key, counter, device_type, backed_up, transports, aaguid,
      created_at, updated_at, last_used_at, last_used_origin
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      user_id = excluded.user_id,
      label = excluded.label,
      public_key = excluded.public_key,
      counter = excluded.counter,
      device_type = excluded.device_type,
      backed_up = excluded.backed_up,
      transports = excluded.transports,
      aaguid = excluded.aaguid,
      updated_at = excluded.updated_at
  `).run(
    safeId,
    safeUserId,
    normalizePasskeyLabel(payload.label || '', 'Este aparelho'),
    safePublicKey,
    Number(payload.counter || 0) || 0,
    safeDeviceType,
    safeBackedUp,
    JSON.stringify(Array.isArray(payload.transports) ? payload.transports.filter(Boolean) : []),
    String(payload.aaguid || '').trim() || null,
    now,
    now,
    null,
    null
  );

  return getUserPasskey(safeUserId, safeId);
}

function deleteUserPasskey(userId, credentialId) {
  const safeUserId = Number(userId || 0);
  const safeId = String(credentialId || '').trim();
  if (!safeUserId || !safeId) return 0;
  return db.prepare(`DELETE FROM user_passkeys WHERE user_id = ? AND id = ?`).run(safeUserId, safeId).changes || 0;
}

function touchUserPasskeyUsage(userId, credentialId, { counter = 0, origin = '' } = {}) {
  const safeUserId = Number(userId || 0);
  const safeId = String(credentialId || '').trim();
  if (!safeUserId || !safeId) return;
  db.prepare(`
    UPDATE user_passkeys
    SET counter = ?, updated_at = ?, last_used_at = ?, last_used_origin = ?
    WHERE user_id = ? AND id = ?
  `).run(
    Number(counter || 0) || 0,
    nowIso(),
    nowIso(),
    String(origin || '').trim() || null,
    safeUserId,
    safeId
  );
}

function summarizePasskeyIdentifier(value) {
  const safeValue = String(value || '').trim();
  if (!safeValue) return null;
  return {
    length: safeValue.length,
    prefix: safeValue.slice(0, 12)
  };
}

function summarizePasskeyContextForLog(context = {}) {
  return {
    available: !!context?.available,
    runtimeAvailable: !!context?.runtimeAvailable,
    origin: String(context?.origin || '').trim() || null,
    rpID: String(context?.rpID || '').trim() || null,
    rpName: String(context?.rpName || '').trim() || null,
    secureContext: !!context?.secureContext,
    disabledReason: String(context?.disabledReason || '').trim() || null
  };
}

function summarizePasskeyFlowForLog(flow = null) {
  if (!flow || typeof flow !== 'object') return null;
  const createdAt = Number(flow.createdAt || 0) || 0;
  return {
    userId: Number(flow.userId || 0) || null,
    origin: String(flow.origin || '').trim() || null,
    rpID: String(flow.rpID || '').trim() || null,
    label: String(flow.label || '').trim() || null,
    challengeLength: String(flow.challenge || '').trim().length || 0,
    ageMs: createdAt ? Math.max(0, Date.now() - createdAt) : null
  };
}

function summarizePasskeyRegistrationPayload(payload = {}) {
  const safePayload = payload && typeof payload === 'object' ? payload : {};
  const safeResponse = safePayload.response && typeof safePayload.response === 'object' ? safePayload.response : {};
  const safeExtensions = safePayload.clientExtensionResults && typeof safePayload.clientExtensionResults === 'object'
    ? Object.keys(safePayload.clientExtensionResults).slice(0, 12)
    : [];

  return {
    credential: summarizePasskeyIdentifier(safePayload.id || safePayload.rawId || ''),
    rawIdLength: String(safePayload.rawId || '').trim().length || 0,
    type: String(safePayload.type || '').trim() || null,
    authenticatorAttachment: String(safePayload.authenticatorAttachment || '').trim() || null,
    clientExtensionKeys: safeExtensions,
    response: {
      clientDataJSONLength: String(safeResponse.clientDataJSON || '').trim().length || 0,
      attestationObjectLength: String(safeResponse.attestationObject || '').trim().length || 0,
      authenticatorDataLength: String(safeResponse.authenticatorData || '').trim().length || 0,
      signatureLength: String(safeResponse.signature || '').trim().length || 0,
      userHandlePresent: Object.prototype.hasOwnProperty.call(safeResponse, 'userHandle'),
      transports: Array.isArray(safeResponse.transports)
        ? safeResponse.transports.map((entry) => String(entry || '').trim()).filter(Boolean).slice(0, 8)
        : []
    }
  };
}

function buildPasskeyRequestLogContext(req, context = null) {
  const safeContext = context || buildPasskeyContext(req);
  return {
    requestId: req?.requestId || null,
    method: req?.method || null,
    path: req?.originalUrl || req?.path || null,
    userId: Number(req?.user?.id || 0) || null,
    ip: req?.ip || null,
    appOrigin: buildAppOriginFromRequest(req) || null,
    headers: {
      host: String(req?.get?.('host') || '').trim() || null,
      origin: String(req?.get?.('origin') || '').trim() || null,
      referer: String(req?.get?.('referer') || '').trim() || null,
      xForwardedHost: String(req?.get?.('x-forwarded-host') || '').split(',')[0].trim() || null,
      xForwardedProto: String(req?.get?.('x-forwarded-proto') || '').split(',')[0].trim().toLowerCase() || null,
      userAgent: String(req?.get?.('user-agent') || '').trim() || null
    },
    passkeyContext: summarizePasskeyContextForLog(safeContext)
  };
}

function summarizePasskeyErrorForLog(error) {
  return {
    name: error?.name || null,
    message: error?.message || null,
    code: error?.code || null,
    status: normalizeErrorStatus(error, 500),
    stack: error?.stack ? String(error.stack).split('\n').slice(0, 8).join('\n') : null
  };
}

function logPasskeyEvent(level, event, payload = {}) {
  const safeLevel = level === 'error' ? 'error' : 'warn';
  const emitter = safeLevel === 'error' ? console.error : console.warn;
  emitter(`[passkey] ${event}`, payload);
}

function formatPasskeyDateTimeLabel(value) {
  if (!value) return '';
  const parsed = dayjs(value);
  if (!parsed.isValid()) return '';
  return parsed.tz('America/Sao_Paulo').format('DD/MM/YYYY [às] HH:mm');
}

function buildPasskeyBadge(passkey) {
  if (Number(passkey?.backed_up || 0) !== 0) {
    return { label: 'Sincronizada', tone: 'emerald' };
  }
  return { label: 'Local', tone: 'slate' };
}

function buildPasskeyManagementViewModel(req, userId, pinSettings = null) {
  const settings = pinSettings || getUserSecuritySettings(userId);
  const context = buildPasskeyContext(req);
  const passkeys = listUserPasskeys(userId);
  const items = passkeys.map((entry) => {
    const badge = buildPasskeyBadge(entry);
    return {
      id: entry.id,
      label: entry.label,
      createdAtLabel: formatPasskeyDateTimeLabel(entry.created_at),
      lastUsedAtLabel: formatPasskeyDateTimeLabel(entry.last_used_at),
      badgeLabel: badge.label,
      badgeTone: badge.tone,
      hasBeenUsed: !!entry.last_used_at
    };
  });

  let helpText = '';
  if (!settings.pin_enabled) {
    helpText = 'Primeiro liga o PIN. Aí sim dá para preparar o desbloqueio pelo aparelho como atalho bonitinho.';
  } else if (!context.available) {
    helpText = context.disabledMessage || 'Esse desbloqueio ainda não ficou disponível neste ambiente.';
  } else if (!items.length) {
    helpText = 'Quando quiser, dá para preparar este aparelho para destravar o app com digital, rosto ou a proteção dele.';
  } else {
    helpText = 'Se o aparelho topar, você pode usar esse atalho junto com o PIN. Um complementa o outro, sem drama.';
  }

  return {
    runtimeAvailable: PASSKEY_RUNTIME_AVAILABLE,
    serverReady: context.available,
    secureContext: context.secureContext,
    disabledReason: context.disabledReason || '',
    disabledMessage: context.disabledMessage || '',
    pinEnabled: Number(settings.pin_enabled || 0) !== 0,
    canRegister: Number(settings.pin_enabled || 0) !== 0 && context.available && items.length < PASSKEY_MAX_CREDENTIALS_PER_USER,
    limitReached: items.length >= PASSKEY_MAX_CREDENTIALS_PER_USER,
    count: items.length,
    maxCount: PASSKEY_MAX_CREDENTIALS_PER_USER,
    items,
    helpText,
    rpLabel: context.rpID || '',
    originLabel: context.origin || ''
  };
}

function buildPasskeyLockViewModel(req, userId, pinSettings = null) {
  const settings = pinSettings || getUserSecuritySettings(userId);
  const context = buildPasskeyContext(req);
  const passkeys = listUserPasskeys(userId);
  const enabled = Number(settings.pin_enabled || 0) !== 0 && context.available && passkeys.length > 0;

  let message = '';
  if (!Number(settings.pin_enabled || 0)) {
    message = 'O desbloqueio pelo aparelho entra em cena junto com o PIN.';
  } else if (!passkeys.length) {
    message = 'Se quiser, depois dá para preparar este aparelho lá em Minha Rede > Segurança do app.';
  } else if (!context.available) {
    message = context.disabledMessage || 'Hoje o desbloqueio pelo aparelho não ficou disponível neste endereço.';
  } else {
    message = 'Se o seu aparelho topar, você pode entrar com digital, rosto ou a proteção dele e deixar o PIN como plano B.';
  }

  return {
    enabled,
    available: context.available,
    runtimeAvailable: PASSKEY_RUNTIME_AVAILABLE,
    secureContext: context.secureContext,
    count: passkeys.length,
    message,
    disabledMessage: context.disabledMessage || ''
  };
}

function normalizeErrorStatus(error, fallback = 500) {
  const candidate = Number(error?.status || error?.statusCode || fallback);
  return Number.isInteger(candidate) && candidate >= 400 && candidate <= 599 ? candidate : fallback;
}

function getSqliteConstraintSignature(error) {
  const raw = String(error?.message || '').trim();
  const match = raw.match(/constraint failed:\s*(.+)$/i);
  return match ? match[1].trim() : null;
}

const SQLITE_UNIQUE_MESSAGE_MAP = {
  'people.user_id, people.name': 'Já existe alguém com esse nome na sua lista. Se forem xará, vale colocar um apelido para não virar bagunça.',
  'cards.user_id, cards.name': 'Esse cartão já está na carteira. Se quiser diferenciar, dá para usar um apelido.',
  'users.email': 'Esse e-mail já está autorizado por aqui. Dá uma conferida antes de salvar de novo.',
  'users.google_id': 'Essa conta do Google já está ligada a outro acesso por aqui.',
  'allocations.transaction_id, allocations.person_id': 'Essa pessoa já entrou nessa divisão. Não precisa chamar duas vezes para a mesma compra.',
  'card_statements.card_id, card_statements.month, card_statements.year': 'Esse resumo do cartão já estava guardado por aqui.',
  'closed_months.user_id, closed_months.month, closed_months.year': 'Esse mês já estava fechado por aqui.',
  'person_app_links.owner_user_id, person_app_links.person_id': 'Esse vínculo com o app já estava amarrado por aqui.',

};

function wantsJsonErrorResponse(req) {
  if (!req) return false;
  if (isAjaxLikeRequest(req)) return true;

  const accept = String(req.get('accept') || '').toLowerCase();
  const contentType = String(req.get('content-type') || '').toLowerCase();

  return contentType.includes('application/json')
    || (accept.includes('application/json') && !accept.includes('text/html'));
}

function getFriendlyErrorDetails(error, { defaultMessage = null } = {}) {
  const rawMessage = String(error?.userMessage || error?.message || '').trim();
  const constraintSignature = getSqliteConstraintSignature(error);
  const details = {
    status: normalizeErrorStatus(error, 500),
    message: '',
    rawMessage,
    code: String(error?.code || '').trim() || null,
    constraintSignature
  };

  if (String(error?.name || '') === 'MulterError') {
    details.status = 400;
    details.message = error?.code === 'LIMIT_FILE_SIZE'
      ? 'Esse arquivo veio grandão demais para subir de uma vez. Dá uma enxugada e tenta de novo.'
      : 'Não consegui ler o arquivo enviado agora. Confere o arquivo e tenta mais uma vez.';
    return details;
  }

  if (details.code === 'SQLITE_BUSY' || details.code === 'SQLITE_LOCKED' || /database is locked/i.test(rawMessage)) {
    details.status = 503;
    details.message = 'Tem outra gravação correndo por aqui agora. Dá só um segundinho e tenta de novo.';
    return details;
  }

  if (constraintSignature && SQLITE_UNIQUE_MESSAGE_MAP[constraintSignature]) {
    details.status = 409;
    details.message = SQLITE_UNIQUE_MESSAGE_MAP[constraintSignature];
    return details;
  }

  if (/UNIQUE constraint failed/i.test(rawMessage)) {
    details.status = 409;
    details.message = 'Isso já existe por aqui. Dá uma conferida no que foi digitado e tenta de novo.';
    return details;
  }

  if (/FOREIGN KEY constraint failed/i.test(rawMessage)) {
    details.status = 409;
    details.message = 'Esse item ainda está ligado a outras partes do app. Se a ideia for só tirar de cena, tenta desativar em vez de excluir.';
    return details;
  }

  if (/NOT NULL constraint failed/i.test(rawMessage)) {
    details.status = 422;
    details.message = 'Faltou preencher um pedacinho obrigatório antes de salvar.';
    return details;
  }

  if (/CHECK constraint failed/i.test(rawMessage)) {
    details.status = 422;
    details.message = 'Tem um detalhe fora do formato esperado. Dá uma revisada e tenta de novo.';
    return details;
  }

  if (/too many SQL variables/i.test(rawMessage)) {
    details.status = 422;
    details.message = 'Essa seleção ficou grande demais para processar de uma vez. Tenta dividir em partes.';
    return details;
  }

  if (/self-signed certificate/i.test(rawMessage) || ['DEPTH_ZERO_SELF_SIGNED_CERT', 'SELF_SIGNED_CERT_IN_CHAIN'].includes(details.code)) {
    details.status = 422;
    details.message = 'O SMTP respondeu com certificado próprio e o app barrou por segurança. O ideal é usar um certificado confiável no mailcow ou informar a CA na seção de e-mail do admin. Se for ambiente interno, dá para liberar self-signed como último recurso.';
    return details;
  }

  if (/unable to verify the first certificate|unable to get local issuer certificate|UNABLE_TO_VERIFY_LEAF_SIGNATURE/i.test(rawMessage)) {
    details.status = 422;
    details.message = 'O app não conseguiu confiar na cadeia TLS do SMTP. Vale conferir a cadeia do certificado, ligar a confiança nas CAs do sistema ou informar a CA PEM na seção de e-mail.';
    return details;
  }

  if (details.status == 401) {
    details.message = rawMessage || 'Sua sessão saiu para respirar. Faz login de novo e seguimos.';
    return details;
  }

  if (details.status == 403) {
    details.message = rawMessage || 'Essa ação não está liberada para o seu perfil agora.';
    return details;
  }

  if (details.status == 404) {
    details.message = rawMessage || 'Não encontrei esse pedaço por aqui.';
    return details;
  }

  if (details.status == 409) {
    details.message = rawMessage || 'Isso entrou em conflito com o que já existe por aqui.';
    return details;
  }

  if (details.status == 423) {
    details.message = rawMessage || 'Esse pedaço está bloqueado no momento.';
    return details;
  }

  if (details.status >= 400 && details.status < 500) {
    details.message = rawMessage || defaultMessage || 'Tem um ajuste pedindo atenção antes de continuar.';
    return details;
  }

  details.message = defaultMessage || 'Algo tropeçou por aqui. Tenta de novo que eu seguro as pontas deste lado.';
  return details;
}

function getFriendlyErrorMessage(error, options = {}) {
  return getFriendlyErrorDetails(error, options).message;
}

function logFriendlyRouteError(req, error, details) {
  const requestId = req?.requestId || 'sem-id';
  const payload = {
    requestId,
    method: req?.method,
    path: req?.originalUrl || req?.path,
    userId: req?.user?.id || null,
    status: details?.status,
    code: details?.code || null,
    constraint: details?.constraintSignature || null,
    message: error?.message || details?.message
  };

  if ((details?.status || 500) >= 500) {
    console.error('[app-error]', payload, error?.stack || error);
  } else {
    console.warn('[app-error]', payload);
  }
}

function renderFriendlyErrorPage(res, { status = 500, message, actionHref = '/', actionLabel = 'Voltar para o app' } = {}) {
  res.status(status);
  return safeRenderView(res, 'error', {
    title: 'AcerttaPay | Opa',
    errorTitle: status >= 500 ? 'Deu uma tropeçada por aqui' : 'Tem um ajuste pedindo atenção',
    errorMessage: message,
    actionHref,
    actionLabel
  });
}

function handleFriendlyErrorResponse(req, res, error, { defaultMessage = null, fallbackRedirect = null } = {}) {
  const details = getFriendlyErrorDetails(error, { defaultMessage });
  logFriendlyRouteError(req, error, details);

  if (res.headersSent) {
    return;
  }

  if (wantsJsonErrorResponse(req)) {
    return res.status(details.status).json({ ok: false, error: details.message, message: details.message });
  }

  if (String(req.method || 'GET').toUpperCase() !== 'GET') {
    setFlash(req, 'error', details.message);
    return res.redirect(redirectBackOr(req, fallbackRedirect || '/'));
  }

  return renderFriendlyErrorPage(res, {
    status: details.status,
    message: details.message,
    actionHref: fallbackRedirect || res.locals.dashboardHref || '/'
  });
}

// --- MIDDLEWARES DE BODY PARSER (DEVE VIR ANTES DAS ROTAS) ---
app.use(express.json({
  limit: '30mb',
  verify: (req, res, buf) => {
    req.rawBodyBuffer = buf ? Buffer.from(buf) : Buffer.alloc(0);
    req.rawBody = buf ? buf.toString('utf8') : '';
  }
}));
app.use(express.urlencoded({ limit: '30mb', extended: true }));

// --- MIDDLEWARE DE LOGGING GLOBAL ---
app.use((req, res, next) => {
  req.requestId = crypto.randomBytes(6).toString('hex');
  res.set('X-Request-Id', req.requestId);
  if (!res.locals.userAvatar) {
    res.locals.userAvatar = getAvatarPayload(null, 'Você');
  }
  next();
});

// --- CONFIGURAÇÃO DE SESSÃO E AUTH ---
app.use(session({
  store: createSessionStore(),
  secret: BOOTSTRAP_SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  cookie: { maxAge: 30 * 24 * 60 * 60 * 1000 } // 30 dias
}));

app.use(passport.initialize());
app.use(passport.session());

function isAjaxLikeRequest(req) {
  const requestedWith = String(req.get('X-Requested-With') || '').toLowerCase();
  const asyncFlag = String(req.get('X-AcerttaPay-Async') || '').toLowerCase();
  return requestedWith === 'xmlhttprequest' || requestedWith === 'fetch' || asyncFlag === '1';
}

function finishExpiredSessionResponse(req, res, redirectUrl) {
  if (isAjaxLikeRequest(req)) {
    res.set('X-Session-Expired', '1');
    res.set('X-Session-Expired-Redirect', redirectUrl);
    return res.status(401).json({
      sessionExpired: true,
      redirect: redirectUrl,
      message: 'Sua sessão expirou por inatividade. Faça login novamente.'
    });
  }

  return res.redirect(redirectUrl);
}

function expireSessionForInactivity(req, res) {
  const redirectUrl = '/login?reason=idle';

  const respond = () => finishExpiredSessionResponse(req, res, redirectUrl);

  const destroySession = () => {
    if (!req.session) return respond();
    req.session.destroy(() => respond());
  };

  if (typeof req.logout === 'function' && req.user) {
    return req.logout(() => destroySession());
  }

  return destroySession();
}

app.use((req, res, next) => {
  const inactivityTimeoutMs = getInactivityTimeoutMs();
  if (!inactivityTimeoutMs || !req.isAuthenticated || !req.isAuthenticated()) {
    return next();
  }

  if (req.path === '/logout') {
    return next();
  }

  const now = Date.now();
  const lastActivityAt = Number(req.session?.lastActivityAt || 0);

  if (lastActivityAt && now - lastActivityAt > inactivityTimeoutMs) {
    return expireSessionForInactivity(req, res);
  }

  if (req.session) {
    req.session.lastActivityAt = now;
  }

  return next();
});

passport.serializeUser((user, done) => done(null, user));
passport.deserializeUser((obj, done) => done(null, obj));

function expireDeletedAccessSession(req, res) {
  const redirectUrl = '/login?reason=access-removed';
  setFlash(req, 'info', 'Esse acesso saiu da área ativa do app. Se precisar voltar, é só pedir um novo convite para o admin.');

  const respond = () => res.redirect(redirectUrl);
  const destroySession = () => {
    if (!req.session) return respond();
    req.session.destroy(() => respond());
  };

  if (typeof req.logout === 'function' && req.user) {
    return req.logout(() => destroySession());
  }

  return destroySession();
}

// ===== MIDDLEWARE DE AUTENTICAÇÃO =====
function buildEnsureAuthenticated({ skipPinLock = false } = {}) {
  return function ensureAuthenticatedMiddleware(req, res, next) {
    if (!req.isAuthenticated()) {
      return res.redirect(isInitialSetupRequired() ? '/setup' : '/login');
    }

    const cachedUser = req.currentUser && Number(req.currentUser.id || 0) === Number(req.user?.id || 0)
      ? req.currentUser
      : null;
    const currentUser = cachedUser || getUserRecord(req.user?.id, { includeDeleted: false });
    if (!currentUser) {
      return expireDeletedAccessSession(req, res);
    }
    req.currentUser = currentUser;

    const pinSettings = req.appPinSettings || getUserSecuritySettings(currentUser.id);

    req.user = {
      ...req.user,
      id: currentUser.id,
      email: currentUser.email,
      name: currentUser.name,
      role: currentUser.role,
      can_import: Number(currentUser.can_import ?? 1),
      status: currentUser.status,
      google_photo_url: currentUser.google_photo_url || '',
      profile_photo_url: currentUser.profile_photo_url || '',
      pin_enabled: Number(pinSettings.pin_enabled || 0) !== 0 ? 1 : 0,
      pin_idle_seconds: pinSettings.pin_idle_seconds
    };

    req.appPinSettings = pinSettings;

    if (Number(pinSettings.pin_enabled || 0) !== 0) {
      setNoStoreHeaders(res);
    }

    if (!skipPinLock) {
      // O gate retorna um indicador explícito: res.redirect() pode concluir a
      // resposta sem retornar um valor truthy no Express. Nunca chamar next()
      // quando o PIN já respondeu com redirect/423.
      if (handleAppPinGate(req, res, pinSettings)) {
        return;
      }
    }

    return next();
  };
}

const ensureAuthenticated = buildEnsureAuthenticated();
const ensureAuthenticatedIgnoringPin = buildEnsureAuthenticated({ skipPinLock: true });

function ensureCanImport(req, res, next) {
  if (!req.isAuthenticated()) {
    return res.redirect(isInitialSetupRequired() ? '/setup' : '/login');
  }

  if (Number(req.user?.can_import ?? 1) !== 0) {
    return next();
  }

  setFlash(req, 'error', 'Seu usuário não tem permissão para importar faturas.');
  return res.redirect(redirectBackOr(req, '/'));
}

// ===== ROTAS DE AUTH E BOOTSTRAP =====
registerAuthRoutes(app, {
  db,
  appSettingsUpsert,
  ensurePurchaseCategoriesForUser,
  markAppSetupCompleted,
  renderSetup,
  safeRenderView,
  passport,
  setFlash,
  isInitialSetupRequired,
  normalizeEmail,
  GOOGLE_SETUP_KEYS,
  getSettingDefinition,
  getSettingValue,
  sanitizeSettingValue,
  buildSeedValue,
  currentConfigTimestamp,
  DEFAULT_FINANCE_CATEGORIES,
  refreshRuntimeSettings,
  getFriendlyErrorMessage,
  isGoogleAuthConfigured,
  clearPinReauthSession,
  sanitizeInternalRedirectTarget,
  grantPinReauthSession
});

registerSecurityRoutes(app, {
  ensureAuthenticated,
  ensureAuthenticatedIgnoringPin,
  setFlash,
  setNoStoreHeaders,
  resolvePeopleSettingsRedirectTarget,
  getPinIdleOptionLabel,
  getUserSecuritySettings,
  saveUserAppPinFromRequest,
  updateUserAppPinIdleSecondsFromRequest,
  disableUserAppPinFromRequest,
  buildPasskeyContext,
  buildPasskeyRequestLogContext,
  logPasskeyEvent,
  PASSKEY_MAX_CREDENTIALS_PER_USER,
  normalizePasskeyLabel,
  generatePasskeyRegistrationOptions,
  buildPasskeyUserHandle,
  getPinPepper,
  normalizeErrorStatus,
  summarizePasskeyErrorForLog,
  getFriendlyErrorMessage,
  verifyPasskeyRegistrationResponse,
  summarizePasskeyFlowForLog,
  summarizePasskeyRegistrationPayload,
  listUserPasskeys,
  saveUserPasskey,
  setPasskeySessionFlow,
  consumePasskeySessionFlow,
  getUserPasskey,
  deleteUserPasskey,
  generatePasskeyAuthenticationOptions,
  verifyPasskeyAuthenticationResponse,
  touchUserPasskeyUsage,
  sanitizeInternalRedirectTarget,
  clearAppLockSession,
  clearPinReauthSession,
  clearExpiredPinReauthSession,
  hasFreshPinReauthSession,
  getAppSessionState,
  ensureAppLockSession,
  getUserRecord,
  buildAppPinGuardViewModel,
  pinLockMessageForReason,
  safeRenderView,
  buildAppPinViewModel,
  buildPasskeyLockViewModel,
  getEffectiveProfilePhoto,
  verifyUserAppPin,
  getUserAppPinGuardState,
  registerUserAppPinFailure,
  buildUserAppPinFailureMessage,
  buildAppLockRecoveryUrl,
  buildAppLockRedirectUrl,
  isAjaxLikeRequest,
  resetUserAppPinFailures,
  unlockAppSession,
  lockAppSession,
  touchAppSession,
  persistSessionState,
  respondWithAppLock,
  syncRequestUserPresence,
  normalizePinIdleSeconds,
  isGoogleAuthConfigured,
  passport,
  startPinReauthSession,
  validatePinInput
});

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));

// NOTA: Middlewares de body-parser já foram configurados no início do arquivo

app.use(express.static(path.join(__dirname, "public")));
app.use("/vendor/html2canvas", express.static(path.join(__dirname, "node_modules", "html2canvas", "dist")));

app.use((req, res, next) => {
  const thresholdMs = Math.max(0, Number(getSettingInt('PERFORMANCE_SLOW_REQUEST_MS', 300) || 0));
  if (thresholdMs <= 0) return next();

  const startedAt = process.hrtime.bigint();
  res.once('finish', () => {
    const elapsedMs = Number(process.hrtime.bigint() - startedAt) / 1e6;
    if (elapsedMs < thresholdMs) return;
    const pathName = String(req.path || '/');
    console.warn(`[slow-request] ${String(req.method || 'GET').toUpperCase()} ${pathName} ${Math.round(elapsedMs)}ms status=${res.statusCode}`);
  });
  return next();
});

app.use((req, res, next) => {
  if (!req.isAuthenticated || !req.isAuthenticated()) {
    return next();
  }

  syncRequestUserPresence(req);
  return next();
});

// ===== CONTEXTO MENSAL DE NAVEGACAO =====
const NAVIGATION_MONTH_PAGE_RE = /^\/(detalhamento|month|summary|analytics|cards-overview|bank-account)\/(\d{4})\/(\d{1,2})(?:\/|$)/;
const NAVIGATION_MONTH_NAMES_PT_BR = [
  '', 'Janeiro', 'Fevereiro', 'Mar\u00e7o', 'Abril', 'Maio', 'Junho',
  'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
];

function navigationMonthPageFromPath(pathname) {
  const match = String(pathname || '').match(NAVIGATION_MONTH_PAGE_RE);
  if (!match) return null;
  const parsed = parseMonthYear(match[3], match[2]);
  if (!parsed) return null;
  return {
    routeKey: String(match[1]),
    year: Number(parsed.year),
    month: Number(parsed.month)
  };
}

function navigationMonthFromPath(pathname) {
  const page = navigationMonthPageFromPath(pathname);
  return page ? { year: page.year, month: page.month } : null;
}

function buildMonthNavigationViewModel(pathname, selectedMonth, query = {}) {
  const page = navigationMonthPageFromPath(pathname);
  if (!page) return null;
  const selected = selectedMonth && Number(selectedMonth.year) && Number(selectedMonth.month)
    ? { year: Number(selectedMonth.year), month: Number(selectedMonth.month) }
    : { year: page.year, month: page.month };
  const previous = shiftMonth(selected.year, selected.month, -1);
  const next = shiftMonth(selected.year, selected.month, 1);
  const current = currentNavigationMonth();
  const bankAtCurrentMonth = page.routeKey === 'bank-account'
    && (selected.year > current.year || (selected.year === current.year && selected.month >= current.month));
  const safeBankTab = page.routeKey === 'bank-account' && ['overview','flow','accounts'].includes(String(query?.tab || ''))
    ? String(query.tab)
    : '';
  const rawBankAccounts = page.routeKey === 'bank-account'
    ? (Array.isArray(query?.accounts) ? query.accounts : (query?.accounts ? [query.accounts] : []))
    : [];
  const safeBankAccounts = [...new Set(rawBankAccounts
    .flatMap((value) => String(value || '').split(','))
    .map((value) => value.trim().toLowerCase())
    .filter((value) => /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)))];
  const queryParts = [];
  if (safeBankTab) queryParts.push(`tab=${encodeURIComponent(safeBankTab)}`);
  for (const accountId of safeBankAccounts) queryParts.push(`accounts=${encodeURIComponent(accountId)}`);
  const querySuffix = page.routeKey === 'month'
    ? buildMonthFilterQuerySuffix(query)
    : (queryParts.length ? `?${queryParts.join('&')}` : '');
  return {
    active: true,
    routeKey: page.routeKey,
    year: selected.year,
    month: selected.month,
    label: `${NAVIGATION_MONTH_NAMES_PT_BR[selected.month] || String(selected.month).padStart(2, '0')} ${selected.year}`,
    compactLabel: `${String(selected.month).padStart(2, '0')}/${selected.year}`,
    previousHref: `/${page.routeKey}/${previous.year}/${previous.month}${querySuffix}`,
    nextHref: bankAtCurrentMonth ? null : `/${page.routeKey}/${next.year}/${next.month}${querySuffix}`,
    nextDisabled: bankAtCurrentMonth,
    purchasesHref: `/month/${selected.year}/${selected.month}${page.routeKey === 'month' ? querySuffix : ''}`
  };
}

function currentNavigationMonth() {
  const current = dayjs().tz('America/Sao_Paulo');
  return { year: current.year(), month: current.month() + 1 };
}

// ===== MIDDLEWARE GLOBAL =====
app.use((req, res, next) => {
  res.locals.user = null;
  res.locals.userId = null;
  res.locals.isAdmin = false;
  res.locals.canImport = false;
  res.locals.nomeTitular = "Meu Detalhamento";
  res.locals.formatDateBR = formatDateBR;
  res.locals.flash = req.session?.flash || null;
  res.locals.importReport = req.session?.importReport || null;
  res.locals.importFormSeed = req.session?.importFormSeed || null;
  res.locals.manualPurchaseDraftClearRequested = req.session?.manualPurchaseDraftClearRequested === '1';
  res.locals.unreadNotificationCount = 0;
  res.locals.readNotificationCount = 0;
  res.locals.recentNotifications = [];
  res.locals.pushNotificationsEnabled = isPushConfigured();
  res.locals.pushPublicKey = getPushPublicKey();
  res.locals.notificationCsrfToken = '';
  res.locals.bankAccountsEnabled = false;
  res.locals.appVersion = APP_VERSION;
  res.locals.cardBrandOptions = CARD_BRAND_OPTIONS;
  res.locals.getCardBrandMeta = getCardBrandMeta;
  res.locals.currentPath = req.path || '/';
  res.locals.appPin = buildAppPinViewModel(getDefaultUserSecuritySettings(null));
  const currentNavMonth = currentNavigationMonth();
  res.locals.navigationMonth = currentNavMonth;
  res.locals.dashboardHref = `/detalhamento/${currentNavMonth.year}/${currentNavMonth.month}`;
  res.locals.monthNavigation = null;

  if (req.session?.flash) {
    delete req.session.flash;
  }
  if (req.session?.importReport) {
    delete req.session.importReport;
  }
  if (req.session?.importFormSeed) {
    delete req.session.importFormSeed;
  }
  if (req.session?.manualPurchaseDraftClearRequested) {
    delete req.session.manualPurchaseDraftClearRequested;
  }

  if (req.isAuthenticated() && req.user?.id) {
    if (req.method === 'GET' && req.path === '/') {
      delete req.session.monthNavigationContext;
    }
    const requestedNavigationMonth = req.method === 'GET' ? navigationMonthFromPath(req.path) : null;
    if (requestedNavigationMonth) {
      req.session.monthNavigationContext = requestedNavigationMonth;
    }
    const sessionNavigationMonth = req.session.monthNavigationContext;
    const navigationMonth = sessionNavigationMonth
      && Number(sessionNavigationMonth.year) >= 2000
      && Number(sessionNavigationMonth.month) >= 1
      && Number(sessionNavigationMonth.month) <= 12
      ? { year: Number(sessionNavigationMonth.year), month: Number(sessionNavigationMonth.month) }
      : currentNavMonth;
    res.locals.navigationMonth = navigationMonth;
    res.locals.dashboardHref = `/detalhamento/${navigationMonth.year}/${navigationMonth.month}`;
    res.locals.monthNavigation = buildMonthNavigationViewModel(req.path, navigationMonth, req.query || {});

    const notificationCounts = getNotificationCountsForUser(req.user.id);
    res.locals.unreadNotificationCount = Number(notificationCounts.unread || 0);
    res.locals.readNotificationCount = Number(notificationCounts.read || 0);
    res.locals.recentNotifications = getRecentNotificationsPreview(req.user.id, 6);
    res.locals.notificationCsrfToken = require('./src/pluggy/routes').createCsrfToken(req);
    const currentUser = req.currentUser || getUserRecord(req.user.id, { includeDeleted: false });
    req.currentUser = currentUser || null;

    if (currentUser) {
      req.user.email = currentUser.email || req.user.email;
      req.user.name = currentUser.name || req.user.name || currentUser.email;
      req.user.role = currentUser.role;
      req.user.can_import = Number(currentUser.can_import ?? 1);
      req.user.google_photo_url = currentUser.google_photo_url || '';
      req.user.profile_photo_url = currentUser.profile_photo_url || '';
      req.user.profile_photo_mode = currentUser.profile_photo_mode || 'default';
      req.user.profile_signature_text = normalizeProfileSignatureText(currentUser.profile_signature_text || '');
      req.user.profile_signature_vibe = normalizeProfileSignatureVibe(currentUser.profile_signature_vibe || '');
    }

    const pinSettings = req.appPinSettings || getUserSecuritySettings(req.user.id);
    req.appPinSettings = pinSettings;
    res.locals.user = req.user;
    res.locals.userAvatar = getAvatarPayload(req.user, req.user.name || req.user.email);
    res.locals.userId = req.user.id;
    res.locals.isAdmin = req.user.role === 'admin';
    res.locals.canImport = Number(req.user.can_import ?? 1) !== 0;
    try { res.locals.bankAccountsEnabled = bankAccountService.hasActiveAccounts(req.user.id); } catch (_) { res.locals.bankAccountsEnabled = false; }
    res.locals.appPin = buildAppPinViewModel(pinSettings, { reauthFresh: hasFreshPinReauthSession(req, req.user.id) });

    try {
      const selfProfile = getSelfPerson(req.user.id)
        || ensureSelfPerson(req.user.id, currentUser?.name || req.user.name || req.user.email, currentUser?.email || req.user.email);
      res.locals.nomeTitular = selfProfile ? `Detalhamento ${selfProfile.name}` : "Meu Detalhamento";
    } catch (e) {
      res.locals.nomeTitular = "Meu Detalhamento";
    }

  }

  next();
});

function nowIso() { return dayjs().toISOString(); }

const USER_PRESENCE_TOUCH_INTERVAL_MS = 60 * 1000;

function touchUserPresence(userId, timestamp = null) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) return null;
  const seenAt = timestamp || nowIso();
  db.prepare(`UPDATE users SET last_seen_at = ? WHERE id = ?`).run(seenAt, safeUserId);
  return seenAt;
}

function syncRequestUserPresence(req, { force = false } = {}) {
  const safeUserId = Number(req.user?.id || req.session?.passport?.user?.id || 0);
  if (!safeUserId) return null;

  const nowMs = Date.now();
  const lastSyncedAtMs = Number(req.session?.lastSeenSyncedAt || 0);
  if (!force && lastSyncedAtMs && (nowMs - lastSyncedAtMs) < USER_PRESENCE_TOUCH_INTERVAL_MS) {
    return null;
  }

  const seenAt = touchUserPresence(safeUserId, new Date(nowMs).toISOString());
  if (req.session) {
    req.session.lastSeenSyncedAt = nowMs;
  }
  return seenAt;
}

function normalizeProfilePhotoUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  if (raw.startsWith('/uploads/profile-photos/')) return raw;
  if (/^https?:\/\//i.test(raw)) return raw;
  return '';
}

function normalizeProfilePhotoMode(value) {
  const raw = String(value || '').trim().toLowerCase();
  if (raw === 'manual' || raw === 'none' || raw === 'default') return raw;
  return 'default';
}

function looksLikeGoogleDefaultAvatar(value) {
  const raw = normalizeProfilePhotoUrl(value);
  if (!raw || !/googleusercontent\.com/i.test(raw)) return false;
  return /(?:\/a\/default-user|\/a\/default-user=|\/a\/default-user-|\/a-\/|[?&]default=1\b|\/AAAAAAAAAAI\/)/i.test(raw);
}

function extractGoogleProfilePhotoUrl(profile) {
  const candidates = [
    profile?.photos?.[0]?.value,
    profile?.photos?.[0]?.url,
    profile?._json?.picture,
    profile?._json?.picture?.data?.url,
    profile?._json?.image?.url
  ];

  try {
    const rawProfile = typeof profile?._raw === 'string' ? JSON.parse(profile._raw) : null;
    candidates.push(rawProfile?.picture, rawProfile?.picture?.data?.url, rawProfile?.image?.url);
  } catch (_error) { }

  for (const candidate of candidates) {
    const normalized = normalizeProfilePhotoUrl(candidate);
    if (normalized) return normalized;
  }
  return '';
}

function getEffectiveProfilePhoto(userLike) {
  if (!userLike || typeof userLike !== 'object') return '';
  const mode = normalizeProfilePhotoMode(userLike.profile_photo_mode);
  const manualPhoto = normalizeProfilePhotoUrl(userLike.profile_photo_url);
  const googlePhoto = normalizeProfilePhotoUrl(userLike.google_photo_url);
  const safeGooglePhoto = looksLikeGoogleDefaultAvatar(googlePhoto) ? '' : googlePhoto;
  if (mode === 'none') return '';
  if (manualPhoto) return manualPhoto;
  if (mode === 'manual') return '';
  return safeGooglePhoto || '';
}

function isManagedProfilePhotoPath(value) {
  const normalized = normalizeProfilePhotoUrl(value);
  return normalized.startsWith('/uploads/profile-photos/');
}

async function removeManagedProfilePhoto(value) {
  const normalized = normalizeProfilePhotoUrl(value);
  if (!normalized || !normalized.startsWith('/uploads/profile-photos/')) return;
  const targetPath = path.join(__dirname, 'public', normalized.replace(/^\//, ''));
  try {
    await fsp.rm(targetPath, { force: true });
  } catch (error) { }
}

function buildAvatarInitials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2);
  if (!parts.length) return 'OP';
  return parts.map((part) => part.charAt(0).toUpperCase()).join('');
}

function getAvatarPayload(userLike, fallbackName) {
  const name = String((userLike && userLike.name) || fallbackName || '').trim();
  return {
    photo_url: getEffectiveProfilePhoto(userLike),
    initials: buildAvatarInitials(name || 'OP')
  };
}

const profilePhotoUploadDir = path.join(__dirname, 'public', 'uploads', 'profile-photos');
try { fs.mkdirSync(profilePhotoUploadDir, { recursive: true }); } catch (error) { }
const PROFILE_PHOTO_TYPES = new Map([
  ['image/jpeg', { extension: '.jpg', accepted: new Set(['.jpg', '.jpeg']) }],
  ['image/png', { extension: '.png', accepted: new Set(['.png']) }],
  ['image/webp', { extension: '.webp', accepted: new Set(['.webp']) }]
]);
const profilePhotoStorage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, profilePhotoUploadDir),
  filename: (req, file, cb) => {
    const userId = Number(req.user?.id || 0) || 'user';
    const type = PROFILE_PHOTO_TYPES.get(String(file.mimetype || '').toLowerCase());
    cb(null, `user-${userId}-${Date.now()}${type.extension}`);
  }
});
const profilePhotoUpload = multer({
  storage: profilePhotoStorage,
  limits: { fileSize: 2 * 1024 * 1024 },
  fileFilter: (_req, file, cb) => {
    const type = PROFILE_PHOTO_TYPES.get(String(file.mimetype || '').toLowerCase());
    const ext = path.extname(String(file.originalname || '')).toLowerCase();
    if (type && (!ext || type.accepted.has(ext))) return cb(null, true);
    cb(new Error('Selecione uma imagem JPG, PNG ou WebP válida.'));
  }
});

function normalizeDayNumber(value) {
  const num = Number(value);
  if (!Number.isInteger(num) || num < 1 || num > 31) return null;
  return num;
}

function normalizeEmail(value) {
  const email = String(value || "").trim().toLowerCase();
  return email || null;
}

function pluralizePt(count, singular, plural) {
  return Number(count) === 1 ? singular : plural;
}

function formatCountLabel(count, singular, plural) {
  const safeCount = Math.max(0, Number(count || 0));
  return `${safeCount} ${pluralizePt(safeCount, singular, plural)}`;
}

function buildNoteSuffix(note, label = 'Recado') {
  const safeNote = String(note || '').trim();
  return safeNote ? ` ${label}: ${safeNote}` : '';
}


function resolveCatalogText(messageKey, variables = {}, { fallbackTitle = '', fallbackBody = '' } = {}) {
  return resolveMessage(messageKey, variables, { fallbackTitle, fallbackBody });
}

function normalizePixToggle(value) {
  return value === true || value === 1 || value === '1' || value === 'true' || value === 'on';
}

function getUserPixProfilesByUserIds(userIds = []) {
  const cleanIds = Array.from(new Set((userIds || []).map(Number).filter(Boolean)));
  if (!cleanIds.length) return new Map();

  const placeholders = cleanIds.map(() => '?').join(', ');
  const rows = db.prepare(`
    SELECT
      user_id,
      id AS person_id,
      name,
      email,
      pix_enabled,
      pix_key_type,
      pix_key_value,
      pix_city,
      pix_state,
      pix_label,
      pix_updated_at
    FROM people
    WHERE COALESCE(profile_kind, CASE WHEN COALESCE(is_owner, 0) = 1 THEN 'self' ELSE 'contact' END) = 'self'
      AND ${personNotDeletedSql('people')}
      AND user_id IN (${placeholders})
    ORDER BY id ASC
  `).all(...cleanIds);

  const map = new Map();
  rows.forEach((row) => {
    const validation = validatePixProfile({
      enabled: row.pix_enabled,
      keyType: row.pix_key_type,
      keyValue: row.pix_key_value,
      city: row.pix_city,
      state: row.pix_state,
      label: row.pix_label,
      name: row.name || row.email || 'ACERTTAPAY'
    });

    map.set(Number(row.user_id || 0), {
      userId: Number(row.user_id || 0),
      personId: Number(row.person_id || 0) || null,
      ownerName: row.name || null,
      ownerEmail: normalizeEmail(row.email),
      pixEnabled: !!validation.enabled,
      pixValid: !!validation.valid,
      pixReason: validation.reason || null,
      pixErrors: Array.isArray(validation.errors) ? validation.errors : [],
      pixKeyType: validation.keyType,
      pixKeyTypeLabel: validation.keyTypeLabel,
      pixKeyValue: validation.keyValue,
      pixMaskedKey: validation.keyMasked,
      pixCity: validation.city,
      pixState: validation.state || guessPixStateByCity(validation.city) || null,
      pixMerchantName: validation.merchantName,
      pixLabel: validation.label,
      pixUpdatedAt: row.pix_updated_at || null
    });
  });

  return map;
}

function getUserPixProfile(userId) {
  return getUserPixProfilesByUserIds([userId]).get(Number(userId || 0)) || null;
}



function coerceMoneyValueToCents(rawValue, fallback = 0) {
  if (rawValue === null || rawValue === undefined || rawValue === '') {
    return Math.max(0, Number(fallback || 0));
  }

  if (typeof rawValue === 'number' && Number.isFinite(rawValue)) {
    return Math.max(0, Math.round(rawValue));
  }

  const raw = String(rawValue || '').trim();
  if (!raw) return Math.max(0, Number(fallback || 0));

  if (/^-?\d+$/.test(raw)) {
    return Math.max(0, Number(raw));
  }

  const cents = centsFromPtBrMoney(raw);
  if (Number.isFinite(cents)) return Math.max(0, cents);

  return Math.max(0, Number(fallback || 0));
}

function firstTwoNames(value) {
  const parts = String(value || "").trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).join(" ") || "Você";
}

const FINANCE_TYPES = ["income", "expense"];
const FINANCE_TYPE_SET = new Set(FINANCE_TYPES);
const FINANCE_AMOUNT_MODES = ["fixed", "variable"];
const FINANCE_AMOUNT_MODE_SET = new Set(FINANCE_AMOUNT_MODES);
const FINANCE_SCHEDULE_KINDS = ["receive", "due", "pay"];
const FINANCE_SCHEDULE_KIND_SET = new Set(FINANCE_SCHEDULE_KINDS);

function normalizeFinanceDayOfMonth(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 1 && parsed <= 31 ? parsed : null;
}

function normalizeFinanceScheduleKind(value, financeType = null) {
  const safeType = normalizeFinanceType(financeType);
  const normalized = String(value || "").trim().toLowerCase();

  if (safeType === 'income') {
    return 'receive';
  }

  if (safeType === 'expense') {
    if (normalized === 'pay' || normalized === 'due') return normalized;
    return 'due';
  }

  return FINANCE_SCHEDULE_KIND_SET.has(normalized) ? normalized : null;
}

function resolveFinanceScheduleKind(finance = {}) {
  const dayOfMonth = normalizeFinanceDayOfMonth(finance?.day_of_month);
  if (!dayOfMonth) return null;
  return normalizeFinanceScheduleKind(finance?.schedule_kind, finance?.type);
}

function computeMonthlyFinanceEffectiveDate(year, month, dayOfMonth) {
  const safeYear = Number(year || 0);
  const safeMonth = Number(month || 0);
  const safeDay = normalizeFinanceDayOfMonth(dayOfMonth);
  if (!safeYear || safeMonth < 1 || safeMonth > 12 || !safeDay) return '';

  const base = dayjs(`${safeYear}-${String(safeMonth).padStart(2, '0')}-01`);
  if (!base.isValid()) return '';
  const resolvedDay = Math.min(safeDay, base.daysInMonth());
  return `${safeYear}-${String(safeMonth).padStart(2, '0')}-${String(resolvedDay).padStart(2, '0')}`;
}

function formatMonthDayLabel(value) {
  const safeValue = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(safeValue)) return '';
  const parsed = dayjs(safeValue);
  return parsed.isValid() ? parsed.format('DD/MM') : '';
}

function formatMonthYearLabel(value) {
  const safeValue = String(value || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(safeValue)) return '';
  const parsed = dayjs(safeValue);
  return parsed.isValid() ? parsed.format('MM/YY') : '';
}

function buildFixedFinanceScheduleChipLabel(finance = {}, { effectiveDate = '' } = {}) {
  const dayOfMonth = normalizeFinanceDayOfMonth(finance?.day_of_month);
  if (!dayOfMonth) return '';

  const paddedDay = String(dayOfMonth).padStart(2, '0');
  const type = normalizeFinanceType(finance?.type);
  const scheduleKind = resolveFinanceScheduleKind(finance);

  if (type === 'income') return `Entra dia ${paddedDay}`;
  if (scheduleKind === 'pay') return `Pago dia ${paddedDay}`;
  return `Vence dia ${paddedDay}`;
}

function buildVariableFinanceScheduleSummary(finance = {}, { todayDateKey = '', contextYear = null, contextMonth = null } = {}) {
  const type = normalizeFinanceType(finance?.type);
  const items = Array.isArray(finance?.items) ? finance.items : [];
  if (!items.length) return { label: '', tone: 'default' };

  const datedItems = items
    .map((item) => ({
      ...item,
      date_key: normalizeFinanceItemDate(item?.item_date),
      amount_cents: Math.max(0, Number(item?.amount_cents || 0) || 0),
      is_paid: normalizeFinancePaidFlag(item?.is_paid)
    }))
    .filter((item) => item.date_key && item.amount_cents > 0)
    .sort((a, b) => String(a.date_key).localeCompare(String(b.date_key)));

  if (!datedItems.length) return { label: '', tone: 'default' };

  const relevantItems = type === 'expense'
    ? datedItems.filter((item) => item.is_paid !== 1)
    : datedItems;

  if (!relevantItems.length) {
    return type === 'expense'
      ? { label: 'Tudo pago na listinha', tone: 'success' }
      : { label: `Último em ${formatMonthDayLabel(datedItems[datedItems.length - 1].date_key)}`, tone: 'default' };
  }

  const todayItems = todayDateKey ? relevantItems.filter((item) => item.date_key === todayDateKey) : [];
  if (todayItems.length) {
    return {
      label: todayItems.length === 1 ? 'Tem 1 hoje' : `Tem ${todayItems.length} hoje`,
      tone: type === 'expense' ? 'warning' : 'info'
    };
  }

  const referenceDate = (() => {
    if (/^\d{4}-\d{2}-\d{2}$/.test(String(todayDateKey || ''))) return todayDateKey;
    if (contextYear && contextMonth) return `${contextYear}-${String(contextMonth).padStart(2, '0')}-01`;
    return '';
  })();

  let nextItem = null;
  if (referenceDate) {
    nextItem = relevantItems.find((item) => item.date_key >= referenceDate) || null;
  }
  if (!nextItem) nextItem = relevantItems[0] || null;

  if (nextItem) {
    return {
      label: `Próximo em ${formatMonthDayLabel(nextItem.date_key)}`,
      tone: 'default'
    };
  }

  return { label: '', tone: 'default' };
}

function decorateMonthlyFinancesForView(finances = [], { year = null, month = null, todayDateKey = '' } = {}) {
  const safeYear = Number(year || 0);
  const safeMonth = Number(month || 0);
  return (Array.isArray(finances) ? finances : []).map((finance) => {
    const amountMode = normalizeFinanceAmountMode(finance?.amount_mode);
    const decorated = { ...finance };

    if (amountMode === 'fixed') {
      const dayOfMonth = normalizeFinanceDayOfMonth(finance?.day_of_month);
      const effectiveDate = dayOfMonth ? computeMonthlyFinanceEffectiveDate(safeYear, safeMonth, dayOfMonth) : '';
      decorated.schedule_meta = {
        kind: 'fixed',
        hasSchedule: !!dayOfMonth,
        chipLabel: buildFixedFinanceScheduleChipLabel(finance, { effectiveDate }),
        effectiveDate,
        effectiveDateLabel: formatMonthDayLabel(effectiveDate),
        isToday: !!effectiveDate && effectiveDate === todayDateKey,
        buttonLabel: dayOfMonth ? buildFixedFinanceScheduleChipLabel(finance, { effectiveDate }) : 'Adicionar dia',
        helperLabel: ''
      };
      return decorated;
    }

    decorated.schedule_meta = {
      kind: 'variable',
      ...(buildVariableFinanceScheduleSummary(finance, { todayDateKey, contextYear: safeYear, contextMonth: safeMonth }))
    };
    return decorated;
  });
}

function resolveMonthlyFinanceAlertHref(type, year, month) {
  const safeType = normalizeFinanceType(type) || 'expense';
  return `/detalhamento/${Number(year || 0)}/${Number(month || 0)}${safeType === 'income' ? '#grana-entra' : '#grana-sai'}`;
}

function buildMonthlyFinanceOccurrencePreview(items = []) {
  const names = Array.from(new Set((Array.isArray(items) ? items : [])
    .map((item) => String(item?.description || '').trim())
    .filter(Boolean)));
  if (!names.length) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} e ${names[1]}`;
  return `${names[0]}, ${names[1]} e mais ${names.length - 2}`;
}

function buildMonthlyFinanceDateNotificationPayload(type, items = [], { year = null, month = null, dateKey = null } = {}) {
  const safeType = normalizeFinanceType(type) || 'expense';
  const list = Array.isArray(items) ? items.filter(Boolean) : [];
  const totalCents = list.reduce((sum, item) => sum + Math.max(0, Number(item?.amount_cents || 0) || 0), 0);
  const href = resolveMonthlyFinanceAlertHref(safeType, year, month);

  if (list.length === 1) {
    const item = list[0];
    const label = String(item?.description || '').trim() || (safeType === 'income' ? 'essa entrada' : 'essa saída');
    const safeKind = String(item?.schedule_kind || 'due').trim();
    const messageKey = safeType === 'income'
      ? 'notification.monthly_finance.income.single'
      : safeKind === 'pay'
        ? 'notification.monthly_finance.expense.single.pay'
        : 'notification.monthly_finance.expense.single.due';
    const fallbackTitle = safeType === 'income'
      ? `Hoje entra ${label}`
      : safeKind === 'pay'
        ? `Hoje sai ${label}`
        : `Hoje vence ${label}`;
    const fallbackBody = safeType === 'income'
      ? `${label} está no radar de hoje com ${formatBRLFromCents(item.amount_cents)}.`
      : safeKind === 'pay'
        ? `${label} está marcado para hoje com ${formatBRLFromCents(item.amount_cents)}.`
        : `${label} bate hoje com ${formatBRLFromCents(item.amount_cents)} no radar.`;
    const resolved = resolveCatalogText(messageKey, {
      descricao: label,
      valor: formatBRLFromCents(item.amount_cents)
    }, {
      fallbackTitle,
      fallbackBody
    });

    return {
      title: resolved.title,
      body: resolved.body,
      href,
      payloadMeta: { type: safeType, dateKey, totalCents, count: 1, scheduleKind: safeKind }
    };
  }

  const preview = buildMonthlyFinanceOccurrencePreview(list);
  const messageKey = safeType === 'income'
    ? 'notification.monthly_finance.income.multi'
    : 'notification.monthly_finance.expense.multi';
  const fallbackTitle = safeType === 'income' ? 'Hoje tem entradas do mês' : 'Hoje tem saídas do mês';
  const fallbackBody = `${formatCountLabel(list.length, safeType === 'income' ? 'entrada' : 'saída', safeType === 'income' ? 'entradas' : 'saídas')} somam ${formatBRLFromCents(totalCents)}${preview ? ` por conta de ${preview}` : ''}.`;
  const resolved = resolveCatalogText(messageKey, {
    n_entradas: safeType === 'income' ? formatCountLabel(list.length, 'entrada', 'entradas') : '',
    n_saidas: safeType === 'expense' ? formatCountLabel(list.length, 'saida', 'saidas') : '',
    valor_total: formatBRLFromCents(totalCents),
    previsao_descricoes: preview
  }, {
    fallbackTitle,
    fallbackBody
  });

  return {
    title: resolved.title,
    body: resolved.body,
    href,
    payloadMeta: { type: safeType, dateKey, totalCents, count: list.length }
  };
}

function buildMonthlyFinanceDashboardAlert(type, items = [], { year = null, month = null, dateKey = null } = {}) {
  const payload = buildMonthlyFinanceDateNotificationPayload(type, items, { year, month, dateKey });
  const resolved = resolveCatalogText('dashboard.monthly_finance.today', {
    titulo_reaproveitado: payload.title,
    body_reaproveitado: payload.body
  }, {
    fallbackTitle: payload.title,
    fallbackBody: payload.body
  });
  return {
    type: normalizeFinanceType(type) === 'expense' ? 'warning' : 'info',
    icon: normalizeFinanceType(type) === 'expense' ? '🧾' : '✨',
    title: resolved.title,
    description: resolved.body,
    href: payload.href
  };
}


function normalizeFinanceType(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return FINANCE_TYPE_SET.has(normalized) ? normalized : null;
}

function normalizeFinanceAmountMode(value) {
  const normalized = String(value || "").trim().toLowerCase();
  return FINANCE_AMOUNT_MODE_SET.has(normalized) ? normalized : "fixed";
}

function sanitizeFinanceDescription(value) {
  const normalized = String(value || "").replace(/\s+/g, " ").trim();
  if (!normalized) {
    throw new Error("Dá um nome para esse item antes de salvar.");
  }
  return normalized.slice(0, 120);
}

function normalizeFinanceItemDate(value) {
  const normalized = String(value || "").trim();
  return /^\d{4}-\d{2}-\d{2}$/.test(normalized) ? "" + normalized : "";
}

function normalizeFinancePaidFlag(value) {
  if (value === true || value === 1) return 1;
  const normalized = String(value ?? '').trim().toLowerCase();
  return ['1', 'true', 'sim', 'yes', 'on'].includes(normalized) ? 1 : 0;
}

function normalizePositiveInteger(value) {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : 0;
}

function sanitizeVariableFinanceItems(items) {
  if (!Array.isArray(items)) return [];

  const normalizedItems = [];
  for (const rawItem of items.slice(0, 120)) {
    const itemId = normalizePositiveInteger(rawItem?.id ?? rawItem?.item_id);
    const itemDate = normalizeFinanceItemDate(rawItem?.item_date ?? rawItem?.date);
    const itemSource = String(rawItem?.item_source ?? rawItem?.source ?? "")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 120);
    const rawAmount = Number(rawItem?.amount_cents ?? rawItem?.amountCents ?? rawItem?.amount ?? 0);
    const amountCents = Number.isFinite(rawAmount) ? Math.max(0, Math.round(rawAmount)) : 0;
    const isPaid = normalizeFinancePaidFlag(rawItem?.is_paid ?? rawItem?.isPaid);

    if (!itemDate && !itemSource && amountCents === 0) continue;

    if (!itemDate || !itemSource || amountCents <= 0) {
      throw new Error("Em vários lançamentos, preencha data, origem e valor certinhos.");
    }

    normalizedItems.push({
      id: itemId || null,
      item_date: itemDate,
      item_source: itemSource,
      amount_cents: amountCents,
      is_paid: isPaid
    });
  }

  return normalizedItems;
}

function sumFinanceItemCents(items) {
  return (Array.isArray(items) ? items : []).reduce((sum, item) => sum + Number(item?.amount_cents || 0), 0);
}

function normalizeMonthlyFinanceCarryKey(value) {
  const normalized = String(value || '').trim();
  return normalized ? normalized.slice(0, 64) : '';
}

function createMonthlyFinanceCarryKey() {
  if (typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return crypto.randomBytes(16).toString('hex');
}

function getPreviousMonthYear(month, year) {
  let prevMonth = Number(month) - 1;
  let prevYear = Number(year);
  if (prevMonth < 1) {
    prevMonth = 12;
    prevYear -= 1;
  }
  return { month: prevMonth, year: prevYear };
}

function getNextMonthYear(month, year) {
  let nextMonth = Number(month) + 1;
  let nextYear = Number(year);
  if (nextMonth > 12) {
    nextMonth = 1;
    nextYear += 1;
  }
  return { month: nextMonth, year: nextYear };
}

function normalizeMonthlyFinanceScheduleRow(row) {
  const normalizedDay = normalizeFinanceDayOfMonth(row?.day_of_month);
  return {
    ...row,
    amount_mode: normalizeFinanceAmountMode(row?.amount_mode),
    carry_key: normalizeMonthlyFinanceCarryKey(row?.carry_key),
    day_of_month: normalizedDay,
    schedule_kind: normalizedDay ? normalizeFinanceScheduleKind(row?.schedule_kind, row?.type) : null
  };
}

function getFutureFixedFinanceRowsByCarryKey(userId, carryKey, month, year) {
  const resolvedCarryKey = normalizeMonthlyFinanceCarryKey(carryKey);
  if (!resolvedCarryKey) return [];

  return db.prepare(`
    SELECT id, month, year, type, amount_mode, carry_key, day_of_month, schedule_kind
    FROM monthly_finances
    WHERE user_id = ? AND carry_key = ?
      AND (year > ? OR (year = ? AND month > ?))
    ORDER BY year ASC, month ASC, id ASC
  `).all(userId, resolvedCarryKey, Number(year), Number(year), Number(month))
    .map((row) => normalizeMonthlyFinanceScheduleRow(row))
    .filter((row) => row.amount_mode === 'fixed');
}

function getContiguousFutureLegacyFixedFinanceRows(userId, sourceFinance) {
  const sourceType = normalizeFinanceType(sourceFinance?.type);
  const sourceAmountMode = normalizeFinanceAmountMode(sourceFinance?.amount_mode);
  const sourceDescription = String(sourceFinance?.description ?? '').trim();
  const sourceMonth = Number(sourceFinance?.month || 0);
  const sourceYear = Number(sourceFinance?.year || 0);
  const sourceCategoryId = sourceFinance?.category_id == null ? null : Number(sourceFinance.category_id);

  if (sourceAmountMode !== 'fixed' || !sourceType || !sourceMonth || !sourceYear || !sourceDescription) {
    return [];
  }

  const selectLegacyRows = db.prepare(`
    SELECT id, month, year, type, amount_mode, carry_key, day_of_month, schedule_kind
    FROM monthly_finances
    WHERE user_id = ? AND month = ? AND year = ? AND type = ? AND amount_mode = 'fixed'
      AND ((? IS NULL AND category_id IS NULL) OR category_id = ?)
      AND TRIM(COALESCE(description, '')) = ?
      AND (carry_key IS NULL OR TRIM(carry_key) = '')
    ORDER BY id ASC
  `);

  const rows = [];
  let cursor = getNextMonthYear(sourceMonth, sourceYear);

  for (let depth = 0; depth < 120; depth += 1) {
    const candidates = selectLegacyRows.all(
      userId,
      cursor.month,
      cursor.year,
      sourceType,
      sourceCategoryId,
      sourceCategoryId,
      sourceDescription
    );

    if (candidates.length !== 1) {
      break;
    }

    rows.push(normalizeMonthlyFinanceScheduleRow(candidates[0]));
    cursor = getNextMonthYear(cursor.month, cursor.year);
  }

  return rows;
}

function syncFutureLegacyFixedFinanceScheduleFromRow(userId, sourceFinance, {
  nextDayOfMonth = null,
  nextScheduleKind = null,
  nextCarryKey = ''
} = {}) {
  if (normalizeFinanceAmountMode(sourceFinance?.amount_mode) !== 'fixed') {
    return 0;
  }

  const resolvedNextDay = normalizeFinanceDayOfMonth(nextDayOfMonth);
  if (!resolvedNextDay) {
    return 0;
  }

  const resolvedNextKind = normalizeFinanceScheduleKind(nextScheduleKind, sourceFinance?.type);
  const previousDay = normalizeFinanceDayOfMonth(sourceFinance?.day_of_month);
  const previousKind = previousDay ? normalizeFinanceScheduleKind(sourceFinance?.schedule_kind, sourceFinance?.type) : null;
  const sourceCarryKey = normalizeMonthlyFinanceCarryKey(sourceFinance?.carry_key);
  const resolvedNextCarryKey = normalizeMonthlyFinanceCarryKey(nextCarryKey || sourceCarryKey);

  const rowsById = new Map();
  for (const row of getFutureFixedFinanceRowsByCarryKey(userId, sourceCarryKey, sourceFinance?.month, sourceFinance?.year)) {
    rowsById.set(Number(row.id || 0), row);
  }
  for (const row of getContiguousFutureLegacyFixedFinanceRows(userId, sourceFinance)) {
    rowsById.set(Number(row.id || 0), row);
  }

  const targetRows = Array.from(rowsById.values()).sort((a, b) => {
    const yearDiff = Number(a.year || 0) - Number(b.year || 0);
    if (yearDiff !== 0) return yearDiff;
    const monthDiff = Number(a.month || 0) - Number(b.month || 0);
    if (monthDiff !== 0) return monthDiff;
    return Number(a.id || 0) - Number(b.id || 0);
  });

  if (!targetRows.length) {
    return 0;
  }

  const updateRow = db.prepare(`
    UPDATE monthly_finances
    SET day_of_month = ?, schedule_kind = ?, carry_key = COALESCE(NULLIF(TRIM(carry_key), ''), ?)
    WHERE id = ? AND user_id = ?
  `);

  let updatedCount = 0;

  db.transaction(() => {
    for (const row of targetRows) {
      if (row.amount_mode !== 'fixed') {
        continue;
      }

      const rowDay = normalizeFinanceDayOfMonth(row.day_of_month);
      const rowKind = rowDay ? normalizeFinanceScheduleKind(row.schedule_kind, row.type) : null;
      const matchesPreviousSchedule = previousDay
        && rowDay === previousDay
        && (rowKind || null) === (previousKind || null);
      const matchesNextScheduleWithoutCarryKey = !normalizeMonthlyFinanceCarryKey(row.carry_key)
        && rowDay === resolvedNextDay
        && (rowKind || null) === (resolvedNextKind || null);
      const shouldUpdate = !rowDay || matchesPreviousSchedule || matchesNextScheduleWithoutCarryKey;

      if (!shouldUpdate) {
        continue;
      }

      const result = updateRow.run(
        resolvedNextDay,
        resolvedNextKind,
        resolvedNextCarryKey || null,
        row.id,
        userId
      );

      if (Number(result.changes || 0) > 0) {
        updatedCount += 1;
      }
    }
  })();

  return updatedCount;
}

function syncMonthlyFinanceCarryForward(userId, month, year) {
  const { month: prevMonth, year: prevYear } = getPreviousMonthYear(month, year);

  const previousRows = db.prepare(`
    SELECT id, type, category_id, description, amount_mode, carry_key, day_of_month, schedule_kind
    FROM monthly_finances
    WHERE user_id = ? AND month = ? AND year = ?
      AND carry_key IS NOT NULL AND TRIM(carry_key) <> ''
    ORDER BY id ASC
  `).all(userId, prevMonth, prevYear).map((row) => ({
    ...row,
    amount_mode: normalizeFinanceAmountMode(row.amount_mode),
    carry_key: normalizeMonthlyFinanceCarryKey(row.carry_key),
    day_of_month: normalizeFinanceDayOfMonth(row.day_of_month),
    schedule_kind: normalizeFinanceDayOfMonth(row.day_of_month) ? normalizeFinanceScheduleKind(row.schedule_kind, row.type) : null
  })).filter((row) => row.carry_key);

  if (!previousRows.length) {
    return 0;
  }

  const currentRows = db.prepare(`
    SELECT id, type, amount_mode, carry_key, day_of_month, schedule_kind
    FROM monthly_finances
    WHERE user_id = ? AND month = ? AND year = ?
      AND carry_key IS NOT NULL AND TRIM(carry_key) <> ''
  `).all(userId, month, year).map((row) => ({
    ...row,
    amount_mode: normalizeFinanceAmountMode(row.amount_mode),
    carry_key: normalizeMonthlyFinanceCarryKey(row.carry_key),
    day_of_month: normalizeFinanceDayOfMonth(row.day_of_month),
    schedule_kind: normalizeFinanceDayOfMonth(row.day_of_month) ? normalizeFinanceScheduleKind(row.schedule_kind, row.type) : null
  })).filter((row) => row.carry_key);

  const currentRowsByCarryKey = new Map(currentRows.map((row) => [row.carry_key, row]));
  const currentCarryKeys = new Set(currentRowsByCarryKey.keys());

  const blockedCarryKeys = new Set(
    db.prepare(`
      SELECT carry_key
      FROM monthly_finance_carry_exceptions
      WHERE user_id = ? AND (year < ? OR (year = ? AND month <= ?))
    `).all(userId, year, year, month)
      .map((row) => normalizeMonthlyFinanceCarryKey(row.carry_key))
      .filter(Boolean)
  );

  const insertClone = db.prepare(`
    INSERT OR IGNORE INTO monthly_finances (user_id, month, year, type, category_id, description, formula, amount_cents, amount_mode, carry_key, day_of_month, schedule_kind, created_at)
    VALUES (?, ?, ?, ?, ?, ?, '', 0, ?, ?, ?, ?, ?)
  `);
  const updateExistingSchedule = db.prepare(`
    UPDATE monthly_finances
    SET day_of_month = ?, schedule_kind = ?
    WHERE id = ? AND user_id = ?
  `);

  const currentNowIso = nowIso();
  let insertedCount = 0;
  let updatedCount = 0;

  db.transaction(() => {
    for (const row of previousRows) {
      if (blockedCarryKeys.has(row.carry_key)) {
        continue;
      }

      const currentRow = currentRowsByCarryKey.get(row.carry_key) || null;
      if (currentRow) {
        const previousDay = normalizeFinanceDayOfMonth(row.day_of_month);
        const currentDay = normalizeFinanceDayOfMonth(currentRow.day_of_month);
        const previousKind = previousDay ? normalizeFinanceScheduleKind(row.schedule_kind, row.type) : null;
        const currentKind = currentDay ? normalizeFinanceScheduleKind(currentRow.schedule_kind, currentRow.type) : null;

        const shouldBackfillSchedule = currentRow.amount_mode === 'fixed'
          && previousDay
          && ((!currentDay) || (currentDay === previousDay && previousKind && currentKind !== previousKind));

        if (shouldBackfillSchedule) {
          const result = updateExistingSchedule.run(previousDay, previousKind, currentRow.id, userId);
          if (Number(result.changes || 0) > 0) {
            currentRowsByCarryKey.set(row.carry_key, {
              ...currentRow,
              day_of_month: previousDay,
              schedule_kind: previousKind
            });
            updatedCount += 1;
          }
        }
        continue;
      }

      const result = insertClone.run(
        userId,
        month,
        year,
        row.type,
        row.category_id ?? null,
        row.description ?? '',
        row.amount_mode,
        row.carry_key,
        row.day_of_month,
        row.schedule_kind,
        currentNowIso
      );

      if (Number(result.changes || 0) > 0) {
        currentCarryKeys.add(row.carry_key);
        currentRowsByCarryKey.set(row.carry_key, {
          id: Number(result.lastInsertRowid || 0),
          type: row.type,
          amount_mode: row.amount_mode,
          carry_key: row.carry_key,
          day_of_month: row.day_of_month,
          schedule_kind: row.schedule_kind
        });
        insertedCount += 1;
      }
    }
  })();

  return insertedCount + updatedCount;
}

function ensureMonthlyFinanceScaffold(userId, month, year) {
  const alreadyInitialized = !!db.prepare(`
    SELECT 1
    FROM scratchpad
    WHERE user_id = ? AND month = ? AND year = ?
    LIMIT 1
  `).get(userId, month, year);

  if (alreadyInitialized) return;

  let prevMonth = month - 1;
  let prevYear = year;
  if (prevMonth < 1) {
    prevMonth = 12;
    prevYear -= 1;
  }

  const currentCounts = new Map(
    db.prepare(`
      SELECT type, COUNT(*) AS total
      FROM monthly_finances
      WHERE user_id = ? AND month = ? AND year = ?
      GROUP BY type
    `).all(userId, month, year).map((row) => [row.type, Number(row.total || 0)])
  );

  const discontinuedCarryKeys = new Set(db.prepare(`
    SELECT carry_key FROM monthly_finance_carry_exceptions
    WHERE user_id = ? AND (year < ? OR (year = ? AND month <= ?))
  `).all(userId, year, year, month).map((row) => normalizeMonthlyFinanceCarryKey(row.carry_key)));

  const selectPrevious = db.prepare(`
    SELECT type, category_id, description, amount_mode, carry_key, day_of_month, schedule_kind
    FROM monthly_finances
    WHERE user_id = ? AND month = ? AND year = ? AND type = ?
      AND carry_key IS NOT NULL AND TRIM(carry_key) <> ''
    ORDER BY id ASC
  `);

  const insertClone = db.prepare(`
    INSERT INTO monthly_finances (user_id, month, year, type, category_id, description, formula, amount_cents, amount_mode, carry_key, day_of_month, schedule_kind, created_at)
    VALUES (?, ?, ?, ?, ?, ?, '', 0, ?, ?, ?, ?, ?)
  `);

  const nowIso = new Date().toISOString();

  db.transaction(() => {
    for (const type of FINANCE_TYPES) {
      if ((currentCounts.get(type) || 0) > 0) continue;

      // Legacy month initialization must never clone keyless rows: without a
      // carry_key there is no persisted identity to honor an earlier deletion.
      const previousRows = selectPrevious.all(userId, prevMonth, prevYear, type);
      for (const row of previousRows) {
        if (!normalizeMonthlyFinanceCarryKey(row.carry_key)) continue;
        if (discontinuedCarryKeys.has(normalizeMonthlyFinanceCarryKey(row.carry_key))) continue;
        insertClone.run(
          userId,
          month,
          year,
          type,
          row.category_id ?? null,
          row.description ?? "",
          normalizeFinanceAmountMode(row.amount_mode),
          normalizeMonthlyFinanceCarryKey(row.carry_key) || null,
          normalizeFinanceDayOfMonth(row.day_of_month),
          row.day_of_month ? normalizeFinanceScheduleKind(row.schedule_kind, type) : null,
          nowIso
        );
      }
    }
  })();
}

function getFinanceItemsByFinanceId(userId, financeId) {
  return db.prepare(`
    SELECT id, finance_id, item_date, item_source, amount_cents, is_paid, paid_at
    FROM monthly_finance_items
    WHERE finance_id = ? AND user_id = ?
    ORDER BY CASE WHEN item_date IS NULL OR item_date = '' THEN 1 ELSE 0 END, item_date ASC, id ASC
  `).all(financeId, userId);
}

function getFinanceItemsMap(userId, financeIds) {
  if (!Array.isArray(financeIds) || financeIds.length === 0) {
    return new Map();
  }

  const placeholders = financeIds.map(() => '?').join(', ');
  const rows = db.prepare(`
    SELECT id, finance_id, item_date, item_source, amount_cents, is_paid, paid_at
    FROM monthly_finance_items
    WHERE user_id = ? AND finance_id IN (${placeholders})
    ORDER BY CASE WHEN item_date IS NULL OR item_date = '' THEN 1 ELSE 0 END, item_date ASC, id ASC
  `).all(userId, ...financeIds);

  const byFinance = new Map();
  for (const row of rows) {
    if (!byFinance.has(row.finance_id)) {
      byFinance.set(row.finance_id, []);
    }
    byFinance.get(row.finance_id).push(row);
  }

  return byFinance;
}

function syncVariableFinanceAggregate(userId, financeId) {
  const totalCents = Number(db.prepare(`
    SELECT COALESCE(SUM(amount_cents), 0) AS total
    FROM monthly_finance_items
    WHERE finance_id = ? AND user_id = ?
  `).get(financeId, userId)?.total || 0);

  db.prepare(`
    UPDATE monthly_finances
    SET formula = '', amount_cents = ?
    WHERE id = ? AND user_id = ?
  `).run(totalCents, financeId, userId);

  return totalCents;
}

function hydrateMonthlyFinances(userId, finances) {
  const normalizedFinances = Array.isArray(finances)
    ? finances.map((finance) => ({
      ...finance,
      amount_mode: normalizeFinanceAmountMode(finance.amount_mode),
      day_of_month: normalizeFinanceDayOfMonth(finance?.day_of_month),
      schedule_kind: normalizeFinanceDayOfMonth(finance?.day_of_month) ? normalizeFinanceScheduleKind(finance?.schedule_kind, finance?.type) : null,
      is_paid: normalizeFinancePaidFlag(finance?.is_paid),
      paid_at: finance?.paid_at || null
    }))
    : [];

  const itemsByFinance = getFinanceItemsMap(userId, normalizedFinances.map((finance) => finance.id));
  const dirtyVariableRows = [];

  for (const finance of normalizedFinances) {
    const items = (itemsByFinance.get(finance.id) || []).map((item) => ({
      ...item,
      is_paid: normalizeFinancePaidFlag(item?.is_paid),
      paid_at: item?.paid_at || null
    }));
    finance.items = items;
    finance.item_count = items.length;

    if (finance.amount_mode === 'variable') {
      const totalCents = sumFinanceItemCents(items);
      if (Number(finance.amount_cents || 0) !== totalCents || String(finance.formula || '').trim()) {
        dirtyVariableRows.push({ id: finance.id, totalCents });
      }
      finance.amount_cents = totalCents;
      finance.formula = '';
    }
  }

  if (dirtyVariableRows.length) {
    const updateTotal = db.prepare(`
      UPDATE monthly_finances
      SET formula = '', amount_cents = ?
      WHERE id = ? AND user_id = ?
    `);

    db.transaction((rows) => {
      for (const row of rows) {
        updateTotal.run(row.totalCents, row.id, userId);
      }
    })(dirtyVariableRows);
  }

  return normalizedFinances;
}

function getFinanceByIdForUser(userId, financeId) {
  const finance = db.prepare(`
    SELECT *
    FROM monthly_finances
    WHERE id = ? AND user_id = ?
  `).get(financeId, userId);

  if (!finance) return null;
  finance.amount_mode = normalizeFinanceAmountMode(finance.amount_mode);
  finance.day_of_month = normalizeFinanceDayOfMonth(finance?.day_of_month);
  finance.schedule_kind = finance.day_of_month ? normalizeFinanceScheduleKind(finance?.schedule_kind, finance?.type) : null;
  finance.is_paid = normalizeFinancePaidFlag(finance?.is_paid);
  finance.paid_at = finance?.paid_at || null;
  return finance;
}

function serializeFinanceForApi(userId, financeId) {
  const finance = getFinanceByIdForUser(userId, financeId);
  if (!finance) return null;

  if (finance.amount_mode === 'variable') {
    finance.items = getFinanceItemsByFinanceId(userId, financeId).map((item) => ({
      ...item,
      is_paid: normalizeFinancePaidFlag(item?.is_paid),
      paid_at: item?.paid_at || null
    }));
    finance.item_count = finance.items.length;
    finance.amount_cents = syncVariableFinanceAggregate(userId, financeId);
    finance.formula = '';
  } else {
    finance.items = [];
    finance.item_count = 0;
  }

  return finance;
}

function buildFinancePaymentState(finance = {}) {
  const isVariable = normalizeFinanceAmountMode(finance?.amount_mode) === 'variable';
  const totalCents = Math.max(0, Number(finance?.amount_cents || 0));

  if (!isVariable) {
    const isPaid = normalizeFinancePaidFlag(finance?.is_paid) === 1;
    const paidCents = isPaid ? totalCents : 0;
    const totalItemCount = totalCents > 0 ? 1 : 0;
    const paidItemCount = isPaid && totalItemCount ? 1 : 0;
    return {
      mode: 'fixed',
      isPaid,
      totalItemCount,
      paidItemCount,
      totalCents,
      paidCents,
      remainingCents: Math.max(0, totalCents - paidCents),
      progressPct: totalCents > 0 ? Math.max(0, Math.min(100, Math.round((paidCents / totalCents) * 100))) : 0,
      isComplete: totalCents > 0 && paidCents >= totalCents
    };
  }

  const items = Array.isArray(finance?.items) ? finance.items : [];
  const paidItems = items.filter((item) => normalizeFinancePaidFlag(item?.is_paid) === 1);
  const paidCents = paidItems.reduce((sum, item) => sum + Math.max(0, Number(item?.amount_cents || 0)), 0);
  const totalItemCount = items.length;
  const paidItemCount = paidItems.length;
  return {
    mode: 'variable',
    isPaid: totalItemCount > 0 && paidItemCount === totalItemCount,
    totalItemCount,
    paidItemCount,
    totalCents,
    paidCents,
    remainingCents: Math.max(0, totalCents - paidCents),
    progressPct: totalCents > 0 ? Math.max(0, Math.min(100, Math.round((paidCents / totalCents) * 100))) : 0,
    isComplete: totalCents > 0 && paidCents >= totalCents
  };
}

function buildExpensePaymentProgress(userId, month, year, hydratedFinances = null) {
  const safeMonth = Number(month || 0);
  const safeYear = Number(year || 0);
  const finances = Array.isArray(hydratedFinances)
    ? hydratedFinances
    : hydrateMonthlyFinances(userId, db.prepare(`
      SELECT *
      FROM monthly_finances
      WHERE user_id = ? AND month = ? AND year = ? AND type = 'expense'
      ORDER BY id ASC
    `).all(userId, safeMonth, safeYear));

  const expenseFinances = finances.filter((finance) => finance?.type === 'expense');
  const summary = {
    totalCents: 0,
    paidCents: 0,
    remainingCents: 0,
    progressPct: 0,
    totalItemCount: 0,
    paidItemCount: 0,
    fixedCount: 0,
    variableParentCount: 0,
    isComplete: false,
    hasValue: false
  };

  expenseFinances.forEach((finance) => {
    const state = buildFinancePaymentState(finance);
    summary.totalCents += Math.max(0, Number(finance?.amount_cents || 0));
    summary.paidCents += Math.max(0, Number(state.paidCents || 0));
    summary.totalItemCount += Math.max(0, Number(state.totalItemCount || 0));
    summary.paidItemCount += Math.max(0, Number(state.paidItemCount || 0));
    if (state.mode === 'variable') summary.variableParentCount += 1;
    else summary.fixedCount += 1;
  });

  summary.remainingCents = Math.max(0, summary.totalCents - summary.paidCents);
  summary.progressPct = summary.totalCents > 0
    ? Math.max(0, Math.min(100, Math.round((summary.paidCents / summary.totalCents) * 100)))
    : 0;
  summary.isComplete = summary.totalCents > 0 && summary.paidCents >= summary.totalCents;
  summary.hasValue = summary.totalCents > 0;
  summary.label = summary.totalCents > 0
    ? `Pago ${formatBRLFromCents(summary.paidCents)} de ${formatBRLFromCents(summary.totalCents)} · ${summary.progressPct}%`
    : 'Sem saídas no mês.';
  return summary;
}

function buildSelfCardPaymentProgress(userId, month, year, { ownerPersonId = null, totalCents = null } = {}) {
  const selfPerson = ownerPersonId
    ? { id: Number(ownerPersonId) }
    : (getSelfPerson(userId) || null);
  const selfPersonId = Number(selfPerson?.id || 0);

  let resolvedTotalCents = Number.isFinite(Number(totalCents)) ? Math.max(0, Number(totalCents)) : null;
  if (resolvedTotalCents == null) {
    resolvedTotalCents = selfPersonId
      ? Math.max(0, Number(db.prepare(`
          SELECT COALESCE(SUM(a.share_cents), 0) AS total
          FROM allocations a
          JOIN transactions t ON t.id = a.transaction_id AND t.user_id = a.user_id
          LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
          WHERE a.user_id = ?
            AND a.person_id = ?
            AND (
              (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
              (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
            )
        `).get(userId, selfPersonId, month, year, month, year)?.total || 0))
      : 0;
  }

  const paymentBreakdown = selfPersonId
    ? getPersonPaymentBreakdownForMonth(userId, month, year, selfPersonId)
    : { manualCents: 0, autoCents: 0, totalPaidCents: 0 };
  const paidCents = Math.max(0, Number(paymentBreakdown.totalPaidCents || 0));
  const progressPct = resolvedTotalCents > 0
    ? Math.max(0, Math.min(100, Math.round((paidCents / resolvedTotalCents) * 100)))
    : 0;

  return {
    totalCents: resolvedTotalCents,
    paidCents,
    manualPaidCents: Math.max(0, Number(paymentBreakdown.manualCents || 0)),
    autoPaidCents: Math.max(0, Number(paymentBreakdown.autoCents || 0)),
    remainingCents: Math.max(0, resolvedTotalCents - paidCents),
    progressPct,
    isComplete: resolvedTotalCents > 0 && paidCents >= resolvedTotalCents,
    hasValue: resolvedTotalCents > 0,
    label: resolvedTotalCents > 0
      ? `Já entrou ${formatBRLFromCents(paidCents)} de ${formatBRLFromCents(resolvedTotalCents)} · ${progressPct}%`
      : 'Sem parcela sua no mês.'
  };
}

function monthLabel(month, year) {

  return `${String(month).padStart(2, "0")}/${year}`;
}

function monthKey(month, year) {
  return `${year}-${String(month).padStart(2, "0")}`;
}

function isMonthClosed(userId, month, year) {
  return !!db.prepare("SELECT 1 FROM closed_months WHERE user_id = ? AND month = ? AND year = ?").get(userId, month, year);
}

function getClosedMonthsSet(userId) {
  const rows = db.prepare("SELECT month, year FROM closed_months WHERE user_id = ?").all(userId);
  return new Set(rows.map(row => monthKey(row.month, row.year)));
}

function getMonthLockMessage(month, year) {
  return `O mês ${monthLabel(month, year)} está fechado para edição.`;
}

function getEditDestinationMonthLockMessage(month, year, { isRecurring = false, futureScope = false } = {}) {
  if (futureScope && isRecurring) {
    return `A fatura de destino em ${monthLabel(month, year)} está fechada. Para não bagunçar as próximas recorrências, preciso que você escolha uma fatura aberta.`;
  }
  if (futureScope) {
    return `Uma das faturas de destino em ${monthLabel(month, year)} já está fechada. Para não deixar parcelas com destino torto, escolha uma fatura aberta.`;
  }
  return `A fatura de destino em ${monthLabel(month, year)} está fechada. Escolha uma fatura aberta para salvar a edição.`;
}

function redirectBackOr(req, fallback) {
  return req.get("referer") || fallback;
}

function getInstallmentMonths(startYear, startMonth, installments) {
  const months = [];
  let currentYear = Number(startYear);
  let currentMonth = Number(startMonth);

  for (let i = 0; i < installments; i++) {
    months.push({ year: currentYear, month: currentMonth, index: i + 1 });
    currentMonth += 1;
    if (currentMonth > 12) {
      currentMonth = 1;
      currentYear += 1;
    }
  }

  return months;
}

function suggestFirstDueMonth(purchaseDate, closeDay, dueDay) {
  const purchase = dayjs(purchaseDate);
  if (!purchase.isValid()) return null;

  const normalizedCloseDay = normalizeDayNumber(closeDay);
  const normalizedDueDay = normalizeDayNumber(dueDay);
  let target = purchase.startOf("month");

  if (normalizedCloseDay && normalizedDueDay && normalizedCloseDay > normalizedDueDay) {
    target = target.add(1, "month");
  }

  if (normalizedCloseDay) {
    const effectiveCloseDay = Math.min(normalizedCloseDay, purchase.daysInMonth());
    if (purchase.date() >= effectiveCloseDay) {
      target = target.add(1, "month");
    }
  }

  return target.format("YYYY-MM");
}

function resolveFirstDueMonth({ firstDue, purchaseDate, closeDay, dueDay }) {
  const provided = String(firstDue || "").trim();
  if (/^\d{4}-(0[1-9]|1[0-2])$/.test(provided)) return provided;
  return suggestFirstDueMonth(purchaseDate, closeDay, dueDay);
}

function shiftMonth(year, month, amount = 0) {
  let y = Number(year);
  let m = Number(month) + Number(amount || 0);

  while (m > 12) {
    m -= 12;
    y += 1;
  }

  while (m < 1) {
    m += 12;
    y -= 1;
  }

  return { year: y, month: m };
}

function compareMonthYear(aYear, aMonth, bYear, bMonth) {
  if (Number(aYear) !== Number(bYear)) return Number(aYear) - Number(bYear);
  return Number(aMonth) - Number(bMonth);
}
function getPreferredDashboardMonth(userId, startYear = dayjs().year(), startMonth = dayjs().month() + 1, maxLookahead = 24) {
  let current = { year: Number(startYear), month: Number(startMonth) };

  for (let i = 0; i <= maxLookahead; i += 1) {
    if (!isMonthClosed(userId, current.month, current.year)) {
      return current;
    }
    current = shiftMonth(current.year, current.month, 1);
  }

  return { year: Number(startYear), month: Number(startMonth) };
}


function occurrenceDateFromStart(startTxnDate, offset) {
  const base = dayjs(startTxnDate);
  if (!base.isValid()) return null;

  const shifted = shiftMonth(base.year(), base.month() + 1, offset);
  const firstDay = dayjs(`${shifted.year}-${String(shifted.month).padStart(2, '0')}-01`);
  const day = Math.min(base.date(), firstDay.daysInMonth());
  return `${shifted.year}-${String(shifted.month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function csvEscape(value) {
  const str = String(value == null ? '' : value);
  if (/[";\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function getRecurringRules(userId, { includeEnded = false } = {}) {
  const whereEnded = includeEnded ? '' : "AND r.status != 'ended'";
  return db.prepare(`
    SELECT r.*, c.name AS card_name, c.close_day, c.due_day
    FROM recurring_rules r
    JOIN cards c ON c.id = r.card_id AND c.user_id = r.user_id
    WHERE r.user_id = ? ${whereEnded}
    ORDER BY CASE r.status WHEN 'active' THEN 0 WHEN 'paused' THEN 1 ELSE 2 END, lower(r.description), r.id DESC
  `).all(userId);
}

function syncRecurringTransactions(userId, targetYear, targetMonth, {
  referenceDate = dayjs(),
  includeCurrentMonthBeforeDate = false,
  allowFutureOpenMonth = false,
  scope = 'up_to_target'
} = {}) {
  const year = Number(targetYear);
  const month = Number(targetMonth);
  if (!year || !month) return;

  const normalizedScope = String(scope || 'up_to_target').trim().toLowerCase() === 'target_only'
    ? 'target_only'
    : 'up_to_target';

  const rules = db.prepare(`
    SELECT r.*, c.name AS card_name, COALESCE(c.active, 1) AS card_active
    FROM recurring_rules r
    JOIN cards c ON c.id = r.card_id AND c.user_id = r.user_id
    WHERE r.user_id = ? AND r.status = 'active' AND COALESCE(c.active, 1) = 1
    ORDER BY r.id
  `).all(userId);

  if (!rules.length) return;

  const activePeople = db.prepare("SELECT id FROM people WHERE user_id = ? AND active = 1 AND COALESCE(status, CASE WHEN COALESCE(active, 1) = 0 THEN 'inactive' ELSE 'active' END) <> 'deleted' AND COALESCE(status, CASE WHEN COALESCE(active, 1) = 0 THEN 'inactive' ELSE 'active' END) <> 'deleted' ORDER BY id").all(userId);
  const findTxn = db.prepare(`
    SELECT id
    FROM transactions
    WHERE user_id = ? AND recurring_rule_id = ? AND due_month = ? AND due_year = ?
    LIMIT 1
  `);
  const hasException = db.prepare(`
    SELECT 1
    FROM recurring_exceptions
    WHERE user_id = ? AND rule_id = ? AND month = ? AND year = ?
    LIMIT 1
  `);
  const insTxn = db.prepare(`
    INSERT INTO transactions (user_id, card_id, txn_date, description, amount_cents, due_month, due_year, recurring_rule_id, purchase_category_id, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const insAlloc = db.prepare(`
    INSERT INTO allocations (user_id, transaction_id, person_id, share_cents, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  db.transaction(() => {
    rules.forEach(rule => {
      const syncLimit = getRecurringSyncLimitForRule(rule, year, month, referenceDate, { includeCurrentMonthBeforeDate, allowFutureOpenMonth });
      if (!syncLimit) return;
      if (compareMonthYear(rule.start_due_year, rule.start_due_month, syncLimit.year, syncLimit.month) > 0) return;

      const upsertForOffset = (offset) => {
        const due = shiftMonth(rule.start_due_year, rule.start_due_month, offset);
        if (compareMonthYear(due.year, due.month, syncLimit.year, syncLimit.month) > 0) return;

        if (compareMonthYear(due.year, due.month, rule.active_from_year, rule.active_from_month) < 0) {
          return;
        }

        if (hasException.get(userId, rule.id, due.month, due.year) || findTxn.get(userId, rule.id, due.month, due.year)) {
          return;
        }

        if (isMonthClosed(userId, due.month, due.year)) {
          return;
        }

        const txnDate = occurrenceDateFromStart(rule.start_txn_date, offset) || rule.start_txn_date;
        if (!includeCurrentMonthBeforeDate) {
          const occurrence = dayjs(txnDate);
          const currentReference = dayjs(referenceDate);
          if (occurrence.isValid() && currentReference.isValid() && currentReference.isBefore(occurrence, 'day')) {
            return;
          }
        }

        const info = insTxn.run(userId, rule.card_id, txnDate, rule.description, rule.amount_cents, due.month, due.year, rule.id, rule.purchase_category_id || null, nowIso());

        if (activePeople.length === 1) {
          insAlloc.run(userId, info.lastInsertRowid, activePeople[0].id, rule.amount_cents, nowIso());
        }
      };

      if (normalizedScope === 'target_only') {
        const targetOffset = ((year - Number(rule.start_due_year || 0)) * 12) + (month - Number(rule.start_due_month || 0));
        if (targetOffset < 0) return;
        upsertForOffset(targetOffset);
        return;
      }

      let offset = 0;
      while (true) {
        const due = shiftMonth(rule.start_due_year, rule.start_due_month, offset);
        if (compareMonthYear(due.year, due.month, syncLimit.year, syncLimit.month) > 0) break;
        upsertForOffset(offset);
        offset += 1;
      }
    });
  })();
}

function getLaterMonthYear(left, right) {
  const leftYear = Number(left?.year || 0);
  const leftMonth = Number(left?.month || 0);
  const rightYear = Number(right?.year || 0);
  const rightMonth = Number(right?.month || 0);

  if (!leftYear || !leftMonth) {
    return rightYear && rightMonth ? { year: rightYear, month: rightMonth } : null;
  }
  if (!rightYear || !rightMonth) {
    return { year: leftYear, month: leftMonth };
  }

  return compareMonthYear(rightYear, rightMonth, leftYear, leftMonth) > 0
    ? { year: rightYear, month: rightMonth }
    : { year: leftYear, month: leftMonth };
}

function getLatestReadyRecurringDuePeriodForRule(userId, rule, referenceDate = dayjs()) {
  const safeUserId = Number(userId || 0);
  const startYear = Number(rule?.start_due_year || 0);
  const startMonth = Number(rule?.start_due_month || 0);
  if (!safeUserId || !startYear || !startMonth) return null;

  const currentDate = dayjs(referenceDate);
  const baseDate = currentDate.isValid() ? currentDate : dayjs();
  let latest = null;

  for (let offset = 0; offset < 240; offset += 1) {
    const due = shiftMonth(startYear, startMonth, offset);

    if (compareMonthYear(due.year, due.month, rule.active_from_year, rule.active_from_month) < 0) {
      continue;
    }

    const occurrenceDate = occurrenceDateFromStart(rule.start_txn_date, offset);
    const occurrence = occurrenceDate ? dayjs(occurrenceDate) : null;
    if (occurrence && occurrence.isValid() && baseDate.isBefore(occurrence, 'day')) {
      break;
    }

    if (!isMonthClosed(safeUserId, due.month, due.year)) {
      latest = due;
    }
  }

  return latest;
}

function getLatestReadyRecurringDuePeriodForUser(userId, referenceDate = dayjs()) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) return null;

  const rules = db.prepare(`
    SELECT r.*
    FROM recurring_rules r
    JOIN cards c ON c.id = r.card_id AND c.user_id = r.user_id
    WHERE r.user_id = ? AND r.status = 'active' AND COALESCE(c.active, 1) = 1
    ORDER BY r.id
  `).all(safeUserId);

  return rules.reduce((latest, rule) => {
    const readyPeriod = getLatestReadyRecurringDuePeriodForRule(safeUserId, rule, referenceDate);
    return getLaterMonthYear(latest, readyPeriod);
  }, null);
}

function resolveRecurringSyncTargetForUser(userId, referenceDate = dayjs()) {
  const currentDate = dayjs(referenceDate);
  const baseDate = currentDate.isValid() ? currentDate : dayjs();
  const currentYear = baseDate.year();
  const currentMonth = baseDate.month() + 1;
  const preferred = getPreferredDashboardMonth(userId, currentYear, currentMonth);
  const fallback = preferred && Number(preferred.year || 0) && Number(preferred.month || 0)
    ? { year: Number(preferred.year), month: Number(preferred.month) }
    : { year: currentYear, month: currentMonth };
  const readyTarget = getLatestReadyRecurringDuePeriodForUser(userId, baseDate);

  return getLaterMonthYear(fallback, readyTarget) || fallback;
}

function syncRecurringTransactionsForUserOpenPeriod(userId, referenceDate = dayjs()) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) return null;

  const currentDate = dayjs(referenceDate);
  const baseDate = currentDate.isValid() ? currentDate : dayjs();
  const target = resolveRecurringSyncTargetForUser(safeUserId, baseDate);

  syncRecurringTransactions(safeUserId, target.year, target.month, {
    referenceDate: baseDate,
    includeCurrentMonthBeforeDate: false,
    allowFutureOpenMonth: false,
    scope: 'up_to_target'
  });

  return target;
}

function getRecurringSyncLimitForRule(rule, targetYear, targetMonth, referenceDate = dayjs(), { includeCurrentMonthBeforeDate = false, allowFutureOpenMonth = false } = {}) {
  const requestedYear = Number(targetYear || 0);
  const requestedMonth = Number(targetMonth || 0);
  if (!requestedYear || !requestedMonth) return null;

  const currentDate = dayjs(referenceDate);
  if (!currentDate.isValid()) return { year: requestedYear, month: requestedMonth };

  const currentYear = currentDate.year();
  const currentMonth = currentDate.month() + 1;

  let limit = { year: requestedYear, month: requestedMonth };
  if (!allowFutureOpenMonth && compareMonthYear(limit.year, limit.month, currentYear, currentMonth) > 0) {
    const targetOccurrenceDate = getRecurringOccurrenceDateForMonth(rule, limit.year, limit.month);
    const targetOccurrence = targetOccurrenceDate ? dayjs(targetOccurrenceDate) : null;
    const targetOccurrenceReady = targetOccurrence && targetOccurrence.isValid() && !currentDate.isBefore(targetOccurrence, 'day');

    if (!targetOccurrenceReady) {
      limit = { year: currentYear, month: currentMonth };
    }
  }

  if (!includeCurrentMonthBeforeDate) {
    const occurrenceDate = getRecurringOccurrenceDateForMonth(rule, limit.year, limit.month);
    if (occurrenceDate) {
      const occurrence = dayjs(occurrenceDate);
      if (occurrence.isValid() && currentDate.isBefore(occurrence, 'day')) {
        limit = shiftMonth(limit.year, limit.month, -1);
      }
    }
  }

  return limit;
}

function getRecurringPreview(rule) {
  const today = dayjs();
  const currentYear = today.year();
  const currentMonth = today.month() + 1;

  let offset = 0;
  while (offset < 240) {
    const due = shiftMonth(rule.start_due_year, rule.start_due_month, offset);
    if (compareMonthYear(due.year, due.month, rule.active_from_year, rule.active_from_month) < 0) {
      offset += 1;
      continue;
    }

    const compareToCurrent = compareMonthYear(due.year, due.month, currentYear, currentMonth);
    if (compareToCurrent < 0) {
      offset += 1;
      continue;
    }

    if (compareToCurrent === 0) {
      const occurrenceDate = getRecurringOccurrenceDateForMonth(rule, currentYear, currentMonth);
      const occurrence = occurrenceDate ? dayjs(occurrenceDate) : null;
      if (!occurrence || !occurrence.isValid() || today.isBefore(occurrence, 'day')) {
        return due;
      }
      offset += 1;
      continue;
    }

    return due;
  }

  return null;
}

function getRecurringOccurrenceDateForMonth(rule, targetYear, targetMonth) {
  if (!rule) return null;

  const startYear = Number(rule.start_due_year || 0);
  const startMonth = Number(rule.start_due_month || 0);
  const year = Number(targetYear || 0);
  const month = Number(targetMonth || 0);
  if (!startYear || !startMonth || !year || !month) return null;

  const offset = ((year - startYear) * 12) + (month - startMonth);
  if (offset < 0) return null;

  return occurrenceDateFromStart(rule.start_txn_date, offset);
}

function shouldKeepCurrentRecurringMonth(rule, referenceDate = dayjs()) {
  const currentDate = dayjs(referenceDate);
  const occurrenceDate = getRecurringOccurrenceDateForMonth(rule, currentDate.year(), currentDate.month() + 1);
  if (!occurrenceDate) return false;

  const occurrence = dayjs(occurrenceDate);
  if (!occurrence.isValid()) return false;

  return !currentDate.isBefore(occurrence, 'day');
}

function removeFutureRecurringTransactions(userId, ruleId, fromYear, fromMonth, { includeCurrentMonth = false } = {}) {
  const rows = db.prepare(`
    SELECT t.id, t.import_id, t.due_month, t.due_year
    FROM transactions t
    WHERE t.user_id = ?
      AND t.recurring_rule_id = ?
      AND (
        t.due_year > ? OR
        (t.due_year = ? AND t.due_month > ?) OR
        (${includeCurrentMonth ? '1' : '0'} = 1 AND t.due_year = ? AND t.due_month = ?)
      )
  `).all(userId, ruleId, fromYear, fromYear, fromMonth, fromYear, fromMonth);

  const removable = rows.filter(row => row && row.due_month && row.due_year && !isMonthClosed(userId, row.due_month, row.due_year));

  if (removable.length) {
    deleteTransactionsAndAllocations(userId, removable);
  }
}

function getCards(userId) {
  return db.prepare(`
    SELECT c.id,
           CASE WHEN s.card_id IS NOT NULL THEN COALESCE(u.name,c.name) ELSE c.name END AS name,
           c.due_day,c.close_day,c.holiday_scope,
           CASE WHEN s.card_id IS NOT NULL THEN 'acerttapay' ELSE c.brand END AS brand,
           CASE WHEN s.card_id IS NOT NULL THEN s.last4 ELSE c.last4 END AS last4,
           COALESCE(c.active,1) AS active,
           CASE WHEN s.card_id IS NULL THEN 0 ELSE 1 END AS is_synthetic,
           s.owner_user_id AS synthetic_owner_user_id
    FROM cards c
    LEFT JOIN purchase_share_synthetic_cards s ON s.card_id=c.id AND s.recipient_user_id=c.user_id
    LEFT JOIN users u ON u.id=s.owner_user_id
    WHERE c.user_id = ?
    ORDER BY COALESCE(c.active,1) DESC, lower(CASE WHEN s.card_id IS NOT NULL THEN COALESCE(u.name,c.name) ELSE c.name END),c.id
  `).all(userId);
}

function getActiveCards(userId) {
  return db.prepare(`
    SELECT c.id,c.name,c.due_day,c.close_day,c.holiday_scope,c.brand,c.last4,COALESCE(c.active,1) AS active,0 AS is_synthetic
    FROM cards c
    LEFT JOIN purchase_share_synthetic_cards s ON s.card_id=c.id
    WHERE c.user_id = ? AND COALESCE(c.active,1) = 1 AND s.card_id IS NULL
    ORDER BY c.name
  `).all(userId);
}

function getCardsByIds(userId, ids) {
  const uniqueIds = Array.from(new Set((ids || []).map(Number).filter(Boolean)));
  if (!uniqueIds.length) return [];

  const placeholders = uniqueIds.map(() => "?").join(", ");
  return db.prepare(`
    SELECT c.id,
           CASE WHEN s.card_id IS NOT NULL THEN COALESCE(u.name,c.name) ELSE c.name END AS name,
           c.due_day,c.close_day,c.holiday_scope,
           CASE WHEN s.card_id IS NOT NULL THEN 'acerttapay' ELSE c.brand END AS brand,
           CASE WHEN s.card_id IS NOT NULL THEN s.last4 ELSE c.last4 END AS last4,
           COALESCE(c.active,1) AS active,
           CASE WHEN s.card_id IS NULL THEN 0 ELSE 1 END AS is_synthetic,
           s.owner_user_id AS synthetic_owner_user_id
    FROM cards c
    LEFT JOIN purchase_share_synthetic_cards s ON s.card_id=c.id AND s.recipient_user_id=c.user_id
    LEFT JOIN users u ON u.id=s.owner_user_id
    WHERE c.user_id = ? AND c.id IN (${placeholders})
    ORDER BY COALESCE(c.active,1) DESC,lower(CASE WHEN s.card_id IS NOT NULL THEN COALESCE(u.name,c.name) ELSE c.name END),c.id
  `).all(userId, ...uniqueIds);
}

function applyCardDisplayNames(userId, rows, { idKey = 'card_id', nameKey = 'card_name' } = {}) {
  const list = Array.isArray(rows) ? rows : (rows ? [rows] : []);
  const ids = [...new Set(list.map((row) => Number(row?.[idKey] || 0)).filter(Boolean))];
  if (!ids.length) return rows;
  const byId = new Map(getCardsByIds(userId, ids).map((card) => [Number(card.id), card]));
  list.forEach((row) => {
    const card = byId.get(Number(row?.[idKey] || 0));
    if (!card) return;
    row[nameKey] = card.name;
    if (Object.prototype.hasOwnProperty.call(row, 'card_brand')) row.card_brand = card.brand || row.card_brand || '';
  });
  return rows;
}

function getPeopleActive(userId) {
  return db.prepare("SELECT id, name, active, email, COALESCE(status, CASE WHEN COALESCE(active, 1) = 0 THEN 'inactive' ELSE 'active' END) AS status FROM people WHERE user_id = ? AND active = 1 AND COALESCE(status, CASE WHEN COALESCE(active, 1) = 0 THEN 'inactive' ELSE 'active' END) <> 'deleted' ORDER BY name").all(userId);
}

function findPersonByNameForUser(userId, name, excludePersonId = null) {
  const safeName = String(name || '').trim();
  if (!safeName) return null;

  if (excludePersonId) {
    return db.prepare(`
      SELECT id, name
      FROM people
      WHERE user_id = ? AND lower(name) = lower(?) AND id <> ?
        AND COALESCE(status, CASE WHEN COALESCE(active, 1) = 0 THEN 'inactive' ELSE 'active' END) <> 'deleted'
      LIMIT 1
    `).get(userId, safeName, Number(excludePersonId));
  }

  return db.prepare(`
    SELECT id, name
    FROM people
    WHERE user_id = ? AND lower(name) = lower(?)
      AND COALESCE(status, CASE WHEN COALESCE(active, 1) = 0 THEN 'inactive' ELSE 'active' END) <> 'deleted'
    LIMIT 1
  `).get(userId, safeName);
}

function findCardByNameForUser(userId, name, excludeCardId = null) {
  const safeName = String(name || '').trim();
  if (!safeName) return null;

  if (excludeCardId) {
    return db.prepare(`
      SELECT id, name
      FROM cards
      WHERE user_id = ? AND lower(name) = lower(?) AND id <> ?
      LIMIT 1
    `).get(userId, safeName, Number(excludeCardId));
  }

  return db.prepare(`
    SELECT id, name
    FROM cards
    WHERE user_id = ? AND lower(name) = lower(?)
    LIMIT 1
  `).get(userId, safeName);
}

function getPeopleByIds(userId, ids) {
  const uniqueIds = Array.from(new Set((ids || []).map(Number).filter(Boolean)));
  if (!uniqueIds.length) return [];

  const placeholders = uniqueIds.map(() => "?").join(", ");
  return db.prepare(`
    SELECT id, name, active, is_owner, profile_kind, phone, email,
           COALESCE(status, CASE WHEN COALESCE(active, 1) = 0 THEN 'inactive' ELSE 'active' END) AS status,
           deleted_at,
           deleted_label
    FROM people
    WHERE user_id = ? AND id IN (${placeholders})
    ORDER BY active DESC, name
  `).all(userId, ...uniqueIds);
}

function resolvePeopleWithHistory(userId, visibleIds) {
  // Keep the operational directory filtered; include excluded contacts only when
  // their ID occurs in this particular financial context.
  const activePeople = getPeopleAll(userId).filter((person) => visibleIds.has(Number(person.id || 0)));
  const presentIds = new Set(activePeople.map((person) => Number(person.id)));
  const missingIds = Array.from(visibleIds).map(Number).filter((id) => id > 0 && !presentIds.has(id));
  const deletedPeople = getPeopleByIds(userId, missingIds)
    .filter((person) => isDeletedPersonRow(person))
    .map((person) => ({
      ...person,
      name: getDeletedPersonDisplayName(person),
      is_historical_deleted: true,
      is_self: false,
      is_owner: 0,
      profile_kind: 'contact',
      photo_url: null,
      linked_user_photo_url: null,
      friendship_active: false
    }));
  const currentUser = getUserRecord(userId, { includeDeleted: false });
  return [...activePeople, ...deletedPeople]
    .map((person) => person && person.is_self
      ? { ...person, photo_url: getEffectiveProfilePhoto(currentUser) }
      : person);
}

function getVisiblePeopleForMonth(userId, month, year, { includePayments = false } = {}) {
  const visibleIds = new Set(getPeopleActive(userId).map(person => person.id));

  const allocatedRows = db.prepare(`
    SELECT DISTINCT a.person_id
    FROM allocations a
    JOIN transactions t ON t.id = a.transaction_id AND t.user_id = a.user_id
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE a.user_id = ?
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
  `).all(userId, month, year, month, year);

  allocatedRows.forEach(row => visibleIds.add(row.person_id));

  if (includePayments) {
    db.prepare(`SELECT DISTINCT person_id FROM person_payments WHERE user_id = ? AND month = ? AND year = ?`)
      .all(userId, month, year)
      .forEach((row) => visibleIds.add(row.person_id));
  }

  return resolvePeopleWithHistory(userId, visibleIds);
}

function getLocalPersonPaymentMap(userId, month, year) {
  const rows = db.prepare(`
    SELECT person_id, paid_cents
    FROM person_payments
    WHERE user_id = ? AND month = ? AND year = ?
  `).all(userId, month, year);
  return new Map(rows.map((row) => [Number(row.person_id), Math.max(0, Number(row.paid_cents || 0))]));
}

function getPersonPaymentBreakdownForMonth(userId, month, year, personId) {
  const manualCents = getLocalPersonPaymentMap(userId, month, year).get(Number(personId)) || 0;
  return { manualCents, autoCents: 0, totalPaidCents: manualCents };
}

function getVisiblePeopleForTransaction(userId, txnId) {
  const visibleIds = new Set(getPeopleActive(userId).map(person => person.id));
  const selectedRows = db.prepare(`
    SELECT DISTINCT person_id
    FROM allocations
    WHERE user_id = ? AND transaction_id = ?
  `).all(userId, txnId);

  selectedRows.forEach(row => visibleIds.add(row.person_id));

  return resolvePeopleWithHistory(userId, visibleIds);
}

function getVisibleCardsForMonth(userId, month, year) {
  const visibleIds = new Set(getActiveCards(userId).map(card => card.id));

  const txnRows = db.prepare(`
    SELECT DISTINCT t.card_id
    FROM transactions t
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE t.user_id = ?
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
  `).all(userId, month, year, month, year);

  txnRows.forEach(row => visibleIds.add(row.card_id));

  const statementRows = db.prepare(`
    SELECT DISTINCT card_id
    FROM card_statements
    WHERE user_id = ? AND month = ? AND year = ?
  `).all(userId, month, year);

  statementRows.forEach(row => visibleIds.add(row.card_id));

  return getCardsByIds(userId, Array.from(visibleIds));
}

function getSelfPerson(userId) {
  return db.prepare(`
    SELECT id, name, email, phone, active, is_owner, profile_kind,
           COALESCE(status, CASE WHEN COALESCE(active, 1) = 0 THEN 'inactive' ELSE 'active' END) AS status,
           deleted_at,
           deleted_label
    FROM people
    WHERE user_id = ?
      AND COALESCE(profile_kind, CASE WHEN COALESCE(is_owner, 0) = 1 THEN 'self' ELSE 'contact' END) = 'self'
      AND COALESCE(status, CASE WHEN COALESCE(active, 1) = 0 THEN 'inactive' ELSE 'active' END) <> 'deleted'
    ORDER BY id ASC
    LIMIT 1
  `).get(userId);
}

function getOwnerPerson(userId) {
  return getSelfPerson(userId);
}

function normalizeFriendRequestStatus(value) {
  const status = String(value || '').trim().toLowerCase();
  return status || 'pending';
}

function getFriendPair(userAId, userBId) {
  const safeA = Number(userAId || 0);
  const safeB = Number(userBId || 0);
  if (!safeA || !safeB) return null;
  return safeA < safeB
    ? { low: safeA, high: safeB }
    : { low: safeB, high: safeA };
}

function getFriendshipBetweenUsers(userAId, userBId) {
  const pair = getFriendPair(userAId, userBId);
  if (!pair) return null;

  return db.prepare(`
    SELECT *
    FROM friendships
    WHERE user_low_id = ? AND user_high_id = ?
    LIMIT 1
  `).get(pair.low, pair.high);
}

function getActiveFriendshipBetweenUsers(userAId, userBId) {
  const row = getFriendshipBetweenUsers(userAId, userBId);
  return row && String(row.status || '') === 'active' ? row : null;
}

function getFriendshipMapForUser(userId, remoteIds) {
  const uniqueIds = Array.from(new Set((remoteIds || []).map(Number).filter(id => id > 0 && id !== Number(userId || 0))));
  const map = new Map();
  if (!uniqueIds.length) return map;

  const placeholders = uniqueIds.map(() => '?').join(', ');
  const rows = db.prepare(`
    SELECT *,
      CASE WHEN user_low_id = ? THEN user_high_id ELSE user_low_id END AS remote_user_id
    FROM friendships
    WHERE status = 'active'
      AND (
        (user_low_id = ? AND user_high_id IN (${placeholders})) OR
        (user_high_id = ? AND user_low_id IN (${placeholders}))
      )
  `).all(userId, userId, ...uniqueIds, userId, ...uniqueIds);

  rows.forEach(row => {
    map.set(Number(row.remote_user_id || 0), row);
  });

  return map;
}

function getPendingOutgoingFriendRequestByPersonMap(userId, personIds) {
  const uniqueIds = Array.from(new Set((personIds || []).map(Number).filter(Boolean)));
  const map = new Map();
  if (!uniqueIds.length) return map;

  const placeholders = uniqueIds.map(() => '?').join(', ');
  const rows = db.prepare(`
    SELECT *
    FROM friend_requests
    WHERE requester_user_id = ?
      AND status = 'pending'
      AND source_person_id IN (${placeholders})
    ORDER BY created_at DESC, id DESC
  `).all(userId, ...uniqueIds);

  rows.forEach(row => {
    const personId = Number(row.source_person_id || 0);
    if (personId && !map.has(personId)) {
      map.set(personId, row);
    }
  });

  return map;
}

function getPendingIncomingFriendRequestMap(userId, remoteIds) {
  const uniqueIds = Array.from(new Set((remoteIds || []).map(Number).filter(id => id > 0 && id !== Number(userId || 0))));
  const map = new Map();
  if (!uniqueIds.length) return map;

  const placeholders = uniqueIds.map(() => '?').join(', ');
  const rows = db.prepare(`
    SELECT fr.*, u.name AS requester_name, u.email AS requester_email
    FROM friend_requests fr
    JOIN users u ON u.id = fr.requester_user_id AND COALESCE(u.status, 'active') <> 'deleted'
    WHERE fr.target_user_id = ?
      AND fr.status = 'pending'
      AND fr.requester_user_id IN (${placeholders})
    ORDER BY fr.created_at DESC, fr.id DESC
  `).all(userId, ...uniqueIds);

  rows.forEach(row => {
    const remoteUserId = Number(row.requester_user_id || 0);
    if (remoteUserId && !map.has(remoteUserId)) {
      map.set(remoteUserId, row);
    }
  });

  return map;
}

function getResolvedAppUserForPerson(userId, personId) {
  const row = db.prepare(`
    SELECT
      p.id,
      p.name,
      p.email,
      pal.linked_user_id AS stable_linked_user_id,
      stable_u.name AS stable_linked_user_name,
      stable_u.email AS stable_linked_user_email,
      stable_u.google_photo_url AS stable_linked_user_google_photo_url,
      stable_u.profile_photo_url AS stable_linked_user_profile_photo_url,
      stable_u.profile_photo_mode AS stable_linked_user_profile_photo_mode,
           stable_u.profile_signature_text AS stable_linked_user_profile_signature_text,
           stable_u.profile_signature_vibe AS stable_linked_user_profile_signature_vibe,
      stable_u.profile_signature_text AS stable_linked_user_profile_signature_text,
      stable_u.profile_signature_vibe AS stable_linked_user_profile_signature_vibe,
      matched_u.id AS email_matched_user_id,
      matched_u.name AS email_matched_user_name,
      matched_u.email AS email_matched_user_email,
      matched_u.google_photo_url AS email_matched_user_google_photo_url,
      matched_u.profile_photo_url AS email_matched_user_profile_photo_url,
      matched_u.profile_photo_mode AS email_matched_user_profile_photo_mode,
           matched_u.profile_signature_text AS email_matched_user_profile_signature_text,
           matched_u.profile_signature_vibe AS email_matched_user_profile_signature_vibe,
      matched_u.profile_signature_text AS email_matched_user_profile_signature_text,
      matched_u.profile_signature_vibe AS email_matched_user_profile_signature_vibe,
      COALESCE(p.status, CASE WHEN COALESCE(p.active, 1) = 0 THEN 'inactive' ELSE 'active' END) AS status
    FROM people p
    LEFT JOIN person_app_links pal
      ON pal.owner_user_id = p.user_id AND pal.person_id = p.id
    LEFT JOIN users stable_u ON stable_u.id = pal.linked_user_id AND COALESCE(stable_u.status, 'active') <> 'deleted'
    LEFT JOIN users matched_u
      ON pal.linked_user_id IS NULL
     AND p.email IS NOT NULL
     AND trim(p.email) <> ''
     AND lower(matched_u.email) = lower(p.email)
     AND COALESCE(matched_u.status, 'active') <> 'deleted'
    WHERE p.user_id = ? AND p.id = ?
      AND COALESCE(p.status, CASE WHEN COALESCE(p.active, 1) = 0 THEN 'inactive' ELSE 'active' END) <> 'deleted'
    LIMIT 1
  `).get(userId, personId);

  if (!row) return null;

  const linkedUserId = Number(row.stable_linked_user_id || row.email_matched_user_id || 0);
  if (!linkedUserId || linkedUserId === Number(userId || 0)) return null;

  const via = row.stable_linked_user_id ? 'person_link' : 'email_match';
  return {
    linked_user_id: linkedUserId,
    linked_user_name: row.stable_linked_user_name || row.email_matched_user_name || null,
    linked_user_photo_url: getEffectiveProfilePhoto({ profile_photo_url: row.stable_linked_user_profile_photo_url || row.email_matched_user_profile_photo_url || '', google_photo_url: row.stable_linked_user_google_photo_url || row.email_matched_user_google_photo_url || '', profile_photo_mode: row.stable_linked_user_profile_photo_mode || row.email_matched_user_profile_photo_mode || 'default' }),
    linked_user_email: normalizeEmail(row.stable_linked_user_email || row.email_matched_user_email || null),
    via,
    person: row
  };
}

function upsertPersonAppLink({ ownerUserId, personId, linkedUserId, matchKind = 'friendship' }) {
  const safeOwnerUserId = Number(ownerUserId || 0);
  const safePersonId = Number(personId || 0);
  const safeLinkedUserId = Number(linkedUserId || 0);
  if (!safeOwnerUserId || !safePersonId || !safeLinkedUserId) return false;

  const now = nowIso();
  db.prepare(`
    INSERT INTO person_app_links (owner_user_id, person_id, linked_user_id, match_kind, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
    ON CONFLICT(owner_user_id, person_id) DO UPDATE SET
      linked_user_id = excluded.linked_user_id,
      match_kind = excluded.match_kind,
      updated_at = excluded.updated_at
  `).run(safeOwnerUserId, safePersonId, safeLinkedUserId, String(matchKind || 'friendship'), now, now);

  return true;
}

function findLinkedPersonForRemoteUser(ownerUserId, remoteUserId) {
  return db.prepare(`
    SELECT p.*
    FROM person_app_links pal
    JOIN people p ON p.id = pal.person_id AND p.user_id = pal.owner_user_id
      AND COALESCE(p.profile_kind, CASE WHEN COALESCE(p.is_owner, 0) = 1 THEN 'self' ELSE 'contact' END) <> 'self'
      AND COALESCE(p.status, CASE WHEN COALESCE(p.active, 1) = 0 THEN 'inactive' ELSE 'active' END) <> 'deleted'
    WHERE pal.owner_user_id = ? AND pal.linked_user_id = ?
    ORDER BY COALESCE(p.active, 1) DESC, p.id ASC
    LIMIT 1
  `).get(ownerUserId, remoteUserId);
}

function ensureFriendPersonForUser({ ownerUserId, remoteUserId, preferredName = null, preferredEmail = null }) {
  const safeOwnerUserId = Number(ownerUserId || 0);
  const safeRemoteUserId = Number(remoteUserId || 0);
  if (!safeOwnerUserId || !safeRemoteUserId) return null;

  const existingLinked = findLinkedPersonForRemoteUser(safeOwnerUserId, safeRemoteUserId);
  if (existingLinked) {
    upsertPersonAppLink({ ownerUserId: safeOwnerUserId, personId: existingLinked.id, linkedUserId: safeRemoteUserId, matchKind: 'friendship' });
    return existingLinked;
  }

  const normalizedEmail = normalizeEmail(preferredEmail);
  let person = null;

  if (normalizedEmail) {
    person = db.prepare(`
      SELECT *
      FROM people
      WHERE user_id = ? AND email IS NOT NULL AND lower(email) = lower(?)
        AND COALESCE(profile_kind, CASE WHEN COALESCE(is_owner, 0) = 1 THEN 'self' ELSE 'contact' END) <> 'self'
        AND COALESCE(status, CASE WHEN COALESCE(active, 1) = 0 THEN 'inactive' ELSE 'active' END) <> 'deleted'
      ORDER BY COALESCE(active, 1) DESC, id ASC
      LIMIT 1
    `).get(safeOwnerUserId, normalizedEmail);
  }

  if (!person) {
    const baseName = String(preferredName || '').trim() || 'Contato AcerttaPay';
    const now = nowIso();
    const candidateNames = [baseName, `${baseName} (app)`, `${baseName} AcerttaPay`];

    for (const candidateName of candidateNames) {
      const inserted = db.prepare(`
        INSERT OR IGNORE INTO people (user_id, name, phone, email, active, is_owner, profile_kind, status, created_at)
        VALUES (?, ?, '', ?, 1, 0, 'contact', 'active', ?)
      `).run(safeOwnerUserId, candidateName, normalizedEmail, now);

      const insertedId = Number(inserted.lastInsertRowid || 0);
      if (insertedId) {
        person = db.prepare(`SELECT * FROM people WHERE id = ? AND user_id = ? AND COALESCE(status, CASE WHEN COALESCE(active, 1) = 0 THEN 'inactive' ELSE 'active' END) <> 'deleted'`).get(insertedId, safeOwnerUserId);
        if (person) break;
      }
    }
  }

  if (!person) return null;

  upsertPersonAppLink({ ownerUserId: safeOwnerUserId, personId: person.id, linkedUserId: safeRemoteUserId, matchKind: 'friendship' });
  return person;
}

function upsertFriendship({ userAId, userBId, status = 'active', originRequestId = null, source = 'friend_request', endedByUserId = null }) {
  const pair = getFriendPair(userAId, userBId);
  if (!pair) return null;

  const now = nowIso();
  const normalizedStatus = String(status || 'active');
  const endedAt = normalizedStatus === 'active' ? null : now;

  db.prepare(`
    INSERT INTO friendships (
      user_low_id, user_high_id, status, created_at, updated_at, ended_at, ended_by_user_id, origin_request_id, source
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(user_low_id, user_high_id) DO UPDATE SET
      status = excluded.status,
      updated_at = excluded.updated_at,
      ended_at = excluded.ended_at,
      ended_by_user_id = excluded.ended_by_user_id,
      origin_request_id = COALESCE(excluded.origin_request_id, friendships.origin_request_id),
      source = excluded.source
  `).run(
    pair.low,
    pair.high,
    normalizedStatus,
    now,
    now,
    endedAt,
    normalizedStatus === 'active' ? null : Number(endedByUserId || 0) || null,
    Number(originRequestId || 0) || null,
    String(source || 'friend_request')
  );

  return getFriendshipBetweenUsers(pair.low, pair.high);
}

function getPendingFriendRequestById(requestId) {
  return db.prepare(`
    SELECT
      fr.*,
      requester_u.name AS requester_name,
      requester_u.email AS requester_email,
      target_u.name AS target_name,
      target_u.email AS target_email
    FROM friend_requests fr
    JOIN users requester_u ON requester_u.id = fr.requester_user_id
    JOIN users target_u ON target_u.id = fr.target_user_id
    WHERE fr.id = ?
    LIMIT 1
  `).get(requestId);
}

function getPendingFriendRequestBetweenUsers(requesterUserId, targetUserId) {
  return db.prepare(`
    SELECT *
    FROM friend_requests
    WHERE requester_user_id = ? AND target_user_id = ? AND status = 'pending'
    ORDER BY created_at DESC, id DESC
    LIMIT 1
  `).get(requesterUserId, targetUserId);
}

function getPendingReceivedFriendRequests(userId) {
  return db.prepare(`
    SELECT
      fr.*,
      requester_u.name AS requester_name,
      requester_u.email AS requester_email,
      linked_person.id AS linked_person_id,
      linked_person.name AS linked_person_name
    FROM friend_requests fr
    JOIN users requester_u ON requester_u.id = fr.requester_user_id
    LEFT JOIN person_app_links pal
      ON pal.owner_user_id = ? AND pal.linked_user_id = fr.requester_user_id
    LEFT JOIN people linked_person
      ON linked_person.id = pal.person_id AND linked_person.user_id = pal.owner_user_id
    WHERE fr.target_user_id = ? AND fr.status = 'pending'
    ORDER BY fr.created_at DESC, fr.id DESC
  `).all(userId, userId);
}

function closeOtherPendingFriendRequestsBetweenUsers(userAId, userBId, excludeRequestId = null, status = 'merged') {
  const pair = getFriendPair(userAId, userBId);
  if (!pair) return;

  const safeExcludeId = Number(excludeRequestId || 0) || null;
  const now = nowIso();
  const rows = db.prepare(`
    SELECT id
    FROM friend_requests
    WHERE status = 'pending'
      AND (
        (requester_user_id = ? AND target_user_id = ?) OR
        (requester_user_id = ? AND target_user_id = ?)
      )
      ${safeExcludeId ? 'AND id <> ?' : ''}
  `).all(
    pair.low,
    pair.high,
    pair.high,
    pair.low,
    ...(safeExcludeId ? [safeExcludeId] : [])
  );

  rows.forEach(row => {
    db.prepare(`
      UPDATE friend_requests
      SET status = ?, updated_at = ?, responded_at = COALESCE(responded_at, ?), resolved_at = COALESCE(resolved_at, ?)
      WHERE id = ? AND status = 'pending'
    `).run(String(status || 'merged'), now, now, now, row.id);
  });
}

function getPeopleAll(userId) {
  const rows = db.prepare(`
    SELECT p.id, p.name, COALESCE(p.active, 1) AS active, COALESCE(p.is_owner, 0) AS is_owner,
           COALESCE(p.profile_kind, CASE WHEN COALESCE(p.is_owner, 0) = 1 THEN 'self' ELSE 'contact' END) AS profile_kind,
           p.phone, p.email, p.photo_url,
           pal.linked_user_id AS stable_linked_user_id,
           stable_u.name AS stable_linked_user_name, stable_u.email AS stable_linked_user_email,
           stable_u.google_photo_url AS stable_linked_user_google_photo_url,
           stable_u.profile_photo_url AS stable_linked_user_profile_photo_url,
           stable_u.profile_photo_mode AS stable_linked_user_profile_photo_mode,
           stable_u.profile_signature_text AS stable_linked_user_profile_signature_text,
           stable_u.profile_signature_vibe AS stable_linked_user_profile_signature_vibe,
           matched_u.id AS email_matched_user_id, matched_u.name AS email_matched_user_name,
           matched_u.email AS email_matched_user_email,
           matched_u.google_photo_url AS email_matched_user_google_photo_url,
           matched_u.profile_photo_url AS email_matched_user_profile_photo_url,
           matched_u.profile_photo_mode AS email_matched_user_profile_photo_mode,
           matched_u.profile_signature_text AS email_matched_user_profile_signature_text,
           matched_u.profile_signature_vibe AS email_matched_user_profile_signature_vibe,
           COALESCE(p.status, CASE WHEN COALESCE(p.active, 1) = 0 THEN 'inactive' ELSE 'active' END) AS status,
           p.deleted_at, p.deleted_label
    FROM people p
    LEFT JOIN person_app_links pal ON pal.owner_user_id = p.user_id AND pal.person_id = p.id
    LEFT JOIN users stable_u ON stable_u.id = pal.linked_user_id AND COALESCE(stable_u.status, 'active') <> 'deleted'
    LEFT JOIN users matched_u ON pal.linked_user_id IS NULL AND p.email IS NOT NULL AND trim(p.email) <> ''
      AND lower(matched_u.email) = lower(p.email) AND COALESCE(matched_u.status, 'active') <> 'deleted'
    WHERE p.user_id = ?
      AND COALESCE(p.status, CASE WHEN COALESCE(p.active, 1) = 0 THEN 'inactive' ELSE 'active' END) <> 'deleted'
    ORDER BY CASE WHEN COALESCE(p.profile_kind, CASE WHEN COALESCE(p.is_owner, 0) = 1 THEN 'self' ELSE 'contact' END) = 'self' THEN 0 ELSE 1 END,
             COALESCE(p.active, 1) DESC, p.name
  `).all(userId);

  const remoteIds = rows.map((row) => Number(row.stable_linked_user_id || row.email_matched_user_id || 0))
    .filter((id) => id > 0 && id !== Number(userId || 0));
  const friendshipMap = getFriendshipMapForUser(userId, remoteIds);
  const outgoingMap = getPendingOutgoingFriendRequestByPersonMap(userId, rows.map((row) => row.id));
  const incomingMap = getPendingIncomingFriendRequestMap(userId, remoteIds);
  return rows.map((person) => {
    const linkedUserId = Number(person.stable_linked_user_id || person.email_matched_user_id || 0) || null;
    const hasAppUser = !!linkedUserId && linkedUserId !== Number(userId || 0);
    const isSelf = isSelfPersonRow(person);
    const friendship = hasAppUser ? friendshipMap.get(linkedUserId) : null;
    const outgoingRequest = outgoingMap.get(Number(person.id || 0)) || null;
    const incomingRequest = !outgoingRequest && hasAppUser ? incomingMap.get(linkedUserId) : null;
    const friendshipActive = !!friendship;
    let friendshipState = 'none';
    if (friendshipActive) friendshipState = 'active';
    else if (outgoingRequest) friendshipState = 'pending_sent';
    else if (incomingRequest) friendshipState = 'pending_received';
    else if (hasAppUser) friendshipState = 'discoverable';
    const visibleSignatureText = isSelf || friendshipActive ?
      normalizeProfileSignatureText(person.stable_linked_user_profile_signature_text || person.email_matched_user_profile_signature_text || '') : '';
    // Frases prontas descontinuadas (8.0.28): campo legado segue armazenado,
    // mas nao e enviado como assinatura ou status na rede.
    const visibleSignatureVibe = '';
    return {
      ...person,
      is_self: isSelf,
      is_owner: isSelf ? 1 : 0,
      profile_kind: isSelf ? 'self' : 'contact',
      linked_user_id: linkedUserId,
      linked_user_name: person.stable_linked_user_name || person.email_matched_user_name || null,
      linked_user_email: normalizeEmail(person.stable_linked_user_email || person.email_matched_user_email || null),
      linked_user_photo_url: getEffectiveProfilePhoto({
        profile_photo_url: person.stable_linked_user_profile_photo_url || person.email_matched_user_profile_photo_url || '',
        google_photo_url: person.stable_linked_user_google_photo_url || person.email_matched_user_google_photo_url || '',
        profile_photo_mode: person.stable_linked_user_profile_photo_mode || person.email_matched_user_profile_photo_mode || 'default'
      }),
      discovery_via: person.stable_linked_user_id ? 'person_link' : (hasAppUser ? 'email_match' : null),
      has_app_user: hasAppUser,
      friendship_state: friendshipState,
      friendship_active: friendshipActive,
      outgoing_friend_request_id: outgoingRequest ? Number(outgoingRequest.id || 0) : null,
      incoming_friend_request_id: incomingRequest ? Number(incomingRequest.id || 0) : null,
      friendship_id: friendship ? Number(friendship.id || 0) : null,
      friendship: friendship || null,
      outgoing_friend_request: outgoingRequest,
      incoming_friend_request: incomingRequest,
      profile_signature_text: visibleSignatureText,
      profile_signature_vibe: visibleSignatureVibe,
      profile_signature_vibe_label: getProfileSignatureVibeMeta(visibleSignatureVibe)?.label || null,
      has_profile_signature: !!(visibleSignatureText || visibleSignatureVibe)
    };
  });
}

function upsertPushSubscription(userId, subscription) {
  const endpoint = String(subscription?.endpoint || '').trim();
  if (!endpoint) return false;

  const serialized = JSON.stringify(subscription);
  const now = nowIso();

  db.prepare(`
    INSERT INTO push_subscriptions (user_id, endpoint, subscription_json, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?)
    ON CONFLICT(endpoint) DO UPDATE SET
      user_id = excluded.user_id,
      subscription_json = excluded.subscription_json,
      updated_at = excluded.updated_at
  `).run(userId, endpoint, serialized, now, now);

  return true;
}

function removePushSubscriptionByEndpoint(endpoint) {
  const safeEndpoint = String(endpoint || '').trim();
  if (!safeEndpoint) return;

  db.prepare(`
    DELETE FROM push_subscriptions
    WHERE endpoint = ?
  `).run(safeEndpoint);
}

function removePushSubscriptionForUser(userId, endpoint) {
  const safeEndpoint = String(endpoint || '').trim();
  if (!safeEndpoint) return;

  db.prepare(`
    DELETE FROM push_subscriptions
    WHERE endpoint = ? AND user_id = ?
  `).run(safeEndpoint, userId);
}

function getPushSubscriptionsForUser(userId) {
  return db.prepare(`
    SELECT endpoint, subscription_json
    FROM push_subscriptions
    WHERE user_id = ?
    ORDER BY id DESC
  `).all(userId);
}

function getUsersWithPushSubscriptions() {
  return db.prepare(`
    SELECT DISTINCT user_id
    FROM push_subscriptions
    ORDER BY user_id ASC
  `).all().map(row => Number(row.user_id)).filter(Boolean);
}

function getScheduledPushLogs(userId, eventType, dateKey) {
  return db.prepare(`
    SELECT sequence_no, created_at
    FROM scheduled_push_logs
    WHERE user_id = ? AND event_type = ? AND date_key = ?
    ORDER BY sequence_no ASC, created_at ASC
  `).all(userId, eventType, dateKey);
}

function recordScheduledPushLog({ userId, eventType, dateKey, sequenceNo, payload = null }) {
  return db.prepare(`
    INSERT OR IGNORE INTO scheduled_push_logs (user_id, event_type, date_key, sequence_no, payload_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    userId,
    eventType,
    dateKey,
    sequenceNo,
    payload ? JSON.stringify(payload) : null,
    nowIso()
  );
}

function getZonedDateParts(timeZone, date = new Date()) {
  const formatter = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false
  });

  const mapped = formatter.formatToParts(date).reduce((acc, part) => {
    if (part.type !== 'literal') acc[part.type] = part.value;
    return acc;
  }, {});

  const year = Number(mapped.year || 0);
  const month = Number(mapped.month || 0);
  const day = Number(mapped.day || 0);
  const hour = Number(mapped.hour || 0);
  const minute = Number(mapped.minute || 0);
  const second = Number(mapped.second || 0);

  return {
    year,
    month,
    day,
    hour,
    minute,
    second,
    dateKey: `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`,
    minutesOfDay: (hour * 60) + minute
  };
}

function getCardStatementStatusForMonth(userId, month, year) {
  const cards = getVisibleCardsForMonth(userId, month, year);
  if (!cards.length) return [];

  const cardTotalsRows = db.prepare(`
    SELECT t.card_id, SUM(t.amount_cents) AS total_cents
    FROM transactions t
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE t.user_id = ?
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
    GROUP BY t.card_id
  `).all(userId, month, year, month, year);
  const cardTotalsMap = new Map(cardTotalsRows.map(row => [row.card_id, Number(row.total_cents || 0)]));

  const statementRows = db.prepare(`
    SELECT card_id, computed_due_date, override_due_date, paid_cents
    FROM card_statements
    WHERE user_id = ? AND month = ? AND year = ?
  `).all(userId, month, year);
  const statementByCard = new Map(statementRows.map(row => [row.card_id, row]));

  return cards.map(card => {
    const stmt = statementByCard.get(card.id);
    const computedDueDate = computeDueDate({ year, month, dueDay: card.due_day, holidayScope: card.holiday_scope || 'BR' });
    const dueDate = stmt?.override_due_date || stmt?.computed_due_date || computedDueDate;
    const totalCents = Number(cardTotalsMap.get(card.id) || 0);
    const paidCents = Number(stmt?.paid_cents || 0);
    const remainingCents = Math.max(0, totalCents - paidCents);

    return {
      card_id: card.id,
      card_name: card.name,
      due_date: dueDate,
      total_cents: totalCents,
      paid_cents: paidCents,
      remaining_cents: remainingCents,
      month,
      year
    };
  });
}

function getPendingDueTodayCardsForUser(userId, zonedToday) {
  const candidateMonths = [
    shiftMonth(zonedToday.year, zonedToday.month, -1),
    { year: zonedToday.year, month: zonedToday.month }
  ];

  const seen = new Set();
  const results = [];

  candidateMonths.forEach(ref => {
    getCardStatementStatusForMonth(userId, ref.month, ref.year).forEach(item => {
      if (!item.due_date || item.due_date !== zonedToday.dateKey) return;
      if (item.total_cents <= 0 || item.remaining_cents <= 0) return;

      const key = `${item.year}-${item.month}-${item.card_id}`;
      if (seen.has(key)) return;
      seen.add(key);
      results.push(item);
    });
  });

  return results.sort((a, b) => {
    if (a.year !== b.year) return a.year - b.year;
    if (a.month !== b.month) return a.month - b.month;
    return a.card_name.localeCompare(b.card_name, 'pt-BR', { sensitivity: 'base' });
  });
}

function buildDueTodayPushPayload(cards, zonedToday, sequenceNo = 1) {
  const totalRemaining = cards.reduce((sum, item) => sum + Number(item.remaining_cents || 0), 0);
  const uniqueRefs = Array.from(new Set(cards.map(item => `${item.year}-${item.month}`)));
  const href = uniqueRefs.length === 1
    ? `/summary/${cards[0].year}/${cards[0].month}`
    : '/geral';

  if (cards.length === 1) {
    const card = cards[0];
    const hasPartialPayment = Number(card.paid_cents || 0) > 0;
    const messageKey = hasPartialPayment
      ? (sequenceNo > 1 ? 'push.card_due_today.single.repeat.partial' : 'push.card_due_today.single.first.partial')
      : (sequenceNo > 1 ? 'push.card_due_today.single.repeat.expected' : 'push.card_due_today.single.first.expected');
    const fallbackTitle = sequenceNo > 1 ? 'Lembrete: sua fatura vence hoje' : 'Hoje vence sua fatura';
    const fallbackBody = hasPartialPayment
      ? `${card.card_name} vence hoje. Ainda faltam ${formatBRLFromCents(card.remaining_cents)} para fechar essa conta.`
      : `${card.card_name} vence hoje. O valor previsto é ${formatBRLFromCents(card.total_cents)}.`;
    const resolved = resolveCatalogText(messageKey, {
      cartao: card.card_name,
      valor_restante: formatBRLFromCents(card.remaining_cents),
      valor_total: formatBRLFromCents(card.total_cents)
    }, {
      fallbackTitle,
      fallbackBody
    });

    return {
      title: resolved.title,
      body: resolved.body,
      href,
      tag: `card-due-today:${zonedToday.dateKey}`
    };
  }

  const previewNames = cards.slice(0, 2).map(item => item.card_name).join(', ');
  const extraCount = cards.length > 2 ? ` e mais ${cards.length - 2}` : '';
  const messageKey = sequenceNo > 1 ? 'push.card_due_today.multi.repeat' : 'push.card_due_today.multi.first';
  const fallbackTitle = sequenceNo > 1 ? 'Lembrete: tem fatura vencendo hoje' : 'Hoje tem fatura vencendo';
  const fallbackBody = `${formatCountLabel(cards.length, 'fatura', 'faturas')} vencem hoje. Entre elas: ${previewNames}${extraCount}. Ainda faltam ${formatBRLFromCents(totalRemaining)} para quitar tudo no resumo.`;
  const resolved = resolveCatalogText(messageKey, {
    n_faturas: formatCountLabel(cards.length, 'fatura', 'faturas'),
    previsao_cartoes: `${previewNames}${extraCount}`,
    valor_total_pendente: formatBRLFromCents(totalRemaining)
  }, {
    fallbackTitle,
    fallbackBody
  });

  return {
    title: resolved.title,
    body: resolved.body,
    href,
    tag: `card-due-today:${zonedToday.dateKey}`
  };
}

async function sendPushNotificationToUser(userId, payload) {
  if (!isPushConfigured()) return { attempted: 0, sent: 0, failed: 0 };

  const subscriptions = getPushSubscriptionsForUser(userId);
  if (!subscriptions.length) return { attempted: 0, sent: 0, failed: 0 };

  const message = JSON.stringify({
    title: String(payload?.title || 'AcerttaPay'),
    body: payload?.body ? String(payload.body) : '',
    href: payload?.href ? String(payload.href) : '/notifications',
    tag: payload?.tag ? String(payload.tag) : undefined
  });

  let attempted = 0;
  let sent = 0;
  let failed = 0;

  await Promise.allSettled(subscriptions.map(async (row) => {
    attempted += 1;
    try {
      const parsedSubscription = JSON.parse(row.subscription_json);
      await webPush.sendNotification(parsedSubscription, message);
      sent += 1;
    } catch (err) {
      failed += 1;
      if (err?.statusCode === 404 || err?.statusCode === 410) {
        removePushSubscriptionByEndpoint(row.endpoint);
        return;
      }

      console.error('Erro ao enviar push notification:', err?.message || err);
    }
  }));

  return { attempted, sent, failed };
}

async function runCardDueTodayPushSweep() {
  if (scheduledDuePushSweepRunning) return;

  const pushConfig = getCardDueTodayPushRuntimeConfig();
  if (!isPushConfigured() || !pushConfig.duePushEnabled || pushConfig.maxSendsPerDay <= 0) return;

  scheduledDuePushSweepRunning = true;

  try {
    const zonedNow = getZonedDateParts(pushConfig.timezone);
    const firstSendMinute = (pushConfig.hour * 60) + pushConfig.minute;
    if (zonedNow.minutesOfDay < firstSendMinute) {
      return;
    }

    const users = getUsersWithPushSubscriptions();
    for (const userId of users) {
      if (!isUserNotificationGroupEnabled(userId, 'card_due_today')) continue;

      const cardsDueToday = getPendingDueTodayCardsForUser(userId, zonedNow);
      if (!cardsDueToday.length) continue;

      const logs = getScheduledPushLogs(userId, 'card_due_today', zonedNow.dateKey);
      const nextSequenceNo = logs.length + 1;
      if (nextSequenceNo > pushConfig.maxSendsPerDay) continue;

      if (logs.length) {
        if (pushConfig.repeatIntervalMinutes <= 0) continue;

        const lastSentAt = dayjs(logs[logs.length - 1].created_at);
        if (!lastSentAt.isValid()) continue;
        if (dayjs().diff(lastSentAt, 'minute') < pushConfig.repeatIntervalMinutes) continue;
      }

      const payload = buildDueTodayPushPayload(cardsDueToday, zonedNow, nextSequenceNo);
      const result = await sendPushNotificationToUser(userId, payload);
      if (result.sent > 0) {
        recordScheduledPushLog({
          userId,
          eventType: 'card_due_today',
          dateKey: zonedNow.dateKey,
          sequenceNo: nextSequenceNo,
          payload
        });
      }
    }
  } catch (err) {
    console.error('Falha ao executar varredura de push de vencimento:', err?.message || err);
  } finally {
    scheduledDuePushSweepRunning = false;
  }
}

function startCardDueTodayPushScheduler() {
  restartCardDueTodayPushScheduler();
}

function queuePushNotification(userId, payload) {
  if (!isPushConfigured()) return;

  Promise.resolve()
    .then(() => sendPushNotificationToUser(userId, payload))
    .catch(err => console.error('Falha ao disparar push notification:', err?.message || err));
}

function createNotification({ userId, type, title, body = null, href = null, relatedType = null, relatedId = null, groupKey = null, messageKey = null, messageVariables = null }) {
  const targetUser = getUserRecord(userId, { includeDeleted: false });
  if (!targetUser) return null;

  const resolvedMessage = messageKey
    ? resolveCatalogText(messageKey, messageVariables || {}, { fallbackTitle: title, fallbackBody: body })
    : null;
  const finalTitle = resolvedMessage?.title || title;
  const finalBody = resolvedMessage?.body || body;

  const resolvedGroupKey = resolveNotificationPreferenceGroupKey({ groupKey, type, title: finalTitle, relatedType });
  if (resolvedGroupKey && !isUserNotificationGroupEnabled(targetUser.id, resolvedGroupKey)) {
    return null;
  }

  const result = db.prepare(`
    INSERT INTO notifications (user_id, type, title, body, href, is_read, related_type, related_id, created_at)
    VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)
  `).run(targetUser.id, type, finalTitle, finalBody, href, relatedType, relatedId, nowIso());

  const pushTag = relatedType && relatedId ? `${relatedType}:${relatedId}` : `${type}:${result.lastInsertRowid || nowIso()}`;
  // O push deve sempre resolver o estado ATUAL do recurso ao ser aberto.
  // O href antigo continua gravado apenas para auditoria e compatibilidade.
  queuePushNotification(targetUser.id, { title: finalTitle, body: finalBody,
    href: `/notifications/${result.lastInsertRowid}/open`, tag: pushTag });

  return result;
}

const purchaseAttentionService = createPurchaseAttentionService({
  db,
  nowIso,
  formatBRLFromCents,
  createNotification,
  isUserNotificationGroupEnabled,
  getAutomaticAlertScheduleRuntimeConfig,
  getZonedDateParts,
  getScheduledPushLogs,
  recordScheduledPushLog
});

function runUnassignedPurchaseDiscovery(options = {}) {
  return purchaseAttentionService.runUnassignedPurchaseDiscovery(options);
}

function queueUnassignedPurchaseDiscovery(userId) {
  const safeUserId = Number(userId || 0);
  if (!safeUserId) return;
  setImmediate(() => {
    try { runUnassignedPurchaseDiscovery({ userIds: [safeUserId] }); }
    catch (error) { console.error('[purchase-attention] Falha no aviso imediato:', error?.message || error); }
  });
}

async function runPurchaseAttentionSweep(options = {}) {
  if (purchaseAttentionSweepRunning) return null;
  purchaseAttentionSweepRunning = true;
  try {
    return await purchaseAttentionService.runPurchaseAttentionSweep(options);
  } finally {
    purchaseAttentionSweepRunning = false;
  }
}

function normalizeDateAlertUserIds(userIds = null) {
  const ids = Array.isArray(userIds) ? userIds : userIds == null ? [] : [userIds];
  const unique = [...new Set(ids.map((value) => Number(value || 0)).filter((id) => id > 0))];
  return unique.length ? unique : null;
}

function getUsersWithMonthlyFinanceAlertCandidates(month, year) {
  const safeMonth = Number(month || 0);
  const safeYear = Number(year || 0);
  if (!safeMonth || !safeYear) return [];

  const previous = getPreviousMonthYear(safeMonth, safeYear);
  const targetPrefix = `${safeYear}-${String(safeMonth).padStart(2, '0')}`;
  const rows = db.prepare(`
    SELECT DISTINCT user_id
    FROM monthly_finances
    WHERE (month = ? AND year = ?) OR (month = ? AND year = ?)
    UNION
    SELECT DISTINCT mf.user_id
    FROM monthly_finance_items fi
    JOIN monthly_finances mf ON mf.id = fi.finance_id AND mf.user_id = fi.user_id
    WHERE substr(COALESCE(fi.item_date, ''), 1, 7) = ?
    ORDER BY user_id ASC
  `).all(safeMonth, safeYear, previous.month, previous.year, targetPrefix);

  return rows.map((row) => Number(row.user_id || 0)).filter(Boolean);
}

function materializeMonthlyFinanceStructureForUsers(userIds, month, year) {
  const normalizedUserIds = normalizeDateAlertUserIds(userIds) || [];
  normalizedUserIds.forEach((userId) => {
    ensureMonthlyFinanceScaffold(userId, Number(month), Number(year));
    syncMonthlyFinanceCarryForward(userId, Number(month), Number(year));
  });
}

function getMonthlyFinanceBucketsForDate(dateKey, { userIds = null, month = null, year = null } = {}) {
  const safeDateKey = String(dateKey || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(safeDateKey)) return new Map();

  const safeYear = Number(year || safeDateKey.slice(0, 4));
  const safeMonth = Number(month || safeDateKey.slice(5, 7));
  if (!safeYear || !safeMonth) return new Map();

  const filteredUserIds = normalizeDateAlertUserIds(userIds);
  const userFilterSql = filteredUserIds ? ` AND mf.user_id IN (${filteredUserIds.map(() => '?').join(', ')})` : '';

  const fixedRows = db.prepare(`
    SELECT mf.id AS finance_id, mf.user_id, mf.type, mf.description, mf.amount_cents,
           mf.day_of_month, mf.schedule_kind, mf.is_paid
    FROM monthly_finances mf
    WHERE mf.month = ?
      AND mf.year = ?
      AND mf.amount_mode = 'fixed'
      AND COALESCE(mf.amount_cents, 0) > 0
      AND COALESCE(mf.day_of_month, 0) > 0
      ${userFilterSql}
    ORDER BY mf.id ASC
  `).all(safeMonth, safeYear, ...(filteredUserIds || []));

  const itemRows = db.prepare(`
    SELECT fi.id AS item_id, fi.finance_id, fi.user_id, fi.item_date, fi.item_source,
           fi.amount_cents, fi.is_paid, mf.type, mf.description
    FROM monthly_finance_items fi
    JOIN monthly_finances mf ON mf.id = fi.finance_id AND mf.user_id = fi.user_id
    WHERE mf.month = ?
      AND mf.year = ?
      AND mf.amount_mode = 'variable'
      AND fi.item_date = ?
      AND COALESCE(fi.amount_cents, 0) > 0
      ${userFilterSql}
    ORDER BY fi.id ASC
  `).all(safeMonth, safeYear, safeDateKey, ...(filteredUserIds || []));

  const buckets = new Map();
  const append = (userId, type, payload) => {
    const safeUserId = Number(userId || 0);
    const safeType = normalizeFinanceType(type);
    if (!safeUserId || !safeType) return;
    if (!buckets.has(safeUserId)) {
      buckets.set(safeUserId, { userId: safeUserId, income: [], expense: [] });
    }
    buckets.get(safeUserId)[safeType].push(payload);
  };

  fixedRows.forEach((row) => {
    const effectiveDate = computeMonthlyFinanceEffectiveDate(safeYear, safeMonth, row.day_of_month);
    if (effectiveDate !== safeDateKey) return;
    if (normalizeFinanceType(row.type) === 'expense' && normalizeFinancePaidFlag(row.is_paid) === 1) return;

    append(row.user_id, row.type, {
      source_kind: 'fixed_finance',
      source_ref: String(row.finance_id),
      finance_id: Number(row.finance_id || 0) || null,
      finance_item_id: null,
      description: String(row.description || '').trim() || (normalizeFinanceType(row.type) === 'income' ? 'entrada do mês' : 'saída do mês'),
      amount_cents: Math.max(0, Number(row.amount_cents || 0) || 0),
      schedule_kind: resolveFinanceScheduleKind(row)
    });
  });

  itemRows.forEach((row) => {
    if (normalizeFinanceType(row.type) === 'expense' && normalizeFinancePaidFlag(row.is_paid) === 1) return;
    append(row.user_id, row.type, {
      source_kind: 'variable_item',
      source_ref: String(row.item_id),
      finance_id: Number(row.finance_id || 0) || null,
      finance_item_id: Number(row.item_id || 0) || null,
      description: String(row.item_source || row.description || '').trim() || (normalizeFinanceType(row.type) === 'income' ? 'entrada do mês' : 'saída do mês'),
      amount_cents: Math.max(0, Number(row.amount_cents || 0) || 0),
      schedule_kind: normalizeFinanceType(row.type) === 'income' ? 'receive' : 'pay'
    });
  });

  return buckets;
}

function hasMonthlyFinanceAlertLog({ userId, sourceKind, sourceRef, type, dateKey }) {
  const safeUserId = Number(userId || 0);
  const safeType = normalizeFinanceType(type);
  const safeDateKey = String(dateKey || '').trim();
  const safeSourceKind = String(sourceKind || '').trim();
  const safeSourceRef = String(sourceRef || '').trim();
  if (!safeUserId || !safeType || !safeSourceKind || !safeSourceRef || !/^\d{4}-\d{2}-\d{2}$/.test(safeDateKey)) return false;

  const row = db.prepare(`
    SELECT id
    FROM monthly_finance_alert_logs
    WHERE user_id = ? AND source_kind = ? AND source_ref = ? AND type = ? AND date_key = ?
    LIMIT 1
  `).get(safeUserId, safeSourceKind, safeSourceRef, safeType, safeDateKey);

  return !!row;
}

function recordMonthlyFinanceAlertLog({ userId, sourceKind, sourceRef, type, dateKey, payload = null }) {
  const safeUserId = Number(userId || 0);
  const safeType = normalizeFinanceType(type);
  const safeDateKey = String(dateKey || '').trim();
  const safeSourceKind = String(sourceKind || '').trim();
  const safeSourceRef = String(sourceRef || '').trim();
  if (!safeUserId || !safeType || !safeSourceKind || !safeSourceRef || !/^\d{4}-\d{2}-\d{2}$/.test(safeDateKey)) return false;

  const info = db.prepare(`
    INSERT OR IGNORE INTO monthly_finance_alert_logs (user_id, source_kind, source_ref, type, date_key, payload_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(safeUserId, safeSourceKind, safeSourceRef, safeType, safeDateKey, payload ? JSON.stringify(payload) : null, nowIso());

  return Number(info.changes || 0) > 0;
}

async function deliverMonthlyFinanceDateAlertsForDate(dateKey, { userIds = null } = {}) {
  const safeDateKey = String(dateKey || '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(safeDateKey)) return 0;

  const safeYear = Number(safeDateKey.slice(0, 4));
  const safeMonth = Number(safeDateKey.slice(5, 7));
  let candidateUserIds = normalizeDateAlertUserIds(userIds);
  if (!candidateUserIds) {
    candidateUserIds = getUsersWithMonthlyFinanceAlertCandidates(safeMonth, safeYear);
  }
  if (!candidateUserIds || !candidateUserIds.length) return 0;

  materializeMonthlyFinanceStructureForUsers(candidateUserIds, safeMonth, safeYear);
  const buckets = getMonthlyFinanceBucketsForDate(safeDateKey, { userIds: candidateUserIds, month: safeMonth, year: safeYear });
  let deliveredCount = 0;

  candidateUserIds.forEach((userId) => {
    const bucket = buckets.get(userId) || { income: [], expense: [] };

    ['income', 'expense'].forEach((type) => {
      const freshItems = (Array.isArray(bucket[type]) ? bucket[type] : []).filter((item) => !hasMonthlyFinanceAlertLog({
        userId,
        sourceKind: item.source_kind,
        sourceRef: item.source_ref,
        type,
        dateKey: safeDateKey
      }));

      if (!freshItems.length) return;

      const payload = buildMonthlyFinanceDateNotificationPayload(type, freshItems, {
        year: safeYear,
        month: safeMonth,
        dateKey: safeDateKey
      });

      const result = createNotification({
        userId,
        type: 'monthly_finance_date',
        title: payload.title,
        body: payload.body,
        href: payload.href,
        relatedType: 'monthly_finance',
        relatedId: freshItems.length === 1
          ? Number(freshItems[0].finance_item_id || freshItems[0].finance_id || 0) || null
          : null,
        groupKey: 'finance_date_alerts'
      });

      if (result) {
        freshItems.forEach((item) => {
          recordMonthlyFinanceAlertLog({
            userId,
            sourceKind: item.source_kind,
            sourceRef: item.source_ref,
            type,
            dateKey: safeDateKey,
            payload: {
              amountCents: item.amount_cents,
              description: item.description,
              scheduleKind: item.schedule_kind
            }
          });
        });
        deliveredCount += 1;
      }
    });
  });

  return deliveredCount;
}

async function runMonthlyFinanceDateAlertSweep() {
  const config = getMonthlyFinanceDateAlertRuntimeConfig();
  if (!config.enabled || scheduledMonthlyFinanceAlertSweepRunning) return;
  scheduledMonthlyFinanceAlertSweepRunning = true;

  try {
    const config = getMonthlyFinanceDateAlertRuntimeConfig();
    const now = dayjs().tz(config.timezone || 'America/Sao_Paulo');
    const scheduledAt = now.startOf('day').hour(config.hour || 8).minute(config.minute || 0);
    const dateKey = now.format('YYYY-MM-DD');
    if (now.isBefore(scheduledAt)) return;
    await deliverMonthlyFinanceDateAlertsForDate(dateKey);
  } catch (error) {
    console.error('Falha no sweep das datas do mês:', error?.message || error);
  } finally {
    scheduledMonthlyFinanceAlertSweepRunning = false;
  }
}

async function runDateDrivenAlertSweep() {
  await runMonthlyFinanceDateAlertSweep();
}

function getNotificationCountsForUser(userId) {
  const row = db.prepare(`
    SELECT
      SUM(CASE WHEN is_read = 0 THEN 1 ELSE 0 END) AS unread,
      SUM(CASE WHEN is_read = 1 THEN 1 ELSE 0 END) AS read
    FROM notifications
    WHERE user_id = ?
  `).get(userId) || {};
  return {
    unread: Number(row.unread || 0),
    read: Number(row.read || 0)
  };
}

// Fonte unica de navegacao tanto para o sino quanto para /notifications/:id/open.
const notificationNavigationService = createNotificationNavigationService({
  repository: createNotificationNavigationRepository({ db })
});

function getRecentNotificationsPreview(userId, limit = 6) {
  const safeLimit = Math.max(1, Math.min(Number(limit) || 6, 10));
  return db.prepare(`
    SELECT *
    FROM notifications
    WHERE user_id = ?
    ORDER BY created_at DESC, id DESC
    LIMIT ?
  `).all(userId, safeLimit).map((notification) => ({
    ...notification,
    actionHref: notificationNavigationService.resolve(notification, userId).href
  }));
}

function getNotificationForUser(notificationId, userId) {
  return db.prepare(`
    SELECT *
    FROM notifications
    WHERE id = ? AND user_id = ?
    LIMIT 1
  `).get(notificationId, userId);
}

function markNotificationAsRead(notificationId, userId) {
  return db.prepare(`
    UPDATE notifications
    SET is_read = 1, read_at = COALESCE(read_at, ?)
    WHERE id = ? AND user_id = ? AND is_read = 0
  `).run(nowIso(), notificationId, userId);
}

function deleteNotificationForUser(notificationId, userId) {
  return db.prepare(`
    DELETE FROM notifications
    WHERE id = ? AND user_id = ?
  `).run(notificationId, userId);
}

function markAllNotificationsAsRead(userId) {
  return db.prepare(`
    UPDATE notifications
    SET is_read = 1, read_at = COALESCE(read_at, ?)
    WHERE user_id = ? AND is_read = 0
  `).run(nowIso(), userId);
}

function clearReadNotifications(userId) {
  return db.prepare(`
    DELETE FROM notifications
    WHERE user_id = ? AND is_read = 1
  `).run(userId);
}



function deleteTransactionsAndAllocations(userId, rows) {
  const uniqueRows = Array.from(new Map(
    (rows || [])
      .map(row => ({ id: Number(row.id), import_id: row.import_id ? Number(row.import_id) : null }))
      .filter(row => row.id)
      .map(row => [row.id, row])
  ).values());

  if (!uniqueRows.length) return 0;

  const deleteAllocation = db.prepare("DELETE FROM allocations WHERE transaction_id = ? AND user_id = ?");
  const deleteTransaction = db.prepare("DELETE FROM transactions WHERE id = ? AND user_id = ?");
  const deleteImportOverwriteEventsForTransaction = db.prepare("DELETE FROM import_overwrite_events WHERE transaction_id = ? AND user_id = ?");
  const deleteImportOverwriteEventsForImport = db.prepare("DELETE FROM import_overwrite_events WHERE import_id = ? AND user_id = ?");
  const hasTransactionsForImport = db.prepare(`
    SELECT 1
    FROM transactions
    WHERE import_id = ? AND user_id = ?
    LIMIT 1
  `);
  const deleteImportIfEmpty = db.prepare(`
    DELETE FROM imports
    WHERE id = ? AND user_id = ?
      AND NOT EXISTS (
        SELECT 1 FROM transactions t
        WHERE t.import_id = imports.id AND t.user_id = imports.user_id
      )
  `);

  db.transaction((items) => {
    const importIds = new Set();

    items.forEach(item => {
      deleteImportOverwriteEventsForTransaction.run(item.id, userId);
      deleteAllocation.run(item.id, userId);
      deleteTransaction.run(item.id, userId);
      if (item.import_id) importIds.add(item.import_id);
    });

    importIds.forEach(importId => {
      if (!hasTransactionsForImport.get(importId, userId)) {
        deleteImportOverwriteEventsForImport.run(importId, userId);
        deleteImportIfEmpty.run(importId, userId);
      }
    });
  })(uniqueRows);

  return uniqueRows.length;
}

function getTransactionScopeRow(userId, txnId) {
  return db.prepare(`
    SELECT t.id, t.import_id, t.description, t.amount_cents, t.card_id, t.recurring_rule_id, t.parent_txn_id, t.purchase_category_id,
           COALESCE(t.due_month, i.month) AS month,
           COALESCE(t.due_year, i.year) AS year
    FROM transactions t
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE t.id = ? AND t.user_id = ?
  `).get(txnId, userId);
}


// Resolve a transaction from its owner, not from a bank ID, guessed month or a shared name.
// Notifications created while the local transaction is not yet committed use their existing fallback.
function getOwnedTransactionMonthHref(userId, txnId, fallback = null) {
  const id = Number(txnId);
  if (!Number.isSafeInteger(id) || id < 1) return fallback;
  return buildMonthTransactionHref(getTransactionScopeRow(userId, id)) || fallback;
}

function getImportOverwriteTargetRow(userId, txnId) {
  return db.prepare(`
    SELECT t.id, t.user_id, t.import_id, t.card_id, t.txn_date, t.description, t.amount_cents, t.card_number, t.raw_json,
           t.due_month, t.due_year, t.parent_txn_id, t.recurring_rule_id, t.purchase_category_id, t.created_at,
           COALESCE(t.due_month, i.month) AS month,
           COALESCE(t.due_year, i.year) AS year,
           pc.name AS purchase_category_name
    FROM transactions t
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    LEFT JOIN purchase_categories pc ON pc.id = t.purchase_category_id AND pc.user_id = t.user_id
    WHERE t.id = ? AND t.user_id = ?
  `).get(txnId, userId);
}

function buildImportOverwriteAuditSnapshot(userId, txnRow, extra = {}) {
  if (!txnRow || !txnRow.id) return null;
  const allocations = getAllocationRowsByTransactionIds(userId, [txnRow.id]).get(Number(txnRow.id || 0)) || [];
  return {
    transaction: {
      id: Number(txnRow.id || 0),
      user_id: Number(txnRow.user_id || userId),
      import_id: Number(txnRow.import_id || 0) || null,
      card_id: Number(txnRow.card_id || 0) || null,
      txn_date: String(txnRow.txn_date || '').trim() || null,
      description: String(txnRow.description || '').trim() || null,
      amount_cents: Number(txnRow.amount_cents || 0),
      card_number: normalizeImportCardNumber(txnRow.card_number) || null,
      raw_json: txnRow.raw_json || null,
      due_month: Number(txnRow.due_month || 0) || null,
      due_year: Number(txnRow.due_year || 0) || null,
      month: Number(txnRow.month || 0) || null,
      year: Number(txnRow.year || 0) || null,
      purchase_category_id: Number(txnRow.purchase_category_id || 0) || null,
      purchase_category_name: String(txnRow.purchase_category_name || '').trim() || null,
      parent_txn_id: Number(txnRow.parent_txn_id || 0) || null,
      recurring_rule_id: Number(txnRow.recurring_rule_id || 0) || null,
      created_at: txnRow.created_at || null
    },
    allocations,
    ...extra
  };
}

function getFutureScopeFlagsForTransactions(userId, rows, currentMonth, currentYear) {
  const safeRows = Array.isArray(rows) ? rows : [];
  const safeUserId = Number(userId || 0);
  const month = Number(currentMonth || 0);
  const year = Number(currentYear || 0);
  const futureInstallmentTxnIds = new Set();
  const futureAllocationTxnIds = new Set();
  if (!safeUserId || !month || !year || !safeRows.length) {
    return { futureInstallmentTxnIds, futureAllocationTxnIds };
  }

  const rootIds = Array.from(new Set(safeRows
    .map((row) => Number(row?.parent_txn_id || row?.id || 0))
    .filter((value) => Number.isInteger(value) && value > 0)));

  if (rootIds.length) {
    const marks = rootIds.map(() => '?').join(',');
    const futureRoots = new Set(db.prepare(`
      SELECT DISTINCT COALESCE(parent_txn_id, id) AS root_id
      FROM transactions
      WHERE user_id = ?
        AND COALESCE(parent_txn_id, id) IN (${marks})
        AND due_year IS NOT NULL
        AND due_month IS NOT NULL
        AND (due_year > ? OR (due_year = ? AND due_month > ?))
    `).all(safeUserId, ...rootIds, year, year, month).map((row) => Number(row.root_id || 0)));

    safeRows.forEach((row) => {
      const rootId = Number(row?.parent_txn_id || row?.id || 0);
      if (!futureRoots.has(rootId)) return;
      const txnId = Number(row?.id || 0);
      if (txnId) {
        futureInstallmentTxnIds.add(txnId);
        futureAllocationTxnIds.add(txnId);
      }
    });
  }

  const txnIds = safeRows.map((row) => Number(row?.id || 0)).filter((value) => Number.isInteger(value) && value > 0);
  if (txnIds.length) {
    try {
      const marks = txnIds.map(() => '?').join(',');
      const pluggyRows = db.prepare(`
        SELECT DISTINCT pfl.local_txn_id
        FROM pluggy_financial_links pfl
        JOIN pluggy_installment_members m
          ON m.user_id = pfl.user_id
         AND m.item_id = pfl.item_id
         AND m.account_id = pfl.account_id
         AND m.transaction_id = pfl.transaction_id
        JOIN pluggy_installment_groups g ON g.id = m.group_id
        WHERE pfl.user_id = ?
          AND pfl.state = 'active'
          AND pfl.local_txn_id IN (${marks})
          AND COALESCE(g.total_installments, m.total_installments, 0) > 1
          AND (
            m.installment_number IS NULL
            OR m.installment_number < COALESCE(g.total_installments, m.total_installments, 0)
          )
      `).all(safeUserId, ...txnIds);
      pluggyRows.forEach((row) => {
        const txnId = Number(row.local_txn_id || 0);
        if (txnId) futureAllocationTxnIds.add(txnId);
      });
    } catch (_) {
      // Bancos antigos ou schemas mínimos de teste podem não ter os grupos Pluggy.
    }
  }

  return { futureInstallmentTxnIds, futureAllocationTxnIds };
}

function hasFutureInstallments(userId, txnRow) {
  if (!txnRow) return false;
  const currentMonth = Number(txnRow.month || 0);
  const currentYear = Number(txnRow.year || 0);
  const rootId = Number(txnRow.parent_txn_id || txnRow.id || 0);
  if (!rootId || !currentMonth || !currentYear) return false;

  return !!db.prepare(`
    SELECT 1
    FROM transactions t
    WHERE t.user_id = ?
      AND (t.id = ? OR t.parent_txn_id = ?)
      AND t.due_year IS NOT NULL
      AND t.due_month IS NOT NULL
      AND (
        t.due_year > ? OR
        (t.due_year = ? AND t.due_month > ?)
      )
    LIMIT 1
  `).get(userId, rootId, rootId, currentYear, currentYear, currentMonth);
}

function getInstallmentScopeRows(userId, txnRow, scope = 'single') {
  if (!txnRow) return [];

  const normalizedScope = String(scope || 'single').trim().toLowerCase();
  if (normalizedScope !== 'future') {
    return [txnRow];
  }

  const currentMonth = Number(txnRow.month || 0);
  const currentYear = Number(txnRow.year || 0);
  const rootId = Number(txnRow.parent_txn_id || txnRow.id || 0);
  if (!rootId || !currentMonth || !currentYear) {
    return [txnRow];
  }

  const rows = db.prepare(`
    SELECT t.id, t.import_id, t.description, t.amount_cents, t.card_id, t.recurring_rule_id, t.parent_txn_id, t.purchase_category_id,
           COALESCE(t.due_month, i.month) AS month,
           COALESCE(t.due_year, i.year) AS year
    FROM transactions t
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE t.user_id = ?
      AND (t.id = ? OR t.parent_txn_id = ?)
      AND (
        COALESCE(t.due_year, i.year) > ? OR
        (COALESCE(t.due_year, i.year) = ? AND COALESCE(t.due_month, i.month) >= ?)
      )
    ORDER BY COALESCE(t.due_year, i.year) ASC, COALESCE(t.due_month, i.month) ASC, t.id ASC
  `).all(userId, rootId, rootId, currentYear, currentYear, currentMonth);

  return rows.length ? rows : [txnRow];
}

function getRecurringCategoryScopeRows(userId, txnRow, scope = 'single') {
  if (!txnRow) return [];

  const normalizedScope = String(scope || 'single').trim().toLowerCase();
  const recurringRuleId = Number(txnRow.recurring_rule_id || 0);
  const currentMonth = Number(txnRow.month || 0);
  const currentYear = Number(txnRow.year || 0);
  if (normalizedScope !== 'future' || !recurringRuleId || !currentMonth || !currentYear) {
    return [txnRow];
  }

  const rows = db.prepare(`
    SELECT t.id, t.import_id, t.description, t.amount_cents, t.card_id, t.recurring_rule_id, t.parent_txn_id, t.purchase_category_id,
           COALESCE(t.due_month, i.month) AS month,
           COALESCE(t.due_year, i.year) AS year
    FROM transactions t
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE t.user_id = ?
      AND t.recurring_rule_id = ?
      AND (
        COALESCE(t.due_year, i.year) > ? OR
        (COALESCE(t.due_year, i.year) = ? AND COALESCE(t.due_month, i.month) >= ?)
      )
    ORDER BY COALESCE(t.due_year, i.year) ASC, COALESCE(t.due_month, i.month) ASC, t.id ASC
  `).all(userId, recurringRuleId, currentYear, currentYear, currentMonth);

  return rows.length ? rows : [txnRow];
}

function getPurchaseCategoryScopeRows(userId, txnRow, scope = 'single') {
  if (!txnRow) return [];
  // Category changes on imported purchases are financial edits: this month only.
  if (Number(txnRow.import_id || 0) > 0) return [txnRow];
  if (Number(txnRow.recurring_rule_id || 0) > 0) {
    return getRecurringCategoryScopeRows(userId, txnRow, scope);
  }
  return getInstallmentScopeRows(userId, txnRow, scope);
}

function normalizeTxnIds(value) {
  const raw = Array.isArray(value) ? value : [value];
  return Array.from(new Set(raw.map(item => Number(item)).filter(Number.isInteger).filter(item => item > 0)));
}

function getTransactionScopeRowsByIds(userId, txnIds) {
  return normalizeTxnIds(txnIds)
    .map(txnId => getTransactionScopeRow(userId, txnId))
    .filter(Boolean);
}

function dedupeTxnRows(rows) {
  const byId = new Map();
  (rows || []).forEach(row => {
    if (!row || !row.id) return;
    if (!byId.has(row.id)) byId.set(row.id, row);
  });
  return Array.from(byId.values()).sort((a, b) => {
    const yearDiff = Number(a.year || 0) - Number(b.year || 0);
    if (yearDiff !== 0) return yearDiff;
    const monthDiff = Number(a.month || 0) - Number(b.month || 0);
    if (monthDiff !== 0) return monthDiff;
    return Number(a.id || 0) - Number(b.id || 0);
  });
}

function collectScopedTxnRows(userId, sourceRows, scope = 'single') {
  const scopedRows = [];
  (sourceRows || []).forEach(row => {
    getInstallmentScopeRows(userId, row, scope).forEach(target => scopedRows.push(target));
  });
  return dedupeTxnRows(scopedRows);
}

function hasFutureAllocationScope(userId, txnRow) {
  if (!txnRow) return false;
  if (hasFutureInstallments(userId, txnRow)) return true;
  try {
    return !!pluggyInstallmentService?.enabled && !!pluggyInstallmentService.hasFutureForLocalTxn(userId, txnRow.id);
  } catch (_) {
    return false;
  }
}

function getAllocationScopeRows(userId, txnRow, scope = 'single') {
  if (!txnRow) return [];
  const normalizedScope = String(scope || 'single').trim().toLowerCase();
  if (normalizedScope !== 'future') return [txnRow];

  try {
    if (pluggyInstallmentService?.enabled && pluggyInstallmentService.groupForLocalTxn(userId, txnRow.id)) {
      const rows = pluggyInstallmentService.localScopeRows(userId, txnRow.id);
      return rows && rows.length ? rows : [txnRow];
    }
  } catch (_) {
    // Fall through to the manual installment chain.
  }
  return getInstallmentScopeRows(userId, txnRow, normalizedScope);
}

function collectScopedAllocationTxnRows(userId, sourceRows, scope = 'single') {
  const scopedRows = [];
  (sourceRows || []).forEach((row) => {
    getAllocationScopeRows(userId, row, scope).forEach((target) => scopedRows.push(target));
  });
  return dedupeTxnRows(scopedRows);
}

function savePluggyInstallmentRuleFromPlan(userId, sourceRow, allocationPlan, applyScope) {
  if (!sourceRow || String(applyScope || 'single').toLowerCase() !== 'future') return null;
  if (!pluggyInstallmentService?.enabled) return null;
  const group = pluggyInstallmentService.groupForLocalTxn(userId, sourceRow.id);
  if (!group) return null;
  const sourceShareMap = allocationPlan?.shareMapsByTxnId?.get(Number(sourceRow.id)) || {};
  return pluggyInstallmentService.saveAllocationRule(userId, sourceRow.id, {
    personIds: allocationPlan?.personIds || [],
    splitMode: allocationPlan?.splitMode || 'equal',
    shareMap: sourceShareMap
  });
}

function collectScopedCategoryTxnRows(userId, sourceRows, scope = 'single') {
  const scopedRows = [];
  (sourceRows || []).forEach((row) => {
    getPurchaseCategoryScopeRows(userId, row, scope).forEach((target) => scopedRows.push(target));
  });
  return dedupeTxnRows(scopedRows);
}

function applyPurchaseCategoryToTransactions(userId, rows, purchaseCategoryId, { includeFutureRecurring = false } = {}) {
  const safeRows = dedupeTxnRows(rows);
  if (!safeRows.length) return 0;

  const updateTxn = db.prepare(`
    UPDATE transactions
    SET purchase_category_id = ?
    WHERE user_id = ? AND id = ?
  `);
  const updateRecurringRule = db.prepare(`
    UPDATE recurring_rules
    SET purchase_category_id = ?, updated_at = ?
    WHERE user_id = ? AND id = ?
  `);

  let affected = 0;
  db.transaction(() => {
    safeRows.forEach((row) => {
      affected += updateTxn.run(purchaseCategoryId, userId, row.id).changes || 0;
    });

    if (includeFutureRecurring) {
      const recurringRuleIds = Array.from(new Set(safeRows.map((row) => Number(row.recurring_rule_id || 0)).filter((value) => Number.isInteger(value) && value > 0)));
      recurringRuleIds.forEach((ruleId) => {
        updateRecurringRule.run(purchaseCategoryId, nowIso(), userId, ruleId);
      });
    }
  })();

  return affected;
}


function getInstallmentChainRows(userId, txnRow) {
  if (!txnRow) return [];
  const rootId = Number(txnRow.parent_txn_id || txnRow.parentTxnId || txnRow.id || 0);
  if (!rootId) return [];

  return db.prepare(`
    SELECT t.id, t.import_id, t.description, t.amount_cents, t.card_id, t.recurring_rule_id, t.parent_txn_id, t.purchase_category_id, t.raw_json,
           COALESCE(t.due_month, i.month) AS month,
           COALESCE(t.due_year, i.year) AS year
    FROM transactions t
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE t.user_id = ?
      AND (t.id = ? OR t.parent_txn_id = ?)
    ORDER BY COALESCE(t.due_year, i.year) ASC, COALESCE(t.due_month, i.month) ASC, t.id ASC
  `).all(userId, rootId, rootId).map((row) => ({
    ...row,
    installment: resolveImportInstallmentMeta({
      rawJson: row.raw_json,
      description: row.description,
      amountCents: row.amount_cents
    })
  }));
}

function formatInstallmentDescription(baseDescription, position, total) {
  const cleanBase = normalizeImportInstallmentBaseDescription(baseDescription);
  const normalizedTotal = Math.max(1, Number(total || 1));
  const normalizedPosition = Math.min(normalizedTotal, Math.max(1, Number(position || 1)));
  if (normalizedTotal <= 1) return cleanBase;
  return `${cleanBase} (${String(normalizedPosition).padStart(2, '0')}/${String(normalizedTotal).padStart(2, '0')})`;
}

function buildInstallmentMetaByTxnId(userId, txnRow) {
  const installmentChain = getInstallmentChainRows(userId, txnRow);
  const metaMap = new Map();
  installmentChain.forEach((row, index) => {
    const explicitMeta = row.installment || null;
    if (explicitMeta) {
      metaMap.set(Number(row.id || 0), {
        position: Number(explicitMeta.position || 1),
        total: Number(explicitMeta.total || 1),
        baseDescription: stripTrailingInstallmentMarker(row.description)
      });
      return;
    }
    metaMap.set(Number(row.id || 0), {
      position: index + 1,
      total: installmentChain.length || 1,
      baseDescription: stripTrailingInstallmentMarker(row.description)
    });
  });
  return metaMap;
}

function buildImportOverwriteDescription(userId, txnRow, nextBaseDescription, previewItem = null) {
  const previewInstallment = previewItem?.installment || resolveImportInstallmentMeta({
    raw: previewItem?.raw,
    description: previewItem?.description,
    amountCents: previewItem?.amountCents
  });
  const cleanBaseDescription = normalizeImportInstallmentBaseDescription(
    previewInstallment ? previewInstallment.baseDescription : stripTrailingInstallmentMarker(nextBaseDescription)
  ) || '(sem descricao)';
  if (!txnRow || !txnRow.id) return cleanBaseDescription;

  const installmentMeta = buildInstallmentMetaByTxnId(userId, txnRow).get(Number(txnRow.id || 0)) || null;
  if (!installmentMeta || Number(installmentMeta.total || 1) <= 1) return cleanBaseDescription;
  return formatInstallmentDescription(cleanBaseDescription, installmentMeta.position, installmentMeta.total);
}


function getEditableTransactionScopeRows(userId, txnRow, scope = 'single') {
  if (!txnRow) return [];
  if (Number(txnRow.recurring_rule_id || 0) > 0) {
    return getRecurringCategoryScopeRows(userId, txnRow, scope);
  }
  return getInstallmentScopeRows(userId, txnRow, scope);
}

function assertNoExcludedAllocationParticipants(userId, txnRows) {
  const ids = dedupeTxnRows(txnRows).map((row) => Number(row.id || 0)).filter(Boolean);
  if (!ids.length) return;
  const placeholders = ids.map(() => '?').join(',');
  const found = db.prepare(`
    SELECT a.person_id FROM allocations a
    JOIN people p ON p.id = a.person_id AND p.user_id = a.user_id
    WHERE a.user_id = ? AND a.transaction_id IN (${placeholders})
      AND COALESCE(p.status, CASE WHEN COALESCE(p.active, 1) = 0 THEN 'inactive' ELSE 'active' END) = 'deleted'
    LIMIT 1
  `).get(userId, ...ids);
  if (found) throw new Error('Esta compra possui rateio histórico de contato excluído. A distribuição está preservada somente para consulta.');
}

function getAllocationRowsByTransactionIds(userId, txnIds) {
  const ids = normalizeTxnIds(txnIds);
  if (!ids.length) return new Map();

  const placeholders = ids.map(() => '?').join(',');
  const rows = db.prepare(`
    SELECT transaction_id, person_id, share_cents
    FROM allocations
    WHERE user_id = ? AND transaction_id IN (${placeholders})
    ORDER BY transaction_id ASC, id ASC
  `).all(userId, ...ids);

  const map = new Map();
  rows.forEach((row) => {
    const txnId = Number(row.transaction_id || 0);
    if (!txnId) return;
    if (!map.has(txnId)) map.set(txnId, []);
    map.get(txnId).push({ person_id: Number(row.person_id || 0), share_cents: Number(row.share_cents || 0) });
  });
  return map;
}

function ensureAmountEditDoesNotBreakAllocations(userId, originalRows, nextAmountCents) {
  const rows = dedupeTxnRows(originalRows);
  if (!rows.length) return;

  const allocationsByTxnId = getAllocationRowsByTransactionIds(userId, rows.map((row) => row.id));
  const personRows = db.prepare(`
    SELECT id FROM people WHERE user_id = ? AND id = ?
      AND COALESCE(status, CASE WHEN COALESCE(active, 1) = 0 THEN 'inactive' ELSE 'active' END) = 'deleted'
  `);
  rows.forEach((row) => {
    const allocationRows = allocationsByTxnId.get(Number(row.id || 0)) || [];
    if (!allocationRows.length) return;
    if (Number(row.amount_cents || 0) === Number(nextAmountCents || 0)) return;

    if (allocationRows.some((a) => personRows.get(userId, Number(a.person_id || 0)))) {
      throw new Error('A compra possui valores históricos de contato excluído. Não é possível mudar o valor sem uma regularização específica.');
    }
    const previousCents = Number(row.amount_cents || 0);
    const allocatedCents = allocationRows.reduce((sum, a) => sum + Number(a.share_cents || 0), 0);
    if (allocatedCents !== previousCents) {
      throw new Error('Esta compra já possui uma diferença nos rateios. Revise essa divergência antes de alterar o valor.');
    }
    if (inferAllocationMode(previousCents, allocationRows) === 'exact' && allocationRows.length > 1) {
      throw new Error('Essa compra já tem divisão com valores definidos entre pessoas. Para trocar o valor com segurança, ajuste a divisão primeiro.');
    }
  });
}

// Must run in the same SQLite transaction that changes transactions.amount_cents.
// The old amount is the only trustworthy source for classifying an equal split.
function syncEqualAllocationsForEditedTransactions(userId, updatedRows, originalRows = []) {
  const rows = dedupeTxnRows(updatedRows);
  if (!rows.length) return;

  const originalById = new Map(dedupeTxnRows(originalRows).map((row) => [Number(row.id), row]));
  const allocationsByTxnId = getAllocationRowsByTransactionIds(userId, rows.map((row) => row.id));
  const updateAllocation = db.prepare(`
    UPDATE allocations
    SET share_cents = ?
    WHERE user_id = ? AND transaction_id = ? AND person_id = ?
  `);

  rows.forEach((row) => {
    const allocationRows = allocationsByTxnId.get(Number(row.id || 0)) || [];
    if (!allocationRows.length) return;
    const previousRow = originalById.get(Number(row.id || 0));
    if (!previousRow) {
      // Legacy callers must not silently reinterpret an exact split using a new total.
      if (allocationRows.reduce((sum, a) => sum + Number(a.share_cents || 0), 0) !== Number(row.amount_cents || 0)) {
        throw new Error('Não foi possível conferir a distribuição antes de alterar o valor desta compra.');
      }
      return;
    }
    const beforeCents = Number(previousRow.amount_cents || 0);
    const afterCents = Number(row.amount_cents || 0);
    if (beforeCents === afterCents) return;

    const previousTotal = allocationRows.reduce((sum, a) => sum + Number(a.share_cents || 0), 0);
    if (previousTotal !== beforeCents) {
      throw new Error('O rateio anterior já estava divergente. Nenhum valor foi alterado.');
    }
    const participantIds = allocationRows.map((allocation) => Number(allocation.person_id || 0)).filter(Boolean);
    if (inferAllocationMode(beforeCents, allocationRows) === 'exact' && participantIds.length > 1) {
      throw new Error('Divisão com valores definidos precisa ser revisada antes da alteração do total.');
    }
    const shareMap = buildEqualShareMap(afterCents, participantIds);
    participantIds.forEach((personId) => {
      updateAllocation.run(Number(shareMap[personId] || 0), userId, row.id, personId);
    });
    const saved = db.prepare(`SELECT COALESCE(SUM(share_cents), 0) AS total FROM allocations WHERE user_id = ? AND transaction_id = ?`)
      .get(userId, row.id);
    if (Number(saved.total || 0) !== afterCents) {
      throw new Error('O novo rateio não corresponde ao valor da compra. Todas as alterações foram canceladas.');
    }
  });
}

function getMonthDelta(fromYear, fromMonth, toYear, toMonth) {
  return ((Number(toYear) - Number(fromYear)) * 12) + (Number(toMonth) - Number(fromMonth));
}

function buildMoveTargets(userId, sourceRows, targetMonth, targetYear, scope = 'single') {
  const normalizedScope = String(scope || 'single').trim().toLowerCase();
  const targetMap = new Map();

  (sourceRows || []).forEach(sourceRow => {
    const delta = getMonthDelta(sourceRow.year, sourceRow.month, targetYear, targetMonth);
    const effectiveScope = Number(sourceRow.import_id || 0) > 0 ? 'single' : normalizedScope;
    const rowsToMove = effectiveScope === 'future'
      ? getInstallmentScopeRows(userId, sourceRow, 'future')
      : [sourceRow];

    rowsToMove.forEach(targetRow => {
      const shifted = effectiveScope === 'future'
        ? shiftMonth(targetRow.year, targetRow.month, delta)
        : { month: Number(targetMonth), year: Number(targetYear) };

      const existing = targetMap.get(targetRow.id);
      if (existing) {
        const conflict = Number(existing.target_month) !== Number(shifted.month) || Number(existing.target_year) !== Number(shifted.year);
        if (conflict) {
          throw new Error('Existem lançamentos selecionados com conflito de destino. Revise a seleção e tente novamente.');
        }
        return;
      }

      targetMap.set(targetRow.id, {
        ...targetRow,
        target_month: Number(shifted.month),
        target_year: Number(shifted.year)
      });
    });
  });

  return Array.from(targetMap.values()).sort((a, b) => {
    const yearDiff = Number(a.target_year || 0) - Number(b.target_year || 0);
    if (yearDiff !== 0) return yearDiff;
    const monthDiff = Number(a.target_month || 0) - Number(b.target_month || 0);
    if (monthDiff !== 0) return monthDiff;
    return Number(a.id || 0) - Number(b.id || 0);
  });
}

function likeParam(s) { return `%${String(s).trim()}%`; }

const sharedCardVisualService = createCardsService({
  db,
  normalizeDayNumber,
  normalizeCardBrand,
  findCardByNameForUser
});

app.get("/", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;

  const selfProfile = getSelfPerson(userId) || ensureSelfPerson(userId, req.user?.name || req.user?.email, req.user?.email);
  if (!selfProfile) {
    return res.redirect('/people');
  }

  const today = currentNavigationMonth();
  const target = getPreferredDashboardMonth(userId, today.year, today.month);
  req.session.monthNavigationContext = target;
  return res.redirect(`/detalhamento/${target.year}/${target.month}`);
});

// /geral renders only the featured month and the first five cards per section.
// Additional pages are rendered server-side using the same protected partial.
const { createGeralRadarService } = require('./src/services/geralRadar.service');
const geralRadarService = createGeralRadarService({
  db,
  getClosedMonthsSet,
  getPreferredDashboardMonth,
  monthKey,
  getCardsPage: userId => sharedCardVisualService.getCardsPage(userId),
  applyCardDisplayNames
});

app.get("/geral", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const now = dayjs();
  const model = geralRadarService.getPage(userId, now.year(), now.month() + 1);
  const cards = getActiveCards(userId).map(({ id, name, close_day, due_day, brand, last4 }) => ({ id, name, close_day, due_day, brand, last4 }));
  return safeRenderView(res, 'home', {
    ...model,
    featuredOpenGroup: model.featured,
    formatBRLFromCents,
    cards,
    purchaseCategories: getPurchaseCategories(userId),
    user: req.user || req.session.user
  });
});

app.get('/geral/more', ensureAuthenticated, (req, res) => {
  const kind = String(req.query.kind || '');
  const rawOffset = String(req.query.offset ?? '');
  // Reject invalid/crafted offsets rather than silently rendering large queries.
  if (!/^(?:[5-9]|[1-9]\d{1,5})$/.test(rawOffset)) {
    return res.status(400).json({ ok: false, message: 'Posição de carregamento inválida.' });
  }
  const now = dayjs();
  const batch = geralRadarService.getBatch(req.user.id, now.year(), now.month() + 1, kind, Number(rawOffset));
  if (!batch) return res.status(400).json({ ok: false, message: 'Seção ou posição inválida.' });
  setNoStoreHeaders(res);
  return res.render('partials/geral-month-cards', {
    groups: batch.groups,
    radarKind: kind,
    formatBRLFromCents
  }, (err, html) => {
    if (err) return res.status(500).json({ ok: false, message: 'Não foi possível carregar as competências.' });
    return res.json({ ok: true, html, nextOffset: batch.nextOffset, total: batch.total, hasMore: batch.hasMore });
  });
});

app.post("/geral/:year/:month/card/:cardId/delete", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const year = Number(req.params.year);
  const month = Number(req.params.month);
  const cardId = Number(req.params.cardId);

  if (!cardId || !month || month < 1 || month > 12 || !year) {
    setFlash(req, "error", "Parâmetros inválidos para excluir os lançamentos do cartão.");
    return res.redirect("/geral");
  }

  const card = db.prepare("SELECT id, name FROM cards WHERE id = ? AND user_id = ?").get(cardId, userId);
  if (isMonthClosed(userId, month, year)) {
    setFlash(req, "error", getMonthLockMessage(month, year));
    return res.redirect("/geral");
  }
  if (!card) {
    setFlash(req, "error", "Cartão não encontrado.");
    return res.redirect("/geral");
  }

  const txns = db.prepare(`
    SELECT t.id, t.import_id, t.recurring_rule_id, t.due_month, t.due_year
    FROM transactions t
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE t.user_id = ?
      AND t.card_id = ?
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
  `).all(userId, cardId, month, year, month, year);

  if (hasProtectedPluggyRows(userId,txns)) {setFlash(req,'error','Este cartão contém transações bancárias protegidas ou compras compartilhadas. Revise-as individualmente.');return res.redirect('/geral');}
  if (!txns.length) {
    setFlash(req, "info", `Nenhum lançamento foi encontrado para ${card.name} em ${String(month).padStart(2, "0")}/${year}.`);
    return res.redirect("/geral");
  }


  const addException = db.prepare(`
    INSERT OR IGNORE INTO recurring_exceptions (user_id, rule_id, month, year, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  let deletedCount = 0;
  db.transaction(() => {
    txns.forEach(txn => {
      if (txn.recurring_rule_id && txn.due_month && txn.due_year) {
        addException.run(userId, txn.recurring_rule_id, txn.due_month, txn.due_year, nowIso());
      }
    });
    deletedCount = deleteTransactionsAndAllocations(userId, txns);
  })();

  setFlash(req, "success", `${deletedCount} lançamento(s) de ${card.name} em ${String(month).padStart(2, "0")}/${year} foram excluídos.`);
  return res.redirect("/geral");
});

function getCsvAllocationDetailsByTxnId(userId, txnIds) {
  const safeTxnIds = Array.from(new Set((txnIds || [])
    .map((id) => Number(id || 0))
    .filter((id) => Number.isInteger(id) && id > 0)));
  const detailsByTxnId = new Map();
  if (!safeTxnIds.length) return detailsByTxnId;

  const placeholders = safeTxnIds.map(() => '?').join(', ');
  const rows = db.prepare(`
    SELECT a.transaction_id, p.name, a.share_cents
    FROM allocations a
    JOIN people p ON p.id = a.person_id AND p.user_id = a.user_id
    WHERE a.user_id = ?
      AND a.transaction_id IN (${placeholders})
    ORDER BY a.transaction_id ASC, p.name ASC, p.id ASC
  `).all(userId, ...safeTxnIds);

  rows.forEach((row) => {
    const txnId = Number(row.transaction_id || 0);
    if (!txnId) return;
    const name = String(row.name || '').replace(/\s+/g, ' ').trim() || 'Pessoa';
    const detail = `${name}: ${formatBRLFromCents(Number(row.share_cents || 0))}`;
    if (!detailsByTxnId.has(txnId)) detailsByTxnId.set(txnId, []);
    detailsByTxnId.get(txnId).push(detail);
  });

  return new Map(Array.from(detailsByTxnId.entries()).map(([txnId, details]) => [txnId, details.join(' | ')]));
}

function buildCsvInstallmentMetaForRow(userId, row) {
  const amountForDetection = Math.abs(Number(row?.amount_cents || 0));
  const explicitMeta = resolveImportInstallmentMeta({
    rawJson: row?.raw_json,
    description: row?.description,
    amountCents: amountForDetection
  });

  if (explicitMeta && Number(explicitMeta.total || 1) > 1) {
    return explicitMeta;
  }

  const chainMeta = buildInstallmentMetaByTxnId(userId, row).get(Number(row?.id || 0)) || null;
  if (chainMeta && Number(chainMeta.total || 1) > 1) {
    return chainMeta;
  }

  return explicitMeta || null;
}

function enrichMonthTransactionsCsvRows(userId, rows) {
  const safeRows = Array.isArray(rows) ? rows : [];
  const allocationDetailsByTxnId = getCsvAllocationDetailsByTxnId(userId, safeRows.map((row) => row.id));

  return safeRows.map((row) => {
    const amountCents = Number(row.amount_cents || 0);
    const installmentMeta = buildCsvInstallmentMetaForRow(userId, row);
    const installmentTotal = Math.max(1, Number(installmentMeta?.total || 1));
    const installmentPosition = Math.min(installmentTotal, Math.max(1, Number(installmentMeta?.position || 1)));
    const isInstallment = installmentTotal > 1;
    const isRecurring = Number(row.recurring_rule_id || 0) > 0;
    const purchaseMode = isRecurring ? 'Recorrente' : (isInstallment ? 'Parcelada' : 'À vista');
    const installmentLabel = isRecurring
      ? 'Recorrente'
      : (isInstallment
        ? `${String(installmentPosition).padStart(2, '0')}/${String(installmentTotal).padStart(2, '0')}`
        : 'À vista');
    const baseDescription = isInstallment || isRecurring
      ? (installmentMeta?.baseDescription || stripTrailingInstallmentMarker(row.description) || row.description)
      : '';
    const dueMonth = Number(row.effective_due_month || 0);
    const dueYear = Number(row.effective_due_year || 0);

    return {
      ...row,
      allocation_details: allocationDetailsByTxnId.get(Number(row.id || 0)) || '',
      purchase_category_name: String(row.purchase_category_name || '').trim() || 'Sem categoria',
      entry_type: amountCents < 0 ? 'Crédito' : (amountCents > 0 ? 'Compra' : 'Valor zerado'),
      purchase_mode: purchaseMode,
      installment_label: installmentLabel,
      installment_position: isInstallment ? installmentPosition : '',
      installment_total: isInstallment ? installmentTotal : '',
      base_description: baseDescription,
      due_label: dueMonth && dueYear ? monthLabel(dueMonth, dueYear) : '',
      read_only_label: 'N\u00e3o',
      shared_status_label: '',
      shared_confirmed_paid_cents: '',
      shared_pending_reported_cents: '',
      shared_open_cents: ''
    };
  });
}

function getMonthTransactionsCsvRows(userId, month, year) {
  const rows = db.prepare(`
    SELECT
      t.id,
      COALESCE(t.txn_date, '') AS txn_date,
      t.description,
      t.card_id,
      c.name AS card_name,
      COALESCE(t.card_number, '') AS card_number,
      t.amount_cents,
      t.raw_json,
      t.parent_txn_id,
      t.recurring_rule_id,
      COALESCE(t.due_month, i.month) AS effective_due_month,
      COALESCE(t.due_year, i.year) AS effective_due_year,
      COALESCE(pc.name, '') AS purchase_category_name,
      CASE WHEN EXISTS (
        SELECT 1 FROM allocations a WHERE a.transaction_id = t.id AND a.user_id = t.user_id
      ) THEN 'Sim' ELSE 'N\u00e3o' END AS allocated,
      COALESCE((
        SELECT GROUP_CONCAT(name, ', ') FROM (
          SELECT p.name AS name
          FROM allocations a2
          JOIN people p ON p.id = a2.person_id AND p.user_id = a2.user_id
          WHERE a2.transaction_id = t.id AND a2.user_id = t.user_id
          ORDER BY p.name
        )
      ), '') AS people_names,
      CASE WHEN t.import_id IS NULL THEN 'Manual' ELSE COALESCE(i.original_filename, 'Importado') END AS origem
    FROM transactions t
    JOIN cards c ON c.id = t.card_id AND c.user_id = t.user_id
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    LEFT JOIN purchase_categories pc ON pc.id = t.purchase_category_id AND pc.user_id = t.user_id
    WHERE t.user_id = ?
      AND ${EFFECTIVE_DUE_MONTH_SQL} = ?
      AND ${EFFECTIVE_DUE_YEAR_SQL} = ?
    ORDER BY c.name, COALESCE(t.txn_date, ''), t.description
  `).all(userId, month, year);
  applyCardDisplayNames(userId, rows);

  return enrichMonthTransactionsCsvRows(userId, rows);
}

function buildMonthTransactionsCsvExport(userId, month, year) {
  const rows = getMonthTransactionsCsvRows(userId, month, year);
  return buildMonthTransactionsCsv(rows, { month, year });
}

function sendMonthTransactionsCsv(res, userId, month, year) {
  const csv = buildMonthTransactionsCsvExport(userId, month, year);
  res.setHeader('Content-Type', csv.contentType);
  res.setHeader('Content-Disposition', `attachment; filename="${csv.filename}"`);
  res.send(csv.content);
}

app.get("/geral/:year/:month/export.csv", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const parsed = parseMonthYear(req.params.month, req.params.year);
  if (!parsed) return res.status(400).send("Esse mês/ano veio estranho por aqui.");
  const { month, year } = parsed;

  return sendMonthTransactionsCsv(res, userId, month, year);
});

app.get("/month/:year/:month/export.csv", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const parsed = parseMonthYear(req.params.month, req.params.year);
  if (!parsed) return res.status(400).send("Esse mês/ano veio estranho por aqui.");
  const { month, year } = parsed;

  return sendMonthTransactionsCsv(res, userId, month, year);
});

function getIsoMonthRank(dateValue = null) {
  if (!dateValue) return null;
  const parsed = dayjs(dateValue);
  if (!parsed.isValid()) return null;
  return (parsed.year() * 100) + (parsed.month() + 1);
}

function rankToMonthYear(rank) {
  const safeRank = Number(rank || 0);
  if (!safeRank) return null;
  const year = Math.floor(safeRank / 100);
  const month = safeRank % 100;
  if (!parseMonthYear(month, year)) return null;
  return { year, month };
}

registerNotificationsRoutes(app, {
  ensureAuthenticated,
  isPushConfigured,
  upsertPushSubscription,
  removePushSubscriptionForUser,
  markAllNotificationsAsRead,
  setFlash,
  redirectBackOr,
  clearReadNotifications,
  formatCountLabel,
  getNotificationForUser,
  getNotificationByHrefForUser: (href, userId) => db.prepare(`
    SELECT * FROM notifications WHERE href=? AND user_id=? ORDER BY id DESC LIMIT 1
  `).get(href, userId),
  resolveNotificationDestination: (notification, userId) => notificationNavigationService.resolve(notification, userId),
  markNotificationAsRead,
  deleteNotificationForUser
});

function getContactDeletionBlockers() {
  return { hasBlockingIssue: false };
}

function getUserDeletionBlockers() {
  return { hasBlockingIssue: false };
}

function archivePendingFriendRequestsBetweenUsers(userAId, userBId, status = 'archived_by_contact_delete') {
  const pair = getFriendPair(userAId, userBId);
  if (!pair) return;

  const now = nowIso();
  db.prepare(`
    UPDATE friend_requests
    SET status = ?, updated_at = ?, responded_at = COALESCE(responded_at, ?), resolved_at = COALESCE(resolved_at, ?)
    WHERE status = 'pending'
      AND (
        (requester_user_id = ? AND target_user_id = ?) OR
        (requester_user_id = ? AND target_user_id = ?)
      )
  `).run(String(status || 'archived_by_contact_delete'), now, now, now, pair.low, pair.high, pair.high, pair.low);
}

function archivePendingFriendRequestsForSourcePerson(ownerUserId, personId, status = 'archived_by_contact_delete') {
  const now = nowIso();
  db.prepare(`
    UPDATE friend_requests
    SET status = ?, updated_at = ?, responded_at = COALESCE(responded_at, ?), resolved_at = COALESCE(resolved_at, ?)
    WHERE requester_user_id = ?
      AND source_person_id = ?
      AND status = 'pending'
  `).run(String(status || 'archived_by_contact_delete'), now, now, now, ownerUserId, personId);
}

function archivePendingFriendRequestsForUser(targetUserId, status = 'archived_by_user_delete') {
  const now = nowIso();
  db.prepare(`
    UPDATE friend_requests
    SET status = ?, updated_at = ?, responded_at = COALESCE(responded_at, ?), resolved_at = COALESCE(resolved_at, ?)
    WHERE status = 'pending'
      AND (requester_user_id = ? OR target_user_id = ?)
  `).run(String(status || 'archived_by_user_delete'), now, now, now, targetUserId, targetUserId);
}

function endActiveFriendshipBetweenUsers(userAId, userBId, endedByUserId = userAId) {
  const friendship = getActiveFriendshipBetweenUsers(userAId, userBId);
  if (!friendship) return false;
  const now = nowIso();
  db.prepare(`
    UPDATE friendships
    SET status = 'ended', updated_at = ?, ended_at = ?, ended_by_user_id = ?
    WHERE id = ? AND status = 'active'
  `).run(now, now, Number(endedByUserId || 0) || null, friendship.id);
  return true;
}

function tombstonePersonRecord(userId, personId) {
  const row = db.prepare('SELECT id, name, status FROM people WHERE id = ? AND user_id = ?').get(personId, userId);
  if (!row || isDeletedPersonRow(row)) return null;
  const displayName = String(row.name || '').trim() || buildDeletedPersonLabel(personId);
  const technicalName = buildDeletedPersonTechnicalName(userId, personId, displayName);
  db.prepare(`
    UPDATE people
    SET active = 0,
        status = 'deleted',
        deleted_at = ?,
        deleted_label = ?,
        name = ?,
        phone = NULL,
        email = NULL
    WHERE id = ? AND user_id = ?
  `).run(nowIso(), 'Excluído', technicalName, personId, userId);
  return displayName;
}

function tombstoneUserRecord(targetUserId) {
  const deletedLabel = buildDeletedUserLabel(targetUserId);
  const deletedEmail = buildDeletedUserEmail(targetUserId);
  db.prepare(`
    UPDATE users
    SET status = 'deleted',
        deleted_at = ?,
        deleted_label = ?,
        name = ?,
        email = ?,
        google_id = NULL,
        role = 'user',
        can_import = 0
    WHERE id = ?
  `).run(nowIso(), deletedLabel, deletedLabel, deletedEmail, targetUserId);

  return deletedLabel;
}

function offboardContactFromActiveExperience(ownerUserId, personId) {
  const resolved = getResolvedAppUserForPerson(ownerUserId, personId);
  db.transaction(() => {
    if (resolved?.linked_user_id) {
      endActiveFriendshipBetweenUsers(ownerUserId, resolved.linked_user_id, ownerUserId);
      archivePendingFriendRequestsBetweenUsers(ownerUserId, resolved.linked_user_id, 'archived_by_contact_delete');
    }

    archivePendingFriendRequestsForSourcePerson(ownerUserId, personId, 'archived_by_contact_delete');
    db.prepare(`DELETE FROM person_app_links WHERE owner_user_id = ? AND person_id = ?`).run(ownerUserId, personId);
    tombstonePersonRecord(ownerUserId, personId);
  })();
}

function offboardUserAccess(actorUserId, targetUserId) {
  db.transaction(() => {
    archivePendingFriendRequestsForUser(targetUserId, 'archived_by_user_delete');
    const now = nowIso();
    db.prepare(`
      UPDATE friendships
      SET status = 'ended', updated_at = ?, ended_at = ?, ended_by_user_id = ?
      WHERE status = 'active'
        AND (user_low_id = ? OR user_high_id = ?)
    `).run(now, now, Number(actorUserId || 0) || null, targetUserId, targetUserId);

    db.prepare(`DELETE FROM person_app_links WHERE owner_user_id = ? OR linked_user_id = ?`).run(targetUserId, targetUserId);
    db.prepare(`DELETE FROM push_subscriptions WHERE user_id = ?`).run(targetUserId);
    db.prepare(`DELETE FROM scheduled_push_logs WHERE user_id = ?`).run(targetUserId);
    db.prepare(`DELETE FROM notifications WHERE user_id = ?`).run(targetUserId);
    db.prepare(`DELETE FROM user_notification_preferences WHERE user_id = ?`).run(targetUserId);
    tombstoneUserRecord(targetUserId);
  })();
}

function resolvePeopleSettingsRedirectTarget(req, fallback = '/people') {
  return sanitizeInternalRedirectTarget(req.body?.return_to || req.query?.return_to || '', fallback);
}

function buildPeoplePageViewModel(req) {
  const userId = req.user.id;
  ensureSelfPerson(userId, req.user?.name || req.user?.email, req.user?.email);
  const allPeople = getPeopleAll(userId).map((person) => decoratePersonPhoneForView(person, { fallbackCountry: DEFAULT_PHONE_COUNTRY }));
  const selfPerson = allPeople.find((person) => person && person.is_self) || null;
  if (selfPerson) {
    const currentUser = getUserRecord(userId, { includeDeleted: false }) || req.user || {};
    selfPerson.photo_url = getEffectiveProfilePhoto(currentUser);
    selfPerson.google_photo_url = normalizeProfilePhotoUrl(currentUser?.google_photo_url || '');
    selfPerson.profile_photo_url = normalizeProfilePhotoUrl(currentUser?.profile_photo_url || '');
    selfPerson.profile_photo_mode = normalizeProfilePhotoMode(currentUser?.profile_photo_mode || 'default');
    selfPerson.profile_signature_text = normalizeProfileSignatureText(currentUser?.profile_signature_text || selfPerson.profile_signature_text || '');
    selfPerson.profile_signature_vibe = normalizeProfileSignatureVibe(currentUser?.profile_signature_vibe || selfPerson.profile_signature_vibe || '');
    selfPerson.profile_signature_vibe_label = getProfileSignatureVibeMeta(selfPerson.profile_signature_vibe)?.label || null;
    selfPerson.has_profile_signature = !!selfPerson.profile_signature_text;
  }
  if (selfPerson) {
    const pixRow = db.prepare(`SELECT pix_enabled, pix_key_type, pix_key_value,
      pix_city, pix_state, pix_label, pix_updated_at FROM people
      WHERE user_id = ? AND id = ?`).get(userId, selfPerson.id) || {};
    const validated = validatePixProfile({
      enabled: pixRow.pix_enabled, keyType: pixRow.pix_key_type,
      keyValue: pixRow.pix_key_value, city: pixRow.pix_city,
      state: pixRow.pix_state, label: pixRow.pix_label,
      name: selfPerson.name || 'ACERTTAPAY'
    });
    Object.assign(selfPerson, {
      ...pixRow,
      pix_valid: !!validated.valid,
      pix_key_type_label: validated.keyTypeLabel,
      pix_masked_key: validated.keyMasked,
      pix_key_value_input: formatPixKeyValueForInput(pixRow.pix_key_type, pixRow.pix_key_value)
    });
  }
  const contacts = allPeople.filter((person) => person && !person.is_self);
  const pendingFriendRequests = getPendingReceivedFriendRequests(userId);
  const highlightedFriendRequestId = Number(req.query.friendRequest || req.query.friend_request || 0) || null;

  return {
    selfPerson,
    contacts,
    people: contacts,
    pendingFriendRequests,
    highlightedFriendRequestId,
    phoneCountryOptions: buildPhoneCountryOptions(),
    phoneDefaultCountry: DEFAULT_PHONE_COUNTRY,
    profileSignatureVibeOptions: PROFILE_SIGNATURE_VIBE_OPTIONS,
    profileSignatureMaxLength: PROFILE_SIGNATURE_MAX_LENGTH,
    pixStateOptions: PIX_STATE_OPTIONS,
    pixCitySuggestionsByState: PIX_CITY_SUGGESTIONS_BY_STATE,
    pixAllCitySuggestions: PIX_ALL_CITY_SUGGESTIONS,
    pixDefaultState: PIX_DEFAULT_STATE,
    pixDefaultCity: PIX_DEFAULT_CITY,
    appPinSecurity: buildAppPinViewModel(getUserSecuritySettings(userId), { reauthFresh: hasFreshPinReauthSession(req, userId) }),
    appPasskeys: buildPasskeyManagementViewModel(req, userId),
    notificationPreferences: buildUserNotificationPreferenceViewModel(userId),
    purchaseCategorySettings: getPurchaseCategorySettingsViewModel(userId)
  };
}

const { createPluggyRouter, createSettingsPluggyMiddleware } = require('./src/pluggy/routes');
const { createFinanceService } = require('./src/pluggy/finance-l4');
const { createPolicyService } = require('./src/pluggy/policy-l3');
const { createPreviewService } = require('./src/pluggy/preview-l3');
const { createL5Service } = require('./src/pluggy/sync-l5');
const { createPluggyScheduler } = require('./src/pluggy/scheduler-l5');
const { createShareService } = require('./src/pluggy/sharing-l5-2');
const { createLocalCardSharingService } = require('./src/pluggy/local-card-sharing-v74');
const { createDuplicateService } = require('./src/pluggy/duplicates-fin07b1');
const { createInstallmentGroupService } = require('./src/pluggy/installments-v61');
const { createPurchaseSharingService } = require('./src/sharing/service');
function pluggyUserFacingType(kind, { lower = false } = {}) {
  const label = String(kind || '').trim() === 'purchase' ? 'Compra' : 'Transação';
  return lower ? label.toLocaleLowerCase('pt-BR') : label;
}
function pluggyMonthHref(year, month) {
  const y = Number(year || 0); const m = Number(month || 0);
  return y > 0 && m >= 1 && m <= 12 ? `/month/${y}/${m}` : '/geral';
}
function formatPluggyShortDate(value) {
  const raw = String(value || '').slice(0, 10);
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}` : raw;
}
function describePluggyChanges(event, { shared = false } = {}) {
  const before = event?.before || {};
  const after = event?.after || {};
  const parts = [];
  const oldAmount = Number(shared ? event?.beforeAmountCents : before.amount_cents ?? before.amountCents);
  const newAmount = Number(shared ? event?.afterAmountCents : after.amountCents ?? after.amount_cents);
  if (Number.isFinite(oldAmount) && Number.isFinite(newAmount) && oldAmount !== newAmount) {
    parts.push(shared
      ? `Seu valor passou de ${formatBRLFromCents(oldAmount)} para ${formatBRLFromCents(newAmount)}.`
      : `Valor alterado de ${formatBRLFromCents(oldAmount)} para ${formatBRLFromCents(newAmount)}.`);
  }
  const oldDate = String(shared ? event?.beforeDate : before.txn_date || before.date || '').slice(0, 10);
  const newDate = String(shared ? event?.afterDate : after.txnDate || after.date || '').slice(0, 10);
  if (oldDate && newDate && oldDate !== newDate) parts.push(`Data alterada de ${formatPluggyShortDate(oldDate)} para ${formatPluggyShortDate(newDate)}.`);
  const oldMonth = Number(shared ? event?.beforeMonth : before.due_month || 0);
  const oldYear = Number(shared ? event?.beforeYear : before.due_year || 0);
  const newMonth = Number(shared ? event?.dueMonth : after.month || 0);
  const newYear = Number(shared ? event?.dueYear : after.year || 0);
  if (oldMonth && oldYear && newMonth && newYear && (oldMonth !== newMonth || oldYear !== newYear)) {
    parts.push(`A competência passou de ${String(oldMonth).padStart(2, '0')}/${oldYear} para ${String(newMonth).padStart(2, '0')}/${newYear}.`);
  }
  const oldDescription = String(shared ? event?.beforeDescription : before.description || '').trim();
  const newDescription = String(shared ? event?.afterDescription : after.description || '').trim();
  if (oldDescription && newDescription && oldDescription !== newDescription) parts.push(`Descrição atualizada para ${newDescription}.`);
  return parts.join(' ') || 'Os dados financeiros foram atualizados.';
}
function notifyPluggyNewTransactions({ userId, itemId, item, policy, rows = [], runId = null }) {
  const safeRows = Array.isArray(rows) ? rows : [];
  if (!safeRows.length) return null;
  const institution = String(item?.label || item?.connector_name || 'sua instituição').trim() || 'sua instituição';
  const mode = String(policy?.mode || '').trim();
  const action = mode === 'review'
    ? 'Há itens novos para revisar.'
    : mode === 'auto'
      ? 'As transações elegíveis foram processadas automaticamente.'
      : mode === 'manual'
        ? 'A consulta manual encontrou itens novos.'
        : 'Veja as transações encontradas.';
  const notificationRunId = Number.parseInt(runId, 10);
  const href = `/pluggy/items/${encodeURIComponent(String(itemId || ''))}/transacoes${Number.isInteger(notificationRunId) && notificationRunId > 0 ? `?run=${notificationRunId}` : ''}`;
  if (safeRows.length === 1) {
    const row = safeRows[0];
    const result = createNotification({
      userId,
      type: 'pluggy_new_transaction',
      messageKey: 'notification.pluggy.new.single',
      messageVariables: {
        descricao: String(row.description || 'Nova transação').trim(),
        valor: formatBRLFromCents(Number(row.amount_cents || 0)),
        instituicao: institution,
        acao: action
      },
      title: 'Nova transação via Pluggy',
      body: `${String(row.description || 'Nova transação').trim()} em ${institution}. ${action}`,
      href,
      relatedType: 'pluggy_item'
    });
    queueUnassignedPurchaseDiscovery(userId);
    return result;
  }
  const totalCents = safeRows.reduce((sum, row) => sum + Number(row.amount_cents || 0), 0);
  const result = createNotification({
    userId,
    type: 'pluggy_new_transactions',
    messageKey: 'notification.pluggy.new.multi',
    messageVariables: {
      n_transacoes: String(safeRows.length),
      n_movimentos: String(safeRows.length),
      valor_total: formatBRLFromCents(totalCents),
      instituicao: institution,
      acao: action
    },
    title: `${safeRows.length} novas transações via Pluggy`,
    body: `Foram encontradas ${safeRows.length} novas transações em ${institution}. ${action}`,
    href,
    relatedType: 'pluggy_item'
  });
  queueUnassignedPurchaseDiscovery(userId);
  return result;
}
function notifyPluggyDuplicateCases({ userId, newCount = 0, totalOpen = 0, cases = [] }) {
  const count = Math.max(0, Number(newCount || 0));
  if (!count) return null;
  const total = Math.max(count, Number(totalOpen || 0));
  const firstCase = Array.isArray(cases) ? cases.find(Boolean) : null;
  let description = 'Transação Pluggy';
  let amount = 'valor não informado';
  if (count === 1 && firstCase) {
    const remote = db.prepare(`SELECT description,amount_cents FROM pluggy_transactions
      WHERE user_id=? AND item_id=? AND account_id=? AND transaction_id=?`).get(
        firstCase.owner_user_id, firstCase.item_id, firstCase.account_id, firstCase.transaction_id);
    if (remote) {
      description = String(remote.description || description).trim();
      amount = formatBRLFromCents(Number(remote.amount_cents || 0));
    }
  }
  const messageKey = count === 1 ? 'notification.pluggy.duplicate.single' : 'notification.pluggy.duplicate.multi';
  const result = createNotification({
    userId,
    type: 'pluggy_duplicate_review',
    messageKey,
    messageVariables: count === 1 ? { descricao: description, valor: amount } : {
      n_novas: String(count), n_pendentes: String(total)
    },
    title: count === 1 ? 'Possível compra duplicada' : `${count} compras precisam de revisão`,
    body: count === 1
      ? `Encontramos uma possível duplicidade em ${description}, no valor de ${amount}. Revise antes de incluí-la no seu controle.`
      : `Há ${total} possíveis compras repetidas para revisar.`,
    href: '/pluggy?duplicidades=1',
    relatedType: 'pluggy_duplicate_case'
  });
  if (result) {
    const cadence = getAutomaticAlertScheduleRuntimeConfig();
    const zonedNow = getZonedDateParts(cadence.timezone);
    recordScheduledPushLog({
      userId,
      eventType: 'pluggy_duplicate_reminder',
      dateKey: zonedNow.dateKey,
      sequenceNo: 1,
      payload: { reason: 'initial', count, total }
    });
  }
  return result;
}
function notifyPluggyShareEvent({ kind, share }) {
  if (!share) return null;
  const owner = getUserRecord(share.owner_user_id, { includeDeleted: false });
  const recipient = getUserRecord(share.recipient_user_id, { includeDeleted: false });
  const card = String(share.card_label || 'cartão compartilhado');
  if (kind === 'invite' && recipient) {
    return createNotification({ userId: recipient.id, type: 'pluggy_share_invite', messageKey: 'notification.pluggy.share.invite',
      messageVariables: { pessoa: owner?.name || 'Uma pessoa da sua rede', cartao: card }, title: 'Cartão compartilhado com você',
      body: `${owner?.name || 'Uma pessoa da sua rede'} compartilhou o cartão ${card} com você.`, href: '/pluggy/compartilhamentos',
      relatedType: 'pluggy_share', relatedId: Number(share.id || 0) || null });
  }
  if (kind === 'accepted' && owner) {
    return createNotification({ userId: owner.id, type: 'pluggy_share_update', messageKey: 'notification.pluggy.share.accepted',
      messageVariables: { pessoa: recipient?.name || 'Seu contato', cartao: card }, title: 'Compartilhamento aceito',
      body: `${recipient?.name || 'Seu contato'} aceitou o compartilhamento do cartão ${card}.`, href: '/pluggy', relatedType: 'pluggy_share', relatedId: Number(share.id || 0) || null });
  }
  if (kind === 'rejected' && owner) {
    return createNotification({ userId: owner.id, type: 'pluggy_share_update', messageKey: 'notification.pluggy.share.rejected',
      messageVariables: { pessoa: recipient?.name || 'Seu contato', cartao: card }, title: 'Compartilhamento não aceito',
      body: `${recipient?.name || 'Seu contato'} não aceitou ${card}.`, href: '/pluggy', relatedType: 'pluggy_share', relatedId: Number(share.id || 0) || null });
  }
  if (kind === 'revoked' && recipient) {
    return createNotification({ userId: recipient.id, type: 'pluggy_share_update', messageKey: 'notification.pluggy.share.revoked',
      messageVariables: { pessoa: owner?.name || 'O titular', cartao: card }, title: 'Compartilhamento encerrado',
      body: `${owner?.name || 'O titular'} encerrou o compartilhamento do cartão ${card} com você.`, href: '/pluggy/compartilhamentos',
      relatedType: 'pluggy_share', relatedId: Number(share.id || 0) || null });
  }
  if (kind === 'left' && owner) {
    return createNotification({ userId: owner.id, type: 'pluggy_share_update', messageKey: 'notification.pluggy.share.left',
      messageVariables: { pessoa: recipient?.name || 'Seu contato', cartao: card }, title: 'Compartilhamento encerrado',
      body: `${recipient?.name || 'Seu contato'} deixou de acompanhar o cartão ${card}.`, href: '/pluggy', relatedType: 'pluggy_share', relatedId: Number(share.id || 0) || null });
  }
  return null;
}
function notifyPluggySharedTransactionEvents({ share, events = [], source = 'sync' }) {
  const recipient = getUserRecord(share?.recipient_user_id, { includeDeleted: false });
  if (!recipient || !Array.isArray(events) || !events.length) return [];
  const card = String(share?.card_label || 'cartão compartilhado');
  const notifications = [];
  const groups = new Map();
  for (const event of events) {
    const key = String(event?.kind || '');
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(event);
  }
  for (const [kind, rows] of groups) {
    if (!rows.length) continue;
    if (kind === 'updated' && source !== 'bank_sync') continue;
    const first = rows[0];
    const type = pluggyUserFacingType(first.kindCode);
    const typeLower = pluggyUserFacingType(first.kindCode, { lower: true });
    const monthHref = pluggyMonthHref(first.dueYear, first.dueMonth);
    if (kind === 'assigned') {
      const total = rows.reduce((sum, row) => sum + Number(row.amountCents || 0), 0);
      notifications.push(createNotification({ userId: recipient.id, type: 'pluggy_shared_assigned',
        messageKey: rows.length === 1 ? 'notification.pluggy.share.assigned.single' : 'notification.pluggy.share.assigned.multi',
        messageVariables: rows.length === 1 ? { tipo_minusculo: typeLower, descricao: first.description, valor: formatBRLFromCents(first.amountCents), cartao: card }
          : { quantidade: String(rows.length), cartao: card, valor_total: formatBRLFromCents(total) },
        title: rows.length === 1 ? `Nova ${typeLower} atribuída a você` : 'Novas transações atribuídas a você',
        body: rows.length === 1 ? `${first.description}, no valor de ${formatBRLFromCents(first.amountCents)}, foi atribuída a você no cartão ${card}.`
          : `${rows.length} transações do cartão ${card} foram atribuídas a você, totalizando ${formatBRLFromCents(total)}.`,
        href: rows.length === 1 && first.localId ? getOwnedTransactionMonthHref(recipient.id, first.localId, monthHref) : monthHref, relatedType: 'pluggy_share', relatedId: Number(share.id || 0) || null }));
    } else if (kind === 'removed') {
      notifications.push(createNotification({ userId: recipient.id, type: 'pluggy_shared_removed',
        messageKey: rows.length === 1 ? 'notification.pluggy.share.removed.single' : 'notification.pluggy.share.removed.multi',
        messageVariables: rows.length === 1 ? { tipo: type, descricao: first.description, valor: formatBRLFromCents(first.amountCents), cartao: card }
          : { quantidade: String(rows.length), cartao: card },
        title: rows.length === 1 ? `${type} retirada do seu controle` : 'Transações retiradas do seu controle',
        body: rows.length === 1 ? `${first.description}, no valor de ${formatBRLFromCents(first.amountCents)}, não está mais atribuída a você no cartão ${card}.`
          : `${rows.length} transações do cartão ${card} não estão mais atribuídas a você.`,
        href: monthHref, relatedType: 'pluggy_share', relatedId: Number(share.id || 0) || null }));
    } else if (kind === 'reassigned') {
      const total = rows.reduce((sum, row) => sum + Number(row.amountCents || 0), 0);
      notifications.push(createNotification({ userId: recipient.id, type: 'pluggy_shared_reassigned',
        messageKey: rows.length === 1 ? 'notification.pluggy.share.reassigned.single' : 'notification.pluggy.share.reassigned.multi',
        messageVariables: rows.length === 1 ? { tipo: type, descricao: first.description, valor: formatBRLFromCents(first.amountCents), cartao: card }
          : { quantidade: String(rows.length), cartao: card, valor_total: formatBRLFromCents(total) },
        title: rows.length === 1 ? `${type} atribuída novamente a você` : 'Transações atribuídas novamente a você',
        body: rows.length === 1 ? `${first.description}, no valor de ${formatBRLFromCents(first.amountCents)}, voltou a ser atribuída a você no cartão ${card}.`
          : `${rows.length} transações do cartão ${card} voltaram a ser atribuídas a você, totalizando ${formatBRLFromCents(total)}.`,
        href: rows.length === 1 && first.localId ? getOwnedTransactionMonthHref(recipient.id, first.localId, monthHref) : monthHref, relatedType: 'pluggy_share', relatedId: Number(share.id || 0) || null }));
    } else if (kind === 'updated') {
      notifications.push(createNotification({ userId: recipient.id, type: 'pluggy_shared_bank_update',
        messageKey: rows.length === 1 ? 'notification.pluggy.update.shared.single' : 'notification.pluggy.update.shared.multi',
        messageVariables: rows.length === 1 ? { tipo: type, tipo_minusculo: typeLower, cartao: card, alteracoes: describePluggyChanges(first, { shared: true }) }
          : { quantidade: String(rows.length), cartao: card },
        title: rows.length === 1 ? `${type} compartilhada atualizada` : 'Transações compartilhadas atualizadas',
        body: rows.length === 1 ? `Uma ${typeLower} atribuída a você no cartão ${card} foi atualizada pelo banco. ${describePluggyChanges(first, { shared: true })}`
          : `${rows.length} transações atribuídas a você no cartão ${card} foram atualizadas pelo banco.`,
        href: rows.length === 1 && first.localId ? getOwnedTransactionMonthHref(recipient.id, first.localId, monthHref) : monthHref, relatedType: 'pluggy_share', relatedId: Number(share.id || 0) || null }));
    }
  }
  return notifications.filter(Boolean);
}
function notifyPluggyTransactionChanges({ userId, itemId, changes = [], protectedChanges = [] }) {
  const notifications = [];
  const byCard = new Map();
  for (const event of changes) {
    const card = String(event?.cardName || 'Cartão');
    if (!byCard.has(card)) byCard.set(card, []);
    byCard.get(card).push(event);
  }
  for (const [card, rows] of byCard) {
    const first = rows[0]; const type = pluggyUserFacingType(first.kind);
    const href = rows.length === 1 && first.localTxnId ? getOwnedTransactionMonthHref(userId, first.localTxnId, pluggyMonthHref(first.after?.year, first.after?.month)) : pluggyMonthHref(first.after?.year, first.after?.month);
    notifications.push(createNotification({ userId, type: 'pluggy_bank_update',
      messageKey: rows.length === 1 ? 'notification.pluggy.update.owner.single' : 'notification.pluggy.update.owner.multi',
      messageVariables: rows.length === 1 ? { tipo: type, descricao: first.description, cartao: card, alteracoes: describePluggyChanges(first) }
        : { quantidade: String(rows.length), cartao: card },
      title: rows.length === 1 ? `${type} atualizada pelo banco` : 'Transações atualizadas pelo banco',
      body: rows.length === 1 ? `O banco atualizou ${first.description} no cartão ${card}. ${describePluggyChanges(first)}` : `${rows.length} transações do cartão ${card} foram atualizadas pelo banco.`,
      href, relatedType: 'pluggy_item' }));
  }
  for (const event of protectedChanges) {
    const type = pluggyUserFacingType(event.kind);
    notifications.push(createNotification({ userId, type: 'pluggy_bank_update_review', messageKey: 'notification.pluggy.update.protected',
      messageVariables: { tipo: type, descricao: event.description }, title: `${type} precisa de revisão`,
      body: `O banco alterou ${event.description}, mas o AcerttaPay não aplicou a mudança automaticamente porque o período está protegido. Revise a alteração.`,
      href: `/pluggy/items/${encodeURIComponent(String(itemId || ''))}/diagnostico`, relatedType: 'pluggy_item' }));
  }
  return notifications.filter(Boolean);
}
function notifyLocalCardShareEvent({kind,share,entry,localId,beforeAmountCents,amountCents}) {
  if (!share) return;
  const owner = getUserRecord(share.owner_user_id,{includeDeleted:false});
  const recipient = getUserRecord(share.recipient_user_id,{includeDeleted:false});
  const card = String(share.card_label||'cartão compartilhado');
  const recipientId=Number(share.recipient_user_id);
  const ownerId=Number(share.owner_user_id);
  const targetUserId=['invite','assigned','updated','removed','review','revoked'].includes(kind)?recipientId:ownerId;
  const titles={invite:'Convite para compartilhar cartão',accepted:'Compartilhamento aceito',rejected:'Convite recusado',
    revoked:'Compartilhamento encerrado',leave:'Compartilhamento encerrado',assigned:'Compra atribuída a você',
    updated:'Sua participação foi atualizada',removed:'Compra retirada do compartilhamento',review:'Compra disponível para revisão'};
  const bodies={invite:`${owner?.name||'Uma pessoa da sua rede'} convidou você a acompanhar o cartão ${card}.`,
    accepted:`${recipient?.name||'Seu contato'} aceitou o cartão ${card}.`,rejected:`${recipient?.name||'Seu contato'} recusou o cartão ${card}.`,
    revoked:`O compartilhamento do cartão ${card} foi encerrado.`,leave:`${recipient?.name||'Seu contato'} deixou o cartão ${card}.`,
    assigned:`Uma compra atribuída a você em ${card} foi adicionada ao seu controle.`,
    updated:`Sua participação em ${card} mudou de ${formatBRLFromCents(beforeAmountCents||0)} para ${formatBRLFromCents(amountCents||0)}.`,
    removed:`Uma compra deixou de estar atribuída a você em ${card}.`,
    review:`Há uma compra de ${card} aguardando sua decisão.`};
  return createNotification({userId:targetUserId,type:'local_card_share_'+kind,title:titles[kind]||'Compartilhamento atualizado',
    body:bodies[kind]||'Confira o compartilhamento do cartão.',
    href:kind==='assigned'&&localId?getOwnedTransactionMonthHref(targetUserId,localId,'/pluggy/compartilhamentos'):'/pluggy/compartilhamentos',
    relatedType:'local_card_share',relatedId:Number(share.id)});
}
const pluggyDuplicateService = createDuplicateService(db, { onNewCases: notifyPluggyDuplicateCases });
// Motores anteriores permanecem disponíveis apenas para leitura/rollback da 7.x.
const pluggyShareService = createShareService(db, { notifyShareEvent: notifyPluggyShareEvent, notifySharedTransactionEvent: notifyPluggySharedTransactionEvents, duplicateService: pluggyDuplicateService, resolvePurchaseCategoryId: resolvePluggyPurchaseCategoryId });
const localCardSharingService = createLocalCardSharingService(db,{notify:notifyLocalCardShareEvent,resolvePurchaseCategoryId:resolvePluggyPurchaseCategoryId});
const purchaseSharingService = createPurchaseSharingService({
  db,
  nowIso,
  createNotification,
  resolveCatalogText,
  formatBRLFromCents,
  resolvePurchaseCategoryId: resolvePluggyPurchaseCategoryId
});
const pluggyInstallmentService = createInstallmentGroupService(db);
const bankAccountService = createBankAccountsService({ db, buildMonthlyReviewViewModel });
const pluggyFinanceL4 = createFinanceService(db, createPolicyService(db), createPreviewService(db), { duplicateService: pluggyDuplicateService, onDuplicateCases: notifyPluggyDuplicateCases, installmentGroupService: pluggyInstallmentService, resolvePurchaseCategoryId: resolvePluggyPurchaseCategoryId });
try { purchaseSharingService.bootstrapPluggyRulesFromEndings(); } catch (error) { console.error('[sharing] Falha ao preparar regras Pluggy existentes:', error?.message || error); }

const pluggyL5SchedulerService = createL5Service(db, { onNewTransactions: notifyPluggyNewTransactions, onDuplicateCases: notifyPluggyDuplicateCases, onTransactionChanges: notifyPluggyTransactionChanges, duplicateService: pluggyDuplicateService, shareService: purchaseSharingService, resolvePurchaseCategoryId: resolvePluggyPurchaseCategoryId, bankAccountService });
const pluggyL5Scheduler = createPluggyScheduler(pluggyL5SchedulerService);
const { createPluggyWebhookService } = require('./src/services/pluggyWebhook.service');
const { createPluggyItemLifecycleService } = require('./src/services/pluggyItemLifecycle.service');
const pluggyItemLifecycleService = createPluggyItemLifecycleService({
  db,
  l5Service: pluggyL5SchedulerService,
  bankAccountService
});
const pluggyWebhookService = createPluggyWebhookService({
  db,
  l5Service: pluggyL5SchedulerService,
  itemLifecycleService: pluggyItemLifecycleService,
  createNotification,
  appRoot: __dirname,
  logger: console
});
registerPluggyWebhookRoutes(app, { service: pluggyWebhookService, logger: console });
registerPluggyWebhookConfigRoutes(app, { db, ensureAuthenticated, setFlash, csrfCheck: require('./src/pluggy/routes').csrfCheck });
registerBankAccountsRoutes(app, { db, service: bankAccountService, ensureAuthenticated, setFlash, safeRenderView, csrfCheck: require('./src/pluggy/routes').csrfCheck, createCsrfToken: require('./src/pluggy/routes').createCsrfToken });
registerPurchaseSharingRoutes(app, { service: purchaseSharingService, ensureAuthenticated, setFlash, safeRenderView, formatBRLFromCents });
const isPluggyFinancialTxn = (userId,txnId) => !!pluggyFinanceL4.getByLocalId(userId,txnId);
const isSharedPluggyFinancialTxn = (userId,txnId) => !!purchaseSharingService.getProjectionByRecipientTxn(userId,txnId)||!!pluggyShareService.getSharedByLocalId(userId,txnId)||!!localCardSharingService.getByLocalId(userId,txnId);
const hasPluggyFinancialRows = (userId,rows) => (rows||[]).some(r=>isPluggyFinancialTxn(userId,r.id));
const hasSharedPluggyFinancialRows = (userId,rows) => (rows||[]).some(r=>isSharedPluggyFinancialTxn(userId,r.id));
const hasProtectedPluggyRows = (userId,rows) => (rows||[]).some(r=>isPluggyFinancialTxn(userId,r.id)||isSharedPluggyFinancialTxn(userId,r.id));
// O motor 8.0.0 reconcilia alterações já materializadas após commits.
// Novas atribuições históricas são tratadas explicitamente no ponto do rateio.
app.use((req,res,next)=>{
  if(!req.user?.id||!['POST','PUT','PATCH','DELETE'].includes(req.method)||
     !/^\/(?:month|txn|import|cards|pluggy|sharing)(?:\/|$)/.test(req.path))return next();
  const ownerUserId=Number(req.user.id);
  res.once('finish',()=>{
    if(res.statusCode>=400)return;
    try{purchaseSharingService.syncForOwner(ownerUserId,{notify:true});}catch(error){
      console.error('Falha na sincronização de compartilhamentos:',error?.message||error);
    }
  });
  next();
});
app.use(createSettingsPluggyMiddleware(db));

registerPurchaseCategoriesRoutes(app, {
  ensureAuthenticated,
  setFlash,
  createOrReusePurchaseCategory,
  renamePurchaseCategory,
  removePurchaseCategory,
  setPurchaseCategoryActiveState
});

registerPeopleRoutes(app, {
  ensureAuthenticated,
  profilePhotoUpload,
  safeRenderView,
  setFlash,
  db,
  buildPeoplePageViewModel,
  resolvePeopleSettingsRedirectTarget,
  removeManagedProfilePhoto,
  getUserRecord,
  looksLikeGoogleDefaultAvatar,
  parseMonthYear,
  shiftMonth,
  dayjs,
  monthLabel,
  formatBRLFromCents,
  formatDateBR,
  USER_NOTIFICATION_PREFERENCE_KEYS,
  normalizeNotificationPreferenceToggle,
  upsertUserNotificationPreferences,
  DEFAULT_PHONE_COUNTRY,
  normalizePhoneForStorage,
  normalizeEmail,
  findPersonByNameForUser,
  normalizeProfileSignatureText,
  normalizeProfileSignatureVibe,
  normalizePixToggle, normalizePixState, normalizePixKeyType, normalizePixKeyValue,
  guessPixStateByCity, validatePixProfile,
  nowIso,
  isSelfPersonRow,
  getResolvedAppUserForPerson,
  getActiveFriendshipBetweenUsers,
  getPendingFriendRequestBetweenUsers,
  getPendingFriendRequestById,
  normalizeFriendRequestStatus,
  closeOtherPendingFriendRequestsBetweenUsers,
  upsertFriendship,
  upsertPersonAppLink,
  ensureFriendPersonForUser,
  getOwnerPerson,
  resolveCatalogText,
  createNotification,
  getContactDeletionBlockers,
  offboardContactFromActiveExperience,
  getFriendlyErrorMessage,
  purchaseSharingService
});

// Cards
registerCardsRoutes(app, {
  ensureAuthenticated,
  safeRenderView,
  setFlash,
  db,
  getCards,
  normalizeDayNumber,
  normalizeCardBrand,
  findCardByNameForUser,
  purchaseSharingService
});

// Pluggy L1: isolated, read-only routes and settings integration.
app.use('/pluggy', createPluggyRouter({ db, ensureAuthenticated, setFlash, safeRenderView, onNewTransactions: notifyPluggyNewTransactions, onDuplicateCases: notifyPluggyDuplicateCases, onTransactionChanges: notifyPluggyTransactionChanges, notifyShareEvent: notifyPluggyShareEvent, notifySharedTransactionEvent: notifyPluggySharedTransactionEvents, shareService: pluggyShareService, duplicateService: pluggyDuplicateService, localCardSharingService, purchaseSharingService, resolvePurchaseCategoryId: resolvePluggyPurchaseCategoryId, bankAccountService }));


function normalizeImportDuplicateText(value) {
  return String(value || "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
}

function normalizeImportCardNumber(value) {
  return String(value || "")
    .replace(/\s+/g, "")
    .trim();
}

function safeParseImportRawJson(value) {
  if (!value) return {};
  if (typeof value === 'object' && !Array.isArray(value)) {
    return { ...value };
  }
  try {
    const parsed = JSON.parse(String(value || '{}'));
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    return parsed;
  } catch (error) {
    return {};
  }
}

function normalizeImportInstallmentBaseDescription(value) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .replace(/\s*[\-–—:;/,]+$/g, '')
    .trim();
}

function stripTrailingInstallmentMarker(description) {
  const safe = String(description || '').replace(/\s+/g, ' ').trim();
  if (!safe) return '';

  let base = safe
    .replace(/\s*(?:[\-–—:;/,]\s*)?\(?\d{1,2}\s*\/\s*\d{1,2}\)?\s*$/i, '')
    .replace(/\s*(?:[\-–—:;/,]\s*)?(?:parc(?:ela)?\s*)?\d{1,2}\s*(?:de|\/)\s*\d{1,2}\s*$/i, '')
    .replace(/\s*(?:[\-–—:;/,]\s*)?\d{1,2}\s+de\s+\d{1,2}\s*$/i, '')
    .replace(/\s*[()\-–—:;/,]+$/g, '')
    .trim();

  if (!base) {
    base = safe
      .replace(/\(?\d{1,2}\s*\/\s*\d{1,2}\)?/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  return normalizeImportInstallmentBaseDescription(base || safe) || safe;
}

function buildImportInstallmentMeta(position, total, baseDescription, extra = {}) {
  const normalizedPosition = Number(position || 0);
  const normalizedTotal = Number(total || 0);
  if (!Number.isInteger(normalizedPosition) || !Number.isInteger(normalizedTotal)) return null;
  if (normalizedPosition < 1 || normalizedTotal <= 1 || normalizedPosition > normalizedTotal || normalizedTotal > 240) return null;
  const cleanBaseDescription = normalizeImportInstallmentBaseDescription(baseDescription) || '(sem descricao)';
  return {
    detected: true,
    position: normalizedPosition,
    total: normalizedTotal,
    label: `${normalizedPosition}/${normalizedTotal}`,
    baseDescription: cleanBaseDescription,
    normalizedBaseDescription: normalizeImportDuplicateText(cleanBaseDescription),
    ...extra
  };
}

function getImportInstallmentMetaFromRaw(rawLike) {
  const raw = safeParseImportRawJson(rawLike);
  const rawConflictReason = String(raw?.import_installment_conflict?.reason || '').trim() || null;
  const candidates = [raw.import_installment, raw.installment, raw.importInstallment].filter((candidate) => candidate && typeof candidate === 'object');
  for (const candidate of candidates) {
    const normalizedConfidence = String(candidate.confidence || '').trim().toLowerCase();
    const meta = buildImportInstallmentMeta(
      candidate.position ?? candidate.current_position ?? candidate.installment_position,
      candidate.total ?? candidate.installment_total,
      candidate.base_description ?? candidate.baseDescription ?? candidate.description_base,
      {
        source: candidate.source || 'raw',
        confidence: ['high', 'medium', 'low'].includes(normalizedConfidence) ? normalizedConfidence : null,
        patternKind: String(candidate.pattern_kind || candidate.patternKind || '').trim() || null,
        validator: String(candidate.validator || '').trim() || null,
        conflictReason: String(candidate.conflict_reason || candidate.conflictReason || rawConflictReason || '').trim() || null,
        fromRaw: true
      }
    );
    if (meta) return meta;
  }
  return null;
}

function detectImportInstallmentMetaFromDescription(description, amountCents = 0) {
  if (Number(amountCents || 0) <= 0) return null;
  const safe = String(description || '').replace(/\s+/g, ' ').trim();
  if (!safe) return null;

  const patterns = [
    /(?:^|\s|\()(\d{1,2})\s*\/\s*(\d{1,2})(?:\))?\s*$/i,
    /\bparc(?:ela)?\s*(\d{1,2})\s*(?:de|\/)\s*(\d{1,2})\s*$/i,
    /\b(\d{1,2})\s+de\s+(\d{1,2})\s*$/i
  ];

  for (const pattern of patterns) {
    const match = safe.match(pattern);
    if (!match) continue;
    const meta = buildImportInstallmentMeta(match[1], match[2], stripTrailingInstallmentMarker(safe), {
      source: 'description',
      fromRaw: false
    });
    if (meta) return meta;
  }

  return null;
}

function resolveImportInstallmentMeta({ raw = null, rawJson = null, description = '', amountCents = 0 } = {}) {
  return getImportInstallmentMetaFromRaw(rawJson || raw)
    || detectImportInstallmentMetaFromDescription(description, amountCents)
    || null;
}

function buildImportInstallmentRawPayload(rawLike, installmentMeta, extra = {}) {
  const raw = safeParseImportRawJson(rawLike);
  if (!installmentMeta) return raw;
  const { conflictReason: extraConflictReason = null, ...safeExtra } = extra || {};
  const normalizedConfidence = String(installmentMeta.confidence || '').trim().toLowerCase();
  raw.import_installment = {
    detected: true,
    position: Number(installmentMeta.position || 0) || 1,
    total: Number(installmentMeta.total || 0) || 1,
    label: installmentMeta.label || `${Number(installmentMeta.position || 0) || 1}/${Number(installmentMeta.total || 0) || 1}`,
    base_description: installmentMeta.baseDescription || '(sem descricao)',
    source: installmentMeta.source || 'statement_import',
    ...(normalizedConfidence && ['high', 'medium', 'low'].includes(normalizedConfidence) ? { confidence: normalizedConfidence } : {}),
    ...(String(installmentMeta.patternKind || '').trim() ? { pattern_kind: String(installmentMeta.patternKind).trim() } : {}),
    ...(String(installmentMeta.validator || '').trim() ? { validator: String(installmentMeta.validator).trim() } : {}),
    ...safeExtra
  };
  const conflictReason = String(extraConflictReason || installmentMeta.conflictReason || raw?.import_installment_conflict?.reason || '').trim() || null;
  if (conflictReason) {
    raw.import_installment_conflict = {
      ...(raw.import_installment_conflict && typeof raw.import_installment_conflict === 'object' ? raw.import_installment_conflict : {}),
      reason: conflictReason
    };
  }
  return raw;
}

function buildImportInstallmentDueKey(month, year) {
  return `${String(year || '').trim()}-${String(month || '').trim()}`;
}

function buildImportInstallmentSchedule(month, year, installmentMeta) {
  const meta = installmentMeta && typeof installmentMeta === 'object'
    ? installmentMeta
    : resolveImportInstallmentMeta({ description: '', amountCents: 1, raw: installmentMeta });
  if (!meta) return [];

  const schedule = [];
  const futureCount = Math.max(0, Number(meta.total || 0) - Number(meta.position || 0));
  for (let offset = 0; offset <= futureCount; offset += 1) {
    const due = shiftMonth(year, month, offset);
    schedule.push({
      offset,
      position: Number(meta.position || 1) + offset,
      total: Number(meta.total || 1),
      dueMonth: due.month,
      dueYear: due.year,
      dueKey: buildImportInstallmentDueKey(due.month, due.year)
    });
  }

  return schedule;
}

function matchImportInstallmentExistingRowToItem(row, item) {
  if (!row || !item) return false;
  const itemMeta = item.installment || resolveImportInstallmentMeta({ raw: item.raw, description: item.description, amountCents: item.amountCents });
  if (!itemMeta) return false;
  if (Number(row.amountCents || 0) !== Number(item.amountCents || 0)) return false;

  const rowMeta = row.installment || resolveImportInstallmentMeta({ raw: row.raw, description: row.description, amountCents: row.amountCents });
  const rowBase = normalizeImportDuplicateText((rowMeta && rowMeta.baseDescription) || stripTrailingInstallmentMarker(row.description));
  if (rowBase !== normalizeImportDuplicateText(itemMeta.baseDescription)) return false;

  const itemCard = normalizeImportCardNumber(item.cardNumber);
  const rowCard = normalizeImportCardNumber(row.cardNumber);
  if (itemCard && rowCard && itemCard !== rowCard) return false;

  return true;
}

function buildImportDuplicateFingerprint({ cardId, month, year, txnDate, description, amountCents, cardNumber }) {
  return [
    Number(cardId) || 0,
    Number(year) || 0,
    Number(month) || 0,
    String(txnDate || "").trim(),
    normalizeImportDuplicateText(description),
    Number(amountCents) || 0,
    normalizeImportCardNumber(cardNumber)
  ].join("::");
}

function buildImportDuplicateGroupItem({ txnDate, description, amountCents, cardNumber, count = 0, existingCount = 0, csvCount = 0 }) {
  return {
    txnDate: String(txnDate || '').trim() || null,
    description: String(description || '').trim() || '(sem descrição)',
    amountCents: Number(amountCents) || 0,
    cardNumber: normalizeImportCardNumber(cardNumber) || null,
    count: Math.max(0, Number(count || 0)),
    existingCount: Math.max(0, Number(existingCount || 0)),
    csvCount: Math.max(0, Number(csvCount || 0))
  };
}

function compareImportDuplicateGroupItems(a, b) {
  const dateA = String(a?.txnDate || '');
  const dateB = String(b?.txnDate || '');
  if (dateA !== dateB) return dateA.localeCompare(dateB);

  const descA = normalizeImportDuplicateText(a?.description);
  const descB = normalizeImportDuplicateText(b?.description);
  if (descA !== descB) return descA.localeCompare(descB, 'pt-BR');

  const amountA = Number(a?.amountCents || 0);
  const amountB = Number(b?.amountCents || 0);
  if (amountA !== amountB) return amountB - amountA;

  return normalizeImportCardNumber(a?.cardNumber).localeCompare(normalizeImportCardNumber(b?.cardNumber));
}

function getExistingImportFingerprintCounts(userId, cardId, month, year) {
  const rows = db.prepare(`
    SELECT t.txn_date, t.description, t.amount_cents, t.card_number
    FROM transactions t
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE t.user_id = ?
      AND t.card_id = ?
      AND ${EFFECTIVE_DUE_MONTH_SQL} = ?
      AND ${EFFECTIVE_DUE_YEAR_SQL} = ?
  `).all(userId, cardId, month, year);

  const counts = new Map();
  for (const row of rows) {
    const fingerprint = buildImportDuplicateFingerprint({
      cardId,
      month,
      year,
      txnDate: row.txn_date || '',
      description: row.description,
      amountCents: row.amount_cents,
      cardNumber: row.card_number
    });
    counts.set(fingerprint, (counts.get(fingerprint) || 0) + 1);
  }

  return counts;
}

function buildImportFeedbackMessage(month, year, importedCount, skippedExistingCount, repeatedCsvGroupCount) {
  const period = monthLabel(month, year);
  const skippedCount = Math.max(0, Number(skippedExistingCount || 0));
  const repeatedCount = Math.max(0, Number(repeatedCsvGroupCount || 0));

  if (importedCount > 0 && skippedCount === 0 && repeatedCount === 0) {
    return {
      type: "success",
      message: importedCount === 1
        ? `1 compra pousou em ${period}. Tudo certinho por aqui.`
        : `${importedCount} compras pousaram em ${period}. Tudo certinho por aqui.`
    };
  }

  const parts = [];
  if (importedCount > 0) {
    parts.push(importedCount === 1 ? '1 compra entrou' : `${importedCount} compras entraram`);
  }
  if (skippedCount > 0) {
    parts.push(skippedCount === 1
      ? '1 linha ficou de fora por prudência, porque já havia uma igualzinha por aqui'
      : `${skippedCount} linhas ficaram de fora por prudência, porque já havia iguais por aqui`);
  }
  if (repeatedCount > 0) {
    parts.push(repeatedCount === 1
      ? 'o CSV trouxe 1 grupinho de linhas idênticas e eu deixei passar, porque isso também pode ser compra legítima'
      : `o CSV trouxe ${repeatedCount} grupinhos de linhas idênticas e eu deixei passar, porque isso também pode ser compra legítima`);
  }

  if (importedCount > 0) {
    return {
      type: skippedCount > 0 ? 'info' : 'success',
      message: `Importação concluída em ${period}: ${parts.join('; ')}.`
    };
  }

  return {
    type: 'info',
    message: `Nenhuma compra nova entrou em ${period}. ${parts.join('; ')}.`
  };
}

function buildImportReport(month, year, importedCount, skippedExistingGroups, repeatedCsvGroups) {
  const skippedGroups = Array.isArray(skippedExistingGroups)
    ? skippedExistingGroups.slice().sort(compareImportDuplicateGroupItems)
    : [];
  const repeatedGroups = Array.isArray(repeatedCsvGroups)
    ? repeatedCsvGroups.slice().sort(compareImportDuplicateGroupItems)
    : [];

  return {
    periodLabel: monthLabel(month, year),
    month: Number(month),
    year: Number(year),
    targetHref: `/month/${year}/${month}`,
    importedCount: Math.max(0, Number(importedCount || 0)),
    skippedExistingCount: skippedGroups.reduce((sum, item) => sum + Math.max(0, Number(item.count || 0)), 0),
    repeatedCsvGroupCount: repeatedGroups.length,
    skippedExistingGroups: skippedGroups,
    repeatedCsvGroups: repeatedGroups
  };
}

function formatImportPreviewDateLabel(value) {
  const safeValue = String(value || '').trim();
  if (!safeValue) return 'Sem data';
  if (/^\d{4}-\d{2}-\d{2}$/.test(safeValue)) return formatDateBR(safeValue);
  return safeValue;
}

function buildImportDayAmountKey({ txnDate, amountCents }) {
  return [String(txnDate || '').trim(), Number(amountCents) || 0].join('::');
}

function formatImportPreviewCardNumberLabel(cardNumber) {
  const normalized = normalizeImportCardNumber(cardNumber).replace(/\D/g, '');
  if (!normalized) return 'Final nao informado';
  if (normalized.length <= 4) return `Final ${normalized}`;
  return `Final ${normalized.slice(-4)}`;
}

function compareImportPreviewItems(a, b) {
  const dateA = String(a?.isoDate || '');
  const dateB = String(b?.isoDate || '');
  if (dateA !== dateB) return dateA.localeCompare(dateB);

  const amountA = Number(a?.amountCents || 0);
  const amountB = Number(b?.amountCents || 0);
  if (amountA !== amountB) return amountB - amountA;

  const descA = normalizeImportDuplicateText(a?.description);
  const descB = normalizeImportDuplicateText(b?.description);
  if (descA !== descB) return descA.localeCompare(descB, 'pt-BR');

  return Number(a?.sourceIndex || 0) - Number(b?.sourceIndex || 0);
}

function buildImportPreviewItem(txn, sourceIndex) {
  const isoDate = toISOFromBRDate(txn.txn_date) || String(txn.txn_date || '').trim() || null;
  const description = String(txn.description || '').trim() || '(sem descricao)';
  const amountCents = Number(txn.amount_cents) || 0;
  const cardNumber = normalizeImportCardNumber(txn.card_number) || null;
  const installment = resolveImportInstallmentMeta({
    raw: txn.raw,
    description,
    amountCents
  });
  const raw = buildImportInstallmentRawPayload(txn.raw || {}, installment, {
    source: installment?.source || 'statement_import'
  });

  return {
    id: `item_${sourceIndex + 1}`,
    sourceIndex: Number(sourceIndex) || 0,
    isoDate,
    dateLabel: formatImportPreviewDateLabel(isoDate || txn.txn_date),
    description,
    baseDescription: (installment && installment.baseDescription) || description,
    amountCents,
    amountLabel: formatBRLFromCents(amountCents),
    cardNumber,
    cardNumberLabel: formatImportPreviewCardNumberLabel(cardNumber),
    raw,
    installment,
    installmentLabel: installment ? `${String(installment.position).padStart(2, '0')}/${String(installment.total).padStart(2, '0')}` : null,
    projectedImportAffectedCount: 1,
    projectedImportNewTransactionCount: 1,
    projectedOverwriteAffectedCount: 1,
    projectedOverwriteNewTransactionCount: 0,
    installmentImpact: null
  };
}

function buildImportExistingMatchVersion(row) {
  return JSON.stringify({
    id: Number(row?.id || 0) || null,
    importId: Number(row?.importId || row?.import_id || 0) || null,
    cardId: Number(row?.cardId || row?.card_id || 0) || null,
    month: Number(row?.month || 0) || null,
    year: Number(row?.year || 0) || null,
    txnDate: String(row?.txnDate || row?.txn_date || '').trim() || null,
    description: String(row?.description || '').trim() || null,
    amountCents: Number(row?.amountCents ?? row?.amount_cents ?? 0) || 0,
    cardNumber: normalizeImportCardNumber(row?.cardNumber || row?.card_number) || null,
    parentTxnId: Number(row?.parentTxnId || row?.parent_txn_id || 0) || null,
    recurringRuleId: Number(row?.recurringRuleId || row?.recurring_rule_id || 0) || null
  });
}

function compareImportExistingMatches(a, b) {
  const rank = (row) => {
    if (row?.overwriteEligible) return 0;
    if (row?.isManual) return 1;
    return 2;
  };

  const rankDiff = rank(a) - rank(b);
  if (rankDiff !== 0) return rankDiff;

  const exactTextA = normalizeImportDuplicateText(a?.description);
  const exactTextB = normalizeImportDuplicateText(b?.description);
  if (exactTextA !== exactTextB) return exactTextA.localeCompare(exactTextB, 'pt-BR');

  const dateA = String(a?.txnDate || '');
  const dateB = String(b?.txnDate || '');
  if (dateA !== dateB) return dateA.localeCompare(dateB);

  const amountA = Number(a?.amountCents || 0);
  const amountB = Number(b?.amountCents || 0);
  if (amountA !== amountB) return amountB - amountA;

  return Number(a?.id || 0) - Number(b?.id || 0);
}

function mapImportExistingRow(userId, row) {
  const importId = Number(row.import_id || 0) || null;
  const monthNumber = Number(row.month || 0) || null;
  const yearNumber = Number(row.year || 0) || null;
  const isManual = !importId;
  const isClosedMonth = Boolean(monthNumber && yearNumber && isMonthClosed(userId, monthNumber, yearNumber));
  const allocationCount = Math.max(0, Number(row.allocation_count || 0));
  const raw = safeParseImportRawJson(row.raw_json);
  const installment = resolveImportInstallmentMeta({
    raw,
    description: row.description,
    amountCents: row.amount_cents
  });
  const hasInstallmentChain = Number(row.parent_txn_id || 0) > 0 || Number(row.has_child_installments || 0) > 0;

  const mapped = {
    id: Number(row.id),
    importId,
    cardId: Number(row.card_id || 0) || null,
    month: monthNumber,
    year: yearNumber,
    txnDate: String(row.txn_date || '').trim() || null,
    dateLabel: formatImportPreviewDateLabel(row.txn_date),
    description: String(row.description || '').trim() || '(sem descricao)',
    amountCents: Number(row.amount_cents) || 0,
    amountLabel: formatBRLFromCents(Number(row.amount_cents) || 0),
    cardNumber: normalizeImportCardNumber(row.card_number) || null,
    cardNumberLabel: formatImportPreviewCardNumberLabel(row.card_number),
    originLabel: importId ? 'Ja importada' : 'Lancada manualmente',
    isManual,
    isImported: !!importId,
    overwriteEligible: Boolean(isManual && !isClosedMonth),
    isClosedMonth,
    overwriteUnavailableReason: importId
      ? 'Essa coincidencia ja veio de importacao e fica so como referencia.'
      : (isClosedMonth ? getMonthLockMessage(monthNumber, yearNumber) : null),
    purchaseCategoryId: Number(row.purchase_category_id || 0) || null,
    purchaseCategoryName: String(row.purchase_category_name || '').trim() || null,
    allocationCount,
    hasInstallmentChain,
    hasRecurringRule: Number(row.recurring_rule_id || 0) > 0,
    parentTxnId: Number(row.parent_txn_id || 0) || null,
    recurringRuleId: Number(row.recurring_rule_id || 0) || null,
    raw,
    installment,
    normalizedBaseDescription: normalizeImportDuplicateText((installment && installment.baseDescription) || stripTrailingInstallmentMarker(row.description)),
    editedOriginal: originalForTransaction(row)
  };

  mapped.overwriteBadgeLabel = mapped.overwriteEligible
    ? 'Manual · elegivel'
    : (mapped.isManual ? 'Manual travado' : 'Ja importada');
  mapped.version = buildImportExistingMatchVersion(mapped);
  return mapped;
}

function getExistingImportRowsForCardDueRange(userId, cardId, startMonth, startYear, endMonth, endYear) {
  const rows = db.prepare(`
    SELECT t.id, t.import_id, t.card_id, t.txn_date, t.description, t.amount_cents, t.card_number, t.raw_json,
           t.purchase_category_id, t.parent_txn_id, t.recurring_rule_id,
           COALESCE(t.due_month, i.month) AS month,
           COALESCE(t.due_year, i.year) AS year,
           pc.name AS purchase_category_name,
           (
             SELECT COUNT(*)
             FROM allocations a
             WHERE a.user_id = t.user_id
               AND a.transaction_id = t.id
           ) AS allocation_count,
           EXISTS(
             SELECT 1
             FROM transactions tx_child
             WHERE tx_child.user_id = t.user_id
               AND tx_child.parent_txn_id = t.id
             LIMIT 1
           ) AS has_child_installments
    FROM transactions t
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    LEFT JOIN purchase_categories pc ON pc.id = t.purchase_category_id AND pc.user_id = t.user_id
    WHERE t.user_id = ?
      AND t.card_id = ?
      AND (
        COALESCE(t.due_year, i.year) > ? OR
        (COALESCE(t.due_year, i.year) = ? AND COALESCE(t.due_month, i.month) >= ?)
      )
      AND (
        COALESCE(t.due_year, i.year) < ? OR
        (COALESCE(t.due_year, i.year) = ? AND COALESCE(t.due_month, i.month) <= ?)
      )
    ORDER BY COALESCE(t.due_year, i.year) ASC, COALESCE(t.due_month, i.month) ASC, t.txn_date IS NULL ASC, t.txn_date ASC, t.amount_cents DESC, t.id ASC
  `).all(userId, cardId, startYear, startYear, startMonth, endYear, endYear, endMonth);

  return rows.map((row) => mapImportExistingRow(userId, row)).sort(compareImportExistingMatches);
}

function getExistingImportMonthRows(userId, cardId, month, year) {
  return getExistingImportRowsForCardDueRange(userId, cardId, month, year, month, year);
}

function getEditedImportedRowsForOriginalPeriod(userId, cardId, month, year) {
  const candidates = db.prepare(`
    SELECT id, raw_json FROM transactions
    WHERE user_id = ? AND import_id IS NOT NULL AND raw_json LIKE ?
  `).all(userId, `%"${IMPORT_EDIT_ORIGIN_KEY}"%`);

  return candidates.filter(({raw_json}) => {
    const origin = originalForTransaction({ raw_json });
    return origin && Number(origin.cardId || 0) === Number(cardId || 0)
      && Number(origin.month || 0) === Number(month || 0)
      && Number(origin.year || 0) === Number(year || 0);
  }).map(({id}) => getImportOverwriteTargetRow(userId, id))
    .filter(Boolean)
    .map((row) => mapImportExistingRow(userId, row));
}

function getImportMatchesForItem(item, byDayAmount, byEditedIdentity, cardId, month, year, existingMonthRows = []) {
  const byDay = byDayAmount.get(buildImportDayAmountKey({ txnDate: item.isoDate, amountCents: item.amountCents })) || [];
  const originKey = previewItemIdentity(item, cardId, month, year);
  const bySource = byEditedIdentity.get(originKey) || [];
  let matches = Array.from(new Map([...byDay, ...bySource].map((row) => [Number(row.id), row])).values());

  // Future installments generated from an earlier statement may differ by a cent.
  // They remain a possible duplicate for human review, never an automatic overwrite.
  if (!matches.length && item.installment && Number(item.installment.total || 0) > 1) {
    const expectedBase = normalizeImportDuplicateText(item.installment.baseDescription);
    const itemCardNumber = normalizeImportCardNumber(item.cardNumber);
    matches = existingMonthRows.filter((row) => {
      if (!row.isImported || !row.installment) return false;
      if (Number(row.installment.position || 0) !== Number(item.installment.position || 0)
          || Number(row.installment.total || 0) !== Number(item.installment.total || 0)) return false;
      if (Number(row.cardId || 0) !== Number(cardId || 0)) return false;
      if (row.normalizedBaseDescription !== expectedBase) return false;
      const existingCardNumber = normalizeImportCardNumber(row.cardNumber);
      return !itemCardNumber || !existingCardNumber || existingCardNumber === itemCardNumber;
    });
  }
  return matches.sort(compareImportExistingMatches);
}

// Enforce source-instance multiplicity even if a preview has been manually overridden.
// Example: the statement has two identical purchases and one was already edited => only one new row can enter.
function validateEditedImportedReimport(userId, preview, importedItems) {
  if (!Array.isArray(importedItems) || !importedItems.length) return;
  const cardId = Number(preview.cardId || 0);
  const month = Number(preview.month || 0);
  const year = Number(preview.year || 0);
  const edited = getEditedImportedRowsForOriginalPeriod(userId, cardId, month, year);
  if (!edited.length) return;
  const existingCounts = new Map();
  const addExisting = (key, id) => {
    if (!existingCounts.has(key)) existingCounts.set(key, new Set());
    existingCounts.get(key).add(id);
  };
  for (const row of [...edited, ...getExistingImportMonthRows(userId, cardId, month, year)]) {
    if (row.editedOriginal) {
      for (const key of originalIdentityKeys(row.editedOriginal)) addExisting(key, row.id);
    } else {
      const key = previewItemIdentity({isoDate:row.txnDate,description:row.description,amountCents:row.amountCents,cardNumber:row.cardNumber}, row.cardId, row.month, row.year);
      addExisting(key, row.id);
    }
  }
  const editedKeys = new Set(edited.flatMap((row) => originalIdentityKeys(row.editedOriginal)));
  const sourceCounts = new Map();
  for (const item of preview.items || []) {
    const key = previewItemIdentity(item, cardId, month, year);
    sourceCounts.set(key, (sourceCounts.get(key) || 0) + 1);
  }
  const selectedCounts = new Map();
  for (const item of importedItems) {
    const key = previewItemIdentity(item, cardId, month, year);
    selectedCounts.set(key, (selectedCounts.get(key) || 0) + 1);
  }
  for (const [key, count] of selectedCounts) {
    const existing = existingCounts.get(key)?.size || 0;
    if (editedKeys.has(key) && existing + count > (sourceCounts.get(key) || 0)) {
      throw new Error('Essa compra já foi importada e editada. A correção foi mantida, sem criar uma cópia.');
    }
  }
}

function countExactExistingMatchesForImportItem(item, matches, cardId, month, year) {
  if (!Array.isArray(matches) || !matches.length) return 0;

  const fingerprint = buildImportDuplicateFingerprint({
    cardId,
    month,
    year,
    txnDate: item.isoDate,
    description: item.description,
    amountCents: item.amountCents,
    cardNumber: item.cardNumber
  });

  const sourceIdentity = previewItemIdentity(item, cardId, month, year);
  return matches.reduce((total, row) => {
    const candidateFingerprint = buildImportDuplicateFingerprint({
      cardId,
      month,
      year,
      txnDate: row.txnDate,
      description: row.description,
      amountCents: row.amountCents,
      cardNumber: row.cardNumber
    });
    const matchesEditedOrigin = originalIdentityKeys(row.editedOriginal).includes(sourceIdentity);
    return total + (candidateFingerprint === fingerprint || matchesEditedOrigin ? 1 : 0);
  }, 0);
}


function buildImportInstallmentPreviewImpact({ item, relatedRows = [], previewMonth, previewYear } = {}) {
  const installment = item?.installment || resolveImportInstallmentMeta({ raw: item?.raw, description: item?.description, amountCents: item?.amountCents });
  if (!installment) return null;

  const schedule = buildImportInstallmentSchedule(previewMonth, previewYear, installment);
  const futureSchedule = schedule.slice(1);
  const impactBase = {
    label: `${String(installment.position).padStart(2, '0')}/${String(installment.total).padStart(2, '0')}`,
    futureCreateCount: 0,
    futureExistingCount: 0,
    hasConflict: false,
    conflictReason: null,
    projectedImportAffectedCount: 1,
    projectedOverwriteAffectedCount: 1,
    projectedOverwriteNewTransactionCount: 0,
    projectedImportNewTransactionCount: 1
  };
  if (installment.conflictReason) {
    return {
      ...impactBase,
      hasConflict: true,
      conflictReason: installment.conflictReason
    };
  }
  if (!futureSchedule.length) return impactBase;

  const scheduleKeys = new Set(futureSchedule.map((entry) => entry.dueKey));
  const matchingRows = (Array.isArray(relatedRows) ? relatedRows : [])
    .filter((row) => scheduleKeys.has(buildImportInstallmentDueKey(row.month, row.year)))
    .filter((row) => matchImportInstallmentExistingRowToItem(row, item));

  const rootGroups = new Map();
  const dueGroups = new Map();
  const mismatchedTotals = new Set();

  matchingRows.forEach((row) => {
    const rootKey = Number(row.parentTxnId || row.id || 0) || Number(row.id || 0);
    if (!rootGroups.has(rootKey)) rootGroups.set(rootKey, []);
    rootGroups.get(rootKey).push(row);

    const dueKey = buildImportInstallmentDueKey(row.month, row.year);
    if (!dueGroups.has(dueKey)) dueGroups.set(dueKey, []);
    dueGroups.get(dueKey).push(row);

    const rowInstallment = row.installment || null;
    if (rowInstallment && Number(rowInstallment.total || 0) > 1 && Number(rowInstallment.total || 0) !== Number(installment.total || 0)) {
      mismatchedTotals.add(Number(rowInstallment.total || 0));
    }
  });

  let conflictReason = null;
  if (mismatchedTotals.size > 0) {
    conflictReason = 'O app encontrou parcelas parecidas com total diferente.';
  } else if (rootGroups.size > 1) {
    conflictReason = 'O app encontrou mais de uma cadeia parecida nas próximas faturas.';
  } else if (Array.from(dueGroups.values()).some((rows) => rows.length > 1)) {
    conflictReason = 'Mais de uma parcela parecida apareceu no mesmo mês futuro.';
  }

  const futureExistingCount = futureSchedule.reduce((sum, entry) => sum + (dueGroups.has(entry.dueKey) ? 1 : 0), 0);
  const futureCreateCount = conflictReason ? 0 : futureSchedule.reduce((sum, entry) => sum + (dueGroups.has(entry.dueKey) ? 0 : 1), 0);

  return {
    ...impactBase,
    futureCreateCount,
    futureExistingCount,
    hasConflict: !!conflictReason,
    conflictReason,
    matchedChainRootId: rootGroups.size === 1 ? Array.from(rootGroups.keys())[0] : null,
    projectedImportAffectedCount: 1 + futureCreateCount,
    projectedOverwriteAffectedCount: 1 + futureCreateCount,
    projectedOverwriteNewTransactionCount: futureCreateCount,
    projectedImportNewTransactionCount: 1 + futureCreateCount
  };
}

function buildImportPreviewSummary({ parsedCount, parsedTotalCents, existingCount, existingTotalCents, autoCount, autoTotalCents, autoAffectedCount = 0, appDuplicateCandidates, csvDuplicateGroups }) {
  const appDuplicateCount = appDuplicateCandidates.length;
  const appDuplicateTotalCents = appDuplicateCandidates.reduce((sum, candidate) => sum + Number(candidate.amountCents || 0), 0);
  const csvDuplicateGroupCount = csvDuplicateGroups.length;
  const csvDuplicateLineCount = csvDuplicateGroups.reduce((sum, group) => sum + Number(group.occurrenceCount || 0), 0);
  const csvDuplicateTotalCents = csvDuplicateGroups.reduce((sum, group) => sum + Number(group.groupTotalCents || 0), 0);
  const defaultCsvCount = csvDuplicateGroups.reduce((sum, group) => sum + Number(group.defaultKeepCount || 0), 0);
  const defaultCsvAffectedCount = csvDuplicateGroups.reduce((sum, group) => sum + Number(group.defaultAffectedCount || 0), 0);
  const defaultCsvTotalCents = csvDuplicateGroups.reduce((sum, group) => sum + (Number(group.amountCents || 0) * Number(group.defaultKeepCount || 0)), 0);
  const defaultFinalCount = autoCount + defaultCsvCount;
  const defaultFinalAffectedCount = autoAffectedCount + defaultCsvAffectedCount;
  const defaultFinalTotalCents = autoTotalCents + defaultCsvTotalCents;
  const projectedCardCount = existingCount + defaultFinalCount;
  const projectedCardTotalCents = existingTotalCents + defaultFinalTotalCents;

  return {
    parsedCount,
    parsedTotalCents,
    parsedTotalLabel: formatBRLFromCents(parsedTotalCents),
    existingCount,
    existingTotalCents,
    existingTotalLabel: formatBRLFromCents(existingTotalCents),
    autoCount,
    autoTotalCents,
    autoTotalLabel: formatBRLFromCents(autoTotalCents),
    appDuplicateCount,
    appDuplicateTotalCents,
    appDuplicateTotalLabel: formatBRLFromCents(appDuplicateTotalCents),
    csvDuplicateGroupCount,
    csvDuplicateLineCount,
    csvDuplicateTotalCents,
    csvDuplicateTotalLabel: formatBRLFromCents(csvDuplicateTotalCents),
    defaultFinalCount,
    defaultNewImportCount: defaultFinalCount,
    defaultOverwriteCount: 0,
    defaultFinalAffectedCount,
    defaultFinalTotalCents,
    defaultFinalTotalLabel: formatBRLFromCents(defaultFinalTotalCents),
    projectedCardCount,
    projectedCardTotalCents,
    projectedCardTotalLabel: formatBRLFromCents(projectedCardTotalCents)
  };
}

function buildImportPreviewData({ userId, cardId, cardName, month, year, originalFilename, txns }) {
  const items = txns.map((txn, index) => buildImportPreviewItem(txn, index));
  const itemMap = new Map(items.map((item) => [item.id, item]));
  const existingRows = getExistingImportMonthRows(userId, cardId, month, year);
  const editedSourceRows = getEditedImportedRowsForOriginalPeriod(userId, cardId, month, year);
  const editedByIdentity = new Map();
  editedSourceRows.forEach((row) => {
    originalIdentityKeys(row.editedOriginal).forEach((identity) => {
      if (!editedByIdentity.has(identity)) editedByIdentity.set(identity, []);
      editedByIdentity.get(identity).push(row);
    });
  });
  const maxFutureOffset = items.reduce((maxOffset, item) => {
    const installment = item.installment || null;
    if (!installment) return maxOffset;
    return Math.max(maxOffset, Math.max(0, Number(installment.total || 0) - Number(installment.position || 0)));
  }, 0);
  const lastDue = maxFutureOffset > 0 ? shiftMonth(year, month, maxFutureOffset) : { month, year };
  const existingRowsInRange = getExistingImportRowsForCardDueRange(userId, cardId, month, year, lastDue.month, lastDue.year);
  const existingByDayAmount = new Map();

  for (const row of existingRows) {
    const key = buildImportDayAmountKey({ txnDate: row.txnDate, amountCents: row.amountCents });
    if (!existingByDayAmount.has(key)) existingByDayAmount.set(key, []);
    existingByDayAmount.get(key).push(row);
  }

  items.forEach((item) => {
    const installmentImpact = buildImportInstallmentPreviewImpact({
      item,
      relatedRows: existingRowsInRange,
      previewMonth: month,
      previewYear: year
    });
    if (!installmentImpact) return;
    item.installmentImpact = installmentImpact;
    item.projectedImportAffectedCount = Number(installmentImpact.projectedImportAffectedCount || 1);
    item.projectedImportNewTransactionCount = Number(installmentImpact.projectedImportNewTransactionCount || 1);
    item.projectedOverwriteAffectedCount = Number(installmentImpact.projectedOverwriteAffectedCount || 1);
    item.projectedOverwriteNewTransactionCount = Number(installmentImpact.projectedOverwriteNewTransactionCount || 0);
  });

  const csvGroupsByFingerprint = new Map();
  for (const item of items) {
    const fingerprint = buildImportDuplicateFingerprint({
      cardId,
      month,
      year,
      txnDate: item.isoDate,
      description: item.description,
      amountCents: item.amountCents,
      cardNumber: item.cardNumber
    });
    if (!csvGroupsByFingerprint.has(fingerprint)) csvGroupsByFingerprint.set(fingerprint, []);
    csvGroupsByFingerprint.get(fingerprint).push(item.id);
  }

  const csvDuplicateGroups = [];
  const csvGroupIdByItemId = new Map();

  for (const itemIds of csvGroupsByFingerprint.values()) {
    if (itemIds.length <= 1) continue;
    const groupItems = itemIds.map((itemId) => itemMap.get(itemId)).filter(Boolean).sort(compareImportPreviewItems);
    if (!groupItems.length) continue;

    const representative = groupItems[0];
    const existingMatches = getImportMatchesForItem(representative, existingByDayAmount, editedByIdentity, cardId, month, year, existingRows);
    const defaultKeepCount = Math.max(0, Math.min(groupItems.length, groupItems.length - existingMatches.length));
    const exactMatchCount = countExactExistingMatchesForImportItem(representative, existingMatches, cardId, month, year);
    const groupId = `csv_group_${csvDuplicateGroups.length + 1}`;
    const defaultImportItems = groupItems.slice(0, defaultKeepCount);
    const defaultImportItemIds = defaultImportItems.map((item) => item.id);
    const defaultAffectedCount = defaultImportItems.reduce((sum, item) => sum + Number(item.projectedImportAffectedCount || 1), 0);

    groupItems.forEach((item) => csvGroupIdByItemId.set(item.id, groupId));

    csvDuplicateGroups.push({
      id: groupId,
      representativeItemId: representative.id,
      itemIds: groupItems.map((item) => item.id),
      defaultImportItemIds,
      defaultAffectedCount,
      occurrenceCount: groupItems.length,
      defaultKeepCount,
      amountCents: representative.amountCents,
      amountLabel: representative.amountLabel,
      groupTotalCents: representative.amountCents * groupItems.length,
      groupTotalLabel: formatBRLFromCents(representative.amountCents * groupItems.length),
      existingMatchCount: existingMatches.length,
      exactMatchCount,
      existingMatches
    });
  }

  const appDuplicateCandidates = [];
  const autoItemIds = [];

  const sortedItems = items.slice().sort(compareImportPreviewItems);
  for (const item of sortedItems) {
    if (csvGroupIdByItemId.has(item.id)) continue;

    const existingMatches = getImportMatchesForItem(item, existingByDayAmount, editedByIdentity, cardId, month, year, existingRows);
    if (existingMatches.length) {
      const exactMatchCount = countExactExistingMatchesForImportItem(item, existingMatches, cardId, month, year);
      const overwriteCandidates = existingMatches.filter((match) => match.overwriteEligible);
      const lockedManualMatches = existingMatches.filter((match) => match.isManual && !match.overwriteEligible);
      const importedMatches = existingMatches.filter((match) => match.isImported);
      const installmentImpact = item.installmentImpact || null;

      appDuplicateCandidates.push({
        id: `app_group_${appDuplicateCandidates.length + 1}`,
        itemId: item.id,
        amountCents: item.amountCents,
        amountLabel: item.amountLabel,
        existingMatchCount: existingMatches.length,
        exactMatchCount,
        existingMatches,
        overwriteCandidateIds: overwriteCandidates.map((match) => Number(match.id || 0)).filter(Boolean),
        overwriteEligibleCount: overwriteCandidates.length,
        overwriteEligible: overwriteCandidates.length > 0,
        hasMultipleOverwriteTargets: overwriteCandidates.length > 1,
        defaultOverwriteTargetId: overwriteCandidates.length === 1 ? Number(overwriteCandidates[0].id || 0) : null,
        lockedManualCount: lockedManualMatches.length,
        importedMatchCount: importedMatches.length,
        overwriteUnavailableReason: overwriteCandidates.length > 0
          ? null
          : (lockedManualMatches.length > 0
              ? 'Os manuais encontrados ficam só como referência porque esse mês está fechado.'
              : 'As coincidências daqui ficam só como referência, porque já vieram de importação.'),
        installmentImpact,
        projectedImportAffectedCount: 1,
        projectedImportNewTransactionCount: 1,
        projectedOverwriteAffectedCount: installmentImpact ? Number(installmentImpact.projectedOverwriteAffectedCount || 1) : 1,
        projectedOverwriteNewTransactionCount: installmentImpact ? Number(installmentImpact.projectedOverwriteNewTransactionCount || 0) : 0
      });
      continue;
    }

    autoItemIds.push(item.id);
  }

  const autoItems = autoItemIds.map((itemId) => itemMap.get(itemId)).filter(Boolean);
  const parsedCount = items.length;
  const parsedTotalCents = items.reduce((sum, item) => sum + Number(item.amountCents || 0), 0);
  const existingCount = existingRows.length;
  const existingTotalCents = existingRows.reduce((sum, row) => sum + Number(row.amountCents || 0), 0);
  const autoCount = autoItems.length;
  const autoTotalCents = autoItems.reduce((sum, item) => sum + Number(item.amountCents || 0), 0);
  const autoAffectedCount = autoItems.reduce((sum, item) => sum + Number(item.projectedImportAffectedCount || 1), 0);

  return {
    id: typeof crypto.randomUUID === 'function' ? crypto.randomUUID() : crypto.randomBytes(16).toString('hex'),
    createdAt: nowIso(),
    originalFilename: originalFilename || 'fatura.csv',
    cardId,
    cardName,
    month,
    year,
    periodLabel: monthLabel(month, year),
    formSeed: { cardId, month, year },
    items,
    autoItemIds,
    appDuplicateCandidates,
    csvDuplicateGroups,
    summary: buildImportPreviewSummary({
      parsedCount,
      parsedTotalCents,
      existingCount,
      existingTotalCents,
      autoCount,
      autoTotalCents,
      autoAffectedCount,
      appDuplicateCandidates,
      csvDuplicateGroups
    })
  };
}

function resolveImportPreviewSelection(preview, body) {
  const safeBody = body || {};
  const importedItemIds = [];
  const seenImportedItemIds = new Set();
  const overwriteActions = [];
  const itemMap = new Map((preview?.items || []).map((item) => [item.id, item]));

  const pushImportedItemId = (itemId) => {
    if (!itemId || seenImportedItemIds.has(itemId)) return;
    if (!itemMap.has(itemId)) return;
    seenImportedItemIds.add(itemId);
    importedItemIds.push(itemId);
  };

  const normalizeResolution = (candidateId) => {
    const explicitResolution = String(safeBody[`app_resolution_${candidateId}`] || '').trim().toLowerCase();
    if (['skip', 'import', 'overwrite'].includes(explicitResolution)) return explicitResolution;
    return String(safeBody[`keep_app_${candidateId}`] || '') === '1' ? 'import' : 'skip';
  };

  for (const itemId of preview?.autoItemIds || []) {
    pushImportedItemId(itemId);
  }

  for (const candidate of preview?.appDuplicateCandidates || []) {
    const resolution = normalizeResolution(candidate.id);
    if (resolution === 'import') {
      pushImportedItemId(candidate.itemId);
      continue;
    }
    if (resolution !== 'overwrite') continue;

    const eligibleIds = Array.isArray(candidate.overwriteCandidateIds)
      ? candidate.overwriteCandidateIds.map((value) => Number(value || 0)).filter(Boolean)
      : [];
    let targetTransactionId = Number(safeBody[`app_overwrite_target_${candidate.id}`] || 0);
    if ((!targetTransactionId || !eligibleIds.includes(targetTransactionId)) && eligibleIds.length === 1) {
      targetTransactionId = eligibleIds[0];
    }

    overwriteActions.push({
      candidateId: candidate.id,
      itemId: candidate.itemId,
      targetTransactionId: targetTransactionId || null,
      resolution: 'overwrite'
    });
  }

  for (const group of preview?.csvDuplicateGroups || []) {
    const rawKeepCount = safeBody[`keep_csv_${group.id}`];
    const fallbackKeepCount = Number(group.defaultKeepCount || 0);
    let keepCount = Number(rawKeepCount);
    if (!Number.isInteger(keepCount)) keepCount = fallbackKeepCount;
    keepCount = Math.max(0, Math.min(Number(group.occurrenceCount || 0), keepCount));

    for (const itemId of (group.itemIds || []).slice(0, keepCount)) {
      pushImportedItemId(itemId);
    }
  }

  return {
    importedItems: importedItemIds
      .map((itemId) => itemMap.get(itemId))
      .filter(Boolean)
      .sort((a, b) => Number(a.sourceIndex || 0) - Number(b.sourceIndex || 0)),
    overwriteActions
  };
}

function hasChildInstallmentsForTransaction(userId, txnId) {
  const safeTxnId = Number(txnId || 0);
  if (!safeTxnId) return false;
  return !!db.prepare(`
    SELECT 1
    FROM transactions t
    WHERE t.user_id = ?
      AND t.parent_txn_id = ?
    LIMIT 1
  `).get(userId, safeTxnId);
}

function buildImportInstallmentExecutionPlan({ userId, cardId, previewMonth, previewYear, item, overwriteTargetRow = null, suppressFutureExpansion = false } = {}) {
  const installment = item?.installment || resolveImportInstallmentMeta({ raw: item?.raw, description: item?.description, amountCents: item?.amountCents });
  if (!installment) return null;

  const schedule = buildImportInstallmentSchedule(previewMonth, previewYear, installment);
  const currentEntry = schedule[0] || null;
  const futureSchedule = schedule.slice(1);
  if (installment.conflictReason) {
    return {
      installment,
      currentEntry,
      futureSchedule,
      currentDescription: formatInstallmentDescription(installment.baseDescription, installment.position, installment.total),
      currentRaw: buildImportInstallmentRawPayload(item.raw || {}, installment, {
        source: 'statement_import',
        generated_future_installment: false,
        conflictReason: installment.conflictReason
      }),
      matchedChainRootId: null,
      overwriteCurrentParentTxnId: null,
      currentInsertParentTxnId: overwriteTargetRow
        ? (Number(overwriteTargetRow.parent_txn_id || overwriteTargetRow.parentTxnId || 0) || null)
        : null,
      futureExistingCount: 0,
      futureCreateCount: 0,
      futureRowsToCreate: [],
      hasConflict: true,
      conflictReason: installment.conflictReason
    };
  }
  const futureKeys = new Set(futureSchedule.map((entry) => entry.dueKey));
  const relatedRows = futureSchedule.length
    ? getExistingImportRowsForCardDueRange(userId, cardId, futureSchedule[0].dueMonth, futureSchedule[0].dueYear, futureSchedule[futureSchedule.length - 1].dueMonth, futureSchedule[futureSchedule.length - 1].dueYear)
    : [];
  const matchingRows = relatedRows
    .filter((row) => futureKeys.has(buildImportInstallmentDueKey(row.month, row.year)))
    .filter((row) => matchImportInstallmentExistingRowToItem(row, item));

  const rootGroups = new Map();
  const dueGroups = new Map();
  const mismatchedTotals = new Set();
  matchingRows.forEach((row) => {
    const rootKey = Number(row.parentTxnId || row.id || 0) || Number(row.id || 0);
    if (!rootGroups.has(rootKey)) rootGroups.set(rootKey, []);
    rootGroups.get(rootKey).push(row);

    const dueKey = buildImportInstallmentDueKey(row.month, row.year);
    if (!dueGroups.has(dueKey)) dueGroups.set(dueKey, []);
    dueGroups.get(dueKey).push(row);

    const rowInstallment = row.installment || null;
    if (rowInstallment && Number(rowInstallment.total || 0) > 1 && Number(rowInstallment.total || 0) !== Number(installment.total || 0)) {
      mismatchedTotals.add(Number(rowInstallment.total || 0));
    }
  });

  let conflictReason = null;
  if (mismatchedTotals.size > 0) {
    conflictReason = 'O app encontrou parcelas parecidas com total diferente.';
  } else if (rootGroups.size > 1) {
    conflictReason = 'O app encontrou mais de uma cadeia parecida nas próximas faturas.';
  } else if (Array.from(dueGroups.values()).some((rows) => rows.length > 1)) {
    conflictReason = 'Mais de uma parcela parecida apareceu no mesmo mês futuro.';
  }

  const matchedGroupRootId = rootGroups.size === 1 ? Number(Array.from(rootGroups.keys())[0] || 0) || null : null;
  let overwriteCurrentParentTxnId = null;
  if (!conflictReason && overwriteTargetRow && matchedGroupRootId) {
    const targetOwnRootId = Number(overwriteTargetRow.parent_txn_id || overwriteTargetRow.parentTxnId || overwriteTargetRow.id || 0) || null;
    const targetHasOwnChain = Boolean(Number(overwriteTargetRow.parent_txn_id || overwriteTargetRow.parentTxnId || 0) > 0 || hasChildInstallmentsForTransaction(userId, overwriteTargetRow.id));
    if (targetOwnRootId && matchedGroupRootId !== targetOwnRootId) {
      if (targetHasOwnChain) {
        conflictReason = 'A parcela atual já faz parte de outra cadeia parcelada.';
      } else {
        overwriteCurrentParentTxnId = matchedGroupRootId;
      }
    }
  }

  if (!conflictReason && suppressFutureExpansion) {
    conflictReason = 'A expansão automática ficou desligada porque a linha atual foi mantida como nova mesmo com coincidência neste mês.';
  }

  const futureExistingCount = futureSchedule.reduce((sum, entry) => sum + (dueGroups.has(entry.dueKey) ? 1 : 0), 0);
  const futureRowsToCreate = conflictReason
    ? []
    : futureSchedule
        .filter((entry) => !dueGroups.has(entry.dueKey))
        .map((entry) => {
          const installmentMeta = buildImportInstallmentMeta(entry.position, installment.total, installment.baseDescription, {
            source: 'statement_import',
            fromRaw: false
          });
          return {
            dueMonth: entry.dueMonth,
            dueYear: entry.dueYear,
            description: formatInstallmentDescription(installment.baseDescription, entry.position, installment.total),
            amountCents: Number(item.amountCents || 0),
            cardNumber: normalizeImportCardNumber(item.cardNumber) || null,
            isoDate: item.isoDate || null,
            purchaseCategoryId: overwriteTargetRow ? (Number(overwriteTargetRow.purchase_category_id || overwriteTargetRow.purchaseCategoryId || 0) || null) : null,
            raw: buildImportInstallmentRawPayload(item.raw || {}, installmentMeta, {
              source: 'statement_import',
              generated_future_installment: true
            })
          };
        });

  return {
    installment,
    currentEntry,
    futureSchedule,
    currentDescription: formatInstallmentDescription(installment.baseDescription, installment.position, installment.total),
    currentRaw: buildImportInstallmentRawPayload(item.raw || {}, installment, {
      source: 'statement_import',
      generated_future_installment: false
    }),
    matchedChainRootId: matchedGroupRootId,
    overwriteCurrentParentTxnId,
    currentInsertParentTxnId: overwriteTargetRow
      ? (overwriteCurrentParentTxnId || Number(overwriteTargetRow.parent_txn_id || overwriteTargetRow.parentTxnId || 0) || null)
      : (matchedGroupRootId || null),
    futureExistingCount,
    futureCreateCount: futureRowsToCreate.length,
    futureRowsToCreate,
    hasConflict: !!conflictReason,
    conflictReason
  };
}

function buildImportConfirmationMessage(preview, importedSummary = {}, overwrittenCount = 0) {
  const periodLabel = preview?.periodLabel || monthLabel(preview?.month, preview?.year);
  const summaryPayload = typeof importedSummary === 'object' && importedSummary !== null
    ? importedSummary
    : {
        importedLineCount: importedSummary,
        overwrittenCount
      };

  const safeImportedCount = Math.max(0, Number(summaryPayload.importedLineCount || 0));
  const safeOverwrittenCount = Math.max(0, Number(summaryPayload.overwrittenCount || 0));
  const safeCreatedTransactionCount = Math.max(0, Number(summaryPayload.createdTransactionCount || 0));
  const safeFutureCreatedCount = Math.max(0, Number(summaryPayload.futureCreatedCount || 0));
  const safeBlockedFutureExpansionCount = Math.max(0, Number(summaryPayload.blockedFutureExpansionCount || 0));

  if (safeImportedCount <= 0 && safeOverwrittenCount <= 0) {
    return {
      type: 'info',
      message: `Nada ficou marcado para entrar em ${periodLabel}. A previa continua aberta para você ajustar.`
    };
  }

  const summary = preview?.summary || {};
  const reviewedParts = [];
  if (Number(summary.appDuplicateCount || 0) > 0) {
    reviewedParts.push(formatCountLabel(summary.appDuplicateCount, 'suspeita no app', 'suspeitas no app'));
  }
  if (Number(summary.csvDuplicateGroupCount || 0) > 0) {
    reviewedParts.push(formatCountLabel(summary.csvDuplicateGroupCount, 'grupo repetido no CSV', 'grupos repetidos no CSV'));
  }

  const actionParts = [];
  if (safeImportedCount > 0) {
    actionParts.push(safeImportedCount === 1
      ? '1 linha nova entrou'
      : `${safeImportedCount} linhas novas entraram`);
  }
  if (safeOverwrittenCount > 0) {
    actionParts.push(safeOverwrittenCount === 1
      ? '1 lancamento manual foi sobrescrito'
      : `${safeOverwrittenCount} lancamentos manuais foram sobrescritos`);
  }

  const detailParts = [];
  if (safeCreatedTransactionCount > safeImportedCount) {
    detailParts.push(safeCreatedTransactionCount === 1
      ? '1 transacao foi criada'
      : `${safeCreatedTransactionCount} transacoes foram criadas`);
  }
  if (safeFutureCreatedCount > 0) {
    detailParts.push(safeFutureCreatedCount === 1
      ? '1 parcela futura ficou preparada'
      : `${safeFutureCreatedCount} parcelas futuras ficaram preparadas`);
  }
  if (safeBlockedFutureExpansionCount > 0) {
    detailParts.push(safeBlockedFutureExpansionCount === 1
      ? '1 cadeia parcelada ficou so na parcela atual por prudencia'
      : `${safeBlockedFutureExpansionCount} cadeias parceladas ficaram so na parcela atual por prudencia`);
  }

  const baseMessage = `${actionParts.join(' e ')} em ${periodLabel}.`;
  const detailMessage = detailParts.length ? ` ${detailParts.join('. ')}.` : '';

  if (!reviewedParts.length) {
    return { type: 'success', message: `${baseMessage}${detailMessage} Tudo certinho por aqui.` };
  }

  return {
    type: 'success',
    message: `${baseMessage}${detailMessage} Revisei ${reviewedParts.join(' e ')} com voce antes de confirmar.`
  };
}

// Import
registerImportRoutes(app, {
  ensureAuthenticated,
  ensureCanImport,
  upload,
  safeRenderView,
  formatBRLFromCents,
  getActiveCards,
  db,
  clearImportPreview,
  setImportPreview,
  setImportFormSeed,
  parseCsvByCardName,
  buildImportPreviewData,
  formatCountLabel,
  resolveImportPreviewSelection,
  nowIso,
  getImportOverwriteTargetRow,
  buildImportExistingMatchVersion,
  buildImportOverwriteAuditSnapshot,
  buildImportOverwriteDescription,
  buildImportInstallmentExecutionPlan,
  isMonthClosed,
  getMonthLockMessage,
  getTransactionScopeRowsByIds,
  syncEqualAllocationsForEditedTransactions,
  buildImportConfirmationMessage,
  validateEditedImportedReimport,
  createNotification,
  onTransactionsPersisted: ({ userId }) => queueUnassignedPurchaseDiscovery(userId),
  setFlash
});

function buildOrder(sort, dir) {
  const d = (dir || "asc").toLowerCase() === "desc" ? "DESC" : "ASC";
  const sortMap = {
    date: "t.txn_date",
    amount: "t.amount_cents",
    card: "c.name",
    desc: "t.description",
    allocated: "alloc_count",
    number: "t.card_number"
  };
  const col = sortMap[sort] || "t.txn_date";
  if (sort === "date") return `t.txn_date IS NULL ASC, ${col} ${d}, t.id ${d}`;
  return `${col} ${d}, t.id ${d}`;
}

function parseChronologicalOrder(value) {
  const normalized = String(value || '').trim().toLowerCase();
  if (["recent", "recent_first", "latest", "desc", "newest"].includes(normalized)) return "recent";
  if (["oldest", "oldest_first", "asc", "old", "earliest"].includes(normalized)) return "oldest";
  return null;
}

function resolveChronologicalDirection(order, fallback = "recent") {
  const normalized = parseChronologicalOrder(order) || fallback;
  return normalized === "oldest" ? "asc" : "desc";
}

function normalizeLedgerFilterText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}

function ledgerTextIncludes(value, query) {
  const q = normalizeLedgerFilterText(query);
  if (!q) return true;
  return normalizeLedgerFilterText(value).includes(q);
}

function getMoneyFilterDigits(value) {
  return String(value || '').replace(/\D/g, '');
}

function buildMonthLedgerRows(txns = [], sharedRows = [], { sort = 'date', dir = 'asc' } = {}) {
  const ownRows = (Array.isArray(txns) ? txns : []).map((txn) => ({
    kind: 'own',
    id: `txn:${Number(txn?.id || 0)}`,
    isShared: false,
    isReadOnly: false,
    txn,
    date: txn?.txn_date || '',
    description: txn?.description || '',
    cardName: txn?.card_name || '',
    cardNumber: txn?.card_number || '',
    amountCents: Number(txn?.amount_cents || 0),
    categoryName: txn?.purchase_category_name || '',
    categoryId: Number(txn?.purchase_category_id || 0) || null,
    allocatedScore: Number(txn?.alloc_count || 0) > 0 ? 1 : 0,
    stableId: Number(txn?.id || 0)
  }));

  const projectedRows = (Array.isArray(sharedRows) ? sharedRows : []).map((item) => ({
    kind: 'shared',
    id: item?.id || `shared-request:${Number(item?.sourceRequestId || 0)}`,
    isShared: true,
    isReadOnly: true,
    shared: item,
    date: item?.date || '',
    description: item?.description || '',
    cardName: item?.sharedCardLabel || item?.ledgerCardName || item?.virtualCardName || item?.cardName || '',
    cardNumber: item?.cardNumber || '',
    amountCents: Number(item?.amountCents || 0),
    categoryName: item?.categoryName || item?.purchaseCategoryName || 'Compartilhadas',
    categoryId: Number(item?.purchaseCategoryId || item?.categoryId || 0) || null,
    allocatedScore: 1,
    stableId: Number(item?.sourceRequestId || 0)
  }));

  const rows = ownRows.concat(projectedRows);
  const normalizedSort = ['date', 'amount', 'card', 'desc', 'allocated', 'number'].includes(String(sort || '')) ? String(sort) : 'date';
  const direction = String(dir || 'asc').toLowerCase() === 'desc' ? -1 : 1;
  const collator = new Intl.Collator('pt-BR', { sensitivity: 'base', numeric: true });

  function valueFor(row) {
    switch (normalizedSort) {
      case 'amount': return Number(row.amountCents || 0);
      case 'card': return String(row.cardName || '');
      case 'desc': return String(row.description || '');
      case 'allocated': return Number(row.allocatedScore || 0);
      case 'number': return String(row.cardNumber || '');
      case 'date':
      default: return String(row.date || '');
    }
  }

  rows.sort((a, b) => {
    const av = valueFor(a);
    const bv = valueFor(b);
    let cmp = 0;
    if (typeof av === 'number' && typeof bv === 'number') {
      cmp = av === bv ? 0 : (av < bv ? -1 : 1);
    } else {
      cmp = collator.compare(String(av || ''), String(bv || ''));
    }
    if (cmp !== 0) return cmp * direction;

    const dateCmp = collator.compare(String(a.date || ''), String(b.date || ''));
    if (dateCmp !== 0) return dateCmp * (normalizedSort === 'date' ? direction : -1);
    if (a.kind !== b.kind) return a.kind === 'own' ? -1 : 1;
    return (Number(a.stableId || 0) - Number(b.stableId || 0)) * (normalizedSort === 'date' ? direction : 1);
  });

  return rows;
}

function buildCardHealthDetailModuleSummary(userId, month, year, {
  visibleCards = null,
  statementByCard = null,
  cardTotalsMap = null,
  isClosed = false,
  today = dayjs()
} = {}) {
  const safeUserId = Number(userId || 0);
  const safeMonth = Number(month || 0);
  const safeYear = Number(year || 0);
  const referenceToday = dayjs(today).isValid() ? dayjs(today).startOf('day') : dayjs().startOf('day');

  const baseSummary = {
    eyebrow: 'Saúde dos cartões',
    title: 'Saúde dos cartões',
    subtitle: 'Fatura, próximos meses e rateios em um só lugar.',
    primaryCta: {
      href: `/summary/${safeYear}/${safeMonth}`,
      label: 'Resumo'
    },
    secondaryCta: {
      href: '/geral',
      label: 'Visão Mensal'
    },
    chips: [],
    hasAnyData: false,
    useCompactState: true,
    isAllClear: false,
    compact: {
      tone: 'default',
      title: 'Seu painel de cartão está quietinho.',
      description: 'Quando entrar fatura, mês futuro ou rateio com terceiros, esse bloco acorda sem bagunçar o topo.',
      badges: [
        { tone: 'default', label: 'Sem fatura aberta' },
        { tone: 'default', label: 'Sem próximo mês puxando' },
        { tone: 'default', label: 'Sem radar urgente' }
      ]
    },
    current: {
      totalCents: 0,
      paidCents: 0,
      remainingCents: 0,
      progressPct: 0,
      cardCount: 0,
      cards: [],
      countLabel: 'Sem cartão puxando esta referência.',
      nextDueLabel: null,
      nextDueCardName: null,
      pressureLabel: 'Sem cartão pressionando o mês por aqui.',
      ctaHref: `/summary/${safeYear}/${safeMonth}`,
      ctaLabel: 'Resumo'
    },
    future: {
      totalCents: 0,
      paidCents: 0,
      remainingCents: 0,
      monthCount: 0,
      countLabel: 'Nenhuma competência futura aberta por enquanto.',
      firstLabel: null,
      leadLabel: 'Os próximos períodos aparecem em Visão Mensal.',
      ctaHref: '/geral',
      ctaLabel: 'Visão Mensal'
    },
    thirdParties: {
      totalCents: 0,
      paidCents: 0,
      remainingCents: 0,
      progressPct: 0,
      personCount: 0,
      countLabel: 'Sem valores atribuídos a outras pessoas neste mês.',
      highlightLabel: 'Quando alguém participar da conta, o retrato aparece aqui.',
      ctaHref: `/summary/${safeYear}/${safeMonth}`,
      ctaLabel: 'Resumo'
    },
    radar: {
      signalCount: 0,
      signalLabel: 'Sem susto operacional por agora.',
      items: [],
      ctaHref: `/month/${safeYear}/${safeMonth}`,
      ctaLabel: 'Compras'
    }
  };

  if (!safeUserId || !safeMonth || !safeYear) {
    return baseSummary;
  }

  const cards = Array.isArray(visibleCards) ? visibleCards : getVisibleCardsForMonth(safeUserId, safeMonth, safeYear);

  let localCardTotalsMap = cardTotalsMap instanceof Map ? cardTotalsMap : null;
  if (!localCardTotalsMap) {
    const cardTotalsRows = db.prepare(`
      SELECT t.card_id, SUM(t.amount_cents) AS total_cents
      FROM transactions t
      LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
      WHERE t.user_id = ?
        AND (
          (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
          (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
        )
      GROUP BY t.card_id
    `).all(safeUserId, safeMonth, safeYear, safeMonth, safeYear);
    localCardTotalsMap = new Map(cardTotalsRows.map((row) => [Number(row.card_id || 0), Math.max(0, Number(row.total_cents || 0))]));
  }

  let localStatementByCard = statementByCard instanceof Map ? statementByCard : null;
  if (!localStatementByCard) {
    const statementRows = db.prepare(`
      SELECT card_id, computed_due_date, override_due_date, paid_cents
      FROM card_statements
      WHERE user_id = ? AND month = ? AND year = ?
    `).all(safeUserId, safeMonth, safeYear);
    localStatementByCard = new Map(statementRows.map((row) => [Number(row.card_id || 0), row]));
  }

  const currentCards = cards
    .map((card) => {
      const safeCardId = Number(card?.id || 0);
      const stmt = localStatementByCard.get(safeCardId);
      const computedDueDate = computeDueDate({
        year: safeYear,
        month: safeMonth,
        dueDay: card?.due_day,
        holidayScope: card?.holiday_scope || 'BR'
      });
      const dueDate = stmt?.override_due_date || stmt?.computed_due_date || computedDueDate || null;
      const totalCents = Math.max(0, Number(localCardTotalsMap.get(safeCardId) || 0));
      const paidCents = Math.max(0, Number(stmt?.paid_cents || 0));
      const remainingCents = Math.max(0, totalCents - paidCents);
      const diffDays = dueDate ? dayjs(dueDate).startOf('day').diff(referenceToday, 'day') : null;
      return {
        card_id: safeCardId,
        card_name: card?.name || 'Cartão',
        total_cents: totalCents,
        paid_cents: paidCents,
        remaining_cents: remainingCents,
        due_date: dueDate,
        diff_days: diffDays,
        close_day: normalizeDayNumber(card?.close_day),
        due_day: normalizeDayNumber(card?.due_day)
      };
    })
    .filter((item) => item.total_cents > 0 || item.paid_cents > 0)
    .sort((a, b) => {
      const aTime = a.due_date ? dayjs(a.due_date).valueOf() : Number.MAX_SAFE_INTEGER;
      const bTime = b.due_date ? dayjs(b.due_date).valueOf() : Number.MAX_SAFE_INTEGER;
      if (aTime !== bTime) return aTime - bTime;
      return a.card_name.localeCompare(b.card_name, 'pt-BR', { sensitivity: 'base' });
    });

  const currentTotals = currentCards.reduce((acc, item) => {
    acc.totalCents += Number(item.total_cents || 0);
    acc.paidCents += Number(item.paid_cents || 0);
    acc.remainingCents += Number(item.remaining_cents || 0);
    return acc;
  }, { totalCents: 0, paidCents: 0, remainingCents: 0 });

  const nextDueCard = currentCards.find((item) => item.due_date && item.remaining_cents > 0)
    || currentCards.find((item) => item.due_date)
    || null;

  const pressureCard = currentCards.reduce((best, item) => {
    if (!best) return item;
    const itemWeight = Number(item.remaining_cents || 0) > 0 ? Number(item.remaining_cents || 0) : Number(item.total_cents || 0);
    const bestWeight = Number(best.remaining_cents || 0) > 0 ? Number(best.remaining_cents || 0) : Number(best.total_cents || 0);
    if (itemWeight !== bestWeight) return itemWeight > bestWeight ? item : best;
    return item.card_name.localeCompare(best.card_name, 'pt-BR', { sensitivity: 'base' }) < 0 ? item : best;
  }, null);

  baseSummary.current = {
    totalCents: currentTotals.totalCents,
    paidCents: currentTotals.paidCents,
    remainingCents: currentTotals.remainingCents,
    progressPct: currentTotals.totalCents > 0 ? Math.max(0, Math.min(100, Math.round((currentTotals.paidCents / currentTotals.totalCents) * 100))) : 0,
    cardCount: currentCards.length,
    cards: currentCards,
    countLabel: currentCards.length > 0
      ? formatCountLabel(currentCards.length, 'cartão entrou nesta fatura', 'cartões entraram nesta fatura')
      : 'Sem cartão puxando esta referência.',
    nextDueLabel: nextDueCard?.due_date ? dayjs(nextDueCard.due_date).format('DD/MM') : null,
    nextDueCardName: nextDueCard?.card_name || null,
    pressureLabel: pressureCard
      ? (Number(pressureCard.remaining_cents || 0) > 0
        ? `${pressureCard.card_name} é o que mais puxa agora, com ${formatBRLFromCents(pressureCard.remaining_cents)} ainda faltando.`
        : `${pressureCard.card_name} levou a maior fatia da fatura, com ${formatBRLFromCents(pressureCard.total_cents)}.`)
      : 'Sem cartão pressionando o mês por aqui.',
    ctaHref: `/summary/${safeYear}/${safeMonth}`,
    ctaLabel: 'Resumo'
  };

  const personAllocationRows = db.prepare(`
    SELECT a.person_id, SUM(a.share_cents) AS total_cents
    FROM allocations a
    JOIN transactions t ON t.id = a.transaction_id AND t.user_id = a.user_id
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE a.user_id = ?
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
    GROUP BY a.person_id
  `).all(safeUserId, safeMonth, safeYear, safeMonth, safeYear);

  const personTotalsMap = new Map(personAllocationRows.map((row) => [Number(row.person_id || 0), Math.max(0, Number(row.total_cents || 0))]));
  const visiblePeople = getVisiblePeopleForMonth(safeUserId, safeMonth, safeYear, { includePayments: true });
  const personPayments = getLocalPersonPaymentMap(safeUserId, safeMonth, safeYear);

  const thirdPartyRows = visiblePeople
    .filter((person) => !isSelfPersonRow(person))
    .map((person) => {
      const personId = Number(person?.id || 0);
      const totalCents = Math.max(0, Number(personTotalsMap.get(personId) || 0));
      const paidCents = personPayments.get(personId) || 0;
      return {
        person_id: personId,
        person_name: person?.name || 'Pessoa',
        total_cents: totalCents,
        paid_cents: paidCents,
        remaining_cents: Math.max(0, totalCents - paidCents)
      };
    })
    .filter((item) => item.total_cents > 0 || item.paid_cents > 0)
    .sort((a, b) => {
      if (Number(b.remaining_cents || 0) !== Number(a.remaining_cents || 0)) {
        return Number(b.remaining_cents || 0) - Number(a.remaining_cents || 0);
      }
      if (Number(b.total_cents || 0) !== Number(a.total_cents || 0)) {
        return Number(b.total_cents || 0) - Number(a.total_cents || 0);
      }
      return a.person_name.localeCompare(b.person_name, 'pt-BR', { sensitivity: 'base' });
    });

  const thirdPartyTotals = thirdPartyRows.reduce((acc, item) => {
    acc.totalCents += Number(item.total_cents || 0);
    acc.paidCents += Number(item.paid_cents || 0);
    acc.remainingCents += Number(item.remaining_cents || 0);
    return acc;
  }, { totalCents: 0, paidCents: 0, remainingCents: 0 });

  const leadThirdParty = thirdPartyRows[0] || null;

  baseSummary.thirdParties = {
    totalCents: thirdPartyTotals.totalCents,
    paidCents: thirdPartyTotals.paidCents,
    remainingCents: thirdPartyTotals.remainingCents,
    progressPct: thirdPartyTotals.totalCents > 0 ? Math.max(0, Math.min(100, Math.round((thirdPartyTotals.paidCents / thirdPartyTotals.totalCents) * 100))) : 0,
    personCount: thirdPartyRows.length,
    countLabel: thirdPartyRows.length > 0
      ? formatCountLabel(thirdPartyRows.length, 'pessoa com valores atribuídos', 'pessoas com valores atribuídos')
      : 'Sem valores atribuídos a outras pessoas neste mês.',
    highlightLabel: leadThirdParty
      ? `${leadThirdParty.person_name}: ${formatBRLFromCents(leadThirdParty.total_cents)} atribuído neste mês.`
      : 'Quando alguém participar da conta, o retrato aparece aqui.',
    ctaHref: `/summary/${safeYear}/${safeMonth}`,
    ctaLabel: 'Resumo'
  };

  const futureTransactionRows = db.prepare(`
    SELECT effective_due_year AS year, effective_due_month AS month, COALESCE(SUM(amount_cents), 0) AS total_cents
    FROM (
      SELECT
        t.amount_cents,
        ${EFFECTIVE_DUE_MONTH_SQL} AS effective_due_month,
        ${EFFECTIVE_DUE_YEAR_SQL} AS effective_due_year
      FROM transactions t
      LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
      WHERE t.user_id = ?
    ) grouped
    WHERE effective_due_year > ? OR (effective_due_year = ? AND effective_due_month > ?)
    GROUP BY effective_due_year, effective_due_month
    ORDER BY effective_due_year ASC, effective_due_month ASC
  `).all(safeUserId, safeYear, safeYear, safeMonth);

  const futurePaidRows = db.prepare(`
    SELECT year, month, COALESCE(SUM(paid_cents), 0) AS paid_cents
    FROM card_statements
    WHERE user_id = ?
      AND (year > ? OR (year = ? AND month > ?))
    GROUP BY year, month
  `).all(safeUserId, safeYear, safeYear, safeMonth);

  const futurePaidMap = new Map(futurePaidRows.map((row) => [monthKey(row.month, row.year), Math.max(0, Number(row.paid_cents || 0))]));
  const closedMonths = getClosedMonthsSet(safeUserId);

  const futureGroups = futureTransactionRows
    .map((row) => {
      const groupMonth = Number(row.month || 0);
      const groupYear = Number(row.year || 0);
      if (!groupMonth || !groupYear) return null;
      if (closedMonths.has(monthKey(groupMonth, groupYear))) return null;
      const totalCents = Math.max(0, Number(row.total_cents || 0));
      const paidCents = Math.max(0, Number(futurePaidMap.get(monthKey(groupMonth, groupYear)) || 0));
      return {
        month: groupMonth,
        year: groupYear,
        label: monthLabel(groupMonth, groupYear),
        total_cents: totalCents,
        paid_cents: paidCents,
        remaining_cents: Math.max(0, totalCents - paidCents)
      };
    })
    .filter(Boolean);

  const futureTotals = futureGroups.reduce((acc, item) => {
    acc.totalCents += Number(item.total_cents || 0);
    acc.paidCents += Number(item.paid_cents || 0);
    acc.remainingCents += Number(item.remaining_cents || 0);
    return acc;
  }, { totalCents: 0, paidCents: 0, remainingCents: 0 });

  const firstFutureGroup = futureGroups[0] || null;
  const leadFutureGroup = futureGroups.reduce((best, item) => {
    if (!best) return item;
    if (Number(item.total_cents || 0) !== Number(best.total_cents || 0)) {
      return Number(item.total_cents || 0) > Number(best.total_cents || 0) ? item : best;
    }
    return compareMonthYear(item.year, item.month, best.year, best.month) < 0 ? item : best;
  }, null);

  baseSummary.future = {
    totalCents: futureTotals.totalCents,
    paidCents: futureTotals.paidCents,
    remainingCents: futureTotals.remainingCents,
    monthCount: futureGroups.length,
    countLabel: futureGroups.length > 0
      ? formatCountLabel(futureGroups.length, 'competência futura já está aberta', 'competências futuras já estão abertas')
      : 'Nenhuma competência futura aberta por enquanto.',
    firstLabel: firstFutureGroup?.label || null,
    leadLabel: leadFutureGroup
      ? `${leadFutureGroup.label} carrega a maior fatia à frente, com ${formatBRLFromCents(leadFutureGroup.total_cents)}.`
      : 'Os próximos períodos aparecem em Visão Mensal.',
    ctaHref: '/geral',
    ctaLabel: 'Visão Mensal'
  };

  const unassignedRow = !isClosed
    ? (db.prepare(`
        SELECT COUNT(*) AS total_count, COALESCE(SUM(t.amount_cents), 0) AS total_cents
        FROM transactions t
        LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
        WHERE t.user_id = ?
          AND (
            (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
            (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
          )
          AND NOT EXISTS (
            SELECT 1 FROM allocations a WHERE a.transaction_id = t.id AND a.user_id = t.user_id
          )
      `).get(safeUserId, safeMonth, safeYear, safeMonth, safeYear) || { total_count: 0, total_cents: 0 })
    : { total_count: 0, total_cents: 0 };

  const unassignedCount = Math.max(0, Number(unassignedRow?.total_count || 0));
  const unassignedCents = Math.max(0, Number(unassignedRow?.total_cents || 0));

  const isCurrentReferenceMonth = safeYear === referenceToday.year() && safeMonth === (referenceToday.month() + 1);
  const currentCardMap = new Map(currentCards.map((item) => [item.card_id, item]));

  const closingTodayCards = isCurrentReferenceMonth
    ? cards
      .map((card) => {
        const currentCard = currentCardMap.get(Number(card?.id || 0));
        return {
          card_name: card?.name || 'Cartão',
          close_day: normalizeDayNumber(card?.close_day),
          total_cents: Number(currentCard?.total_cents || 0)
        };
      })
      .filter((item) => Number(item.close_day || 0) > 0 && Math.min(Number(item.close_day || 0), referenceToday.daysInMonth()) === referenceToday.date() && Number(item.total_cents || 0) > 0)
    : [];

  const dueSoonCards = isCurrentReferenceMonth
    ? currentCards.filter((item) => item.due_date && Number(item.remaining_cents || 0) > 0 && Number(item.diff_days) >= 0 && Number(item.diff_days) <= 2)
    : [];

  const overdueCards = isCurrentReferenceMonth
    ? currentCards.filter((item) => item.due_date && Number(item.remaining_cents || 0) > 0 && Number(item.diff_days) < 0)
    : [];

  const radarItems = [];

  if (overdueCards.length) {
    radarItems.push({
      tone: 'warning',
      priority: 40,
      icon: '🚨',
      label: overdueCards.length === 1 ? '1 fatura vencida' : `${overdueCards.length} faturas vencidas`,
      title: overdueCards.length === 1 ? 'Fatura vencida com pendência' : 'Faturas vencidas com pendência',
      description: overdueCards.map((card) => `${card.card_name}: ${formatBRLFromCents(card.remaining_cents)}`).join(', '),
      href: `/summary/${safeYear}/${safeMonth}`
    });
  }

  if (unassignedCount > 0) {
    radarItems.push({
      tone: 'warning',
      priority: 35,
      icon: '👥',
      label: unassignedCount === 1 ? '1 compra sem dono' : `${unassignedCount} compras sem dono`,
      title: unassignedCount === 1 ? 'Compra sem dono no mês' : 'Compras sem dono no mês',
      description: `${formatCountLabel(unassignedCount, 'item ainda não foi dividido', 'itens ainda não foram divididos')}, somando ${formatBRLFromCents(unassignedCents)}.`,
      href: `/month/${safeYear}/${safeMonth}?f_allocated=nao`
    });
  }

  if (dueSoonCards.length) {
    const preview = dueSoonCards.slice(0, 3).map((item) => `${item.card_name} (${dayjs(item.due_date).format('DD/MM')})`).join(', ');
    const extraCount = dueSoonCards.length - Math.min(dueSoonCards.length, 3);
    radarItems.push({
      tone: 'warning',
      priority: 30,
      icon: '📅',
      label: dueSoonCards.length === 1 ? '1 vence em até 2 dias' : `${dueSoonCards.length} vencem em até 2 dias`,
      title: dueSoonCards.length === 1 ? 'Vencimento em até 2 dias' : 'Vencimentos em até 2 dias',
      description: extraCount > 0 ? `${preview} e mais ${formatCountLabel(extraCount, 'fatura chegando', 'faturas chegando')}.` : preview,
      href: `/summary/${safeYear}/${safeMonth}`
    });
  }

  if (closingTodayCards.length) {
    const preview = closingTodayCards.slice(0, 3).map((item) => item.card_name).join(', ');
    const extraCount = closingTodayCards.length - Math.min(closingTodayCards.length, 3);
    radarItems.push({
      tone: 'info',
      priority: 20,
      icon: '⏰',
      label: closingTodayCards.length === 1 ? '1 fecha hoje' : `${closingTodayCards.length} fecham hoje`,
      title: closingTodayCards.length === 1 ? 'Cartão fecha hoje' : 'Cartões fecham hoje',
      description: extraCount > 0 ? `${preview} e mais ${formatCountLabel(extraCount, 'cartão', 'cartões')} fecham hoje.` : `${preview} ${closingTodayCards.length === 1 ? 'fecha' : 'fecham'} hoje.`,
      href: `/month/${safeYear}/${safeMonth}`
    });
  }

  radarItems.sort((a, b) => Number(b.priority || 0) - Number(a.priority || 0));

  baseSummary.radar = {
    signalCount: radarItems.length,
    signalLabel: radarItems.length > 0
      ? formatCountLabel(radarItems.length, 'sinal pedindo sua mão', 'sinais pedindo sua mão')
      : 'Sem susto operacional por agora.',
    items: radarItems.slice(0, 4),
    ctaHref: radarItems[0]?.href || `/month/${safeYear}/${safeMonth}`,
    ctaLabel: radarItems.length > 0 ? 'Resolver agora' : 'Compras'
  };

  baseSummary.hasAnyData = currentTotals.totalCents > 0
    || currentTotals.paidCents > 0
    || futureTotals.totalCents > 0
    || thirdPartyTotals.totalCents > 0
    || radarItems.length > 0;

  baseSummary.isAllClear = !radarItems.length
    && currentTotals.remainingCents === 0
    && futureTotals.totalCents === 0
    && thirdPartyTotals.remainingCents === 0
    && (currentTotals.totalCents > 0 || thirdPartyTotals.totalCents > 0);

  baseSummary.useCompactState = !baseSummary.hasAnyData || baseSummary.isAllClear;

  if (baseSummary.isAllClear) {
    baseSummary.chips = [{ tone: 'success', label: 'cartões em dia', href: `/summary/${safeYear}/${safeMonth}` }];
    baseSummary.compact = {
      tone: 'success',
      title: 'Cartões redondinhos por aqui.',
      description: 'A fatura desse mês já está domada e não há próximo mês aberto puxando assunto. Dá pra respirar sem promessa furada.',
      badges: [
        { tone: 'success', label: currentTotals.totalCents > 0 ? 'Fatura do mês em dia' : 'Sem fatura aberta' },
        { tone: 'success', label: 'Sem próximo mês aberto' },
        { tone: 'success', label: thirdPartyTotals.remainingCents > 0 ? 'Terceiros no radar' : 'Terceiros zerados' }
      ]
    };
  } else if (!baseSummary.hasAnyData) {
    baseSummary.compact = {
      tone: 'default',
      title: 'Seu painel de cartão está quietinho.',
      description: 'Quando entrar fatura, mês futuro ou rateio com terceiros, esse bloco acorda sem bagunçar o topo.',
      badges: [
        { tone: 'default', label: 'Sem fatura aberta' },
        { tone: 'default', label: 'Sem próximo mês puxando' },
        { tone: 'default', label: 'Sem radar urgente' }
      ]
    };
  } else {
    baseSummary.chips = radarItems.slice(0, 3).map((item) => ({
      tone: item.tone,
      label: item.label,
      href: item.href
    }));
  }

  return baseSummary;
}


app.get("/detalhamento/:year/:month", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const { year, month } = req.params;
  const currentMonth = parseInt(month);
  const currentYear = parseInt(year);

  ensureMonthlyFinanceScaffold(userId, currentMonth, currentYear);
  syncMonthlyFinanceCarryForward(userId, currentMonth, currentYear);

  const owner = getSelfPerson(userId) || ensureSelfPerson(userId, req.user?.name || req.user?.email, req.user?.email);
  if (!owner) return res.status(400).send("Ajuste seu perfil em Minha Rede antes de seguir por aqui.");

  const dashboardNow = dayjs().tz('America/Sao_Paulo');
  const dashboardAlertContext = { now: dashboardNow, dateKey: dashboardNow.format('YYYY-MM-DD') };

  const cardTotal = db.prepare(`
    SELECT COALESCE(SUM(a.share_cents), 0) as total
    FROM allocations a
    JOIN transactions t ON t.id = a.transaction_id AND t.user_id = a.user_id
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE a.user_id = ?
      AND a.person_id = ?
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
  `).get(userId, owner.id, currentMonth, currentYear, currentMonth, currentYear);

  const rawFinances = hydrateMonthlyFinances(userId, db.prepare(`
    SELECT *
    FROM monthly_finances
    WHERE user_id = ? AND month = ? AND year = ?
    ORDER BY CASE type WHEN 'income' THEN 0 ELSE 1 END, id ASC
  `).all(userId, currentMonth, currentYear));
  const decorateFinanceTodayKey = currentYear === dashboardAlertContext.now.year() && currentMonth === (dashboardAlertContext.now.month() + 1)
    ? dashboardAlertContext.dateKey
    : '';
  const finances = decorateMonthlyFinancesForView(rawFinances, {
    year: currentYear,
    month: currentMonth,
    todayDateKey: decorateFinanceTodayKey
  });

  const categories = db.prepare("SELECT * FROM finance_categories WHERE user_id = ? AND is_active = 1").all(userId);

  let notes = db.prepare("SELECT * FROM scratchpad WHERE user_id = ? AND month = ? AND year = ?").get(userId, currentMonth, currentYear);
  if (!notes) {
    db.prepare("INSERT INTO scratchpad (user_id, month, year, content_text, content_math) VALUES (?, ?, ?, '', '')")
      .run(userId, currentMonth, currentYear);
    notes = { content_text: '', content_math: '' };
  }

  const isClosed = isMonthClosed(userId, currentMonth, currentYear);
  const visibleCards = getVisibleCardsForMonth(userId, currentMonth, currentYear);
  const cards = getActiveCards(userId).map(({ id, name, close_day, due_day, brand, last4 }) => ({ id, name, close_day, due_day, brand, last4 }));
  const purchaseCategories = getPurchaseCategories(userId);
  const expensePaymentProgress = buildExpensePaymentProgress(userId, currentMonth, currentYear, finances);

  const cardTotalsRows = db.prepare(`
    SELECT t.card_id, SUM(t.amount_cents) AS total_cents
    FROM transactions t
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE t.user_id = ?
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
    GROUP BY t.card_id
  `).all(userId, currentMonth, currentYear, currentMonth, currentYear);
  const cardTotalsMap = new Map(cardTotalsRows.map(row => [row.card_id, row.total_cents || 0]));

  const statementRows = db.prepare(`
    SELECT card_id, computed_due_date, override_due_date, paid_cents
    FROM card_statements
    WHERE user_id = ? AND month = ? AND year = ?
  `).all(userId, currentMonth, currentYear);
  const statementByCard = new Map(statementRows.map(row => [row.card_id, row]));

  const alerts = [];
  const pendingFriendRequests = db.prepare(`
    SELECT fr.id, fr.created_at, requester_u.name AS requester_name
    FROM friend_requests fr
    JOIN users requester_u ON requester_u.id = fr.requester_user_id
    WHERE fr.target_user_id = ? AND fr.status = 'pending'
    ORDER BY fr.created_at DESC, fr.id DESC
    LIMIT 5
  `).all(userId);

  const unreadFriendNotifications = db.prepare(`
    SELECT title, body, href, created_at
    FROM notifications
    WHERE user_id = ? AND is_read = 0 AND (
      related_type IN ('friend_request', 'friendship') OR
      type IN ('friend_request', 'friendship_update')
    )
    ORDER BY created_at DESC, id DESC
    LIMIT 5
  `).all(userId);

  if (pendingFriendRequests.length) {
    const newestFriendRequest = pendingFriendRequests[0];
    const friendPendingMessageKey = pendingFriendRequests.length === 1
      ? 'dashboard.friendship.pending.single'
      : 'dashboard.friendship.pending.multi';
    const friendPendingTitle = pendingFriendRequests.length === 1
      ? `${newestFriendRequest.requester_name || 'Alguém'} quer entrar na sua rede`
      : 'Pedidos de amizade esperando resposta';
    const friendPendingDescription = pendingFriendRequests.length === 1
      ? 'Você recebeu um novo pedido de amizade.'
      : `${formatCountLabel(pendingFriendRequests.length, 'pedido de amizade está', 'pedidos de amizade estão')} te esperando na sua rede.`;
    const resolvedFriendPendingAlert = resolveCatalogText(friendPendingMessageKey, {
      pessoa: newestFriendRequest.requester_name || 'Alguém',
      n_pedidos: formatCountLabel(pendingFriendRequests.length, 'pedido', 'pedidos')
    }, {
      fallbackTitle: friendPendingTitle,
      fallbackBody: friendPendingDescription
    });
    alerts.push({
      type: 'info',
      icon: '💚',
      title: resolvedFriendPendingAlert.title,
      description: resolvedFriendPendingAlert.body,
      href: `/people?friendRequest=${newestFriendRequest.id}`
    });
  } else if (unreadFriendNotifications.length) {
    const newestFriendNotification = unreadFriendNotifications[0];
    const resolvedUnreadFriendAlert = resolveCatalogText('dashboard.friendship.unread', {
      titulo_reaproveitado: newestFriendNotification.title || 'Tem novidade na sua rede',
      body_reaproveitado: newestFriendNotification.body || 'Seu espaço de amizades ganhou novidade no AcerttaPay.'
    }, {
      fallbackTitle: newestFriendNotification.title || 'Tem novidade na sua rede',
      fallbackBody: newestFriendNotification.body || 'Seu espaço de amizades ganhou novidade no AcerttaPay.'
    });
    alerts.push({
      type: 'info',
      icon: '💌',
      title: resolvedUnreadFriendAlert.title,
      description: resolvedUnreadFriendAlert.body,
      href: '/people'
    });
  }

  const unreadStatementImportNotifications = db.prepare(`
    SELECT id, title, body, href, created_at
    FROM notifications
    WHERE user_id = ? AND is_read = 0 AND (
      related_type = 'statement_import_job' OR
      type = 'statement_import_job_ready'
    )
    ORDER BY created_at DESC, id DESC
    LIMIT 5
  `).all(userId);

  if (unreadStatementImportNotifications.length) {
    const newestStatementImportNotification = unreadStatementImportNotifications[0];
    alerts.push({
      type: 'info',
      icon: '📄',
      title: newestStatementImportNotification.title || 'Seu PDF ficou pronto para revisao',
      description: newestStatementImportNotification.body || 'A conversao da fatura terminou e a revisao ja esta te esperando.',
      href: `/notifications/${newestStatementImportNotification.id}/open`
    });
  }

  // Duplicidades recebidas de amigos exigem uma decisao individual e nao
  // entram em Compras ate serem revisadas. Exibir em qualquer competencia.
  const detailReturnHref = `/detalhamento/${currentYear}/${currentMonth}`;
  const sharedDuplicateAttention = purchaseSharingService.getDuplicateAttentionSummary(userId);
  if (sharedDuplicateAttention.pendingCount > 0 && sharedDuplicateAttention.firstProjectionId) {
    const count = sharedDuplicateAttention.pendingCount;
    alerts.push({
      type: 'warning',
      icon: '🔍',
      title: 'Compras recebidas para revisar',
      description: count === 1
        ? '1 possível duplicidade aguardando sua decisão.'
        : `${count} possíveis duplicidades aguardando sua decisão.`,
      href: `/sharing/duplicates/${sharedDuplicateAttention.firstProjectionId}` + `?return_to=${encodeURIComponent(detailReturnHref)}`,
      actionLabel: 'Revisar'
    });
  }

  // Contestacoes exigem resposta do titular; reenvios exigem resposta do
  // destinatario. Contar grupos distintos em todas as competencias, e nao
  // parcelas ou notificacoes nao lidas.
  const contestAttention = purchaseSharingService.getContestAttentionSummary(userId);
  if (contestAttention.pendingCount > 0 && contestAttention.firstGroupId) {
    const count = contestAttention.pendingCount;
    alerts.push({
      type: 'warning',
      icon: '⚠️',
      title: count === 1 ? 'Contestação aguardando resposta' : 'Contestações aguardando resposta',
      description: count === 1
        ? '1 grupo de compras contestadas aguarda sua decisão.'
        : `${count} grupos de compras contestadas aguardam sua decisão.`,
      href: `/sharing/contests/${encodeURIComponent(contestAttention.firstGroupId)}?return_to=${encodeURIComponent(detailReturnHref)}`,
      actionLabel: 'Revisar'
    });
  }
  const resendAttention = purchaseSharingService.getResendAttentionSummary(userId);
  if (resendAttention.pendingCount > 0 && resendAttention.firstGroupId) {
    const count = resendAttention.pendingCount;
    alerts.push({
      type: 'warning',
      icon: '🔁',
      title: count === 1 ? 'Reenvio aguardando resposta' : 'Reenvios aguardando resposta',
      description: count === 1
        ? '1 grupo de compras reenviadas aguarda sua decisão.'
        : `${count} grupos de compras reenviadas aguardam sua decisão.`,
      href: `/sharing/resends/${encodeURIComponent(resendAttention.firstGroupId)}?return_to=${encodeURIComponent(detailReturnHref)}`,
      actionLabel: 'Revisar'
    });
  }

  const pluggyDuplicateOpenCount = db.prepare(`
    SELECT COUNT(*) AS n FROM pluggy_duplicate_cases
    WHERE viewer_user_id = ? AND status = 'open'
  `).get(userId)?.n || 0;
  if (Number(pluggyDuplicateOpenCount) > 0) {
    const resolvedDuplicateAlert = resolveCatalogText('dashboard.pluggy.duplicates', {
      n_pendentes: String(pluggyDuplicateOpenCount)
    }, {
      fallbackTitle: `${pluggyDuplicateOpenCount} ${Number(pluggyDuplicateOpenCount) === 1 ? 'compra precisa' : 'compras precisam'} de revisão`,
      fallbackBody: 'Encontramos possíveis compras repetidas. Revise antes de decidir o que entra.'
    });
    alerts.push({
      type: 'warning',
      icon: '⚠️',
      title: resolvedDuplicateAlert.title,
      description: resolvedDuplicateAlert.body,
      href: '/pluggy?duplicidades=1'
    });
  }

  const today = dashboardAlertContext.now;
  const todayFinanceBucket = getMonthlyFinanceBucketsForDate(dashboardAlertContext.dateKey, {
    userIds: [userId],
    month: currentMonth,
    year: currentYear
  }).get(userId) || { income: [], expense: [] };

  const cardHealthDetailModuleSummary = buildCardHealthDetailModuleSummary(userId, currentMonth, currentYear, {
    visibleCards,
    statementByCard,
    cardTotalsMap,
    isClosed,
    today
  });
  // Progresso registrado localmente pelo titular, sem confirmação de cobranças compartilhadas.
  const cardPaymentProgress = buildSelfCardPaymentProgress(userId, currentMonth, currentYear, {
    ownerPersonId: owner?.id || null,
    totalCents: cardTotal?.total ?? 0
  });
  const dashboardRecentPurchases = db.prepare(`
    SELECT
      t.id,
      t.txn_date,
      t.description,
      t.card_id,
      a.share_cents AS amount_cents,
      c.name AS card_name,
      pc.name AS category_name
    FROM transactions t
    JOIN allocations a ON a.transaction_id = t.id AND a.user_id = t.user_id
      AND a.person_id = ? AND a.share_cents > 0
    LEFT JOIN cards c ON c.id = t.card_id AND c.user_id = t.user_id
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    LEFT JOIN purchase_categories pc ON pc.id = t.purchase_category_id AND pc.user_id = t.user_id
    WHERE t.user_id = ?
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
    ORDER BY t.txn_date IS NULL ASC, t.txn_date DESC, t.id DESC
    LIMIT 5
  `).all(owner.id, userId, currentMonth, currentYear, currentMonth, currentYear);
  applyCardDisplayNames(userId, dashboardRecentPurchases);
  // Identidade técnica da instituição por cartão: uma única leitura, sem inferir pelo final.
  const dashboardLogoByCard = new Map();
  db.prepare(`
    SELECT l.card_id, l.item_id
    FROM pluggy_account_links l
    JOIN pluggy_items i ON i.user_id = l.user_id AND i.item_id = l.item_id
    WHERE l.user_id = ?
    ORDER BY COALESCE(l.updated_at, '') DESC, l.item_id, l.account_id
  `).all(userId).forEach((link) => {
    const id = Number(link.card_id || 0);
    if (!dashboardLogoByCard.has(id)) dashboardLogoByCard.set(id, `/pluggy/items/${encodeURIComponent(String(link.item_id))}/logo`);
  });
  const logoForDashboardCard = (cardId) => dashboardLogoByCard.get(Number(cardId || 0)) || '/brand-mark.svg';
  cardHealthDetailModuleSummary.current.cards.forEach((card) => { card.logo_path = logoForDashboardCard(card.card_id); });
  cardHealthDetailModuleSummary.current.previewCards = selectDashboardCardPreview(cardHealthDetailModuleSummary.current.cards);
  dashboardRecentPurchases.forEach((purchase) => { purchase.logo_path = logoForDashboardCard(purchase.card_id); });
  const isCurrentReferenceMonth = currentYear === today.year() && currentMonth === (today.month() + 1);

  if (isCurrentReferenceMonth) {
    if ((todayFinanceBucket.income || []).length) {
      alerts.push(buildMonthlyFinanceDashboardAlert('income', todayFinanceBucket.income, {
        year: currentYear,
        month: currentMonth,
        dateKey: dashboardAlertContext.dateKey
      }));
    }

    if ((todayFinanceBucket.expense || []).length) {
      alerts.push(buildMonthlyFinanceDashboardAlert('expense', todayFinanceBucket.expense, {
        year: currentYear,
        month: currentMonth,
        dateKey: dashboardAlertContext.dateKey
      }));
    }
    const closingTodayCards = getActiveCards(userId).filter(card => {
      const closeDay = normalizeDayNumber(card.close_day);
      return closeDay && Math.min(closeDay, today.daysInMonth()) === today.date();
    });

    if (closingTodayCards.length) {
      const closingTodayTitle = closingTodayCards.length === 1 ? 'Cartão fecha hoje' : 'Cartões fecham hoje';
      const closingTodayDescription = `${closingTodayCards.map(card => card.name).join(', ')} ${closingTodayCards.length === 1 ? 'fecha' : 'fecham'} hoje.`;
      const resolvedClosingTodayAlert = resolveCatalogText('dashboard.cards.closing_today', {
        titulo_radar: closingTodayTitle,
        descricao_radar: closingTodayDescription
      }, {
        fallbackTitle: closingTodayTitle,
        fallbackBody: closingTodayDescription
      });
      alerts.push({
        type: 'info',
        icon: '⏰',
        title: resolvedClosingTodayAlert.title,
        description: resolvedClosingTodayAlert.body
      });
    }

    const dueSoonCards = visibleCards
      .map(card => {
        const stmt = statementByCard.get(card.id);
        const computedDueDate = computeDueDate({ year: currentYear, month: currentMonth, dueDay: card.due_day, holidayScope: card.holiday_scope || 'BR' });
        const dueDate = stmt?.override_due_date || stmt?.computed_due_date || computedDueDate;
        const totalCents = cardTotalsMap.get(card.id) || 0;
        const diffDays = dueDate ? dayjs(dueDate).startOf('day').diff(today.startOf('day'), 'day') : null;
        return { card_name: card.name, due_date: dueDate, total_cents: totalCents, diff_days: diffDays };
      })
      .filter(item => item.total_cents > 0 && item.due_date && item.diff_days >= 0 && item.diff_days <= 2);

    if (dueSoonCards.length) {
      const dueSoonDescription = dueSoonCards.map(item => `${item.card_name} (${dayjs(item.due_date).format('DD/MM')})`).join(', ');
      const resolvedDueSoonAlert = resolveCatalogText('dashboard.cards.due_soon', {
        descricao_radar: dueSoonDescription,
        lista_cartoes_com_datas: dueSoonDescription
      }, {
        fallbackTitle: 'Vencimento em até 2 dias',
        fallbackBody: dueSoonDescription
      });
      alerts.push({
        type: 'warning',
        icon: '📅',
        title: resolvedDueSoonAlert.title,
        description: resolvedDueSoonAlert.body
      });
    }
  }

  if (!isClosed) {
    const unassignedCount = db.prepare(`
      SELECT COUNT(*) AS total
      FROM transactions t
      LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
      WHERE t.user_id = ?
        AND (
          (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
          (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
        )
        AND NOT EXISTS (
          SELECT 1 FROM allocations a WHERE a.transaction_id = t.id AND a.user_id = t.user_id
        )
    `).get(userId, currentMonth, currentYear, currentMonth, currentYear)?.total || 0;

    if (unassignedCount > 0) {
      const unassignedDescription = `${formatCountLabel(unassignedCount, 'item', 'itens')} deste mês ainda ${unassignedCount === 1 ? 'não foi dividido' : 'não foram divididos'} entre as pessoas.`;
      const resolvedUnassignedAlert = resolveCatalogText('dashboard.month.unassigned', {
        n_itens: formatCountLabel(unassignedCount, 'item', 'itens')
      }, {
        fallbackTitle: 'Itens sem distribuição',
        fallbackBody: unassignedDescription
      });
      alerts.push({
        type: 'warning',
        icon: '👥',
        title: resolvedUnassignedAlert.title,
        description: resolvedUnassignedAlert.body,
        href: `/month/${currentYear}/${currentMonth}?f_allocated=nao`
      });
    }

    const overduePendingCards = visibleCards
      .map(card => {
        const stmt = statementByCard.get(card.id);
        const computedDueDate = computeDueDate({ year: currentYear, month: currentMonth, dueDay: card.due_day, holidayScope: card.holiday_scope || 'BR' });
        const dueDate = stmt?.override_due_date || stmt?.computed_due_date || computedDueDate;
        const totalCents = Number(cardTotalsMap.get(card.id) || 0);
        const paidCents = Number(stmt?.paid_cents || 0);
        const remainingCents = Math.max(0, totalCents - paidCents);
        const duePassed = dueDate ? dayjs(dueDate).startOf('day').isBefore(today.startOf('day')) : false;
        return {
          card_name: card.name,
          total_cents: totalCents,
          paid_cents: paidCents,
          remaining_cents: remainingCents,
          due_date: dueDate,
          due_passed: duePassed
        };
      })
      .filter(item => item.total_cents > 0 && item.due_passed && item.remaining_cents > 0);

    if (overduePendingCards.length) {
      const overdueTitle = overduePendingCards.length === 1 ? 'Fatura vencida com pendência' : 'Faturas vencidas com pendência';
      const overdueDescription = overduePendingCards.map((card) => `${card.card_name}: ${formatBRLFromCents(card.remaining_cents)}`).join(', ');
      const resolvedOverdueAlert = resolveCatalogText('dashboard.cards.overdue', {
        titulo_radar: overdueTitle,
        descricao_radar: overdueDescription
      }, {
        fallbackTitle: overdueTitle,
        fallbackBody: overdueDescription
      });
      alerts.push({
        type: 'warning',
        icon: '🚨',
        title: resolvedOverdueAlert.title,
        description: resolvedOverdueAlert.body,
        href: `/summary/${currentYear}/${currentMonth}`
      });
    }
  }

  const bankAccountsToday = bankAccountService.accountsToday(userId);

  return safeRenderView(res, "detalhamento", {
    title: "Meu Detalhamento",
    year: currentYear,
    month: currentMonth,
    owner,
    cardTotalCents: cardTotal ? cardTotal.total : 0,
    finances,
    categories,
    notes,
    formatBRLFromCents,
    isClosed,
    alerts,
    cards,
    purchaseCategories,
    expensePaymentProgress,
    cardPaymentProgress,
    cardHealthDetailModuleSummary,
    dashboardRecentPurchases,
    // Identity only for genuine brand icons in dashboard rows (also historical cards).
    visibleCards: visibleCards.map(({ id, brand, last4 }) => ({ id, brand, last4 })),
    bankAccountsToday
  });
});

app.get("/month/:year/:month", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const parsed = parseMonthYear(req.params.month, req.params.year);
  if (!parsed) return res.status(400).send("Esse mês/ano veio estranho por aqui.");
  const { month, year } = parsed;

  const focusRaw = req.query.focus_txn;
  const focusTxnId = focusRaw == null ? null : parseFocusedTransactionId(focusRaw);
  if (focusRaw != null && focusTxnId === null) return res.status(400).send('Identificador de compra inválido.');
  if (focusTxnId !== null) {
    const scoped = getTransactionScopeRow(userId, focusTxnId);
    const canonicalHref = buildMonthTransactionHref(scoped);
    if (!canonicalHref) return res.status(404).send('Compra não encontrada.');
    if (Number(scoped.month) !== month || Number(scoped.year) !== year || Object.keys(req.query).some(key => key !== 'focus_txn')) {
      return res.redirect(302, canonicalHref);
    }
  }

  const requestedChronologicalOrder = parseChronologicalOrder(req.query.order);
  let sort = (req.query.sort || "date").toString();
  let dir = (req.query.dir || (sort === "date" ? "desc" : "asc")).toString();
  if (requestedChronologicalOrder) {
    sort = "date";
    dir = resolveChronologicalDirection(requestedChronologicalOrder);
  }
  const listOrder = sort === "date"
    ? (dir.toLowerCase() === "asc" ? "oldest" : "recent")
    : (requestedChronologicalOrder || "recent");
  const orderBy = buildOrder(sort, dir);

  const filters = {
    f_date: (req.query.f_date || "").toString().trim(),
    f_desc: (req.query.f_desc || "").toString().trim(),
    f_category: (req.query.f_category || "").toString().trim(),
    f_card: (req.query.f_card || "").toString().trim(),
    f_number: (req.query.f_number || "").toString().trim(),
    f_amount: (req.query.f_amount || "").toString().trim(),
    f_allocated: (req.query.f_allocated || "").toString().trim(),
    f_person: (req.query.f_person || "").toString().trim()
  };


  const allocCountExpr = "(SELECT COUNT(*) FROM allocations a WHERE a.transaction_id = t.id AND a.user_id = t.user_id)";
  const selectedCsvExpr = "(SELECT GROUP_CONCAT(a.person_id) FROM allocations a WHERE a.transaction_id = t.id AND a.user_id = t.user_id)";
  const selectedSharesCsvExpr = "(SELECT GROUP_CONCAT(a.person_id || ':' || a.share_cents) FROM allocations a WHERE a.transaction_id = t.id AND a.user_id = t.user_id)";

  const where = [`((${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?))`];
  const params = [month, year, month, year];

  if (filters.f_desc) {
    where.push("t.description LIKE ?");
    params.push(`%${filters.f_desc}%`);
  }

  if (filters.f_category) {
    if (filters.f_category === 'none') {
      where.push('t.purchase_category_id IS NULL');
    } else {
      const categoryId = Number(filters.f_category);
      if (categoryId > 0) {
        where.push('t.purchase_category_id = ?');
        params.push(categoryId);
      } else {
        filters.f_category = '';
      }
    }
  }

  if (filters.f_card) {
    where.push("c.name LIKE ?");
    params.push(`%${filters.f_card}%`);
  }

  if (filters.f_number) {
    where.push("COALESCE(t.card_number, '') LIKE ?");
    params.push(`%${filters.f_number}%`);
  }

  if (filters.f_date) {
    where.push("COALESCE(t.txn_date, '') LIKE ?");
    params.push(`%${filters.f_date}%`);
  }

  if (filters.f_amount) {
    const digits = filters.f_amount.replace(/\D/g, "");
    if (digits) {
      where.push("CAST(ABS(t.amount_cents) AS TEXT) LIKE ?");
      params.push(likeParam(digits));
    }
  }

  if (filters.f_allocated) {
    const f = filters.f_allocated.toLowerCase();
    if (f.startsWith("s")) where.push(`${allocCountExpr} > 0`);
    else if (f.startsWith("n")) where.push(`${allocCountExpr} = 0`);
  }

  if (filters.f_person) {
    const personId = Number(filters.f_person);
    if (personId > 0) {
      where.push(`EXISTS (SELECT 1 FROM allocations a_filter WHERE a_filter.transaction_id = t.id AND a_filter.user_id = t.user_id AND a_filter.person_id = ?)`);
      params.push(personId);
    } else {
      filters.f_person = "";
    }
  }

  const txns = db.prepare(`
    SELECT t.id, t.import_id, t.card_id, t.txn_date, t.description, t.amount_cents, t.card_number, c.name AS card_name,
           t.parent_txn_id, t.recurring_rule_id, t.due_month, t.due_year,
           COALESCE(pfl.bank_status,psfl.bank_status) AS pluggy_status,
           CASE WHEN psfl.id IS NULL THEN 0 ELSE 1 END AS shared_pluggy,
           psfl.share_id AS shared_share_id,
           psfl.owner_user_id AS shared_owner_user_id,
           COALESCE(ps_owner.name,ps_new_owner.name) AS shared_owner_name,
           CASE WHEN psp.id IS NULL THEN 0 ELSE 1 END AS received_share,
           psp.id AS share_projection_id,
           psp.state AS share_projection_state,
           psp.owner_user_id AS share_owner_user_id,
           t.purchase_category_id, pc.name AS purchase_category_name, COALESCE(pc.active, 0) AS purchase_category_active,
           COALESCE(t.due_month, i.month) AS month,
           COALESCE(t.due_year, i.year) AS year,
           ${allocCountExpr} AS alloc_count,
           ${selectedCsvExpr} AS selected_csv,
           ${selectedSharesCsvExpr} AS selected_shares_csv
    FROM transactions t
    LEFT JOIN cards c ON c.id = t.card_id AND c.user_id = t.user_id
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    LEFT JOIN purchase_categories pc ON pc.id = t.purchase_category_id AND pc.user_id = t.user_id
    LEFT JOIN pluggy_financial_links pfl ON pfl.user_id=t.user_id AND pfl.local_txn_id=t.id AND pfl.state='active'
    LEFT JOIN pluggy_shared_financial_links psfl ON psfl.recipient_user_id=t.user_id AND psfl.recipient_local_txn_id=t.id AND psfl.state='active'
    LEFT JOIN users ps_owner ON ps_owner.id=psfl.owner_user_id
    LEFT JOIN purchase_share_projections psp ON psp.recipient_user_id=t.user_id AND psp.recipient_txn_id=t.id
    LEFT JOIN users ps_new_owner ON ps_new_owner.id=psp.owner_user_id
    WHERE t.user_id = ? AND ${where.join(" AND ")}
    ORDER BY ${orderBy}
  `).all(userId, ...params);
  applyCardDisplayNames(userId, txns);

  const futureScopeFlags = getFutureScopeFlagsForTransactions(userId, txns, month, year);
  const shareCapabilitiesByTxn = purchaseSharingService.getSendCapabilities(userId, txns.map((row) => row.id));
  const shareDeliveryByTxn = purchaseSharingService.getParticipantDeliveryStatuses(userId, txns.map((row) => row.id));
  txns.forEach(t => {
    t.selected_ids = (t.selected_csv ? t.selected_csv.split(",").map(x => Number(x)) : []).filter(Boolean);
    t.selected_shares = {};
    if (t.selected_shares_csv) {
      String(t.selected_shares_csv).split(',').forEach((entry) => {
        const [personIdRaw, shareRaw] = String(entry || '').split(':');
        const personId = Number(personIdRaw || 0);
        if (personId) t.selected_shares[personId] = Number(shareRaw || 0);
      });
    }
    t.has_future_installments = futureScopeFlags.futureInstallmentTxnIds.has(Number(t.id || 0));
    t.has_future_allocation_scope = futureScopeFlags.futureAllocationTxnIds.has(Number(t.id || 0));
    const sharingCapability = shareCapabilitiesByTxn[Number(t.id)] || {};
    t.share_can_send = !!sharingCapability.canSend;
    t.share_can_preview = !!sharingCapability.canPreviewSend;
    t.share_can_include_future = !!sharingCapability.canIncludeFuture;
    t.share_pending_recipients = Number(sharingCapability.pendingRecipients || 0);
    t.share_delivery_by_person = shareDeliveryByTxn[Number(t.id)] || {};
    t.share_resend_groups = Array.isArray(sharingCapability.resendGroups) ? sharingCapability.resendGroups : [];
    if (t.received_share) {
      const receivedMeta = purchaseSharingService.getReceivedMeta(userId, t.id);
      t.share_contestable = !!receivedMeta?.contestable;
      t.share_owner_name = receivedMeta?.ownerName || t.shared_owner_name || '';
    }
  });

  // As bandeiras devem seguir o cartao local efetivo em /cards, nao o nome
  // ou o numero de final de cada compra. Inclui cartoes historicos inativos.
  const cardVisuals = txns.length ? sharedCardVisualService.getCardsPage(userId).cards : [];
  applyMonthCardVisuals(txns, cardVisuals);
  const people = getVisiblePeopleForMonth(userId, month, year);
  const cards = getActiveCards(userId);
  const purchaseCategories = getPurchaseCategories(userId, { includeInactive: true });
  const activePurchaseCategories = purchaseCategories.filter((category) => Number(category.active || 0) !== 0);
  const recurringRules = getRecurringRules(userId).map(rule => {
    const preview = getRecurringPreview(rule);
    const startDate = dayjs(rule.start_txn_date);
    return {
      ...rule,
      purchase_day: startDate.isValid() ? startDate.date() : null,
      start_due_label: monthLabel(rule.start_due_month, rule.start_due_year),
      active_from_label: monthLabel(rule.active_from_month, rule.active_from_year),
      preview_label: preview ? monthLabel(preview.month, preview.year) : null
    };
  });
  const isClosed = isMonthClosed(userId, month, year);
  const baseParams = new URLSearchParams();
  Object.entries(filters).forEach(([k, v]) => { if (v) baseParams.set(k, v); });

  const sortLink = (key) => {
    const p = new URLSearchParams(baseParams);
    const nextDir = (sort === key && dir === "asc") ? "desc" : "asc";
    p.set("sort", key);
    p.set("dir", nextDir);
    const qs = p.toString();
    return `/month/${year}/${month}${qs ? `?${qs}` : ""}`;
  };

  const sharedRows = [];
  const monthLedgerRows = buildMonthLedgerRows(txns, sharedRows, { sort, dir });
  // Mesmos totais financeiros da pagina Resumo, independentes dos filtros da tabela.
  const monthFinancialKpis = calculateMonthPageKpis(
    buildMonthlyReviewViewModel(userId, month, year, { includeAnalytics: false })
  );

  return safeRenderView(res, "month", {
    month,
    year,
    txns,
    monthLedgerRows,
    monthFinancialKpis,
    people,
    cards,
    recurringRules,
    purchaseCategories,
    activePurchaseCategories,
    formatBRLFromCents,
    sort,
    dir,
    sortLink,
    filters,
    isClosed,
    listOrder,
    focusTxnId
  });
});

// Options are loaded only when the global Mobile/PWA purchase modal opens.
// The same backend validation as the existing desktop form remains authoritative.
app.get("/txn/manual/options", ensureAuthenticated, (req, res) => {
  setNoStoreHeaders(res);
  const userId = req.user.id;
  const cards = getActiveCards(userId).map(card => ({
    id: card.id, name: card.name, close_day: card.close_day, due_day: card.due_day
  }));
  const categories = getPurchaseCategories(userId).map(category => ({
    id: category.id, name: category.name
  }));
  return res.json({ ok: true, cards, categories });
});

app.post("/txn/manual", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const { date, description, amount, card_id, first_due, installments } = req.body;
  const isRecurring = ["1", "true", "on", "sim"].includes(String(req.body.is_recurring || "").toLowerCase());
  const assignToOwner = ["1", "true", "on", "sim"].includes(String(req.body.assign_to_owner || "").toLowerCase());
  const jsonMode = wantsJsonErrorResponse(req);
  const rejectManualPurchase = (message, redirectUrl, status = 400) => {
    if (jsonMode) return res.status(status).json({ ok: false, message });
    setFlash(req, "error", message);
    return res.redirect(redirectUrl);
  };

  try {
    const purchaseCategoryId = resolvePurchaseCategorySelection(userId, req.body.purchase_category_id, req.body.purchase_category_custom);
    const cardIdNum = Number(card_id);
    if (!cardIdNum || isNaN(cardIdNum)) {
      return jsonMode ? rejectManualPurchase("Selecione um cartão válido.", "/geral") : res.status(400).send("Cartao invalido. Selecione um cartao valido.");
    }

    const cardExists = db.prepare(`SELECT c.id,c.close_day,c.due_day FROM cards c
      LEFT JOIN purchase_share_synthetic_cards s ON s.card_id=c.id
      WHERE c.id=? AND c.user_id=? AND COALESCE(c.active,1)=1 AND s.card_id IS NULL`).get(cardIdNum, userId);
    if (!cardExists) {
      return jsonMode ? rejectManualPurchase("Cartão não encontrado ou desativado.", "/geral") : res.status(400).send("Cartao nao encontrado no sistema ou esta desativado.");
    }

    const totalCents = centsFromPtBrMoney(amount);
    const numInstallments = parseInt(installments) || 1;
    if (isRecurring && numInstallments !== 1) {
      return rejectManualPurchase("Lançamentos recorrentes mensais funcionam apenas com 1 parcela.", redirectBackOr(req, "/geral"));
    }

    const ownerPerson = assignToOwner ? getOwnerPerson(userId) : null;
    if (assignToOwner && !ownerPerson) {
      return rejectManualPurchase("Ajuste seu perfil em Minha Rede antes de usar 'Atribuir esse item a mim'.", redirectBackOr(req, "/geral"));
    }

    const installmentValue = Math.floor(totalCents / numInstallments);
    const remainder = totalCents % numInstallments;

    const resolvedFirstDue = resolveFirstDueMonth({
      firstDue: first_due,
      purchaseDate: date,
      closeDay: cardExists.close_day,
      dueDay: cardExists.due_day
    });

    if (!resolvedFirstDue) {
      throw new Error("Nao foi possivel determinar o primeiro vencimento. Verifique a data da compra informada.");
    }

    let [startYear, startMonth] = resolvedFirstDue.split('-').map(Number);
    const installmentMonths = getInstallmentMonths(startYear, startMonth, numInstallments);
    const lockedInstallment = installmentMonths.find(item => isMonthClosed(userId, item.month, item.year));

    if (lockedInstallment) {
      return rejectManualPurchase(`Não é possível criar este lançamento porque ${monthLabel(lockedInstallment.month, lockedInstallment.year)} está fechado.`, redirectBackOr(req, `/month/${lockedInstallment.year}/${lockedInstallment.month}`));
    }

    let recurringRuleId = null;
    const createdTxnIds = [];

    db.transaction(() => {
      const activePeople = db.prepare("SELECT id FROM people WHERE user_id = ? AND active = 1 AND COALESCE(status, CASE WHEN COALESCE(active, 1) = 0 THEN 'inactive' ELSE 'active' END) <> 'deleted'").all(userId);
      const autoAssignPersonId = assignToOwner
        ? Number(ownerPerson.id)
        : (activePeople.length === 1 ? Number(activePeople[0].id) : null);
      const insTxn = db.prepare(`
        INSERT INTO transactions (user_id, card_id, txn_date, description, amount_cents, due_month, due_year, parent_txn_id, recurring_rule_id, purchase_category_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const insAlloc = db.prepare(`
        INSERT INTO allocations (user_id, transaction_id, person_id, share_cents, created_at)
        VALUES (?, ?, ?, ?, ?)
      `);
      const insRecurring = db.prepare(`
        INSERT INTO recurring_rules (user_id, card_id, description, amount_cents, purchase_category_id, start_txn_date, start_due_month, start_due_year, active_from_month, active_from_year, status, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?)
      `);

      if (isRecurring) {
        const info = insRecurring.run(userId, cardIdNum, description, totalCents, purchaseCategoryId, date, startMonth, startYear, startMonth, startYear, nowIso(), nowIso());
        recurringRuleId = Number(info.lastInsertRowid);
      }

      let installmentRootTxnId = null;

      for (let i = 0; i < numInstallments; i++) {
        let currentMonth = startMonth + i;
        let currentYear = startYear;
        while (currentMonth > 12) { currentMonth -= 12; currentYear += 1; }

        const finalDesc = numInstallments > 1
          ? `${description} (${String(i + 1).padStart(2, '0')}/${String(numInstallments).padStart(2, '0')})`
          : description;

        const currentAmount = (i === numInstallments - 1) ? installmentValue + remainder : installmentValue;
        const currentRecurringRuleId = isRecurring ? recurringRuleId : null;
        const currentParentTxnId = (numInstallments > 1 && installmentRootTxnId) ? installmentRootTxnId : null;

        const info = insTxn.run(userId, cardIdNum, date, finalDesc, currentAmount, currentMonth, currentYear, currentParentTxnId, currentRecurringRuleId, purchaseCategoryId, nowIso());
        const txnIdCreated = Number(info.lastInsertRowid);
        if (!installmentRootTxnId) installmentRootTxnId = txnIdCreated;

        if (autoAssignPersonId) {
          insAlloc.run(userId, txnIdCreated, autoAssignPersonId, currentAmount, nowIso());
          createdTxnIds.push(txnIdCreated);
        }
      }
    })();

    queueUnassignedPurchaseDiscovery(userId);


    if (jsonMode) {
      return res.json({
        ok: true,
        message: isRecurring ? "Lançamento recorrente criado com sucesso." : "Compra cadastrada com sucesso.",
        competence: { year: startYear, month: startMonth }
      });
    }

    req.session.manualPurchaseDraftClearRequested = '1';
    if (isRecurring) {
      setFlash(req, "success", "Lançamento recorrente mensal criado com sucesso.");
    }
    return res.redirect(`/month/${startYear}/${startMonth}`);
  } catch (err) {
    return handleFriendlyErrorResponse(req, res, err, {
      defaultMessage: 'Não consegui salvar esse lançamento manual agora.',
      fallbackRedirect: '/geral'
    });
  }
});

app.post("/recurring/:id/state", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const ruleId = Number(req.params.id);
  const action = String(req.body.action || '').trim().toLowerCase();
  const rule = db.prepare("SELECT * FROM recurring_rules WHERE id = ? AND user_id = ?").get(ruleId, userId);

  if (!rule) {
    setFlash(req, "error", "Lançamento recorrente não encontrado.");
    return res.redirect(redirectBackOr(req, "/geral"));
  }

  const today = dayjs();
  const currentYear = today.year();
  const currentMonth = today.month() + 1;

  const keepCurrentMonth = shouldKeepCurrentRecurringMonth(rule, today);

  if (action === 'pause') {
    db.prepare("UPDATE recurring_rules SET status = 'paused', updated_at = ? WHERE id = ? AND user_id = ?").run(nowIso(), ruleId, userId);
    removeFutureRecurringTransactions(userId, ruleId, currentYear, currentMonth, { includeCurrentMonth: !keepCurrentMonth });
    setFlash(req, "success", keepCurrentMonth
      ? `${rule.description} foi pausado. O mês atual ficou no histórico e o restante da frente saiu de cena.`
      : `${rule.description} foi pausado. Como a compra deste mês ainda não tinha acontecido, ela também saiu junto com o futuro.`);
  } else if (action === 'resume') {
    db.prepare(`
      UPDATE recurring_rules
      SET status = 'active', active_from_month = ?, active_from_year = ?, ended_at = NULL, updated_at = ?
      WHERE id = ? AND user_id = ?
    `).run(currentMonth, currentYear, nowIso(), ruleId, userId);
    syncRecurringTransactions(userId, currentYear, currentMonth, {
      referenceDate: today,
      includeCurrentMonthBeforeDate: true,
      scope: 'target_only'
    });
    setFlash(req, "success", `${rule.description} foi reativado.`);
  } else if (action === 'end') {
    db.prepare("UPDATE recurring_rules SET status = 'ended', ended_at = ?, updated_at = ? WHERE id = ? AND user_id = ?").run(nowIso(), nowIso(), ruleId, userId);
    removeFutureRecurringTransactions(userId, ruleId, currentYear, currentMonth, { includeCurrentMonth: !keepCurrentMonth });
    setFlash(req, "success", keepCurrentMonth
      ? `${rule.description} foi encerrado. O que já caiu neste mês ficou guardado, e o restante da frente saiu de cena.`
      : `${rule.description} foi encerrado. Como a compra deste mês ainda não tinha acontecido, ela também foi retirada junto com as próximas.`);
  } else {
    setFlash(req, "error", "Ação inválida para lançamento recorrente.");
  }

  return res.redirect(redirectBackOr(req, "/geral"));
});

app.post("/txn/:id/alloc", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const id = Number(req.params.id);

  const txn = getTransactionScopeRow(userId, id);

  if (!txn) return res.status(404).send("Transação não encontrada.");
  if (isMonthClosed(userId, txn.month, txn.year)) {
    return res.status(423).send(getMonthLockMessage(txn.month, txn.year));
  }

  const applyScope = String(req.body.apply_scope || 'single').trim().toLowerCase();
  const targetRows = getAllocationScopeRows(userId, txn, applyScope);
  const lockedTarget = targetRows.find(row => isMonthClosed(userId, row.month, row.year));
  if (lockedTarget) {
    return res.status(423).send(getMonthLockMessage(lockedTarget.month, lockedTarget.year));
  }

  const validPeople = new Set(getPeopleAll(userId).map(p => p.id));
  const sharingBeforeAllocations = new Map(targetRows.map((row) => [Number(row.id), purchaseSharingService.repo.listAllocations(userId, row.id)]));

  try {
    assertNoExcludedAllocationParticipants(userId, targetRows);
    const allocationPlan = parseAllocationPlan({
      rawPersonIds: req.body.person_ids,
      validPeople,
      rawSplitMode: req.body.split_mode,
      rawShareAmounts: req.body.share_amounts,
      targetRows,
      requireSplitModeSelection: true,
      allowProportionalExactAcrossDifferentAmounts: !!pluggyInstallmentService?.enabled && !!pluggyInstallmentService.groupForLocalTxn(userId, txn.id)
    });

    replaceAllocationsForTransactions(userId, targetRows, allocationPlan);
    savePluggyInstallmentRuleFromPlan(userId, txn, allocationPlan, applyScope);
    purchaseSharingService.syncAfterAllocationChange(userId, targetRows.map((row) => row.id), sharingBeforeAllocations, { notify: true });

    setFlash(req, 'success', 'Distribuição salva.');

    res.redirect(`/month/${txn.year}/${txn.month}`);
  } catch (error) {
    res.status(400).send(error.message || 'Não foi possível salvar a divisão dessa compra.');
  }
});

// Legacy links/bookmarks remain valid but can no longer render the obsolete detail screen.
// Strict owner scope avoids leaking another account's transaction or its competence.
app.get("/txn/:id", ensureAuthenticated, (req, res) => {
  const id = Number(req.params.id);
  const href = getOwnedTransactionMonthHref(req.user.id, id);
  if (!href) return res.status(404).send('Compra não encontrada.');
  return res.redirect(302, href);
});

app.post("/txn/:id/edit", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const id = Number(req.params.id);
  const txn = getTransactionScopeRow(userId, id);

  const respondError = (status, message, fallbackRedirect = txn ? `/month/${txn.year}/${txn.month}` : '/geral') => {
    if (isAjaxLikeRequest(req)) {
      return res.status(status).json({ ok: false, error: message });
    }
    setFlash(req, 'error', message);
    return res.redirect(fallbackRedirect);
  };

  const respondSuccess = (message, payload = {}) => {
    const redirectUrl = `/month/${payload.redirect_year || txn.year}/${payload.redirect_month || txn.month}`;
    if (isAjaxLikeRequest(req)) {
      return res.json({ ok: true, message, redirect: redirectUrl, ...payload });
    }
    setFlash(req, 'success', message);
    return res.redirect(redirectUrl);
  };

  if (!txn) return res.status(404).send("Transação não encontrada.");
  if (isSharedPluggyFinancialTxn(userId,id)) return respondError(403,'Esta compra compartilhada mantém os dados financeiros da origem. Você pode alterar apenas a divisão entre pessoas.');
  if (isPluggyFinancialTxn(userId,id)) return respondError(403,'Dados bancários não podem ser editados; somente a atribuição da pessoa e a exclusão individual são permitidas.');
  if (isMonthClosed(userId, txn.month, txn.year)) {
    return respondError(423, getMonthLockMessage(txn.month, txn.year));
  }

  // Imported purchases always edit one transaction. Allocation-only routes keep their scope choice.
  const applyScope = Number(txn.import_id || 0) > 0
    ? 'single'
    : String(req.body.apply_scope || 'single').trim().toLowerCase();
  const targetRows = getEditableTransactionScopeRows(userId, txn, applyScope);

  const lockedTarget = targetRows.find((row) => isMonthClosed(userId, row.month, row.year));
  if (lockedTarget) {
    return respondError(423, getMonthLockMessage(lockedTarget.month, lockedTarget.year));
  }

  const date = String(req.body.date || '').trim();
  const description = String(req.body.description || '').trim();
  const amountRaw = String(req.body.amount || '').trim();
  const firstDueRaw = String(req.body.first_due || '').trim();
  const cardIdNum = Number(req.body.card_id || 0);

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !dayjs(date).isValid()) {
    return respondError(400, 'Me passa uma data válida para a compra seguir no trilho.');
  }
  if (!description) {
    return respondError(400, 'A descrição da compra não pode ficar em branco.');
  }
  if (!cardIdNum || Number.isNaN(cardIdNum)) {
    return respondError(400, 'Cartão inválido. Escolha um cartão válido.');
  }

  const card = db.prepare(`SELECT c.id,c.name,c.close_day,c.due_day FROM cards c LEFT JOIN purchase_share_synthetic_cards s ON s.card_id=c.id WHERE c.id=? AND c.user_id=? AND COALESCE(c.active,1)=1 AND s.card_id IS NULL`).get(cardIdNum, userId);
  if (!card) {
    return respondError(400, 'Cartão não encontrado ou desativado.');
  }

  const amountCents = centsFromPtBrMoney(amountRaw);
  if (!Number.isFinite(amountCents) || amountCents <= 0) {
    return respondError(400, 'Me conta um valor válido para salvar essa compra.');
  }

  let purchaseCategoryId = null;
  try {
    const allowedInactiveIds = Array.from(new Set(targetRows.map((row) => Number(row.purchase_category_id || 0)).filter((value) => Number.isInteger(value) && value > 0)));
    purchaseCategoryId = resolvePurchaseCategorySelection(userId, req.body.purchase_category_id, req.body.purchase_category_custom, {
      allowInactiveIds: allowedInactiveIds
    });
  } catch (error) {
    return respondError(400, error.message || 'Não consegui entender a categoria dessa compra.');
  }

  const resolvedFirstDue = resolveFirstDueMonth({
    firstDue: firstDueRaw,
    purchaseDate: date,
    closeDay: card.close_day,
    dueDay: card.due_day
  });

  if (!resolvedFirstDue) {
    return respondError(400, 'Não consegui descobrir a fatura dessa compra.');
  }

  const [targetDueYear, targetDueMonth] = resolvedFirstDue.split('-').map(Number);
  if (!parseMonthYear(targetDueMonth, targetDueYear)) {
    return respondError(400, 'A fatura escolhida não parece válida.');
  }

  const dueShiftDelta = getMonthDelta(txn.year, txn.month, targetDueYear, targetDueMonth);
  const baseDescriptionForInstallments = normalizeImportInstallmentBaseDescription(stripTrailingInstallmentMarker(description)) || description;
  const futureScope = applyScope === 'future';
  const isRecurring = Number(txn.recurring_rule_id || 0) > 0;

  let invalidDestination = null;
  targetRows.some((row) => {
    let nextDueMonth = targetDueMonth;
    let nextDueYear = targetDueYear;
    if (futureScope) {
      if (isRecurring) {
        const offset = getMonthDelta(txn.year, txn.month, row.year, row.month);
        const shiftedDue = shiftMonth(targetDueYear, targetDueMonth, offset);
        nextDueMonth = shiftedDue.month;
        nextDueYear = shiftedDue.year;
      } else {
        const shiftedDue = shiftMonth(row.year, row.month, dueShiftDelta);
        nextDueMonth = shiftedDue.month;
        nextDueYear = shiftedDue.year;
      }
    }
    if (!isMonthClosed(userId, nextDueMonth, nextDueYear)) return false;
    invalidDestination = {
      row,
      target_month: nextDueMonth,
      target_year: nextDueYear
    };
    return true;
  });
  if (invalidDestination) {
    return respondError(423, getEditDestinationMonthLockMessage(invalidDestination.target_month, invalidDestination.target_year, {
      futureScope,
      isRecurring
    }));
  }
  const installmentMetaByTxnId = buildInstallmentMetaByTxnId(userId, txn);

  const hasEditMutations = targetRows.some((row) => {
    let nextDueMonth = targetDueMonth;
    let nextDueYear = targetDueYear;
    let nextTxnDate = date;

    if (futureScope) {
      if (isRecurring) {
        const offset = getMonthDelta(txn.year, txn.month, row.year, row.month);
        const shiftedDue = shiftMonth(targetDueYear, targetDueMonth, offset);
        nextDueMonth = shiftedDue.month;
        nextDueYear = shiftedDue.year;
        nextTxnDate = occurrenceDateFromStart(date, offset) || date;
      } else {
        const shiftedDue = shiftMonth(row.year, row.month, dueShiftDelta);
        nextDueMonth = shiftedDue.month;
        nextDueYear = shiftedDue.year;
      }
    }

    let nextDescription = description;
    const installmentMeta = installmentMetaByTxnId.get(Number(row.id || 0));
    if (installmentMeta && Number(installmentMeta.total || 1) > 1) {
      nextDescription = formatInstallmentDescription(baseDescriptionForInstallments || description, installmentMeta.position, installmentMeta.total);
    }

    return String(row.txn_date || '') !== String(nextTxnDate || '')
      || String(row.description || '') !== String(nextDescription || '')
      || Number(row.amount_cents || 0) !== Number(amountCents || 0)
      || Number(row.card_id || 0) !== Number(cardIdNum || 0)
      || Number(row.month || 0) !== Number(nextDueMonth || 0)
      || Number(row.year || 0) !== Number(nextDueYear || 0)
      || Number(row.purchase_category_id || 0) !== Number(purchaseCategoryId || 0);
  });

  const recurringRuleNeedsUpdate = isRecurring && futureScope
    ? (() => {
        const rule = db.prepare(`
          SELECT card_id, description, amount_cents, purchase_category_id, start_txn_date, start_due_month, start_due_year, active_from_month, active_from_year
          FROM recurring_rules
          WHERE id = ? AND user_id = ?
        `).get(txn.recurring_rule_id, userId);
        if (!rule) return false;
        return Number(rule.card_id || 0) !== Number(cardIdNum || 0)
          || String(rule.description || '') !== String(description || '')
          || Number(rule.amount_cents || 0) !== Number(amountCents || 0)
          || Number(rule.purchase_category_id || 0) !== Number(purchaseCategoryId || 0)
          || String(rule.start_txn_date || '') !== String(date || '')
          || Number(rule.start_due_month || 0) !== Number(targetDueMonth || 0)
          || Number(rule.start_due_year || 0) !== Number(targetDueYear || 0)
          || Number(rule.active_from_month || 0) !== Number(targetDueMonth || 0)
          || Number(rule.active_from_year || 0) !== Number(targetDueYear || 0);
      })()
    : false;

  if (!hasEditMutations && !recurringRuleNeedsUpdate) {
    return respondSuccess('Nenhuma mudança detectada. Essa compra já está redondinha do jeitinho atual.', {
      affected_count: 0,
      redirect_month: txn.month,
      redirect_year: txn.year
    });
  }

  try {
    ensureAmountEditDoesNotBreakAllocations(userId, targetRows, amountCents);
  } catch (error) {
    return respondError(409, error.message || 'A divisão dessa compra precisa de uma revisão antes de trocar o valor.');
  }

  const updateTxn = db.prepare(`
    UPDATE transactions
    SET txn_date = ?, description = ?, amount_cents = ?, card_id = ?, due_month = ?, due_year = ?, purchase_category_id = ?,
        raw_json = COALESCE(?, raw_json)
    WHERE id = ? AND user_id = ?
  `);
  const updateRule = db.prepare(`
    UPDATE recurring_rules
    SET card_id = ?, description = ?, amount_cents = ?, purchase_category_id = ?,
        start_txn_date = ?, start_due_month = ?, start_due_year = ?, active_from_month = ?, active_from_year = ?, updated_at = ?
    WHERE id = ? AND user_id = ?
  `);

  let refreshedRows = [];
  try {
    db.transaction(() => {
    targetRows.forEach((row) => {
      let nextDueMonth = targetDueMonth;
      let nextDueYear = targetDueYear;
      let nextTxnDate = date;

      if (futureScope) {
        if (isRecurring) {
          const offset = getMonthDelta(txn.year, txn.month, row.year, row.month);
          const shiftedDue = shiftMonth(targetDueYear, targetDueMonth, offset);
          nextDueMonth = shiftedDue.month;
          nextDueYear = shiftedDue.year;
          nextTxnDate = occurrenceDateFromStart(date, offset) || date;
        } else {
          const shiftedDue = shiftMonth(row.year, row.month, dueShiftDelta);
          nextDueMonth = shiftedDue.month;
          nextDueYear = shiftedDue.year;
        }
      }

      let nextDescription = description;
      const installmentMeta = installmentMetaByTxnId.get(Number(row.id || 0));
      if (installmentMeta && Number(installmentMeta.total || 1) > 1) {
        nextDescription = formatInstallmentDescription(baseDescriptionForInstallments || description, installmentMeta.position, installmentMeta.total);
      }

      // The source statement values stay immutable so a later re-import can find this row.
      const importedOriginalRaw = Number(row.import_id || 0) > 0
        ? preserveOriginalImportedTransaction(getImportOverwriteTargetRow(userId, row.id), nowIso())
        : null;
      updateTxn.run(nextTxnDate, nextDescription, amountCents, cardIdNum, nextDueMonth, nextDueYear, purchaseCategoryId, importedOriginalRaw, row.id, userId);
    });

    if (isRecurring && futureScope) {
      updateRule.run(
        cardIdNum,
        description,
        amountCents,
        purchaseCategoryId,
        date,
        targetDueMonth,
        targetDueYear,
        targetDueMonth,
        targetDueYear,
        nowIso(),
        txn.recurring_rule_id,
        userId
      );
    }
    refreshedRows = getTransactionScopeRowsByIds(userId, targetRows.map((row) => row.id));
    syncEqualAllocationsForEditedTransactions(userId, refreshedRows, targetRows);
    })();
  } catch (error) {
    return respondError(409, error.message || 'A compra e seus rateios não puderam ser atualizados com segurança.');
  }

  const movedMonth = futureScope && dueShiftDelta !== 0;
  const message = futureScope
    ? (isRecurring
        ? `Compra atualizada nesta compra e nas próximas recorrências${movedMonth ? ', com a nova fatura já alinhada.' : '.'}`
        : `Compra atualizada nesta parcela e nas próximas${movedMonth ? ', com a fatura reencaixada junto.' : '.'}`)
    : 'Compra atualizada com sucesso.';

  return respondSuccess(message, {
    affected_count: refreshedRows.length,
    redirect_month: targetDueMonth,
    redirect_year: targetDueYear
  });
});

app.post("/txn/:id/category", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const id = Number(req.params.id);
  const txn = getTransactionScopeRow(userId, id);

  if (!txn) return res.status(404).send("Transação não encontrada.");
  if (isMonthClosed(userId, txn.month, txn.year)) {
    setFlash(req, 'error', getMonthLockMessage(txn.month, txn.year));
    return res.redirect(`/month/${txn.year}/${txn.month}`);
  }

  const applyScope = Number(txn.import_id || 0) > 0
    ? 'single'
    : String(req.body.apply_scope || 'single').trim().toLowerCase();
  const targetRows = getPurchaseCategoryScopeRows(userId, txn, applyScope);
  const lockedTarget = targetRows.find((row) => isMonthClosed(userId, row.month, row.year));
  if (lockedTarget) {
    setFlash(req, 'error', getMonthLockMessage(lockedTarget.month, lockedTarget.year));
    return res.redirect(`/month/${txn.year}/${txn.month}`);
  }

  try {
    const allowedInactiveIds = Array.from(new Set(targetRows.map((row) => Number(row.purchase_category_id || 0)).filter((value) => Number.isInteger(value) && value > 0)));
    const purchaseCategoryId = resolvePurchaseCategorySelection(userId, req.body.purchase_category_id, req.body.purchase_category_custom, {
      allowInactiveIds: allowedInactiveIds
    });

    applyPurchaseCategoryToTransactions(userId, targetRows, purchaseCategoryId, { includeFutureRecurring: applyScope === 'future' });
    targetRows.forEach((row) => purchaseSharingService.markCategoryOverride(userId, row.id));

    const categoryLabel = purchaseCategoryId
      ? (getPurchaseCategoryById(userId, purchaseCategoryId, { includeInactive: true })?.name || 'categoria escolhida')
      : 'sem categoria';
    const updatedRecurring = Number(txn.recurring_rule_id || 0) > 0 && applyScope === 'future';
    setFlash(req, 'success', applyScope === 'future'
      ? (updatedRecurring
          ? `Categoria atualizada para ${categoryLabel} nesta compra e nas próximas recorrências.`
          : `Categoria atualizada para ${categoryLabel} nesta compra e nas próximas parcelas.`)
      : `Categoria atualizada para ${categoryLabel}.`);
    return res.redirect(`/txn/${txn.id}`);
  } catch (error) {
    setFlash(req, 'error', error.message || 'Não consegui salvar a categoria dessa compra agora.');
    return res.redirect(`/txn/${txn.id}`);
  }
});

app.post("/txn/:id", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const id = Number(req.params.id);

  const txn = getTransactionScopeRow(userId, id);

  if (!txn) return res.status(404).send("Transação não encontrada.");
  if (isMonthClosed(userId, txn.month, txn.year)) {
    setFlash(req, "error", getMonthLockMessage(txn.month, txn.year));
    return res.redirect(`/month/${txn.year}/${txn.month}`);
  }

  const applyScope = String(req.body.apply_scope || 'single').trim().toLowerCase();
  const targetRows = getAllocationScopeRows(userId, txn, applyScope);
  const lockedTarget = targetRows.find(row => isMonthClosed(userId, row.month, row.year));
  if (lockedTarget) {
    setFlash(req, "error", getMonthLockMessage(lockedTarget.month, lockedTarget.year));
    return res.redirect(`/month/${txn.year}/${txn.month}`);
  }

  const validPeople = new Set(getPeopleAll(userId).map(p => p.id));
  const sharingBeforeAllocations = new Map(targetRows.map((row) => [Number(row.id), purchaseSharingService.repo.listAllocations(userId, row.id)]));

  try {
    assertNoExcludedAllocationParticipants(userId, targetRows);
    const allocationPlan = parseAllocationPlan({
      rawPersonIds: req.body.person_ids,
      validPeople,
      rawSplitMode: req.body.split_mode,
      rawShareAmounts: req.body.share_amounts,
      targetRows,
      requireSplitModeSelection: true,
      allowProportionalExactAcrossDifferentAmounts: !!pluggyInstallmentService?.enabled && !!pluggyInstallmentService.groupForLocalTxn(userId, txn.id)
    });

    replaceAllocationsForTransactions(userId, targetRows, allocationPlan);
    savePluggyInstallmentRuleFromPlan(userId, txn, allocationPlan, applyScope);
    purchaseSharingService.syncAfterAllocationChange(userId, targetRows.map((row) => row.id), sharingBeforeAllocations, { notify: true });

    setFlash(req, 'success', 'Distribuição salva.');

    res.redirect(`/month/${txn.year}/${txn.month}`);
  } catch (error) {
    setFlash(req, 'error', error.message || 'Não foi possível salvar a divisão dessa compra.');
    res.redirect(`/txn/${txn.id}`);
  }
});

app.post("/txn/:id/delete", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const id = Number(req.params.id);

  const txn = getTransactionScopeRow(userId, id);

  if (!txn) {
    setFlash(req, "error", "Não achei esse lançamento por aqui.");
    return res.redirect("/geral");
  }
  if (isMonthClosed(userId, txn.month, txn.year)) {
    setFlash(req, "error", getMonthLockMessage(txn.month, txn.year));
    return res.redirect(`/month/${txn.year}/${txn.month}`);
  }
  if (isSharedPluggyFinancialTxn(userId,id)) {
    setFlash(req,'error','Compras recebidas não podem ser apagadas diretamente. Use Contestar compra.');
    return res.redirect(`/month/${txn.year}/${txn.month}`);
  }
  if (isPluggyFinancialTxn(userId,id)) {
    try {
      const removed=pluggyFinanceL4.deleteIndividual(userId,id);
      purchaseSharingService.syncRecipientProjectionsForOwner(userId,removed?.item_id||null,{notifyDuplicates:true});
      setFlash(req,"success","Transação Pluggy excluída individualmente. Ela não voltará na próxima importação; poderá ser restaurada na página Pluggy.");
    } catch(error) { setFlash(req,"error","Não foi possível excluir esta transação bancária."); }
    return res.redirect(`/month/${txn.year}/${txn.month}`);
  }

  const applyScope = String(req.body.apply_scope || 'single').trim().toLowerCase();
  const targetRows = getInstallmentScopeRows(userId, txn, applyScope);
  const lockedTarget = targetRows.find(row => isMonthClosed(userId, row.month, row.year));
  if (lockedTarget) {
    setFlash(req, "error", getMonthLockMessage(lockedTarget.month, lockedTarget.year));
    return res.redirect(`/month/${txn.year}/${txn.month}`);
  }

  db.transaction(() => {
    targetRows.forEach(targetTxn => {
      if (targetTxn.recurring_rule_id && targetTxn.month && targetTxn.year) {
        db.prepare(`
          INSERT OR IGNORE INTO recurring_exceptions (user_id, rule_id, month, year, created_at)
          VALUES (?, ?, ?, ?, ?)
        `).run(userId, targetTxn.recurring_rule_id, targetTxn.month, targetTxn.year, nowIso());
      }
    });
    deleteTransactionsAndAllocations(userId, targetRows);
  })();

  const deletedCount = targetRows.length;
  setFlash(req, "success", deletedCount > 1 ? `${deletedCount} lançamento(s) excluídos com sucesso.` : "Lançamento excluído com sucesso.");
  return res.redirect(`/month/${txn.year}/${txn.month}`);
});

app.post("/month/:year/:month/bulk/alloc", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const parsed = parseMonthYear(req.params.month, req.params.year);
  if (!parsed) return res.status(400).json({ ok: false, error: "Esse mês/ano veio estranho por aqui." });

  const sourceRows = getTransactionScopeRowsByIds(userId, req.body.txn_ids);
  if (!sourceRows.length) {
    return res.status(400).json({ ok: false, error: "Selecione pelo menos um lançamento." });
  }

  const lockedSource = sourceRows.find(row => isMonthClosed(userId, row.month, row.year));
  if (lockedSource) {
    return res.status(423).json({ ok: false, error: getMonthLockMessage(lockedSource.month, lockedSource.year) });
  }

  const applyScope = String(req.body.apply_scope || 'single').trim().toLowerCase();
  const targetRows = collectScopedAllocationTxnRows(userId, sourceRows, applyScope);
  const lockedTarget = targetRows.find(row => isMonthClosed(userId, row.month, row.year));
  if (lockedTarget) {
    return res.status(423).json({ ok: false, error: getMonthLockMessage(lockedTarget.month, lockedTarget.year) });
  }

  const validPeople = new Set(getPeopleAll(userId).map(p => p.id));
  const sharingBeforeAllocations = new Map(targetRows.map((row) => [Number(row.id), purchaseSharingService.repo.listAllocations(userId, row.id)]));

  try {
    assertNoExcludedAllocationParticipants(userId, targetRows);
    const allocationPlan = parseAllocationPlan({
      rawPersonIds: req.body.person_ids,
      validPeople,
      rawSplitMode: req.body.split_mode,
      rawShareAmounts: req.body.share_amounts,
      targetRows,
      requireSplitModeSelection: sourceRows.length === 1,
      allowProportionalExactAcrossDifferentAmounts: sourceRows.length === 1 && !!pluggyInstallmentService?.enabled && !!pluggyInstallmentService.groupForLocalTxn(userId, sourceRows[0].id)
    });

    replaceAllocationsForTransactions(userId, targetRows, allocationPlan);
    if (applyScope === 'future') {
      sourceRows.forEach((sourceRow) => savePluggyInstallmentRuleFromPlan(userId, sourceRow, allocationPlan, applyScope));
    }
    purchaseSharingService.syncAfterAllocationChange(userId, targetRows.map((row) => row.id), sharingBeforeAllocations, { notify: true });

    const message = 'Distribuição salva.';

    return res.json({
      ok: true,
      affected_count: targetRows.length,
      source_count: sourceRows.length,
      message
    });
  } catch (error) {
    return res.status(400).json({ ok: false, error: error.message || 'Não foi possível atualizar a distribuição agora.' });
  }
});

app.post("/month/:year/:month/bulk/category", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const parsed = parseMonthYear(req.params.month, req.params.year);
  if (!parsed) return res.status(400).json({ ok: false, error: "Esse mês/ano veio estranho por aqui." });

  const sourceRows = getTransactionScopeRowsByIds(userId, req.body.txn_ids);
  if (!sourceRows.length) {
    return res.status(400).json({ ok: false, error: 'Selecione pelo menos uma compra.' });
  }

  const lockedSource = sourceRows.find((row) => isMonthClosed(userId, row.month, row.year));
  if (lockedSource) {
    return res.status(423).json({ ok: false, error: getMonthLockMessage(lockedSource.month, lockedSource.year) });
  }

  const applyScope = String(req.body.apply_scope || 'single').trim().toLowerCase();
  const targetRows = collectScopedCategoryTxnRows(userId, sourceRows, applyScope);
  const lockedTarget = targetRows.find((row) => isMonthClosed(userId, row.month, row.year));
  if (lockedTarget) {
    return res.status(423).json({ ok: false, error: getMonthLockMessage(lockedTarget.month, lockedTarget.year) });
  }

  try {
    const allowedInactiveIds = Array.from(new Set(targetRows.map((row) => Number(row.purchase_category_id || 0)).filter((value) => Number.isInteger(value) && value > 0)));
    const purchaseCategoryId = resolvePurchaseCategorySelection(userId, req.body.purchase_category_id, req.body.purchase_category_custom, {
      allowInactiveIds: allowedInactiveIds
    });

    const affectedCount = applyPurchaseCategoryToTransactions(userId, targetRows, purchaseCategoryId, { includeFutureRecurring: applyScope === 'future' });
    // Em compras recebidas a categoria pertence ao controle local da destinataria.
    // Marcar o override impede uma futura sincronizacao da origem de sobrescreve-la.
    targetRows.forEach((row) => purchaseSharingService.markCategoryOverride(userId, row.id));
    const categoryLabel = purchaseCategoryId
      ? (getPurchaseCategoryById(userId, purchaseCategoryId, { includeInactive: true })?.name || 'categoria escolhida')
      : 'sem categoria';

    return res.json({
      ok: true,
      affected_count: affectedCount,
      source_count: sourceRows.length,
      purchase_category_id: purchaseCategoryId,
      message: affectedCount > 1
        ? `${affectedCount} compra(s) ficaram com ${categoryLabel}.`
        : `Categoria atualizada para ${categoryLabel}.`
    });
  } catch (error) {
    return res.status(400).json({ ok: false, error: error.message || 'Não consegui atualizar a categoria dessas compras agora.' });
  }
});

app.post("/month/:year/:month/bulk/delete", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const parsed = parseMonthYear(req.params.month, req.params.year);
  if (!parsed) return res.status(400).json({ ok: false, error: "Esse mês/ano veio estranho por aqui." });

  const sourceRows = getTransactionScopeRowsByIds(userId, req.body.txn_ids);
  if (!sourceRows.length) {
    return res.status(400).json({ ok: false, error: "Selecione pelo menos um lançamento." });
  }
  if (hasSharedPluggyFinancialRows(userId, sourceRows)) {
    return res.status(409).json({ ok: false, error: 'Compras recebidas não podem ser apagadas diretamente. Use Contestar compra.' });
  }

  const lockedSource = sourceRows.find(row => isMonthClosed(userId, row.month, row.year));
  if (lockedSource) {
    return res.status(423).json({ ok: false, error: getMonthLockMessage(lockedSource.month, lockedSource.year) });
  }

  const pluggyRows = sourceRows.filter(row => isPluggyFinancialTxn(userId, row.id));
  const regularRows = sourceRows.filter(row => !isPluggyFinancialTxn(userId, row.id));
  const applyScope = String(req.body.apply_scope || 'single').trim().toLowerCase();
  const targetRows = regularRows.length ? collectScopedTxnRows(userId, regularRows, applyScope) : [];
  const lockedTarget = targetRows.find(row => isMonthClosed(userId, row.month, row.year));
  if (lockedTarget) {
    return res.status(423).json({ ok: false, error: getMonthLockMessage(lockedTarget.month, lockedTarget.year) });
  }

  const addException = db.prepare(`
    INSERT OR IGNORE INTO recurring_exceptions (user_id, rule_id, month, year, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);

  let deletedCount = 0;
  const affectedPluggyItems = new Set();
  try {
    for (const row of pluggyRows) {
      const removed = pluggyFinanceL4.deleteIndividual(userId, row.id);
      deletedCount += 1;
      if (removed?.item_id) affectedPluggyItems.add(String(removed.item_id));
    }

    if (targetRows.length) {
      db.transaction(() => {
        targetRows.forEach(targetTxn => {
          if (targetTxn.recurring_rule_id && targetTxn.month && targetTxn.year) {
            addException.run(userId, targetTxn.recurring_rule_id, targetTxn.month, targetTxn.year, nowIso());
          }
        });
        deletedCount += deleteTransactionsAndAllocations(userId, targetRows);
      })();
    }
  } catch (error) {
    return res.status(409).json({ ok: false, error: error?.message || 'Não foi possível excluir todos os itens selecionados.' });
  }

  for (const itemId of affectedPluggyItems) {
    purchaseSharingService.syncRecipientProjectionsForOwner(userId,itemId,{notifyDuplicates:true});
  }

  return res.json({
    ok: true,
    affected_count: deletedCount,
    source_count: sourceRows.length,
    message: deletedCount > 1 ? `${deletedCount} lançamento(s) excluídos com sucesso.` : 'Lançamento excluído com sucesso.'
  });
});

app.post("/month/:year/:month/bulk/move", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const parsed = parseMonthYear(req.params.month, req.params.year);
  if (!parsed) return res.status(400).json({ ok: false, error: "Esse mês/ano veio estranho por aqui." });

  const targetMonth = Number(req.body.target_month);
  const targetYear = Number(req.body.target_year);
  const targetParsed = parseMonthYear(targetMonth, targetYear);
  if (!targetParsed) {
    return res.status(400).json({ ok: false, error: "Destino inválido para a fatura." });
  }

  const sourceRows = getTransactionScopeRowsByIds(userId, req.body.txn_ids);
  if (hasProtectedPluggyRows(userId,sourceRows)) return res.status(409).json({ok:false,error:'Compras bancárias e compartilhadas só permitem alterar a divisão entre pessoas.'});
  if (!sourceRows.length) {
    return res.status(400).json({ ok: false, error: "Selecione pelo menos um lançamento." });
  }


  const lockedSource = sourceRows.find(row => isMonthClosed(userId, row.month, row.year));
  if (lockedSource) {
    return res.status(423).json({ ok: false, error: getMonthLockMessage(lockedSource.month, lockedSource.year) });
  }

  const recurringSelected = sourceRows.find(row => Number(row.recurring_rule_id || 0) > 0);
  if (recurringSelected) {
    return res.status(409).json({ ok: false, error: 'Lançamentos recorrentes ainda não entram no fluxo de mover para outra fatura. Remova-os da seleção e tente novamente.' });
  }

  const applyScope = String(req.body.apply_scope || 'single').trim().toLowerCase();

  let moveTargets = [];
  try {
    moveTargets = buildMoveTargets(userId, sourceRows, targetParsed.month, targetParsed.year, applyScope);
  } catch (error) {
    return res.status(400).json({ ok: false, error: error.message || 'Não foi possível preparar a movimentação.' });
  }

  if (!moveTargets.length) {
    return res.status(400).json({ ok: false, error: 'Nenhum lançamento elegível para movimentação.' });
  }

  const lockedDestination = moveTargets.find(row => isMonthClosed(userId, row.target_month, row.target_year));
  if (lockedDestination) {
    return res.status(423).json({ ok: false, error: getMonthLockMessage(lockedDestination.target_month, lockedDestination.target_year) });
  }

  const updateTxn = db.prepare(`
    UPDATE transactions
    SET due_month = ?, due_year = ?, raw_json = COALESCE(?, raw_json)
    WHERE id = ? AND user_id = ?
  `);
  db.transaction(() => {
    moveTargets.forEach(targetTxn => {
      const originalRaw = Number(targetTxn.import_id || 0) > 0
        ? preserveOriginalImportedTransaction(getImportOverwriteTargetRow(userId, targetTxn.id), nowIso())
        : null;
      updateTxn.run(targetTxn.target_month, targetTxn.target_year, originalRaw, targetTxn.id, userId);
    });
  })();

  const refreshedRows = getTransactionScopeRowsByIds(userId, moveTargets.map((targetTxn) => targetTxn.id));

  return res.json({
    ok: true,
    affected_count: moveTargets.length,
    source_count: sourceRows.length,
    target_month: targetParsed.month,
    target_year: targetParsed.year,
    message: moveTargets.length > 1
      ? `${moveTargets.length} lançamento(s) foram movidos para ${monthLabel(targetParsed.month, targetParsed.year)}.`
      : `Lançamento movido para ${monthLabel(targetParsed.month, targetParsed.year)}.`
  });
});

// Summary (minimal)
function upsertCardStatementsForMonth(userId, month, year, entries) {
  const cardsById = new Map(getCards(userId).map(card => [card.id, card]));
  const findStatement = db.prepare("SELECT 1 FROM card_statements WHERE user_id = ? AND card_id = ? AND month = ? AND year = ?");
  const insertStatement = db.prepare(`
    INSERT INTO card_statements (user_id, card_id, month, year, computed_due_date, override_due_date, paid_cents, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const updateStatement = db.prepare(`
    UPDATE card_statements
    SET computed_due_date = ?, override_due_date = ?, paid_cents = ?, updated_at = ?
    WHERE user_id = ? AND card_id = ? AND month = ? AND year = ?
  `);

  db.transaction((rows) => {
    rows.forEach((entry) => {
      const card_id = Number(entry.card_id);
      if (!card_id || !cardsById.has(card_id)) return;

      const paid_cents = centsFromPtBrMoney(entry.paid);
      const override_due_date = (entry.override_due || "").toString().trim() || null;
      const card = cardsById.get(card_id);
      const computed_due_date = computeDueDate({ year, month, dueDay: card?.due_day, holidayScope: card?.holiday_scope || "BR" });
      const now = nowIso();
      const existing = findStatement.get(userId, card_id, month, year);

      if (existing) {
        updateStatement.run(computed_due_date, override_due_date, paid_cents, now, userId, card_id, month, year);
      } else {
        insertStatement.run(userId, card_id, month, year, computed_due_date, override_due_date, paid_cents, now, now);
      }
    });
  })(entries);
}

function upsertPersonPaymentsForMonth(userId, month, year, entries) {
  const validPeople = new Set(getPeopleAll(userId).map(person => person.id));
  const findPayment = db.prepare("SELECT 1 FROM person_payments WHERE user_id = ? AND person_id = ? AND month = ? AND year = ?");
  const insertPayment = db.prepare(`
    INSERT INTO person_payments (user_id, person_id, month, year, paid_cents, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  const updatePayment = db.prepare(`
    UPDATE person_payments
    SET paid_cents = ?, updated_at = ?
    WHERE user_id = ? AND person_id = ? AND month = ? AND year = ?
  `);

  db.transaction((rows) => {
    rows.forEach((entry) => {
      const person_id = Number(entry.person_id);
      if (!person_id || !validPeople.has(person_id)) return;

      const paid_cents = centsFromPtBrMoney(entry.paid);
      const now = nowIso();
      const existing = findPayment.get(userId, person_id, month, year);

      if (existing) {
        updatePayment.run(paid_cents, now, userId, person_id, month, year);
      } else {
        insertPayment.run(userId, person_id, month, year, paid_cents, now, now);
      }
    });
  })(entries);
}

function getPersonShareCategoryDistribution(userId, personId, month, year) {
  const safePersonId = Number(personId || 0);
  if (!safePersonId) return [];

  const rows = db.prepare(`
    SELECT
      t.purchase_category_id AS category_id,
      COALESCE(NULLIF(TRIM(pc.name), ''), 'Sem categoria') AS label,
      SUM(a.share_cents) AS total_cents,
      COUNT(*) AS txn_count,
      CASE WHEN t.purchase_category_id IS NULL THEN 1 ELSE 0 END AS is_uncategorized
    FROM allocations a
    JOIN transactions t ON t.id = a.transaction_id AND t.user_id = a.user_id
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    LEFT JOIN purchase_categories pc ON pc.id = t.purchase_category_id AND pc.user_id = t.user_id
    WHERE a.user_id = ?
      AND a.person_id = ?
      AND a.share_cents > 0
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
    GROUP BY CASE WHEN t.purchase_category_id IS NULL THEN 0 ELSE t.purchase_category_id END, label
    HAVING SUM(a.share_cents) > 0
    ORDER BY total_cents DESC, label COLLATE NOCASE ASC
  `).all(userId, safePersonId, month, year, month, year);

  return rows.map((row) => ({
    id: row.category_id ? Number(row.category_id) : null,
    label: row.label,
    total_cents: row.total_cents || 0,
    txn_count: row.txn_count || 0,
    is_uncategorized: Number(row.is_uncategorized || 0) === 1
  }));
}

function getPersonShareMonthlyTrend(userId, personId, month, year, monthsBack = 5) {
  const safePersonId = Number(personId || 0);
  const points = [];
  if (!safePersonId) return points;

  const selectTotal = db.prepare(`
    SELECT COALESCE(SUM(a.share_cents), 0) AS total_cents
    FROM allocations a
    JOIN transactions t ON t.id = a.transaction_id AND t.user_id = a.user_id
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE a.user_id = ?
      AND a.person_id = ?
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
  `);

  for (let offset = Number(monthsBack || 0) * -1; offset <= 0; offset += 1) {
    const ref = shiftMonth(year, month, offset);
    const row = selectTotal.get(userId, safePersonId, ref.month, ref.year, ref.month, ref.year);
    points.push({
      month: ref.month,
      year: ref.year,
      key: `${ref.year}-${String(ref.month).padStart(2, '0')}`,
      label: `${String(ref.month).padStart(2, '0')}/${ref.year}`,
      total_cents: row?.total_cents || 0,
      is_current: ref.month === Number(month) && ref.year === Number(year)
    });
  }

  return points;
}


function buildAnalyticsBreakdown(items, { idKey = 'id', labelKey = 'label', totalKey = 'total_cents', paidKey = 'paid_cents', activeKey = null } = {}) {
  const rows = Array.isArray(items) ? items : [];
  const normalized = rows
    .map((item) => {
      const totalCents = Math.max(0, Number(item?.[totalKey] || 0));
      const paidCents = Math.max(0, Number(item?.[paidKey] || 0));
      return {
        id: Number(item?.[idKey] || 0),
        label: String(item?.[labelKey] || '').trim(),
        total_cents: totalCents,
        paid_cents: paidCents,
        remaining_cents: Math.max(0, totalCents - paidCents),
        active: activeKey ? Number(item?.[activeKey] || 0) !== 0 : true
      };
    })
    .filter((item) => item.label && item.total_cents > 0)
    .sort((a, b) => {
      const diff = Number(b.total_cents || 0) - Number(a.total_cents || 0);
      if (diff !== 0) return diff;
      return String(a.label || '').localeCompare(String(b.label || ''), 'pt-BR', { sensitivity: 'base' });
    });

  const totalAllCents = normalized.reduce((acc, item) => acc + Number(item.total_cents || 0), 0);
  const maxCents = normalized.reduce((best, item) => Math.max(best, Number(item.total_cents || 0)), 0);

  return normalized.map((item, index) => ({
    ...item,
    position: index + 1,
    share_pct: totalAllCents > 0 ? Math.round((Number(item.total_cents || 0) / totalAllCents) * 100) : 0,
    paid_pct: Number(item.total_cents || 0) > 0 ? Math.round((Number(item.paid_cents || 0) / Number(item.total_cents || 0)) * 100) : 0,
    intensity_pct: maxCents > 0 ? Math.max(8, Math.round((Number(item.total_cents || 0) / maxCents) * 100)) : 0
  }));
}

function normalizeFinanceAnalyticsLabel(rawLabel, fallback) {
  const label = String(rawLabel || '').trim();
  return label || fallback;
}

function aggregateFinanceAnalyticsRows(rows, type) {
  const safeRows = Array.isArray(rows) ? rows : [];
  const fallbackLabel = type === 'income' ? 'Outras entradas' : 'Outras saídas';
  const grouped = new Map();

  safeRows.forEach((row) => {
    const amountCents = Math.max(0, Number(row?.amount_cents || 0));
    if (amountCents <= 0) return;
    const label = normalizeFinanceAnalyticsLabel(row?.description || row?.category_name, fallbackLabel);
    const key = label.toLocaleLowerCase('pt-BR');
    const current = grouped.get(key) || {
      label,
      total_cents: 0,
      row_count: 0,
      item_count: 0,
      amount_mode: normalizeFinanceAmountMode(row?.amount_mode)
    };
    current.total_cents += amountCents;
    current.row_count += 1;
    current.item_count += normalizeFinanceAmountMode(row?.amount_mode) === 'variable'
      ? Math.max(1, Number(row?.item_count || 0))
      : 1;
    grouped.set(key, current);
  });

  const normalized = Array.from(grouped.values()).sort((a, b) => {
    const centsDiff = Number(b.total_cents || 0) - Number(a.total_cents || 0);
    if (centsDiff !== 0) return centsDiff;
    return String(a.label || '').localeCompare(String(b.label || ''), 'pt-BR', { sensitivity: 'base' });
  });

  const totalAllCents = normalized.reduce((acc, item) => acc + Number(item.total_cents || 0), 0);
  const maxCents = normalized.reduce((best, item) => Math.max(best, Number(item.total_cents || 0)), 0);

  return normalized.map((item, index) => ({
    ...item,
    position: index + 1,
    share_pct: totalAllCents > 0 ? Math.round((Number(item.total_cents || 0) / totalAllCents) * 100) : 0,
    intensity_pct: maxCents > 0 ? Math.max(8, Math.round((Number(item.total_cents || 0) / maxCents) * 100)) : 0
  }));
}

function getCardMonthlyTrend(userId, month, year, span = 6, { personId = null } = {}) {
  const refs = [];
  for (let offset = Math.max(0, Number(span || 6)) - 1; offset >= 0; offset -= 1) {
    refs.push(shiftMonth(year, month, -offset));
  }
  if (!refs.length) return { refs: [], cards: [] };

  const conditions = refs.map(() => `(${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)`).join(' OR ');
  const params = refs.flatMap((ref) => [ref.month, ref.year]);
  const safePersonId = Number(personId || 0);

  const rows = safePersonId
    ? db.prepare(`
        SELECT
          t.card_id,
          c.name AS card_name,
          ${EFFECTIVE_DUE_MONTH_SQL} AS ref_month,
          ${EFFECTIVE_DUE_YEAR_SQL} AS ref_year,
          SUM(a.share_cents) AS total_cents
        FROM allocations a
        JOIN transactions t ON t.id = a.transaction_id AND t.user_id = a.user_id
        JOIN cards c ON c.id = t.card_id AND c.user_id = t.user_id
        LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
        WHERE a.user_id = ?
          AND a.person_id = ?
          AND a.share_cents > 0
          AND (${conditions})
        GROUP BY t.card_id, c.name, ref_year, ref_month
      `).all(userId, safePersonId, ...params)
    : db.prepare(`
        SELECT
          t.card_id,
          c.name AS card_name,
          ${EFFECTIVE_DUE_MONTH_SQL} AS ref_month,
          ${EFFECTIVE_DUE_YEAR_SQL} AS ref_year,
          SUM(t.amount_cents) AS total_cents
        FROM transactions t
        JOIN cards c ON c.id = t.card_id AND c.user_id = t.user_id
        LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
        WHERE t.user_id = ?
          AND t.amount_cents > 0
          AND (${conditions})
        GROUP BY t.card_id, c.name, ref_year, ref_month
      `).all(userId, ...params);

  applyCardDisplayNames(userId, rows);
  const refKeys = refs.map((ref) => `${ref.year}-${String(ref.month).padStart(2, '0')}`);
  const cardsById = new Map();

  rows.forEach((row) => {
    const cardId = Number(row.card_id || 0);
    if (!cardId) return;
    const key = `${row.ref_year}-${String(row.ref_month).padStart(2, '0')}`;
    if (!cardsById.has(cardId)) {
      cardsById.set(cardId, {
        card_id: cardId,
        label: String(row.card_name || '').trim() || 'Cartão sem nome',
        seriesMap: new Map(refKeys.map((refKey, index) => [
          refKey,
          {
            month: refs[index].month,
            year: refs[index].year,
            label: `${String(refs[index].month).padStart(2, '0')}/${refs[index].year}`,
            total_cents: 0,
            is_current: refs[index].month === Number(month) && refs[index].year === Number(year)
          }
        ]))
      });
    }
    const card = cardsById.get(cardId);
    const point = card.seriesMap.get(key);
    if (!point) return;
    point.total_cents = Number(row.total_cents || 0);
  });

  const cards = Array.from(cardsById.values())
    .map((card) => {
      const series = refKeys.map((key) => card.seriesMap.get(key)).filter(Boolean);
      const totalCents = series.reduce((acc, point) => acc + Number(point.total_cents || 0), 0);
      const currentPoint = series.find((point) => point.is_current) || series[series.length - 1] || null;
      const peakCents = series.reduce((best, point) => Math.max(best, Number(point.total_cents || 0)), 0);
      return {
        card_id: card.card_id,
        label: card.label,
        total_cents: totalCents,
        current_cents: Number(currentPoint?.total_cents || 0),
        peak_cents: peakCents,
        series
      };
    })
    .filter((card) => Number(card.total_cents || 0) > 0)
    .sort((a, b) => {
      const currentDiff = Number(b.current_cents || 0) - Number(a.current_cents || 0);
      if (currentDiff !== 0) return currentDiff;
      const totalDiff = Number(b.total_cents || 0) - Number(a.total_cents || 0);
      if (totalDiff !== 0) return totalDiff;
      return String(a.label || '').localeCompare(String(b.label || ''), 'pt-BR', { sensitivity: 'base' });
    });

  return { refs, cards };
}

function getMonthlyFinanceAnalytics(userId, month, year, span = 6) {
  const currentRows = hydrateMonthlyFinances(userId, db.prepare(`
    SELECT mf.*, fc.name AS category_name
    FROM monthly_finances mf
    LEFT JOIN finance_categories fc ON fc.id = mf.category_id AND fc.user_id = mf.user_id
    WHERE mf.user_id = ? AND mf.month = ? AND mf.year = ?
    ORDER BY CASE mf.type WHEN 'income' THEN 0 ELSE 1 END, mf.id ASC
  `).all(userId, month, year));

  const incomeRows = currentRows.filter((row) => row?.type === 'income' && Number(row?.amount_cents || 0) > 0);
  const expenseRows = currentRows.filter((row) => row?.type === 'expense' && Number(row?.amount_cents || 0) > 0);

  const incomeCents = incomeRows.reduce((acc, row) => acc + Number(row?.amount_cents || 0), 0);
  const expenseCents = expenseRows.reduce((acc, row) => acc + Number(row?.amount_cents || 0), 0);

  const refs = [];
  for (let offset = Math.max(0, Number(span || 6)) - 1; offset >= 0; offset -= 1) {
    refs.push(shiftMonth(year, month, -offset));
  }

  let trendRows = [];
  if (refs.length > 0) {
    const conditions = refs.map(() => '(mf.month = ? AND mf.year = ?)').join(' OR ');
    const params = refs.flatMap((ref) => [ref.month, ref.year]);
    trendRows = hydrateMonthlyFinances(userId, db.prepare(`
      SELECT mf.*, fc.name AS category_name
      FROM monthly_finances mf
      LEFT JOIN finance_categories fc ON fc.id = mf.category_id AND fc.user_id = mf.user_id
      WHERE mf.user_id = ? AND (${conditions})
    `).all(userId, ...params));
  }

  const buckets = new Map(refs.map((ref) => [
    `${ref.year}-${String(ref.month).padStart(2, '0')}`,
    {
      month: ref.month,
      year: ref.year,
      label: `${String(ref.month).padStart(2, '0')}/${ref.year}`,
      income_cents: 0,
      expense_cents: 0,
      net_cents: 0,
      is_current: ref.month === Number(month) && ref.year === Number(year)
    }
  ]));

  trendRows.forEach((row) => {
    const key = `${row.year}-${String(row.month).padStart(2, '0')}`;
    const bucket = buckets.get(key);
    if (!bucket) return;
    const amountCents = Math.max(0, Number(row?.amount_cents || 0));
    if (row?.type === 'income') bucket.income_cents += amountCents;
    if (row?.type === 'expense') bucket.expense_cents += amountCents;
  });

  const trend = refs.map((ref) => {
    const key = `${ref.year}-${String(ref.month).padStart(2, '0')}`;
    const point = buckets.get(key) || {
      month: ref.month,
      year: ref.year,
      label: `${String(ref.month).padStart(2, '0')}/${ref.year}`,
      income_cents: 0,
      expense_cents: 0,
      net_cents: 0,
      is_current: ref.month === Number(month) && ref.year === Number(year)
    };
    point.net_cents = Number(point.income_cents || 0) - Number(point.expense_cents || 0);
    return point;
  });

  const topIncome = aggregateFinanceAnalyticsRows(incomeRows, 'income');
  const topExpense = aggregateFinanceAnalyticsRows(expenseRows, 'expense');
  const positiveNetMonths = trend.filter((point) => Number(point.net_cents || 0) >= 0 && (Number(point.income_cents || 0) > 0 || Number(point.expense_cents || 0) > 0)).length;

  return {
    totals: {
      incomeCents,
      expenseCents,
      netCents: incomeCents - expenseCents,
      incomeRowCount: incomeRows.length,
      expenseRowCount: expenseRows.length,
      positiveNetMonths
    },
    incomeSources: topIncome,
    expenseSources: topExpense,
    trend,
    topIncome: topIncome[0] || null,
    topExpense: topExpense[0] || null
  };
}

function buildMonthlyReviewViewModel(userId, month, year, options = {}) {
  const includeAnalytics = options.includeAnalytics !== false;
  const isClosed = isMonthClosed(userId, month, year);

  const people = getVisiblePeopleForMonth(userId, month, year, { includePayments: true });
  const cards = getVisibleCardsForMonth(userId, month, year);

  const allocRows = db.prepare(`
    SELECT a.person_id, t.card_id, SUM(a.share_cents) AS total_cents
    FROM allocations a
    JOIN transactions t ON t.id = a.transaction_id AND t.user_id = a.user_id
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE a.user_id = ?
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
    GROUP BY a.person_id, t.card_id
  `).all(userId, month, year, month, year);

  const allocByPersonCard = new Map();
  const personTotalsMap = new Map();

  allocRows.forEach(row => {
    const total = row.total_cents || 0;
    allocByPersonCard.set(`${row.person_id}-${row.card_id}`, total);
    personTotalsMap.set(row.person_id, (personTotalsMap.get(row.person_id) || 0) + total);
  });

  const rows = [];
  people.forEach(person => {
    cards.forEach(card => {
      rows.push({
        person_id: person.id,
        person_name: person.name,
        card_id: card.id,
        card_name: card.name,
        total_cents: allocByPersonCard.get(`${person.id}-${card.id}`) || 0
      });
    });
  });

  const unassigned = db.prepare(`
    SELECT c.id AS card_id, c.name AS card_name, COALESCE(SUM(t.amount_cents), 0) AS total_cents,
           COUNT(t.id) AS purchases_count
    FROM transactions t
    JOIN cards c ON c.id = t.card_id AND c.user_id = t.user_id
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE t.user_id = ?
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
      AND NOT EXISTS (
        SELECT 1 FROM allocations a WHERE a.transaction_id = t.id AND a.user_id = t.user_id
      )
    GROUP BY c.id
    ORDER BY c.name
  `).all(userId, month, year, month, year);
  applyCardDisplayNames(userId, unassigned);

  const cardTotalsRows = db.prepare(`
    SELECT t.card_id, SUM(t.amount_cents) AS total_cents
    FROM transactions t
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE t.user_id = ?
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
    GROUP BY t.card_id
  `).all(userId, month, year, month, year);
  const cardTotalsMap = new Map(cardTotalsRows.map(row => [row.card_id, row.total_cents || 0]));

  const stmtRows = db.prepare(`
    SELECT card_id, computed_due_date, override_due_date, paid_cents
    FROM card_statements
    WHERE user_id = ? AND month = ? AND year = ?
  `).all(userId, month, year);
  const stmtByCard = new Map(stmtRows.map(row => [row.card_id, row]));

  // Os logos usam o mesmo endpoint autenticado da instituição já usado em /cards.
  // Uma consulta por usuário evita acessar Pluggy individualmente para cada cartão da tabela.
  const logoItemByCard = new Map();
  db.prepare(`
    SELECT l.card_id, l.item_id
    FROM pluggy_account_links l
    JOIN pluggy_items i ON i.user_id = l.user_id AND i.item_id = l.item_id
    WHERE l.user_id = ?
    ORDER BY COALESCE(l.updated_at, '') DESC, l.item_id, l.account_id
  `).all(userId).forEach((link) => {
    if (!logoItemByCard.has(Number(link.card_id))) {
      logoItemByCard.set(Number(link.card_id), String(link.item_id));
    }
  });

  const cardsPanel = cards
    .map(card => {
      const stmt = stmtByCard.get(card.id);
      const computed = computeDueDate({ year, month, dueDay: card.due_day, holidayScope: card.holiday_scope || "BR" });
      const due_date = stmt?.override_due_date || stmt?.computed_due_date || computed;
      return {
        card_id: card.id,
        card_name: card.name,
        logo_path: !card.is_synthetic && logoItemByCard.has(Number(card.id))
          ? `/pluggy/items/${encodeURIComponent(logoItemByCard.get(Number(card.id)))}/logo`
          : '/brand-mark.svg',
        computed_due_date: computed,
        override_due_date: stmt?.override_due_date || null,
        due_date,
        paid_cents: stmt ? stmt.paid_cents : 0,
        total_cents: cardTotalsMap.get(card.id) || 0
      };
    })
    .sort((a, b) => {
      const aTime = a.due_date ? dayjs(a.due_date).valueOf() : Number.MAX_SAFE_INTEGER;
      const bTime = b.due_date ? dayjs(b.due_date).valueOf() : Number.MAX_SAFE_INTEGER;
      if (aTime !== bTime) return aTime - bTime;
      return a.card_name.localeCompare(b.card_name, "pt-BR", { sensitivity: "base" });
    });

  const localPaymentMap = getLocalPersonPaymentMap(userId, month, year);
  const personPanel = people.map(person => {
    const paidCents = localPaymentMap.get(Number(person.id)) || 0;
    return {
      person_id: person.id,
      person_name: person.name,
      total_cents: personTotalsMap.get(person.id) || 0,
      paid_cents: paidCents,
      manual_paid_cents: paidCents,
      auto_paid_cents: 0,
      active: person.active,
      is_deleted: String(person.status || '') === 'deleted'
    };
  });

  if (!includeAnalytics) {
    return {
      month,
      year,
      people,
      cards,
      rows,
      unassigned,
      cardsPanel,
      personPanel,
      isClosed,
      previousSummaryRef: shiftMonth(year, month, -1),
      nextSummaryRef: shiftMonth(year, month, 1)
    };
  }

  const financeAnalytics = getMonthlyFinanceAnalytics(userId, month, year, 12);
  const peopleBreakdown = buildAnalyticsBreakdown(personPanel, {
    idKey: 'person_id',
    labelKey: 'person_name',
    totalKey: 'total_cents',
    paidKey: 'paid_cents',
    activeKey: 'active'
  });
  const cardBreakdown = buildAnalyticsBreakdown(cardsPanel, {
    idKey: 'card_id',
    labelKey: 'card_name',
    totalKey: 'total_cents',
    paidKey: 'paid_cents'
  });
  const selfPerson = people.find((person) => isSelfPersonRow(person)) || getSelfPerson(userId) || null;
  const selfPersonId = Number(selfPerson?.id || 0);
  const selfPersonPanel = selfPersonId
    ? personPanel.find((item) => Number(item.person_id || 0) === selfPersonId) || null
    : null;
  const personalCategories = getPersonShareCategoryDistribution(userId, selfPersonId, month, year);
  const previousAnalyticsRef = shiftMonth(year, month, -1);
  const previousPersonalCategories = getPersonShareCategoryDistribution(userId, selfPersonId, previousAnalyticsRef.month, previousAnalyticsRef.year);
  const previousCategoryMap = new Map(previousPersonalCategories.map((item) => [item.id == null ? 'uncategorized' : String(item.id), Number(item.total_cents || 0)]));
  const categoryComparisons = personalCategories.map((item) => {
    const key = item.id == null ? 'uncategorized' : String(item.id);
    const previousTotalCents = Number(previousCategoryMap.get(key) || 0);
    const currentTotalCents = Number(item.total_cents || 0);
    const deltaCents = currentTotalCents - previousTotalCents;
    return {
      ...item,
      previous_total_cents: previousTotalCents,
      delta_cents: deltaCents,
      delta_pct: previousTotalCents > 0 ? Math.round((deltaCents / previousTotalCents) * 100) : null
    };
  });
  const personalMonthlyTrend = getPersonShareMonthlyTrend(userId, selfPersonId, month, year, 11);
  const cardMonthlyTrend = getCardMonthlyTrend(userId, month, year, 12);
  const personalCardShareCents = Number(selfPersonPanel?.total_cents || 0);
  const personalTotalSpendCents = personalCardShareCents;
  const personalFinancialSnapshot = {
    ownCardShareCents: personalCardShareCents,
    totalCents: personalTotalSpendCents
  };
  const personalCategorizedCents = personalCategories
    .filter((item) => !item.is_uncategorized)
    .reduce((acc, item) => acc + Number(item?.total_cents || 0), 0);
  const personalCoveragePct = personalTotalSpendCents > 0 ? Math.round((personalCategorizedCents / personalTotalSpendCents) * 100) : 0;
  const personalTopCategory = personalCategories.find((item) => Number(item?.total_cents || 0) > 0) || null;
  const personalPreviousPoint = personalMonthlyTrend.length > 1 ? personalMonthlyTrend[personalMonthlyTrend.length - 2] : null;
  const personalCurrentPoint = personalMonthlyTrend.length > 0 ? personalMonthlyTrend[personalMonthlyTrend.length - 1] : null;
  const personalDeltaCents = personalPreviousPoint ? Number(personalCurrentPoint?.total_cents || 0) - Number(personalPreviousPoint?.total_cents || 0) : 0;
  const personalDeltaPct = personalPreviousPoint && Number(personalPreviousPoint.total_cents || 0) > 0
    ? Math.round((personalDeltaCents / Number(personalPreviousPoint.total_cents || 0)) * 100)
    : null;
  const personalAverageMonthlySpendCents = personalMonthlyTrend.length
    ? Math.round(personalMonthlyTrend.reduce((acc, point) => acc + Number(point?.total_cents || 0), 0) / personalMonthlyTrend.length)
    : 0;
  const personalLastSixTrend = personalMonthlyTrend.slice(-6);
  const personalAverageSixMonthSpendCents = personalLastSixTrend.length
    ? Math.round(personalLastSixTrend.reduce((acc, point) => acc + Number(point?.total_cents || 0), 0) / personalLastSixTrend.length)
    : 0;
  const personalPeakPoint = personalMonthlyTrend.reduce((best, point) => {
    if (!best) return point;
    return Number(point?.total_cents || 0) > Number(best?.total_cents || 0) ? point : best;
  }, null);
  const personalTrendMap = new Map(personalMonthlyTrend.map((point) => [point.key, point]));
  const flowTrend = (financeAnalytics?.trend || []).map((point) => {
    const key = `${point.year}-${String(point.month).padStart(2, '0')}`;
    const personalPoint = personalTrendMap.get(key);
    const ownCardCents = Number(personalPoint?.own_card_cents ?? personalPoint?.total_cents ?? 0);
    const personalSpendCents = ownCardCents;
    const outsideExpenseCents = Number(point.expense_cents || 0);
    const totalOutflowCents = outsideExpenseCents + personalSpendCents;
    return {
      ...point,
      card_cents: ownCardCents,
      personal_spend_cents: personalSpendCents,
      total_outflow_cents: totalOutflowCents,
      net_cents: Number(point.income_cents || 0) - totalOutflowCents
    };
  });
  const analyticsCharts = {
    categories: personalCategories,
    categoryComparisons,
    monthlyTrend: personalMonthlyTrend,
    flowTrend,
    kpis: {
      totalSpentCents: personalTotalSpendCents,
      ownCardSpentCents: personalCardShareCents,
      totalPaidCardsCents: cardsPanel.reduce((sum, item) => sum + Number(item.paid_cents || 0), 0),
      totalRemainingCardsCents: cardsPanel.reduce((sum, item) => sum + Math.max(0, Number(item.total_cents || 0) - Number(item.paid_cents || 0)), 0),
      categorizedCents: personalCategorizedCents,
      uncategorizedCents: Math.max(0, personalTotalSpendCents - personalCategorizedCents),
      categoryCoveragePct: personalCoveragePct,
      deltaCents: personalDeltaCents,
      deltaPct: personalDeltaPct,
      topCategory: personalTopCategory ? {
        label: personalTopCategory.label,
        total_cents: personalTopCategory.total_cents,
        share_pct: personalTotalSpendCents > 0 ? Math.round((Number(personalTopCategory.total_cents || 0) / personalTotalSpendCents) * 100) : 0
      } : null
    },
    insights: {
      averageMonthlySpendCents: personalAverageMonthlySpendCents,
      averageSixMonthSpendCents: personalAverageSixMonthSpendCents,
      peakPoint: personalPeakPoint ? {
        month: personalPeakPoint.month,
        year: personalPeakPoint.year,
        label: personalPeakPoint.label,
        total_cents: personalPeakPoint.total_cents
      } : null,
      currentVsAveragePct: personalAverageMonthlySpendCents > 0
        ? Math.round(((Number(personalCurrentPoint?.total_cents || 0) - personalAverageMonthlySpendCents) / personalAverageMonthlySpendCents) * 100)
        : null,
      trackedCategories: personalCategories.length
    },
    cardTrendByCard: cardMonthlyTrend.cards
  };

  return {
    month,
    year,
    people,
    cards,
    rows,
    unassigned,
    cardsPanel,
    personPanel,
    peopleBreakdown,
    cardBreakdown,
    financeAnalytics,
    analyticsCharts,
    cardMonthlyTrend,
    selfPerson,
    isClosed,
    personalFinancialSnapshot,
    previousSummaryRef: shiftMonth(year, month, -1),
    nextSummaryRef: shiftMonth(year, month, 1)
  };
}

registerSummaryRoutes(app, {
  getCardsPage: userId => sharedCardVisualService.getCardsPage(userId),
  ensureAuthenticated,
  safeRenderView,
  formatBRLFromCents,
  parseMonthYear,
  buildMonthlyReviewViewModel,
  isAdminUser,
  setFlash,
  isMonthClosed,
  getMonthLockMessage,
  upsertCardStatementsForMonth,
  upsertPersonPaymentsForMonth,
  db,
  getCards,
  getPeopleAll,
  computeDueDate,
  nowIso
});

registerMonthlyEmailSummaryRoutes(app, {
  ensureAuthenticated,
  parseMonthYear,
  buildMonthlyReviewViewModel,
  buildMonthTransactionsCsvExport,
  getEmailRuntimeConfig,
  isEmailConfigured,
  normalizeEmail,
  buildAppUrl,
  createEmailDeliveryEvent,
  finalizeEmailDeliveryEvent,
  getNextEmailAttemptNo,
  sendEmail,
  logEmailFlowError,
  buildEmailTransportLogContext
});

function getPersonStatementExportData(userId, month, year, personId, itemOrder = "oldest") {
  const person = db.prepare("SELECT * FROM people WHERE id = ? AND user_id = ?").get(personId, userId);
  if (!person) return null;

  const chronologicalDirection = resolveChronologicalDirection(itemOrder, "oldest").toUpperCase();

  const items = db.prepare(`
    SELECT t.txn_date, t.description, t.card_id, c.name AS card_name, a.share_cents
    FROM allocations a
    JOIN transactions t ON t.id = a.transaction_id AND t.user_id = a.user_id
    JOIN cards c ON c.id = t.card_id AND c.user_id = t.user_id
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE a.user_id = ?
      AND a.person_id = ?
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
    ORDER BY t.txn_date IS NULL ASC, t.txn_date ${chronologicalDirection}, c.name ASC, t.id ${chronologicalDirection}
  `).all(userId, personId, month, year, month, year);

  const totalsByCard = db.prepare(`
    SELECT c.id AS card_id, c.name AS card_name, COALESCE(SUM(a.share_cents), 0) AS total_cents
    FROM allocations a
    JOIN transactions t ON t.id = a.transaction_id AND t.user_id = a.user_id
    JOIN cards c ON c.id = t.card_id AND c.user_id = t.user_id
    LEFT JOIN imports i ON i.id = t.import_id AND i.user_id = t.user_id
    WHERE a.user_id = ?
      AND a.person_id = ?
      AND (
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?) OR
        (${EFFECTIVE_DUE_MONTH_SQL} = ? AND ${EFFECTIVE_DUE_YEAR_SQL} = ?)
      )
    GROUP BY c.id
    ORDER BY c.name
  `).all(userId, personId, month, year, month, year);
  applyCardDisplayNames(userId, items);
  applyCardDisplayNames(userId, totalsByCard);

  const total = totalsByCard.reduce((acc, r) => acc + r.total_cents, 0);
  const manualPaid = getPersonPaymentBreakdownForMonth(userId, month, year, personId).manualCents;
  return {
    person,
    items,
    totalsByCard,
    total,
    paid_cents: manualPaid,
    manual_paid_cents: manualPaid,
    auto_paid_cents: 0,
    remaining_cents: Math.max(0, total - manualPaid)
  };
}

function resolveStatementShareState({ paidCents = 0, remainingCents = 0 } = {}) {
  const safePaid = Math.max(0, Number(paidCents || 0));
  const safeRemaining = Math.max(0, Number(remainingCents || 0));

  if (safeRemaining <= 0) return 'settled';
  if (safePaid > 0) return 'partial_due';
  return 'full_due';
}

function buildStatementSharePixTxid(userId, personId, month, year, remainingCents = 0) {
  const safeUserId = Math.max(0, Number(userId || 0)).toString(36).toUpperCase();
  const safePersonId = Math.max(0, Number(personId || 0)).toString(36).toUpperCase();
  const safeYear = Math.max(0, Number(year || 0)).toString(36).toUpperCase();
  const safeMonth = Math.max(0, Number(month || 0)).toString(36).toUpperCase();
  const safeAmount = Math.max(0, Math.round(Number(remainingCents || 0) / 100)).toString(36).toUpperCase();
  return sanitizeTxid(`OPSH${safeUserId}${safePersonId}${safeYear}${safeMonth}${safeAmount}`);
}

async function buildSharePixContext({ userId, month, year, person, totalCents, paidCents = 0, remainingCents = null } = {}) {
  const safeTotalCents = Math.max(0, Number(totalCents || 0));
  const amountCents = Math.max(0, remainingCents == null
    ? safeTotalCents - Math.max(0, Number(paidCents || 0))
    : Number(remainingCents || 0));
  const periodLabel = `${String(month).padStart(2, '0')}/${year}`;
  const profile = getUserPixProfile(userId);
  const pix = {
    available: false,
    qrSupported: !!QRCode,
    amountCents,
    payload: '',
    qrDataUrl: null,
    keyTypeLabel: profile?.pixKeyTypeLabel || null,
    maskedKey: profile?.pixMaskedKey || null,
    ownerName: profile?.ownerName || 'quem vai receber',
    city: profile?.pixCity || null,
    helperText: 'Escaneie o QR Code ou copie o código Pix enviado depois da imagem.',
    reason: null
  };
  if (amountCents > 0) {
    if (!profile?.pixEnabled) pix.reason = 'Cadastre sua chave Pix em Configurações para enviar o código junto do resumo.';
    else if (!profile.pixValid) pix.reason = profile.pixReason || 'Confira os dados da sua chave Pix.';
    else {
      try {
        const payload = buildPixPayload({
          keyType: profile.pixKeyType,
          keyValue: profile.pixKeyValue,
          merchantName: profile.pixMerchantName || profile.ownerName || 'ACERTTAPAY',
          merchantCity: profile.pixCity || PIX_DEFAULT_CITY,
          amountCents,
          txid: buildStatementSharePixTxid(userId, person?.id, month, year, amountCents),
          description: sanitizePixText(`RESUMO ${periodLabel} ${person?.name || ''}`, { max: 72 })
        });
        pix.payload = payload;
        pix.available = true;
        if (QRCode) {
          try {
            pix.qrDataUrl = await QRCode.toDataURL(payload, {
              errorCorrectionLevel: 'M', margin: 1, width: 220,
              color: { dark: '#0f172a', light: '#FFFFFF' }
            });
          } catch (_) { pix.qrDataUrl = null; }
        }
      } catch (error) { pix.reason = error?.message || 'Não consegui montar o Pix deste resumo.'; }
    }
  }
  const personName = String(person?.name || 'por aí').trim();
  const totalText = formatBRLFromCents(safeTotalCents);
  const remainderText = formatBRLFromCents(amountCents);
  const captionFallback = `Oi, ${personName}! Separei o resumo de ${periodLabel}. Total: ${totalText}. Falta: ${remainderText}. Os detalhes estão na imagem.`;
  const caption = resolveCatalogText('whatsapp.summary.open.caption', {
    pessoa: personName, periodo: periodLabel, valor_restante: remainderText
  }, { fallbackTitle: 'Resumo no WhatsApp', fallbackBody: captionFallback }).body || captionFallback;
  const nativeText = `Resumo ${periodLabel} - ${personName}\nTotal: ${totalText}\nFalta: ${remainderText}` +
    (pix.available ? `\n\nPix copia e cola:\n${pix.payload}` : '');
  return {
    state: resolveStatementShareState({ paidCents, remainingCents: amountCents }), periodLabel,
    shareTitle: `Resumo ${periodLabel} - ${personName}`,
    nativeShareText: nativeText,
    whatsappCaption: caption,
    whatsappFollowUpMessage: pix.available ? pix.payload : '',
    whatsappAutoSecondMessage: pix.available
      ? (resolveCatalogText('whatsapp.summary.auto.second.pix_only', { pix_payload: pix.payload },
          { fallbackTitle: 'Pix do resumo', fallbackBody: pix.payload }).body || pix.payload)
      : '',
    pix
  };
}

registerSocialShareRoutes(app, {
  ensureAuthenticated, safeRenderView, setFlash, formatBRLFromCents,
  isAdminUser, parseMonthYear, parseChronologicalOrder,
  getPersonStatementExportData, buildSharePixContext,
  decoratePersonPhoneForView, DEFAULT_PHONE_COUNTRY,
  normalizePhoneForWhatsapp, getSettingText
});

// --- ROTAS DO detalhamento ---

registerFinancesRoutes(app, {
  ensureAuthenticated,
  db,
  serializeFinanceForApi,
  isMonthClosed,
  normalizeFinanceType,
  normalizeFinanceAmountMode,
  sanitizeFinanceDescription,
  sanitizeVariableFinanceItems,
  normalizeFinanceDayOfMonth,
  normalizeFinanceScheduleKind,
  sumFinanceItemCents,
  createMonthlyFinanceCarryKey,
  getFriendlyErrorMessage,
  getFriendlyErrorDetails,
  getFinanceByIdForUser,
  getFinanceItemsByFinanceId,
  normalizePositiveInteger,
  normalizeFinancePaidFlag,
  buildExpensePaymentProgress,
  normalizeMonthlyFinanceCarryKey,
  syncFutureLegacyFixedFinanceScheduleFromRow,
  getMonthLockMessage,
  nowIso,
  purchaseSharingService
});

// ===== PÁGINA DE ADMIN (GERENCIAR USUÁRIOS) =====
registerAdminCoreRoutes(app, {
  ensureAuthenticated,
  backupRestoreUpload,
  renderAdmin,
  isAdminUser,
  getSettingSection,
  getSettingDefinitionsBySection,
  getSettingValue,
  sanitizeSettingValue,
  resolveConfiguredDirectory,
  DEFAULT_PRIMARY_BACKUP_DIR,
  DEFAULT_SECONDARY_BACKUP_DIR,
  updateAppSettings,
  isGoogleAuthConfigured,
  buildPushAdminState,
  getBackupRuntimeConfig,
  getEmailRuntimeConfig,
  isEmailConfigured,
  verifyEmailTransport,
  logEmailRuntimeIssue,
  logEmailFlowError,
  buildEmailTransportLogContext,
  getUserRecord,
  sendAdminTestEmail,
  getFriendlyErrorMessage,
  buildGoogleBackupAuthUrl,
  exchangeGoogleBackupCodeForTokens,
  getInternalSettingValue,
  fetchGoogleBackupProfile,
  ensureGoogleBackupFolder,
  setInternalSettings,
  currentConfigTimestamp,
  BACKUP_GOOGLE_REFRESH_TOKEN_KEY,
  BACKUP_GOOGLE_CONNECTED_EMAIL_KEY,
  BACKUP_GOOGLE_CONNECTED_AT_KEY,
  BACKUP_GOOGLE_SCOPE_KEY,
  BACKUP_GOOGLE_FOLDER_ID_KEY,
  BACKUP_GOOGLE_FOLDER_NAME_META_KEY,
  clearInternalSettings,
  createServerBackup,
  formatBytes,
  restoreServerBackupFromZip,
  backupRunsSelectById,
  fs,
  fsp,
  path,
  appRoot: __dirname,
  getDatabaseMaintenanceState: () => databaseMaintenanceService.getState(),
  runDatabaseMaintenance: (options = {}) => databaseMaintenanceService.run(options)
});






registerAdminMessagesRoutes(app, {
  ensureAuthenticated,
  upload,
  isAdminUser,
  renderAdminMessages,
  normalizeAdminMessageActionFilters,
  getAdminMessageImportPreview,
  buildMessageCsvExport,
  getFriendlyErrorMessage,
  clearAdminMessageImportPreview,
  buildImportPreviewFromBuffer,
  setAdminMessageImportPreview,
  applyImportPreview,
  setFlash,
  buildAdminMessagesPath,
  saveMessageTemplateCustomization,
  resetMessageTemplateCustomization,
  buildMessagePreview,
  buildPushTestPayload,
  isPushConfigured,
  webPush,
  ADMIN_MESSAGE_PUSH_TEST_RATE_LIMIT_MS,
  adminMessagePushTestRateLimit,
  upsertPushSubscription,
  removePushSubscriptionForUser
});

app.post("/admin/add-user", ensureAuthenticated, async (req, res) => {
  const userId = req.user.id;
  const safeEmail = normalizeEmail(req.body.email);
  const safeName = String(req.body.name || '').trim();
  const safeRole = String(req.body.role || 'user') === 'admin' ? 'admin' : 'user';
  const canImport = req.body.can_import ? 1 : 0;
  const wantsWelcomeEmail = !!req.body.send_welcome_email;
  const safeAdminMessage = sanitizeAdminEmailMessage(req.body.welcome_admin_message);

  if (!isAdminUser(userId)) {
    return res.status(403).send('Acesso negado.');
  }

  if (!safeEmail || !safeEmail.includes('@')) {
    return renderAdmin(res, { error: 'Esse e-mail não parece válido.', activeSection: 'access' });
  }

  const duplicatedUser = db.prepare('SELECT id FROM users WHERE email = ?').get(safeEmail);
  if (duplicatedUser) {
    return renderAdmin(res, { error: 'Esse e-mail já está autorizado por aqui. Dá uma conferida antes de convidar de novo.', activeSection: 'access' });
  }

  try {
    db.prepare("INSERT INTO users (email, name, role, can_import, created_at) VALUES (?, ?, ?, ?, ?)")
      .run(safeEmail, safeName || safeEmail.split('@')[0], safeRole, canImport, dayjs().toISOString());

    const newUser = db.prepare("SELECT id, email, name, role, can_import FROM users WHERE email = ?").get(safeEmail);
    const insertCat = db.prepare("INSERT OR IGNORE INTO finance_categories (user_id, name) VALUES (?, ?)");
    DEFAULT_FINANCE_CATEGORIES.forEach(cat => insertCat.run(newUser.id, cat));
    ensurePurchaseCategoriesForUser(newUser.id);

    let success = `Acesso para ${safeEmail} criado com sucesso!`;
    const emailConfig = getEmailRuntimeConfig();
    if (wantsWelcomeEmail) {
      if (!emailConfig.enabled) {
        success += ' O acesso foi criado, mas o envio automático de boas-vindas está pausado nas configurações.';
      } else {
        try {
          const currentAdmin = getUserRecord(userId, { includeDeleted: false }) || req.user;
          await sendWelcomeEmailToUser({
            targetUser: newUser,
            createdByUser: currentAdmin,
            customMessage: safeAdminMessage,
            req
          });
          success += ' O e-mail de boas-vindas foi enviado.';
        } catch (emailError) {
          if (emailError?.code === 'EMAIL_RUNTIME_MISSING') {
            logEmailRuntimeIssue('admin-create-user-welcome');
          }
          logEmailFlowError('admin-create-user-welcome', emailError, {
            adminUserId: userId,
            targetUserId: newUser?.id || null,
            recipientEmail: newUser?.email || null
          });
          success += ` O acesso foi criado, mas o e-mail não pôde ser enviado: ${getFriendlyErrorMessage(emailError, { defaultMessage: 'falha no envio' })}`;
        }
      }
    }

    return renderAdmin(res, { success, activeSection: 'access' });
  } catch (err) {
    return renderAdmin(res, { error: getFriendlyErrorMessage(err, { defaultMessage: 'Não consegui adicionar esse usuário agora.' }), activeSection: 'access' });
  }
});

app.post('/admin/users/:id/resend-welcome', ensureAuthenticated, async (req, res) => {
  const userId = req.user.id;
  const targetUserId = Number(req.params.id);
  if (!isAdminUser(userId)) {
    return res.status(403).send('Acesso negado.');
  }

  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    return renderAdmin(res, { error: 'Não encontrei esse usuário por aqui.', activeSection: 'access' });
  }

  const targetUser = getUserRecord(targetUserId, { includeDeleted: false });
  if (!targetUser) {
    return renderAdmin(res, { error: 'Não achei esse usuário por aqui.', activeSection: 'access' });
  }

  try {
    const currentAdmin = getUserRecord(userId, { includeDeleted: false }) || req.user;
    await sendWelcomeEmailToUser({
      targetUser,
      createdByUser: currentAdmin,
      customMessage: '',
      req
    });
    return renderAdmin(res, {
      success: `E-mail de boas-vindas reenviado para ${targetUser.email}. Agora o convite foi de novo para o correio.`,
      activeSection: 'access'
    });
  } catch (error) {
    if (error?.code === 'EMAIL_RUNTIME_MISSING') {
      logEmailRuntimeIssue('admin-resend-welcome');
    }
    logEmailFlowError('admin-resend-welcome', error, {
      adminUserId: userId,
      targetUserId,
      recipientEmail: targetUser?.email || null,
      ...buildEmailTransportLogContext(getEmailRuntimeConfig())
    });
    return renderAdmin(res, {
      error: getFriendlyErrorMessage(error, { defaultMessage: 'Não consegui reenviar o e-mail de boas-vindas agora.' }),
      activeSection: 'access'
    });
  }
});

app.post("/admin/update-user/:id", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const targetUserId = Number(req.params.id);
  const safeEmail = normalizeEmail(req.body.email);
  const safeName = String(req.body.name || '').trim();
  const safeRole = String(req.body.role || 'user') === 'admin' ? 'admin' : 'user';
  const canImport = req.body.can_import ? 1 : 0;

  if (!isAdminUser(userId)) {
    return res.status(403).send('Acesso negado.');
  }

  if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
    return renderAdmin(res, { error: 'Não encontrei esse usuário por aqui.', activeSection: 'access' });
  }

  if (!safeEmail || !safeEmail.includes('@')) {
    return renderAdmin(res, { error: 'Esse e-mail não parece válido.', activeSection: 'access' });
  }

  const targetUser = getUserRecord(targetUserId);
  if (!targetUser) {
    return renderAdmin(res, { error: 'Não achei esse usuário por aqui.', activeSection: 'access' });
  }

  const duplicatedEmail = db.prepare('SELECT id FROM users WHERE email = ? AND id <> ?').get(safeEmail, targetUserId);
  if (duplicatedEmail) {
    return renderAdmin(res, { error: 'Já existe outro usuário autorizado com esse email.', activeSection: 'access' });
  }

  try {
    db.prepare(`
      UPDATE users
         SET email = ?,
             name = ?,
             role = ?,
             can_import = ?
       WHERE id = ?
    `).run(
      safeEmail,
      safeName || safeEmail.split('@')[0],
      safeRole,
      canImport,
      targetUserId
    );

    if (String(req.user.id) === String(targetUserId)) {
      req.user.email = safeEmail;
      req.user.name = safeName || safeEmail.split('@')[0];
      req.user.role = safeRole;
      req.user.can_import = canImport;
    }

    return renderAdmin(res, { success: 'Acesso atualizado com sucesso!', activeSection: 'access' });
  } catch (err) {
    return renderAdmin(res, { error: getFriendlyErrorMessage(err, { defaultMessage: 'Não consegui atualizar esse usuário agora.' }), activeSection: 'access' });
  }
});

app.post("/admin/remove-user/:id", ensureAuthenticated, (req, res) => {
  const userId = req.user.id;
  const targetUserId = Number(req.params.id);

  if (!isAdminUser(userId)) {
    return res.status(403).send('Acesso negado.');
  }

  if (String(userId) === String(targetUserId)) {
    return renderAdmin(res, { error: 'Você não pode remover sua própria conta.', activeSection: 'access' });
  }

  const targetUser = getUserRecord(targetUserId, { includeDeleted: true });
  if (!targetUser) {
    return renderAdmin(res, { error: 'Não achei esse usuário por aqui.', activeSection: 'access' });
  }

  if (isDeletedUserRow(targetUser)) {
    return renderAdmin(res, { success: 'Esse acesso já tinha sido removido antes.', activeSection: 'access' });
  }


  try {
    offboardUserAccess(userId, targetUserId);
    return renderAdmin(res, { success: 'Acesso removido da área ativa com histórico preservado. Mais tarde, o mesmo e-mail pode ser autorizado de novo como um novo acesso.', activeSection: 'access' });
  } catch (err) {
    return renderAdmin(res, { error: getFriendlyErrorMessage(err, { defaultMessage: 'Não consegui remover esse acesso agora.' }), activeSection: 'access' });
  }
});

app.use((req, res, next) => {
  if (res.headersSent) return next();
  res.status(404);
  return safeRenderView(res, 'error', {
    title: 'AcerttaPay | Opa',
    errorTitle: 'Deu uma tropeçadinha no caminho',
    errorMessage: 'Essa página não apareceu por aqui. Bora voltar para um cantinho conhecido do app?',
    actionHref: req?.isAuthenticated?.() ? (res.locals.dashboardHref || '/') : '/login',
    actionLabel: req?.isAuthenticated?.() ? 'Voltar para o app' : 'Ir para o login'
  });
});

app.use((err, req, res, next) => {
  if (res.headersSent) {
    return next(err);
  }

  return handleFriendlyErrorResponse(req, res, err, {
    defaultMessage: 'Algo tropeçou por aqui. Tenta de novo que eu seguro as pontas deste lado.',
    fallbackRedirect: req?.isAuthenticated?.() ? (res.locals.dashboardHref || '/') : '/login'
  });
});

const DEFAULT_PORT = BOOTSTRAP_PORT || 3001;

function createApp() {
  return app;
}

function startSchedulers() {
  startCardDueTodayPushScheduler();
  restartFinanceDateAlertScheduler();
  restartPurchaseAttentionScheduler();
  restartRecurringScheduler();
  restartDatabaseMaintenanceScheduler();
  restartBackupScheduler();
  pluggyL5Scheduler.start();
  pluggyWebhookService.startProcessor();
}

function stopSchedulers() {
  clearCardDueTodayPushScheduler();
  clearFinanceDateAlertScheduler();
  clearRecurringScheduler();
  clearDatabaseMaintenanceScheduler();
  clearBackupScheduler();
  pluggyL5Scheduler.stop();
  pluggyWebhookService.stopProcessor();
}

function resolveListeningPort(server, fallbackPort) {
  if (server && typeof server.address === 'function') {
    const address = server.address();
    if (address && typeof address === 'object' && address.port) {
      return address.port;
    }
  }
  return fallbackPort;
}

function startServer(options = {}) {
  const hasCustomPort = Object.prototype.hasOwnProperty.call(options, 'port');
  const port = hasCustomPort ? options.port : DEFAULT_PORT;
  const host = typeof options.host === 'string' && options.host.trim() ? options.host.trim() : null;

  let server = null;
  const handleListen = () => {
    const activePort = resolveListeningPort(server, port);
    console.log(`✅ Rodando em http://localhost:${activePort}`);

    if (options.startSchedulers !== false) {
      startSchedulers();
    }

    if (typeof options.onListen === 'function') {
      options.onListen(server);
    }
  };

  if (host) {
    server = app.listen(port, host, handleListen);
  } else {
    server = app.listen(port, handleListen);
  }

  return server;
}

module.exports = {
  app,
  createApp,
  startServer,
  startSchedulers,
  stopSchedulers
};

