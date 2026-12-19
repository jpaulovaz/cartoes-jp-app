'use strict';

// Small arithmetic evaluator for the existing Brazilian currency/formula field.
// Only numbers, parentheses and + - * / are accepted. No dynamic code execution.
function expressionToCents(input) {
  const raw = String(input ?? '').replace(/R\$/gi, '').trim();
  if (!raw || raw.length > 240 || /[^\d\s.,+\-*/()]/.test(raw)) {
    throw new Error('Informe um valor ou uma fórmula numérica válida.');
  }
  const tokens = raw.match(/\d[\d.,]*|[()+\-*/]/g) || [];
  const compact = raw.replace(/\s+/g, '');
  if (tokens.join('') !== compact) throw new Error('Fórmula inválida.');
  let pos = 0;
  function numberFromToken(value) {
    let normalized = value;
    if (normalized.includes(',')) normalized = normalized.replace(/\./g, '').replace(',', '.');
    else if ((normalized.match(/\./g) || []).length > 1 || /^\d{1,3}\.\d{3}$/.test(normalized)) {
      normalized = normalized.replace(/\./g, '');
    }
    const number = Number(normalized);
    if (!Number.isFinite(number)) throw new Error('Valor inválido.');
    return number;
  }
  function primary() {
    const token = tokens[pos++];
    if (token === '+') return primary();
    if (token === '-') return -primary();
    if (token === '(') {
      const v = sum();
      if (tokens[pos++] !== ')') throw new Error('Parênteses incompletos.');
      return v;
    }
    if (!token || !/^\d/.test(token)) throw new Error('Fórmula incompleta.');
    return numberFromToken(token);
  }
  function product() {
    let value = primary();
    while (tokens[pos] === '*' || tokens[pos] === '/') {
      const op = tokens[pos++];
      const next = primary();
      if (op === '/' && next === 0) throw new Error('Divisão por zero.');
      value = op === '*' ? value * next : value / next;
    }
    return value;
  }
  function sum() {
    let value = product();
    while (tokens[pos] === '+' || tokens[pos] === '-') {
      const op = tokens[pos++];
      const next = product();
      value = op === '+' ? value + next : value - next;
    }
    return value;
  }
  const result = sum();
  if (pos !== tokens.length || !Number.isFinite(result) || result < 0 || result * 100 > Number.MAX_SAFE_INTEGER) {
    throw new Error('O resultado precisa ser um valor válido, não negativo.');
  }
  return Math.round((result + Number.EPSILON) * 100);
}

module.exports = { expressionToCents };
