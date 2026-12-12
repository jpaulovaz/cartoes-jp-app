'use strict';

const LOWERCASE_PT = new Set(['de','da','do','das','dos','e']);

function compactSpaces(value) {
  return String(value ?? '').trim().replace(/\s+/g, ' ');
}

function isAllUpperOrLower(value) {
  const letters = [...value].filter(ch => ch.toLocaleLowerCase('pt-BR') !== ch.toLocaleUpperCase('pt-BR'));
  if (!letters.length) return false;
  const text = letters.join('');
  return text === text.toLocaleUpperCase('pt-BR') || text === text.toLocaleLowerCase('pt-BR');
}

function normalizePluggyDisplayText(value) {
  const clean = compactSpaces(value);
  if (!clean) return '';
  if (!isAllUpperOrLower(clean)) return clean;

  return clean
    .toLocaleLowerCase('pt-BR')
    .split(' ')
    .map((word, index) => {
      if (!word) return word;
      if (index > 0 && LOWERCASE_PT.has(word)) return word;
      const [first, ...rest] = [...word];
      return first.toLocaleUpperCase('pt-BR') + rest.join('');
    })
    .join(' ');
}

function distinctNormalized(values) {
  const out = [];
  const seen = new Set();
  for (const value of values) {
    const clean = compactSpaces(value);
    if (!clean) continue;
    const key = clean.toLocaleLowerCase('pt-BR');
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
  }
  return out;
}

function connectionMetadata(accounts = []) {
  const rows = Array.isArray(accounts) ? accounts : [];
  const bankNames = distinctNormalized(rows.filter(a => a?.type === 'BANK').map(a => a?.name));
  const owners = distinctNormalized(rows.map(a => a?.owner));
  return {
    institutionName: bankNames.length === 1 ? bankNames[0] : '',
    ownerName: owners.length === 1 ? owners[0] : '',
    institutionAmbiguous: bankNames.length > 1,
    ownerAmbiguous: owners.length > 1
  };
}

module.exports = { compactSpaces, normalizePluggyDisplayText, connectionMetadata };
