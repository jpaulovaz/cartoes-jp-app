const { createPeopleService } = require('../services/people.service');

function createPeopleController(deps = {}) {
  const service = deps.service || createPeopleService(deps);
  const { safeRenderView, setFlash, profilePhotoUpload } = deps;

  function applyFlash(req, flash) {
    if (flash) setFlash(req, flash.type, flash.message);
  }

  function redirectWithResult(req, res, result, fallback = '/people') {
    applyFlash(req, result.flash);
    return res.redirect(result.redirectTo || fallback);
  }

  function respondToPhotoUpload(req, res, result, fallback) {
    const isAsync = String(req.get?.('x-acerttapay-async') || '') === '1';
    if (!isAsync) return redirectWithResult(req, res, result, fallback);
    const ok = result?.flash?.type !== 'error';
    if (ok) applyFlash(req, result.flash);
    return res.status(ok ? 200 : 422).json({
      ok,
      redirectTo: result?.redirectTo || fallback,
      message: result?.flash?.message || (ok ? 'Foto salva.' : 'Não consegui salvar a foto.'),
      ...(ok && Object.prototype.hasOwnProperty.call(result || {}, 'photoUrl') ? { photoUrl: result.photoUrl, personId: result.personId } : {})
    });
  }

  function logPhotoUpload(req, error, scope) {
    const bytes = Number(req.file?.size || 0);
    const mimetype = String(req.file?.mimetype || '');
    if (error) {
      console.warn(`[profile-photo] ${scope} falhou`, { userId: Number(req.user?.id || 0), bytes, mimetype, error: error.message });
    } else if (req.file) {
      console.info(`[profile-photo] ${scope} recebido`, { userId: Number(req.user?.id || 0), bytes, mimetype });
    }
  }

  return {
    uploadProfilePhoto(req, res) {
      profilePhotoUpload.single('profile_photo')(req, res, async (error) => {
        logPhotoUpload(req, error, 'perfil');
        const result = await service.uploadProfilePhoto({
          userId: req.user.id,
          req,
          file: req.file,
          error,
          currentUser: req.user
        });
        return respondToPhotoUpload(req, res, result, '/settings#profile-photo');
      });
    },

    uploadPersonPhoto(req, res) {
      profilePhotoUpload.single('profile_photo')(req, res, async (error) => {
        logPhotoUpload(req, error, 'contato');
        const result = await service.uploadPersonPhoto({
          userId: req.user.id,
          personId: Number(req.params.id),
          file: req.file,
          error
        });
        return respondToPhotoUpload(req, res, result, '/people#network-list');
      });
    },

    async removePersonPhoto(req, res) {
      const result = await service.removePersonPhoto({ userId: req.user.id, personId: Number(req.params.id) });
      return respondToPhotoUpload(req, res, result, '/people#network-list');
    },

    async useDefaultProfilePhoto(req, res) {
      const result = await service.useDefaultProfilePhoto({
        userId: req.user.id,
        req,
        currentUser: req.user
      });
      return redirectWithResult(req, res, result, '/settings#profile-photo');
    },

    async removeProfilePhoto(req, res) {
      const result = await service.removeProfilePhoto({
        userId: req.user.id,
        req,
        currentUser: req.user
      });
      return redirectWithResult(req, res, result, '/settings#profile-photo');
    },

    renderPeoplePage(req, res) {
      return safeRenderView(res, 'people', {
        ...service.getPeoplePageViewModel(req),
        title: 'Minha Rede'
      });
    },

    renderSettingsPage(req, res) {
      return safeRenderView(res, 'settings', {
        ...service.getPeoplePageViewModel(req),
        title: 'AcerttaPay | Configurações'
      });
    },

    saveNotificationPreferences(req, res) {
      const result = service.saveNotificationPreferences({ userId: req.user.id, body: req.body, req });
      return redirectWithResult(req, res, result, '/settings#alerts');
    },

    savePerson(req, res) {
      const result = service.savePerson({ userId: req.user.id, body: req.body, req, currentUser: req.user });
      const isInlineSignature = String(req.get?.('x-acerttapay-async') || '') === '1'
        && String(req.body?.profile_section || '') === 'signature';
      if (isInlineSignature) {
        const ok = result?.flash?.type !== 'error' && Object.prototype.hasOwnProperty.call(result || {}, 'signatureText');
        return res.status(ok ? 200 : 422).json({
          ok,
          ...(ok ? { signatureText: result.signatureText } : {}),
          message: ok ? 'Recado salvo.' : (result?.flash?.message || 'Não foi possível salvar o recado.')
        });
      }
      const isInlineIdentity = String(req.get?.('x-acerttapay-async') || '') === '1'
        && String(req.body?.profile_section || '') === 'identity';
      if (isInlineIdentity) {
        const ok = result?.flash?.type !== 'error' && !!result?.identity;
        return res.status(ok ? 200 : 422).json({
          ok,
          ...(ok ? { identity: result.identity } : {}),
          message: result?.flash?.message || 'Não foi possível salvar seu perfil.'
        });
      }
      return redirectWithResult(req, res, result);
    },

    savePixProfile(req, res) {
      const result = service.savePixProfile({ userId: req.user.id, body: req.body });
      return redirectWithResult(req, res, result, '/settings#pix');
    },

    sendFriendRequest(req, res) {
      const result = service.sendFriendRequest({ userId: req.user.id, personId: Number(req.params.id) });
      return redirectWithResult(req, res, result);
    },

    cancelFriendRequest(req, res) {
      const result = service.cancelFriendRequest({ userId: req.user.id, requestId: Number(req.params.id) });
      return redirectWithResult(req, res, result);
    },

    respondFriendRequest(req, res) {
      const result = service.respondFriendRequest({
        userId: req.user.id,
        requestId: Number(req.params.id),
        action: String(req.body.action || '').trim().toLowerCase()
      });
      return redirectWithResult(req, res, result);
    },

    unfriend(req, res) {
      const result = service.unfriend({ userId: req.user.id, personId: Number(req.params.id) });
      return redirectWithResult(req, res, result);
    },

    togglePerson(req, res) {
      const result = service.togglePerson({ userId: req.user.id, personId: Number(req.params.id) });
      return redirectWithResult(req, res, result);
    },

    deletePerson(req, res) {
      const result = service.deletePerson({ userId: req.user.id, personId: Number(req.params.id) });
      return redirectWithResult(req, res, result);
    },

    setOwner(req, res) {
      const result = service.setOwner();
      return redirectWithResult(req, res, result);
    }
  };
}

module.exports = {
  createPeopleController
};
