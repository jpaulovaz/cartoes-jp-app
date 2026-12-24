'use strict';

// View-only metadata; financial calculations stay in domain services.
const BRANDS = Object.freeze([
  ['visa','Visa'], ['mastercard','Mastercard'], ['elo','Elo'],
  ['amex','American Express'], ['hipercard','Hipercard'], ['diners','Diners Club'],
  ['discover','Discover'], ['aura','Aura']
].map(([value,label]) => Object.freeze({value,label,asset:`/card-brands/${value}.svg`})));
const BRAND_ALIASES = new Map([['master card','mastercard'],['master','mastercard'],
  ['american express','amex'],['americanexpress','amex'],['diners club','diners']]);
function normalizeBrand(value) {
  const key = String(value || '').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .replace(/[_-]+/g,' ').replace(/\s+/g,' ').trim().toLowerCase();
  const mapped = BRAND_ALIASES.get(key) || key;
  return BRANDS.some(b => b.value === mapped) ? mapped : '';
}
function brandMeta(value) { return BRANDS.find(b => b.value === normalizeBrand(value)) || null; }
function normalizeDay(value) {
  if (value == null || String(value).trim() === '') return null;
  if (!/^(?:[1-9]|[12][0-9]|3[01])$/.test(String(value).trim())) return null;
  return Number(value);
}
function money(cents) {
  if (!/^-?\d+$/.test(String(cents ?? ''))) return '—';
  const n = BigInt(String(cents)), abs = n < 0n ? -n : n;
  return `${n < 0n ? '-' : ''}R$ ${new Intl.NumberFormat('pt-BR').format(abs / 100n)},${String(abs % 100n).padStart(2,'0')}`;
}
function monthKey(value) {
  const text = String(value || '');
  if (!/^(?:20|21)\d{2}-(?:0[1-9]|1[0-2])$/.test(text)) throw new Error('MARIADB_OPERATIONAL_MONTH_INVALID');
  return text;
}
function currentMonth() {
  const f = new Intl.DateTimeFormat('en-CA', {timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit'});
  const parts = f.formatToParts(new Date());
  return monthKey(`${parts.find(p=>p.type==='year').value}-${parts.find(p=>p.type==='month').value}`);
}
module.exports = {BRANDS,normalizeBrand,brandMeta,normalizeDay,money,monthKey,currentMonth};
