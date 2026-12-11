'use strict';

// v5.0.0: converte o controle social em contatos e divisao local de compras.
// Executa depois das migracoes normais; idempotente, sem alterar faturas nem rateios.
const REMOVED_TABLES = Object.freeze([
  'shared_debt_payment_allocations',
  'shared_debt_send_queue_items',
  'shared_debt_archives',
  'shared_debt_events',
  'shared_debt_payment_intents',
  'shared_debt_send_queues',
  'shared_debt_monthly_settlements',
  'shared_debt_requests',
  'shared_debt_batches',
  'private_debt_reminders',
  'manual_debt_due_alert_logs',
  'person_payments'
]);
const REMOVED_PERSON_COLS = Object.freeze([]);
const REMOVED_PREF_COLS = Object.freeze([
  'shared_debt_new', 'shared_debt_updates', 'shared_debt_payments', 'monthly_pix_updates'
]);

function migrateV5RemoveSharing(db) {
  const tableExists = (name) => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").get(name);
  const columnExists = (table, col) => tableExists(table) && db.pragma(`table_info(${table})`).some((row) => row.name === col);
  const foreignKeysWereEnabled = db.pragma('foreign_keys', { simple: true }) === 1;

  if (foreignKeysWereEnabled) db.pragma('foreign_keys = OFF');
  try {
    db.transaction(() => {
      if (tableExists('notifications')) {
        db.exec(`DELETE FROM notifications
          WHERE type LIKE 'shared_debt%' OR type LIKE 'private_debt%'
             OR type LIKE 'monthly_pix%'
             OR related_type LIKE 'shared_debt%'
             OR related_type LIKE 'private_debt%'
             OR href LIKE '/shared-debts%'
             OR href LIKE '/acertos%';`);
      }
      if (tableExists('app_settings')) {
        db.exec(`DELETE FROM app_settings WHERE key IN (
          'ENABLE_SHARED_PURCHASE_PROJECTIONS',
          'FRIENDSHIP_GATE_SHARED_DEBT_ENABLED',
          'PRIVATE_DEBT_REMINDER_DUE_ALERTS_ENABLED',
          'MANUAL_DEBT_DUE_ALERTS_ENABLED',
          'DATE_DRIVEN_ALERTS_ENABLED'
        ) OR key LIKE 'SHARED_DEBT_%' OR key LIKE 'PRIVATE_DEBT_%'
          OR key LIKE 'MONTHLY_PIX_%';`);
      }
      if (tableExists('automation_user_preferences')) {
        db.exec("DELETE FROM automation_user_preferences WHERE workflow_key='4.1' OR workflow_key LIKE '%ACERTOS%' OR workflow_key LIKE '%SHARED_DEBT%';");
      }
      if (tableExists('automation_workflow_registry')) {
        db.exec("DELETE FROM automation_workflow_registry WHERE workflow_key='4.1' OR workflow_key LIKE '%ACERTOS%' OR workflow_key LIKE '%SHARED_DEBT%';");
      }
      if (tableExists('automation_conversation_states')) {
        db.exec(`DELETE FROM automation_conversation_states
          WHERE state LIKE '%shared_debt%' OR state LIKE '%private_debt%'
             OR state LIKE '%acertos%';`);
      }
      if (tableExists('message_templates')) {
        db.exec(`DELETE FROM message_templates
          WHERE lower(message_key) LIKE '%shared_debt%'
             OR lower(message_key) LIKE '%private_debt%'
             OR lower(message_key) LIKE '%pix_intent%'
             OR lower(message_key) LIKE '%debt_due%'
             OR lower(message_key) LIKE 'pix.%'
             OR lower(message_key) LIKE '%monthly_pix%';`);
      }
      if (tableExists('message_template_history')) {
        db.exec(`DELETE FROM message_template_history
          WHERE lower(message_key) LIKE '%shared_debt%'
             OR lower(message_key) LIKE '%private_debt%'
             OR lower(message_key) LIKE '%pix_intent%'
             OR lower(message_key) LIKE '%debt_due%'
             OR lower(message_key) LIKE 'pix.%'
             OR lower(message_key) LIKE '%monthly_pix%';`);
      }
      REMOVED_TABLES.forEach((name) => {
        if (tableExists(name)) db.exec(`DROP TABLE "${name}";`);
      });
      REMOVED_PERSON_COLS.forEach((col) => {
        if (columnExists('people', col)) db.exec(`ALTER TABLE people DROP COLUMN "${col}";`);
      });
      REMOVED_PREF_COLS.forEach((col) => {
        if (columnExists('user_notification_preferences', col)) db.exec(`ALTER TABLE user_notification_preferences DROP COLUMN "${col}";`);
      });
      const violations = db.pragma('foreign_key_check');
      if (violations.length) throw new Error(`Migração 5.0.0: ${violations.length} vínculos inválidos no banco. Operação revertida.`);
    })();
  } finally {
    if (foreignKeysWereEnabled) db.pragma('foreign_keys = ON');
  }
}

module.exports = migrateV5RemoveSharing;
module.exports.REMOVED_TABLES = REMOVED_TABLES;
