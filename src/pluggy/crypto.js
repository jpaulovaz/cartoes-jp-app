'use strict';
const crypto = require('crypto');

function masterKey(env = process.env) {
  const raw = String(env.PLUGGY_ENCRYPTION_KEY || '').trim();
  if (!raw) throw new Error('PLUGGY_ENCRYPTION_KEY ausente no ambiente.');
  const decoded = Buffer.from(raw, 'base64');
  if (decoded.length !== 32 || decoded.toString('base64') !== raw) {
    throw new Error('PLUGGY_ENCRYPTION_KEY deve conter 32 bytes codificados em Base64.');
  }
  return decoded;
}
function encryptWithAad(secret, aad, env) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', masterKey(env), iv);
  cipher.setAAD(Buffer.from(String(aad), 'utf8'));
  const value = Buffer.concat([cipher.update(String(secret), 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), value.toString('base64')].join(':');
}
function decryptWithAad(stored, aad, env) {
  const fields = String(stored || '').split(':');
  if (fields.length !== 4 || fields[0] !== 'v1') throw new Error('Formato de segredo criptografado invalido.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', masterKey(env), Buffer.from(fields[1], 'base64'));
  decipher.setAAD(Buffer.from(String(aad), 'utf8'));
  decipher.setAuthTag(Buffer.from(fields[2], 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(fields[3], 'base64')), decipher.final()]).toString('utf8');
}
function encryptSecret(secret, userId, env) {
  return encryptWithAad(secret, `acerttapay-pluggy-v1:user:${userId}`, env);
}
function decryptSecret(stored, userId, env) {
  return decryptWithAad(stored, `acerttapay-pluggy-v1:user:${userId}`, env);
}
function encryptWebhookSecret(secret, userId, env) {
  return encryptWithAad(secret, `acerttapay-pluggy-webhook-v1:user:${userId}`, env);
}
function decryptWebhookSecret(stored, userId, env) {
  return decryptWithAad(stored, `acerttapay-pluggy-webhook-v1:user:${userId}`, env);
}
module.exports = { masterKey, encryptSecret, decryptSecret, encryptWebhookSecret, decryptWebhookSecret };
