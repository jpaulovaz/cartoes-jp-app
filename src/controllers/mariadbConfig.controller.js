'use strict';
const crypto = require('node:crypto');

const LIMIT_WINDOW = 10 * 60 * 1000;
const LIMIT_COUNT = 5;

function isMariaDbInstallationAdmin(userId, isAdminUser, env = process.env) {
  const raw = String(env.ACERTTAPAY_MARIADB_ADMIN_USER_ID || '').trim();
  if (!/^[1-9]\d{0,14}$/.test(raw)) return false;
  return Number(userId) === Number(raw) && !!isAdminUser(Number(userId));
}

function createMariaDbConfigController({ service, isAdminUser, env = process.env, now = () => Date.now() } = {}) {
  if (!service || typeof service.save !== 'function' || typeof service.test !== 'function') {
    throw new TypeError('E06_SERVICE_REQUIRED');
  }
  const attempts = new Map();
  function notice(req, type, message) {
    if (req.session) req.session.mariaDbNotice = { type, message };
  }
  function admin(req, res) {
    res.set('Cache-Control', 'no-store, private');
    if (!req.user || !isMariaDbInstallationAdmin(req.user.id, isAdminUser, env)) {
      res.status(403).send('Operação reservada ao administrador da instalação.');
      return false;
    }
    return true;
  }
  function verifyOperatorCode(req) {
    const expected = String(env.ACERTTAPAY_MARIADB_SETUP_CODE || '');
    const submitted = String(req.body?.setupCode || '');
    if (expected.length < 20 || expected.length > 128 || submitted.length > 128) return false;
    const a = crypto.createHash('sha256').update(expected).digest();
    const b = crypto.createHash('sha256').update(submitted).digest();
    return crypto.timingSafeEqual(a, b);
  }
  function limit(userId) {
    const key = String(userId);
    const cutoff = now() - LIMIT_WINDOW;
    const prior = (attempts.get(key) || []).filter(t => t > cutoff);
    if (prior.length >= LIMIT_COUNT) return false;
    prior.push(now());
    attempts.set(key, prior);
    return true;
  }
  function redirect(req, res, type, message) {
    notice(req, type, message);
    return res.redirect(303, '/admin?section=database#apMariaDbConfig');
  }
  return {
    save(req, res) {
      if (!admin(req, res)) return;
      if (!limit(req.user.id)) return res.status(429).send('Limite de tentativas atingido. Aguarde antes de tentar novamente.');
      if (!verifyOperatorCode(req)) return res.status(403).send('Confirmação administrativa inválida. Nenhuma alteração realizada.');
      try {
        service.save(req.body, req.user.id);
        console.info('[mariadb-settings] configuration saved', { actor: Number(req.user.id) });
        return redirect(req, res, 'success', 'Configuração protegida e salva. O aplicativo continua utilizando SQLite.');
      } catch {
        return redirect(req, res, 'error', 'Não foi possível salvar. Revise os campos e a proteção local das credenciais.');
      }
    },
    async test(req, res) {
      if (!admin(req, res)) return;
      if (!limit(req.user.id)) return res.status(429).send('Limite de tentativas atingido. Aguarde antes de tentar novamente.');
      if (!verifyOperatorCode(req)) return res.status(403).send('Confirmação administrativa inválida. Nenhuma alteração realizada.');
      try {
        const result = await service.test(req.body);
        console.info('[mariadb-settings] TLS test complete', { actor: Number(req.user.id), success: true });
        if (res.headersSent || res.writableEnded) return;
        return redirect(req, res, 'success', `Conexão MariaDB validada com TLS (${result.mariaDbVersion}). Nenhuma alteração de banco foi realizada.`);
      } catch {
        console.warn('[mariadb-settings] TLS test complete', { actor: Number(req.user.id), success: false });
        if (res.headersSent || res.writableEnded) return;
        return redirect(req, res, 'error', 'Conexão não validada. Confira credenciais, permissões, certificado e identidade TLS do servidor.');
      }
    }
  };
}

module.exports = { createMariaDbConfigController, isMariaDbInstallationAdmin };
