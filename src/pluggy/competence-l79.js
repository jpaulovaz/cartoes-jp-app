'use strict';

const { formatBankDate } = require('./dates-l4a');
const { normalizeDescription, strongFamilyKey } = require('./installments-v61');

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const DAY = /^\d{4}-(0[1-9]|1[0-2])-([0-2]\d|3[01])$/;
const MAX_CYCLE_GAP_DAYS = 45;

function monthFromDate(value) {
  const text = String(value || '').slice(0, 7);
  return MONTH.test(text) ? text : null;
}

function dayFromCalendarValue(value) {
  const text = String(value || '').slice(0, 10);
  return DAY.test(text) ? text : null;
}

function monthIndex(value) {
  if (!MONTH.test(String(value || ''))) return null;
  const [year, month] = String(value).split('-').map(Number);
  return year * 12 + (month - 1);
}

function monthFromIndex(index) {
  if (!Number.isInteger(index)) return null;
  const year = Math.floor(index / 12);
  const month = (index % 12) + 1;
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`;
}

function plusMonths(value, delta) {
  const index = monthIndex(value);
  return index === null ? null : monthFromIndex(index + Number(delta || 0));
}

function monthDiff(fromMonth, toMonth) {
  const from = monthIndex(fromMonth), to = monthIndex(toMonth);
  return from === null || to === null ? null : to - from;
}

function daysBetween(fromDay, toDay) {
  if (!DAY.test(String(fromDay || '')) || !DAY.test(String(toDay || ''))) return null;
  const a = Date.parse(`${fromDay}T12:00:00Z`), b = Date.parse(`${toDay}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.round((b - a) / 86400000);
}

function daysInMonth(year, month) {
  return new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate();
}

function projectedClosingDay(referenceDay, closeDay, offsetMonths = 1) {
  const source = dayFromCalendarValue(referenceDay);
  const close = Number(closeDay || 0);
  if (!source || close < 1 || close > 31) return null;
  const [year, month] = source.slice(0, 7).split('-').map(Number);
  const shifted = plusMonths(`${year}-${String(month).padStart(2, '0')}`, offsetMonths);
  if (!shifted) return null;
  const [nextYear, nextMonth] = shifted.split('-').map(Number);
  const effective = Math.min(close, daysInMonth(nextYear, nextMonth));
  return `${shifted}-${String(effective).padStart(2, '0')}`;
}

// Bank bill dates are authoritative for imported transactions. A historical
// bank cycle can be projected only when two consecutive bank statements show a
// stable close (including last-day-of-month) and plausible due dates. The
// manually entered local closing day must never override conflicting bank data.
function recentBankClosingDay(bills) {
  if (bills.length < 2) return null;
  const prev = bills[bills.length - 2], last = bills[bills.length - 1];
  if (monthDiff(prev.closingDay.slice(0, 7), last.closingDay.slice(0, 7)) !== 1 ||
      monthDiff(prev.dueMonth, last.dueMonth) !== 1) return null;
  const previousDay = Number(prev.closingDay.slice(8, 10));
  const lastDay = Number(last.closingDay.slice(8, 10));
  const firstDue = dayFromCalendarValue(prev.due_date);
  const secondDue = dayFromCalendarValue(last.due_date);
  const firstGap = daysBetween(prev.closingDay, firstDue);
  const secondGap = daysBetween(last.closingDay, secondDue);
  if (firstGap === null || secondGap === null || firstGap <= 0 || secondGap <= 0 ||
      firstGap > 45 || secondGap > 45) return null;
  if (previousDay === lastDay) return lastDay;
  const isLastDayOfMonth = date => {
    const [year, month, day] = date.split('-').map(Number);
    return day === daysInMonth(year, month);
  };
  if (isLastDayOfMonth(prev.closingDay) && isLastDayOfMonth(last.closingDay)) return 31;
  return null;
}

// A single bank statement may be corroborated by an identical *local* close
// setting. The local setting is never used to invent a different bank close.
// Contradictory bank statements require another statement, regardless of the
// local setting, because the institution may have changed its billing cycle.
function corroboratedSingleBankClosingDay(bills, localCloseDay) {
  if (bills.length !== 1) return null;
  const latest = bills[0];
  const local = Number(localCloseDay || 0);
  if (!Number.isInteger(local) || local < 1 || local > 31) return null;
  const [year, month, bankDay] = latest.closingDay.split('-').map(Number);
  if (Math.min(local, daysInMonth(year, month)) !== bankDay) return null;
  return local;
}

function forecastInfo(row, resolvedMonth) {
  const forecast = MONTH.test(String(row?.forecast_month || '')) ? String(row.forecast_month) : null;
  return {
    forecastMonth: forecast,
    forecastMismatch: !!(forecast && resolvedMonth && forecast !== resolvedMonth)
  };
}

function result(row, month, source, extra = {}) {
  const ambiguous = extra.ambiguous !== undefined ? !!extra.ambiguous : !month;
  return {
    ...extra,
    month: month || null,
    source,
    confidence: extra.confidence || (month ? 'high' : 'ambiguous'),
    ambiguous,
    conflict: ambiguous,
    reason: extra.reason || null,
    ...forecastInfo(row, month)
  };
}

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

function normalizeTimestamp(value) {
  const raw = String(value || '').trim();
  if (!raw || !/[T\s]\d{2}:\d{2}/.test(raw)) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}
function normalizeLast4(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits ? digits.slice(-4).padStart(4, '0') : '';
}
function strongKeyFromRow(row) {
  return strongFamilyKey({
    accountId:String(row?.account_id||''),
    cardLast4:normalizeLast4(row?.card_last4),
    total:Number(row?.total_installments||0)||null,
    purchaseDateTime:normalizeTimestamp(row?.purchase_date)||normalizeTimestamp(row?.transaction_datetime),
    descriptionNorm:normalizeDescription(row?.description),
    merchantCnpj:'',merchantName:''
  });
}

function createCompetenceResolver(db) {
  const hasGroups = tableExists(db, 'pluggy_installment_members') && tableExists(db, 'pluggy_installment_groups');
  const billsForAccount = db.prepare(`SELECT bill_id,due_date,closing_date,total_cents
    FROM pluggy_bills
    WHERE user_id=? AND item_id=? AND account_id=? AND closing_date IS NOT NULL AND due_date IS NOT NULL
    ORDER BY closing_date ASC, due_date ASC, bill_id ASC`);
  const memberForRemote = hasGroups ? db.prepare(`SELECT m.group_id,m.installment_number,m.total_installments,g.confidence AS group_confidence,g.match_source AS group_match_source
    FROM pluggy_installment_members m
    JOIN pluggy_installment_groups g ON g.id=m.group_id
    WHERE m.user_id=? AND m.item_id=? AND m.account_id=? AND m.transaction_id=?`) : null;
  const familyMembers = hasGroups ? db.prepare(`SELECT m.group_id,m.installment_number,m.total_installments,m.transaction_id,
      t.status,t.bill_id,t.forecast_month,t.transaction_date,t.purchase_date,t.transaction_datetime,t.card_last4,
      b.due_date AS bill_due_date,b.closing_date AS bill_closing_date
    FROM pluggy_installment_members m
    JOIN pluggy_transactions t ON t.user_id=m.user_id AND t.item_id=m.item_id AND t.account_id=m.account_id AND t.transaction_id=m.transaction_id
    LEFT JOIN pluggy_bills b ON b.user_id=t.user_id AND b.item_id=t.item_id AND b.account_id=t.account_id AND b.bill_id=t.bill_id
    WHERE m.group_id=? AND m.user_id=?
    ORDER BY COALESCE(m.installment_number,9999),m.transaction_id`) : null;
  const installmentPeers = db.prepare(`SELECT transaction_id,account_id,card_last4,total_installments,installment_number,
      purchase_date,transaction_datetime,description
    FROM pluggy_transactions
    WHERE user_id=? AND item_id=? AND account_id=? AND total_installments=?`);

  function accountBills(row) {
    return billsForAccount.all(row.user_id, row.item_id, row.account_id)
      .map(bill => ({
        ...bill,
        closingDay: dayFromCalendarValue(bill.closing_date),
        dueMonth: monthFromDate(bill.due_date)
      }))
      .filter(bill => bill.closingDay && bill.dueMonth);
  }

  function resolvePendingByDate(row) {
    const bankDay = formatBankDate(row.transaction_date);
    if (!bankDay) return result(row, null, 'pending_date_missing', { reason: 'transaction_date_missing' });
    const bills = accountBills(row);
    if (!bills.length) return result(row, null, 'pending_without_bill_cycle', { reason: 'no_bill_cycle' });

    // A PENDING transaction on the exact closing date did not make that closed
    // bill. Therefore use the first *later* closing date, not >=.
    const nextKnownIndex = bills.findIndex(bill => bill.closingDay > bankDay);
    if (nextKnownIndex >= 0) {
      const nextKnown = bills[nextKnownIndex];
      const gap = daysBetween(bankDay, nextKnown.closingDay);
      // Only the latest known bill can represent the currently open cycle.
      // Older PENDING rows are deliberately not back-projected through gaps in
      // the bill history; those stale records stay review-only.
      if (nextKnownIndex === bills.length - 1 && gap !== null && gap >= 0 && gap <= MAX_CYCLE_GAP_DAYS) {
        return result(row, nextKnown.dueMonth, 'pending_known_bill_cycle', {
          billClosingDate: nextKnown.closingDay,
          billDueMonth: nextKnown.dueMonth
        });
      }
      return result(row, null, 'historical_pending_before_known_cycle', {
        reason: nextKnownIndex === bills.length - 1 ? 'known_cycle_too_far' : 'historical_pending_has_newer_bills',
        billClosingDate: nextKnown.closingDay,
        billDueMonth: nextKnown.dueMonth
      });
    }

    const latest = bills[bills.length - 1];
    if (bankDay < latest.closingDay) {
      return result(row, null, 'historical_pending_before_latest_close', {
        reason: 'pending_before_latest_close',
        billClosingDate: latest.closingDay,
        billDueMonth: latest.dueMonth
      });
    }

    const gap = daysBetween(latest.closingDay, bankDay);
    if (gap === null || gap > MAX_CYCLE_GAP_DAYS) {
      return result(row, null, 'pending_beyond_known_cycle', {
        reason: 'pending_too_far_after_latest_close',
        billClosingDate: latest.closingDay,
        billDueMonth: latest.dueMonth
      });
    }

    // The bank may have recently moved its closing date; the local card's
    // close_day can be stale. Never let it override bank evidence. If the
    // bank's next close cannot be projected safely, require another bill.
    const closeDay = recentBankClosingDay(bills) || corroboratedSingleBankClosingDay(bills, row.close_day);
    if (!closeDay) return result(row, null, 'pending_bank_cycle_unconfirmed', {
      reason: 'bank_closing_pattern_unconfirmed',
      billClosingDate: latest.closingDay,
      billDueMonth: latest.dueMonth
    });
    const nextClosing = projectedClosingDay(latest.closingDay, closeDay, 1);
    if (nextClosing && bankDay >= nextClosing) {
      // If the bank has not supplied the next bill yet and the transaction is
      // already beyond its projected close, the snapshot is stale/ambiguous.
      return result(row, null, 'pending_beyond_known_cycle', {
        reason: 'next_cycle_close_already_reached',
        billClosingDate: latest.closingDay,
        projectedNextClosingDate: nextClosing,
        billDueMonth: latest.dueMonth
      });
    }

    return result(row, plusMonths(latest.dueMonth, 1), 'pending_after_latest_close', {
      billClosingDate: latest.closingDay,
      projectedNextClosingDate: nextClosing,
      billDueMonth: latest.dueMonth
    });
  }

  function resolveInstallment(row) {
    const targetNumber = Number(row.installment_number || 0);
    const total = Number(row.total_installments || 0);
    if (!(targetNumber > 0 && total > 1)) return null;

    // Guard against two distinct bank projections sharing the same strong
    // family identity and installment number. Such families were one of the
    // ambiguous classes found in the multi-bank simulation and must never be
    // auto-propagated merely because one subgroup looks internally coherent.
    const targetStrongKey = strongKeyFromRow(row);
    if (targetStrongKey) {
      const peers = installmentPeers.all(row.user_id,row.item_id,row.account_id,total)
        .filter(peer => strongKeyFromRow(peer) === targetStrongKey);
      const numbers = new Map();
      for (const peer of peers) {
        const n=Number(peer.installment_number||0);if(!n)continue;
        numbers.set(n,(numbers.get(n)||0)+1);
      }
      const duplicate=[...numbers.entries()].find(([,count])=>count>1);
      if(duplicate)return result(row,null,'duplicate_installment_numbers',{reason:`duplicate_installment_${duplicate[0]}`});
    }

    const ownDate = resolvePendingByDate(row);
    if (!hasGroups) return ownDate.month
      ? result(row, ownDate.month, 'pending_installment_date', ownDate)
      : result(row, null, 'installment_without_reliable_anchor', { reason: ownDate.reason || 'grouping_unavailable' });

    const member = memberForRemote.get(row.user_id, row.item_id, row.account_id, row.transaction_id);
    if (!member) return ownDate.month
      ? result(row, ownDate.month, 'pending_installment_date', ownDate)
      : result(row, null, 'installment_without_reliable_anchor', { reason: ownDate.reason || 'group_member_missing' });

    const members = familyMembers.all(Number(member.group_id), row.user_id);
    const seen = new Set();
    for (const item of members) {
      const n = Number(item.installment_number || 0);
      if (!n) continue;
      if (seen.has(n)) return result(row, null, 'duplicate_installment_numbers', { reason: `duplicate_installment_${n}` });
      seen.add(n);
    }

    const anchors = [];
    for (const item of members) {
      const number = Number(item.installment_number || 0);
      if (!number) continue;
      if (item.status === 'POSTED' && item.bill_id && monthFromDate(item.bill_due_date)) {
        anchors.push({ number, month: monthFromDate(item.bill_due_date), source: 'posted_bill_due_date' });
        continue;
      }
      if (item.status === 'PENDING') {
        const resolved = resolvePendingByDate({ ...row, ...item });
        if (resolved.month && !resolved.ambiguous) anchors.push({ number, month: resolved.month, source: resolved.source });
      }
    }

    // The current row may be absent from members in a partially reconciled
    // snapshot; its date-cycle result is still a legitimate anchor.
    if (ownDate.month && !anchors.some(a => a.number === targetNumber)) {
      anchors.push({ number: targetNumber, month: ownDate.month, source: ownDate.source });
    }
    if (!anchors.length) return result(row, null, 'installment_without_reliable_anchor', { reason: 'no_reliable_family_anchor' });

    const proposals = new Set();
    for (const anchor of anchors) {
      const month = plusMonths(anchor.month, targetNumber - anchor.number);
      if (month) proposals.add(month);
    }
    if (proposals.size !== 1) {
      return result(row, null, 'installment_anchor_conflict', {
        reason: 'installment_family_month_conflict',
        anchorMonths: [...proposals]
      });
    }
    const month = [...proposals][0];

    // Validate the observed sequence: every resolved anchor must progress one
    // competence per installment. Contradictions are left for human review.
    for (let i = 0; i < anchors.length; i += 1) {
      for (let j = i + 1; j < anchors.length; j += 1) {
        const monthDelta = monthDiff(anchors[i].month, anchors[j].month);
        const installmentDelta = anchors[j].number - anchors[i].number;
        if (monthDelta !== installmentDelta) {
          return result(row, null, 'installment_anchor_conflict', {
            reason: 'installment_sequence_conflict'
          });
        }
      }
    }

    return result(row, month, members.length > 1 ? 'pending_installment_family' : 'pending_installment_date', {
      groupId: Number(member.group_id),
      familySize: members.length,
      anchorCount: anchors.length
    });
  }

  function resolve(row) {
    const status = String(row?.status || '').toUpperCase();
    const billMonth = monthFromDate(row?.bill_due_date);
    if (status === 'POSTED') {
      if (row?.bill_id && billMonth) return result(row, billMonth, 'posted_bill_due_date', { billDueMonth: billMonth });
      return result(row, null, 'posted_without_resolved_bill', { reason: row?.bill_id ? 'bill_due_date_missing' : 'bill_id_missing' });
    }
    if (status !== 'PENDING') return result(row, null, 'unsupported_status', { reason: 'status_not_pending_or_posted' });

    if (row?.bill_id && billMonth) return result(row, billMonth, 'pending_bill_due_date', { billDueMonth: billMonth });
    const installment = resolveInstallment(row);
    if (installment) return installment;
    return resolvePendingByDate(row);
  }

  return { resolve, resolvePendingByDate };
}

module.exports = {
  createCompetenceResolver,
  monthFromDate,
  plusMonths,
  monthDiff,
  projectedClosingDay,
  MAX_CYCLE_GAP_DAYS
};
