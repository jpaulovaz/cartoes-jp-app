'use strict';

const { createFinanceControlService } = require('./financeControl.service');
const { createFinanceDueAlertRepository } = require('../repositories/financeDueAlert.repository');

function shiftDateKey(dateKey, days) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(dateKey || ''))) throw new Error('FINANCE_ALERT_DATE_REQUIRED');
  const dt = new Date(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(dt.getTime()) || dt.toISOString().slice(0, 10) !== dateKey) throw new Error('FINANCE_ALERT_DATE_INVALID');
  dt.setUTCDate(dt.getUTCDate() + days);
  return dt.toISOString().slice(0, 10);
}

function createFinanceDueAlertService({ db, financeService, repository, createNotification, isUserNotificationGroupEnabled, formatMoney } = {}) {
  if (!db || typeof createNotification !== 'function' || typeof isUserNotificationGroupEnabled !== 'function') {
    throw new Error('FINANCE_DUE_ALERT_DEPENDENCIES_REQUIRED');
  }
  const finance = financeService || createFinanceControlService({ db });
  const repo = repository || createFinanceDueAlertRepository(db);
  const brl = formatMoney || (cents => new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(cents) / 100));
  const dateLabel = key => `${key.slice(8,10)}/${key.slice(5,7)}/${key.slice(0,4)}`;

  function run({ todayKey } = {}) {
    const dateKey = shiftDateKey(String(todayKey || ''), 0);
    const dueDates = [{ stage:'early', key:shiftDateKey(dateKey, 3) }, { stage:'today', key:dateKey }];
    const result = { users:0, candidates:0, created:0, skipped:0 };
    for (const userId of repo.activeUsers()) {
      if (!isUserNotificationGroupEnabled(userId, 'finance_due_reminders')) continue;
      result.users += 1;
      // Future receipts are counted immediately in their month's normal totals.
      // This flag controls only the day-of notification, never the money.
      for (const receipt of repo.receiptReminders(userId, dateKey)) {
        const id=Number(receipt.id);
        if (!Number.isSafeInteger(id) || id <= 0 || Number(receipt.amount_cents) <= 0) continue;
        result.candidates += 1;
        const [year, month] = dateKey.slice(0,7).split('-').map(Number);
        const created=repo.claimReceiptAndNotify({
          userId, receiptId:id, dueDate:dateKey,
          createNotification: () => createNotification({
            userId, type:'finance_receipt_reminder', groupKey:'finance_due_reminders',
            messageKey:'notification.finance.receipt.today',
            messageVariables:{
              descricao:String(receipt.description || 'Recebimento').trim(),
              valor:brl(receipt.amount_cents), data:dateLabel(dateKey)
            },
            href:`/detalhamento/${year}/${month}?finance_kind=receipt&finance_id=${id}`,
            relatedType:'finance_receipt', relatedId:id
          })
        });
        if (created) result.created += 1;
        else result.skipped += 1;
      }
      for (const { stage, key } of dueDates) {
        const [year, month] = key.slice(0,7).split('-').map(Number);
        const view = finance.monthView(userId, year, month);
        if (view.isClosed) continue;
        for (const [kind, rows] of [['fixed',view.fixed],['variable',view.variables]]) {
          for (const expense of rows) {
            if (String(expense.event_date) !== key || expense.paused || expense.paid_at || Number(expense.amount_cents) <= 0) continue;
            const id = Number(expense.id);
            if (!Number.isSafeInteger(id) || id <= 0) continue;
            result.candidates += 1;
            const title = stage === 'early' ? 'Despesa vence em 3 dias' : 'Despesa vence hoje';
            const description = String(expense.description || 'Despesa').trim();
            const href = `/detalhamento/${year}/${month}?finance_kind=${kind}&finance_id=${id}`;
            const created = repo.claimAndNotify({
              userId, kind, expenseId:id, dueDate:key, stage,
              createNotification: () => createNotification({
                userId, type:'finance_due_reminder', groupKey:'finance_due_reminders',
                title, body:`${description} · ${brl(expense.amount_cents)} · ${dateLabel(key)}`,
                href, relatedType:`finance_${kind}`, relatedId:id
              })
            });
            if (created) result.created += 1;
            else result.skipped += 1;
          }
        }
      }
    }
    return result;
  }

  return { run };
}

module.exports = { createFinanceDueAlertService, shiftDateKey };
