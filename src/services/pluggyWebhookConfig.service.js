'use strict';

const { createPluggyWebhookConfigRepository } = require('../repositories/pluggyWebhookConfig.repository');

const SIGNING_SECRET_RE = /^whsec_[a-f0-9]{64}$/i;

function clean(value, max = 1200) {
  return String(value == null ? '' : value).trim().slice(0, max);
}

function validateHeaderSecret(value, label) {
  if (value && value.length < 32) throw new Error(`${label} precisa ter pelo menos 32 caracteres.`);
}

function validateSigningSecret(value, label) {
  if (value && !SIGNING_SECRET_RE.test(value)) throw new Error(`${label} precisa usar o formato whsec_ seguido de 64 caracteres hexadecimais.`);
}

function createPluggyWebhookConfigService(deps = {}) {
  const repository = deps.repository || createPluggyWebhookConfigRepository(deps);

  function getViewModel(userId) {
    return {
      ...repository.status(userId),
      credentials: repository.credentialsStatus(userId),
      endpointPath: '/webhooks/pluggy'
    };
  }

  function save({ userId, body = {} } = {}) {
    const previous = repository.privateConfig(userId) || {
      enabled: false,
      headerSecret: '',
      headerSecretPrevious: '',
      signingSecret: '',
      signingSecretPrevious: '',
      autoSync: true,
      notifyOwner: true
    };

    const replaceOrPreserve = (field, clearField) => {
      if (String(body[clearField] || '') === '1') return '';
      const entered = clean(body[field]);
      return entered || previous[field] || '';
    };

    const next = {
      enabled: String(body.enabled || '') === '1',
      headerSecret: replaceOrPreserve('headerSecret', 'clearHeaderSecret'),
      headerSecretPrevious: replaceOrPreserve('headerSecretPrevious', 'clearHeaderSecretPrevious'),
      signingSecret: replaceOrPreserve('signingSecret', 'clearSigningSecret'),
      signingSecretPrevious: replaceOrPreserve('signingSecretPrevious', 'clearSigningSecretPrevious'),
      autoSync: String(body.autoSync || '') === '1',
      notifyOwner: String(body.notifyOwner || '') === '1'
    };

    validateHeaderSecret(next.headerSecret, 'O secret do header');
    validateHeaderSecret(next.headerSecretPrevious, 'O secret anterior do header');
    validateSigningSecret(next.signingSecret, 'O signing secret da Pluggy');
    validateSigningSecret(next.signingSecretPrevious, 'O signing secret anterior da Pluggy');

    const credentials = repository.credentialsStatus(userId);
    if (next.enabled && !credentials.configured) {
      throw new Error('Cadastre primeiro o Client ID e o Client Secret da sua aplicação Pluggy.');
    }
    if (next.enabled && !next.headerSecret) throw new Error('Cadastre o secret do header antes de ativar o webhook.');
    if (next.enabled && !next.signingSecret) throw new Error('Cadastre o signing secret whsec_ da Pluggy antes de ativar o webhook.');

    repository.saveConfig(userId, next);
    return {
      flash: { type: 'success', message: next.enabled ? 'Webhook Pluggy salvo e ativo para a sua conta.' : 'Configuração do webhook Pluggy salva para a sua conta.' },
      redirectTo: '/settings#pluggy'
    };
  }

  return { getViewModel, save };
}

module.exports = { SIGNING_SECRET_RE, createPluggyWebhookConfigService };
