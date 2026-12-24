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
    return res.redirect(303, '/admin?section=database&mariaDbStep=2#apMariaDbWizard');
  }
  function migrationForm(req, res) {
    if (String(req.body?.wizardFlow || '') !== 'sqlite-to-mariadb') {
      res.status(403).send('Configure o banco pelo assistente de migração.');
      return false;
    }
    return true;
  }
  return {
    save(req, res) {
      if (!admin(req, res) || !migrationForm(req, res)) return;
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
    async compatibility(req, res) {
      if (!admin(req, res) || !migrationForm(req, res)) return;
      if (!limit(req.user.id)) return res.status(429).send('Limite de tentativas atingido. Aguarde antes de tentar novamente.');
      if (!verifyOperatorCode(req)) return res.status(403).send('Confirmação administrativa inválida. Nenhuma alteração realizada.');
      try {
        const result = await service.inspectCompatibility();
        console.info('[mariadb-settings] readonly structure inspection', {
          actor: Number(req.user.id), status: result.status
        });
        if (res.headersSent || res.writableEnded) return;
        if (result.status === 'empty') {
          return redirect(req, res, 'success',
            'Conexão TLS confirmada. O banco MariaDB está vazio (0/93 tabelas); o esquema ainda não foi instalado. Nenhuma alteração foi realizada.');
        }
        const c = result.counts;
        const summary = `${c.tables}/93 tabelas, ${c.columns}/1018 colunas, ${c.foreignKeys}/85 chaves estrangeiras, ${c.checks}/38 restrições e ${c.triggers}/3 triggers.`;
        if (result.status === 'candidate') {
          return redirect(req, res, 'success',
            `Estrutura candidata identificada: ${summary} Esta verificação não autoriza migração ou ativação do MariaDB.`);
        }
        return redirect(req, res, 'error',
          `Estrutura incompleta ou divergente: ${summary} Não execute migração antes da revisão técnica.`);
      } catch {
        console.warn('[mariadb-settings] readonly structure inspection', {
          actor: Number(req.user.id), status: 'failed'
        });
        if (res.headersSent || res.writableEnded) return;
        return redirect(req, res, 'error',
          'Não foi possível verificar a estrutura. Confira o acesso ao catálogo do MariaDB, o TLS e as permissões; nenhuma alteração foi realizada.');
      }
    },
    async test(req, res) {
      if (!admin(req, res) || !migrationForm(req, res)) return;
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
