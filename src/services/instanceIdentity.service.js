'use strict';

// Presentation-only node identifier. Never expose environment variables,
// machine identifiers, interfaces or the FQDN unless explicitly configured.
// A stable local alias can be set with ACERTTAPAY_INSTANCE_LABEL.
const os = require('node:os');

const VALID = /^[A-Za-z0-9][A-Za-z0-9._-]{0,39}$/;
function parseLabel(raw) {
  if (typeof raw !== 'string') return null;
  const value = raw.trim();
  return VALID.test(value) && !value.includes('..') ? value : null;
}
function resolveInstanceLabel({ configured = process.env.ACERTTAPAY_INSTANCE_LABEL,
  hostname = os.hostname } = {}) {
  const preferred = parseLabel(configured);
  if (preferred) return preferred;
  // Hostname may include a FQDN. Use only its first label in the UI.
  const raw = typeof hostname === 'function' ? hostname() : hostname;
  const short = String(raw || '').split('.')[0];
  return parseLabel(short) || 'instancia';
}
module.exports = { resolveInstanceLabel, parseLabel };
