const { createAuthRepository } = require('../repositories/auth.repository');

function createAuthService(deps = {}) {
  const {
    isInitialSetupRequired,
    normalizeEmail,
    GOOGLE_SETUP_KEYS,
    getSettingDefinition,
    getSettingValue,
    sanitizeSettingValue,
    buildSeedValue,
    currentConfigTimestamp,
    refreshRuntimeSettings,
    getFriendlyErrorMessage,
    isGoogleAuthConfigured,
    clearPinReauthSession,
    sanitizeInternalRedirectTarget,
    grantPinReauthSession
  } = deps;

  const repository = deps.repository || createAuthRepository(deps);

  function buildSetupForm(body = {}) {
    return {
      installation_mode: String(body.installation_mode || 'sqlite').trim(),
      admin_name: String(body.admin_name || '').trim(),
      admin_email: String(body.admin_email || '').trim(),
      GOOGLE_CLIENT_ID: body.GOOGLE_CLIENT_ID,
      GOOGLE_CLIENT_SECRET: body.GOOGLE_CLIENT_SECRET,
      GOOGLE_CALLBACK_URL: body.GOOGLE_CALLBACK_URL
    };
  }

  function ensureInitialSetupState() {
    return !!isInitialSetupRequired();
  }

  function completeInitialSetupFromBody(body = {}) {
    const rawForm = buildSetupForm(body);
    // Initial installation is not the migration wizard. Until a complete
    // MariaDB runtime and multi-instance pairing are homologated, never
    // silently bootstrap SQLite after a different choice.
    if (!['sqlite', 'mariadb', 'existing'].includes(rawForm.installation_mode)) {
      const error = new Error('Selecione um tipo válido de instalação inicial.');
      error.status = 422;
      error.exposeToUser = true;
      error.form = rawForm;
      throw error;
    }
    if (rawForm.installation_mode !== 'sqlite') {
      const error = new Error('Este modo requer a conclusão do runtime MariaDB e do pareamento entre instâncias. Nenhuma configuração foi gravada.');
      error.status = 422;
      error.exposeToUser = true;
      error.form = rawForm;
      throw error;
    }
    const safeAdminEmail = normalizeEmail(rawForm.admin_email);
    const safeAdminName = String(rawForm.admin_name || '').trim();

    if (!safeAdminEmail || !safeAdminEmail.includes('@')) {
      const error = new Error('Me passa um e-mail válido para o admin inaugural. É ele que vai ganhar a chave mestra do app.');
      error.status = 422;
      error.exposeToUser = true;
      error.form = rawForm;
      throw error;
    }

    const nextSettings = {};
    GOOGLE_SETUP_KEYS.forEach((key) => {
      const definition = getSettingDefinition(key);
      const candidate = key === 'GOOGLE_CLIENT_SECRET' && !String(rawForm[key] || '').trim()
        ? (typeof getSettingValue === 'function' ? getSettingValue(key) : '')
        : rawForm[key];
      const sanitized = sanitizeSettingValue(definition, candidate);
      nextSettings[key] = key === 'GOOGLE_CALLBACK_URL' && !String(sanitized || '').trim()
        ? buildSeedValue(definition)
        : sanitized;
    });

    if (!String(nextSettings.GOOGLE_CLIENT_ID || '').trim() || !String(nextSettings.GOOGLE_CLIENT_SECRET || '').trim()) {
      const error = new Error('Para o Google acordar bonito, preciso de Client ID e Client secret completos.');
      error.status = 422;
      error.exposeToUser = true;
      error.form = rawForm;
      throw error;
    }

    const now = currentConfigTimestamp();
    repository.completeInitialSetup({
      safeAdminEmail,
      safeAdminName,
      nextSettings,
      now
    });

    refreshRuntimeSettings();
    return { rawForm };
  }

  function buildLoginViewState(query = {}) {
    let error = null;
    let notice = null;
    const reason = String(query.reason || '').trim().toLowerCase();
    const errorKey = String(query.error || '').trim().toLowerCase();
    const setupKey = String(query.setup || '').trim().toLowerCase();

    if (reason === 'idle') {
      error = 'Sua sessão expirou por inatividade. Entre novamente.';
    } else if (errorKey === 'auth_failed') {
      error = 'Não consegui te trazer com o Google agora. Tenta mais uma vez que eu ajeito daqui.';
    } else if (errorKey === 'google_not_configured') {
      error = 'O login com Google não está configurado. Verifique as configurações em Administração.';
    }

    if (setupKey === 'done') {
      notice = 'Configuração concluída. Entre com sua conta Google principal.';
    }

    return { error, notice };
  }

  function ensureGoogleAuthConfiguredOrThrow() {
    if (!isGoogleAuthConfigured()) {
      const error = new Error('google_not_configured');
      error.code = 'google_not_configured';
      throw error;
    }
  }

  function resolveGoogleLoginRedirect() {
    if (ensureInitialSetupState()) {
      return '/setup';
    }

    if (!isGoogleAuthConfigured()) {
      return '/login?error=google_not_configured';
    }

    return null;
  }

  function handleGoogleLoginSuccess(req, user) {
    const reauthFlow = req.session?.appPinReauthFlow || null;
    if (reauthFlow && Number(reauthFlow.userId || 0) > 0 && Number(user.id || 0) !== Number(reauthFlow.userId || 0)) {
      clearPinReauthSession(req);
      return {
        redirectTo: '/lock?reason=reauth-mismatch',
        flash: {
          type: 'error',
          message: 'Confirme com a mesma conta Google vinculada ao aplicativo para redefinir o PIN.'
        }
      };
    }

    if (reauthFlow && Number(reauthFlow.userId || 0) > 0) {
      const returnTo = sanitizeInternalRedirectTarget(reauthFlow.returnTo, '/lock?mode=recover');
      grantPinReauthSession(req, user.id, { returnTo });
      return {
        redirectTo: returnTo || '/lock?mode=recover',
        flash: {
          type: 'success',
          message: 'Conta Google confirmada. A redefinição ou desativação do PIN está autorizada temporariamente.'
        }
      };
    }

    return {
      redirectTo: '/'
    };
  }

  function getSetupErrorMessage(error) {
    if (error?.exposeToUser) {
      return error.message;
    }

    return getFriendlyErrorMessage(error, {
      defaultMessage: 'Não foi possível concluir a configuração inicial. Tente novamente.'
    });
  }

  return {
    ensureInitialSetupState,
    buildSetupForm,
    completeInitialSetupFromBody,
    buildLoginViewState,
    resolveGoogleLoginRedirect,
    handleGoogleLoginSuccess,
    getSetupErrorMessage
  };
}

module.exports = {
  createAuthService
};
