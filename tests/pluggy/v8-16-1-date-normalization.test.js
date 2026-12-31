'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const {chooseOriginalDate,isUtcMidnight,formatBankDate,originalDate}=require('../../src/pluggy/dates-l4a');

test('UTC midnight exactly is a calendar day, without banking institution exceptions',()=>{
  for(const value of [
    '2026-12-29T00:00:00.000Z',
    '2026-12-29T00:00:00Z',
    '2026-12-29T00:00:00.000+00:00',
    '2026-12-29T00:00:00.000000Z'
  ]){
    assert.equal(isUtcMidnight(value),true);
    assert.equal(formatBankDate(value),'2026-12-29');
  }
  assert.equal(formatBankDate('2027-01-01T00:00:00.000Z'),'2027-01-01');
  assert.equal(formatBankDate('2026-01-01T00:00:00.000Z'),'2026-01-01');
});

test('real times, including just after UTC midnight, keep Sao Paulo conversion',()=>{
  assert.equal(isUtcMidnight('2026-11-25T00:06:00.000Z'),false);
  assert.equal(formatBankDate('2026-11-25T00:06:00.000Z'),'2026-11-24');
  assert.equal(formatBankDate('2026-12-29T00:00:00.001Z'),'2026-12-28');
  assert.equal(formatBankDate('2026-12-29T02:59:59.999Z'),'2026-12-28');
  assert.equal(formatBankDate('2026-12-29T03:00:00.000Z'),'2026-12-29');
  assert.equal(formatBankDate('2026-12-29T00:00:00.000-03:00'),'2026-12-29');
});

test('calendar-only and invalid dates are handled without guessing',()=>{
  assert.equal(formatBankDate('2026-12-29'),'2026-12-29');
  assert.equal(formatBankDate('2026-02-30'),null);
  assert.equal(formatBankDate('2026-02-30T00:00:00.000Z'),null);
  assert.equal(formatBankDate('not-a-date'),null);
  assert.equal(formatBankDate(null),null);
});

test('non-installment CSF style midnight uses bank calendar day',()=>{
  const row={transaction_date:'2026-12-29T03:00:00.000Z',transaction_datetime:'2026-12-29T00:00:00.000Z'};
  assert.equal(chooseOriginalDate(row),row.transaction_datetime);
  assert.equal(originalDate(row),'2026-12-29');
});

test('actual timestamp near midnight remains prior Sao Paulo day even if bank date differs',()=>{
  const row={transaction_date:'2026-11-25T00:06:00.000Z',transaction_datetime:'2026-11-25T00:06:00.000Z'};
  assert.equal(originalDate(row),'2026-11-24');
});

test('future installment bank date must not override its original purchase date or bank competence',()=>{
  const row={transaction_date:'2027-06-05T03:00:00.000Z',
    purchase_date:'2026-08-21T15:11:44.000Z',transaction_datetime:'2026-08-21T15:11:44.000Z',
    installment_number:10,total_installments:10};
  assert.equal(chooseOriginalDate(row),row.purchase_date);
  assert.equal(originalDate(row),'2026-08-21');
  const artificial={...row,purchase_date:'2026-12-29T00:00:00.000Z'};
  assert.equal(originalDate(artificial),'2026-12-29');
  assert.equal(formatBankDate(artificial.transaction_date),'2027-06-05');
});
