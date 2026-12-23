const { createPeopleRepository } = require('../repositories/people.repository');
const { buildPhoneFieldState } = require('../phone');

function createPeopleService(deps = {}) {
  const repository = deps.repository || createPeopleRepository(deps);

  // E03-B: leitura por Promise, sem mudar as gravacoes legadas sincrona.
  // Injeções antigas continuam validas sem a nova camada.
  function findEditablePerson(userId, personId) {
    return typeof repository.getEditablePersonAsync === 'function'
      ? repository.getEditablePersonAsync(userId, personId)
      : repository.getEditablePerson(userId, personId);
  }

  function findPhotoSource(userId) {
    return typeof repository.getProfilePhotoSourceAsync === 'function'
      ? repository.getProfilePhotoSourceAsync(userId)
      : deps.getUserRecord(userId, { includeDeleted: false });
  }

  function getPeoplePageViewModel(req) {
    return deps.buildPeoplePageViewModel(req);
  }

  async function uploadProfilePhoto({ userId, req, file, error, currentUser }) {
    const uploadedPath = file ? `/uploads/profile-photos/${file.filename}` : '';
    const redirectTo = deps.resolvePeopleSettingsRedirectTarget(req, '/settings#profile-photo');
    if (error) {
      if (uploadedPath) await deps.removeManagedProfilePhoto(uploadedPath);
      return { redirectTo, flash: { type: 'error', message: error.message || 'Não foi possível salvar sua foto.' } };
    }

    if (!uploadedPath) {
      return { redirectTo, flash: { type: 'error', message: 'Escolha uma imagem antes de salvar a foto do perfil.' } };
    }

    try {
      const previousUser = await findPhotoSource(userId);
      if (!previousUser) throw new Error('PROFILE_NOT_AVAILABLE');
      repository.updateUserProfilePhoto(userId, uploadedPath, 'manual');
      if (currentUser) {
        currentUser.profile_photo_url = uploadedPath;
        currentUser.profile_photo_mode = 'manual';
      }
      if (previousUser?.profile_photo_url) await deps.removeManagedProfilePhoto(previousUser.profile_photo_url);
      return { redirectTo, flash: { type: 'success', message: 'Foto do perfil atualizada.' } };
    } catch (err) {
      await deps.removeManagedProfilePhoto(uploadedPath);
      return { redirectTo, flash: { type: 'error', message: 'Não foi possível atualizar a foto. Tente novamente.' } };
    }
  }

  async function uploadPersonPhoto({ userId, personId, file, error }) {
    const uploadedPath = file ? `/uploads/profile-photos/${file.filename}` : '';
    const redirectTo = '/people#network-list';
    let person;
    try {
      person = await findEditablePerson(userId, personId);
    } catch (readError) {
      if (uploadedPath) await deps.removeManagedProfilePhoto(uploadedPath);
      return { redirectTo, flash: { type: 'error', message: 'Não foi possível consultar o contato.' } };
    }
    if (!person || deps.isSelfPersonRow(person)) {
      if (uploadedPath) await deps.removeManagedProfilePhoto(uploadedPath);
      return { redirectTo, flash: { type: 'error', message: 'Contato não encontrado para atualização da foto.' } };
    }
    if (error) {
      if (uploadedPath) await deps.removeManagedProfilePhoto(uploadedPath);
      return { redirectTo, flash: { type: 'error', message: error.message || 'Não foi possível salvar a foto do contato.' } };
    }
    if (!uploadedPath) return { redirectTo, flash: { type: 'error', message: 'Escolha uma imagem antes de salvar.' } };
    try {
      const previous = person.photo_url || '';
      repository.updatePersonPhoto(userId, personId, uploadedPath);
      if (previous) await deps.removeManagedProfilePhoto(previous);
      return { redirectTo, personId, photoUrl: uploadedPath, flash: { type: 'success', message: `Foto de ${person.name} atualizada.` } };
    } catch (saveError) {
      await deps.removeManagedProfilePhoto(uploadedPath);
      return { redirectTo, flash: { type: 'error', message: 'Não foi possível salvar a foto do contato.' } };
    }
  }

  async function removePersonPhoto({ userId, personId }) {
    const redirectTo = '/people#network-list';
    try {
      const person = await findEditablePerson(userId, personId);
      if (!person || deps.isSelfPersonRow(person)) return { redirectTo, flash: { type: 'error', message: 'Contato não encontrado.' } };
      const previous = person.photo_url || '';
      repository.updatePersonPhoto(userId, personId, null);
      if (previous) await deps.removeManagedProfilePhoto(previous);
      return { redirectTo, personId, photoUrl: null, flash: { type: 'success', message: `Foto personalizada de ${person.name} removida.` } };
    } catch (removeError) {
      return { redirectTo, flash: { type: 'error', message: 'Não foi possível remover a foto.' } };
    }
  }

  async function useDefaultProfilePhoto({ userId, req, currentUser }) {
    const redirectTo = deps.resolvePeopleSettingsRedirectTarget(req, '/settings#profile-photo');
    try {
      const previousUser = await findPhotoSource(userId);
      if (!previousUser) throw new Error('PROFILE_NOT_AVAILABLE');
      repository.updateUserProfilePhoto(userId, null, 'default');
      if (currentUser) {
        currentUser.profile_photo_url = '';
        currentUser.profile_photo_mode = 'default';
      }
      if (previousUser?.profile_photo_url) await deps.removeManagedProfilePhoto(previousUser.profile_photo_url);
      return {
        redirectTo,
        flash: {
          type: 'success',
          message: previousUser?.google_photo_url && !deps.looksLikeGoogleDefaultAvatar(previousUser.google_photo_url)
            ? 'Foto da conta Google restaurada.'
            : 'Imagem padrão do perfil restaurada.'
        }
      };
    } catch (error) {
      return { redirectTo, flash: { type: 'error', message: 'Não foi possível restaurar a imagem padrão.' } };
    }
  }

  async function removeProfilePhoto({ userId, req, currentUser }) {
    const redirectTo = deps.resolvePeopleSettingsRedirectTarget(req, '/settings#profile-photo');
    try {
      const previousUser = await findPhotoSource(userId);
      if (!previousUser) throw new Error('PROFILE_NOT_AVAILABLE');
      repository.updateUserProfilePhoto(userId, null, 'none');
      if (currentUser) {
        currentUser.profile_photo_url = '';
        currentUser.profile_photo_mode = 'none';
      }
      if (previousUser?.profile_photo_url) await deps.removeManagedProfilePhoto(previousUser.profile_photo_url);
      return {
        redirectTo,
        flash: { type: 'success', message: 'Foto oculta. O perfil utilizará as iniciais.' }
      };
    } catch (error) {
      return { redirectTo, flash: { type: 'error', message: 'Não foi possível remover a foto.' } };
    }
  }

  function saveNotificationPreferences({ userId, body, req }) {
    try {
      const nextValues = deps.USER_NOTIFICATION_PREFERENCE_KEYS.reduce((acc, key) => {
        acc[key] = deps.normalizeNotificationPreferenceToggle(body[`pref_${key}`]);
        return acc;
      }, {});

      deps.upsertUserNotificationPreferences(userId, nextValues);
      return {
        redirectTo: deps.resolvePeopleSettingsRedirectTarget(req, '/settings#alerts'),
        flash: { type: 'success', message: 'Preferências de notificações salvas.' }
      };
    } catch (error) {
      return {
        redirectTo: deps.resolvePeopleSettingsRedirectTarget(req, '/settings#alerts'),
        flash: { type: 'error', message: error?.message || 'Não foi possível salvar as preferências de notificações.' }
      };
    }
  }

  function savePerson({ userId, body, req, currentUser }) {
    const id = Number(body.id || 0) || null;
    const person = id ? repository.getEditablePerson(userId, id) : null;
    if (id && !person) {
      return { redirectTo: '/people', flash: { type: 'error', message: 'Contato não encontrado para atualização.' } };
    }
    const isSelf = deps.isSelfPersonRow(person);
    const section = isSelf ? String(body.profile_section || '').trim().toLowerCase() : '';
    const redirectTo = deps.resolvePeopleSettingsRedirectTarget(req,
      isSelf ? (section === 'signature' ? '/people#my-profile' : '/settings#profile') : '/people#network-list');

    if (isSelf && section === 'signature') {
      const signatureText = deps.normalizeProfileSignatureText(body.profile_signature_text);
      // Campo 'Seu status por aqui' descontinuado: preservar o valor legado sem aceitar novas escolhas.
      const signatureVibe = deps.normalizeProfileSignatureVibe(currentUser?.profile_signature_vibe || '');
      repository.updateUserProfileSignature(userId, signatureText, signatureVibe, signatureText ? deps.nowIso() : null);
      if (currentUser) {
        currentUser.profile_signature_text = signatureText;
        currentUser.profile_signature_vibe = signatureVibe;
      }
      return { redirectTo, signatureText, flash: { type: 'success', message: 'Sua assinatura foi salva.' } };
    }

    // Inline settings edits modify only the requested field; other values are
    // re-read from the authenticated user's row to prevent stale hidden inputs
    // from overwriting concurrent changes (or legacy phone formats).
    const requestedField = String(body.identity_field || '').trim();
    const inlineField = isSelf && section === 'identity'
      && String(req?.get?.('x-acerttapay-async') || '') === '1'
      && ['name', 'email', 'phone'].includes(requestedField) ? requestedField : '';
    const name = String(inlineField && inlineField !== 'name' ? person.name : body.name || '').trim();
    const country = String(body.phone_country || deps.DEFAULT_PHONE_COUNTRY).trim().toUpperCase() || deps.DEFAULT_PHONE_COUNTRY;
    const phoneInput = String(inlineField && inlineField !== 'phone' ? (person.phone || '') : (body.phone || '')).trim();
    const normalizedPhone = inlineField && inlineField !== 'phone'
      ? { ok: true, value: phoneInput, ...buildPhoneFieldState(phoneInput, { fallbackCountry: country }) }
      : deps.normalizePhoneForStorage(phoneInput, country, { allowEmpty: true });
    const email = deps.normalizeEmail(inlineField && inlineField !== 'email' ? (person.email || '') : body.email);
    if (!name) return { redirectTo, flash: { type: 'error', message: 'Informe o nome para salvar.' } };
    if (!normalizedPhone.ok) return { redirectTo, flash: { type: 'error', message: normalizedPhone.reason || 'Revise o telefone.' } };
    if (deps.findPersonByNameForUser(userId, name, id)) {
      return { redirectTo, flash: { type: 'error', message: 'Já existe uma pessoa com esse nome.' } };
    }

    const payload = { name, phone: normalizedPhone.value, email };
    if (id) repository.updatePerson(userId, id, payload);
    else repository.createPerson(userId, payload);

    return { redirectTo, ...(isSelf ? { identity: { name, email: email || '', phone: normalizedPhone.nationalValue || '', country: normalizedPhone.countryCode || country, phoneDisplay: normalizedPhone.display || '' } } : {}), flash: { type: 'success', message: isSelf ? 'Seu perfil foi salvo.' : 'Contato salvo.' } };
  }

  function finishPixProfileSave({ userId, body = {} }, current) {
    const redirectTo = '/settings#pix';
    if (!current) return { redirectTo, flash: { type: 'error', message: 'Perfil não encontrado para salvar o Pix.' } };
    const enabled = deps.normalizePixToggle(body.pix_enabled);
    const validation = deps.validatePixProfile({
      enabled,
      keyType: body.pix_key_type,
      keyValue: body.pix_key_value,
      city: body.pix_city,
      state: body.pix_state,
      label: body.pix_label,
      name: current.name || 'ACERTTAPAY'
    });
    if (enabled && !validation.valid) {
      return { redirectTo, flash: { type: 'error', message: validation.reason || 'Confira os dados do Pix.' } };
    }
    const profile = enabled ? validation : {};
    repository.updateSelfPixProfile(userId, {
      personId: current.id, enabled, keyType: profile.keyType,
      keyValue: profile.keyValue, city: profile.city,
      state: profile.state || deps.normalizePixState(body.pix_state) || deps.guessPixStateByCity(body.pix_city),
      label: profile.label,
      updatedAt: enabled ? deps.nowIso() : null
    });
    return { redirectTo, flash: { type: 'success', message: enabled
      ? 'Chave Pix salva para inclusão nos resumos compartilhados pelo WhatsApp.'
      : 'Seu Pix foi desligado.' } };
  }

  function savePixProfile({ userId, body = {} }) {
    return finishPixProfileSave({ userId, body }, repository.getSelfPixProfile(userId));
  }

  async function savePixProfileAsync({ userId, body = {} }) {
    const current = typeof repository.getSelfPixProfileAsync === 'function'
      ? await repository.getSelfPixProfileAsync(userId)
      : repository.getSelfPixProfile(userId);
    return finishPixProfileSave({ userId, body }, current);
  }

  function sendFriendRequest({ userId, personId }) {
    const person = repository.getEditablePerson(userId, personId);
    if (!person) {
      return { redirectTo: '/people', flash: { type: 'error', message: 'Contato não encontrado.' } };
    }
    if (deps.isSelfPersonRow(person)) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Não é possível enviar um convite de amizade para o próprio perfil.' } };
    }
    if (Number(person.active || 0) === 0) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Reative o contato antes de enviar um convite de amizade.' } };
    }

    const resolved = deps.getResolvedAppUserForPerson(userId, personId);
    if (!resolved?.linked_user_id) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Este contato ainda não possui uma conta vinculada ao AcerttaPay.' } };
    }
    if (Number(resolved.linked_user_id || 0) === Number(userId || 0)) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Não é possível enviar um convite para si mesmo.' } };
    }
    if (deps.getActiveFriendshipBetweenUsers(userId, resolved.linked_user_id)) {
      return { redirectTo: '/people', flash: { type: 'success', message: `${person.name} já está na sua rede.` } };
    }

    const incomingPending = deps.getPendingFriendRequestBetweenUsers(resolved.linked_user_id, userId);
    if (incomingPending) {
      return { redirectTo: `/people?friendRequest=${incomingPending.id}`, flash: { type: 'info', message: 'Você já recebeu um convite deste contato. Pode aceitá-lo na lista de solicitações.' } };
    }

    const outgoingPending = deps.getPendingFriendRequestBetweenUsers(userId, resolved.linked_user_id);
    if (outgoingPending) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Convite já enviado. Aguardando resposta do destinatário.' } };
    }

    const requester = deps.getUserRecord(userId);
    const targetUser = deps.getUserRecord(resolved.linked_user_id);
    const now = deps.nowIso();
    const info = repository.insertFriendRequest({
      requesterUserId: userId,
      targetUserId: resolved.linked_user_id,
      sourcePersonId: personId,
      requesterNameSnapshot: requester?.name || deps.getOwnerPerson(userId)?.name || requester?.email || 'Um usuário',
      requesterEmailSnapshot: deps.normalizeEmail(requester?.email),
      targetNameSnapshot: targetUser?.name || resolved.linked_user_name || person.name,
      targetEmailSnapshot: deps.normalizeEmail(targetUser?.email || resolved.linked_user_email || person.email),
      createdAt: now,
      updatedAt: now
    });

    const requestId = Number(info.lastInsertRowid || 0);
    const resolvedFriendRequestMessage = deps.resolveCatalogText('notification.friendship.request_received', {
      pessoa: requester?.name || person.name || 'Alguém'
    }, {
      fallbackTitle: 'Chegou um pedido de amizade',
      fallbackBody: `${requester?.name || person.name || 'Alguém'} quer virar seu contato de confiança no AcerttaPay.`
    });
    deps.createNotification({
      userId: resolved.linked_user_id,
      type: 'friend_request',
      title: resolvedFriendRequestMessage.title,
      body: resolvedFriendRequestMessage.body,
      href: `/people?friendRequest=${requestId}`,
      relatedType: 'friend_request',
      relatedId: requestId,
      groupKey: 'friendship_activity'
    });

    return { redirectTo: '/people', flash: { type: 'success', message: `Pedido enviado para ${person.name}. Aguardando resposta do destinatário.` } };
  }

  function cancelFriendRequest({ userId, requestId }) {
    const requestRow = deps.getPendingFriendRequestById(requestId);
    if (!requestRow || Number(requestRow.requester_user_id || 0) !== userId || deps.normalizeFriendRequestStatus(requestRow.status) !== 'pending') {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Este convite já foi processado ou não está disponível.' } };
    }
    repository.cancelFriendRequest(userId, requestId, deps.nowIso());
    return { redirectTo: '/people', flash: { type: 'success', message: 'Convite cancelado. Nenhum vínculo foi criado.' } };
  }

  function respondFriendRequest({ userId, requestId, action }) {
    const requestRow = deps.getPendingFriendRequestById(requestId);
    if (!requestRow || Number(requestRow.target_user_id || 0) !== userId || deps.normalizeFriendRequestStatus(requestRow.status) !== 'pending') {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Este convite já foi atualizado ou não está disponível.' } };
    }
    if (!['accept', 'reject'].includes(action)) {
      return { redirectTo: '/people', flash: { type: 'error', message: 'Resposta inválida para o convite.' } };
    }

    const now = deps.nowIso();
    const requesterUser = deps.getUserRecord(requestRow.requester_user_id);
    const targetUser = deps.getUserRecord(requestRow.target_user_id);

    if (action === 'accept') {
      repository.withTransaction(() => {
        repository.acceptFriendRequest(userId, requestId, now);
        deps.closeOtherPendingFriendRequestsBetweenUsers(requestRow.requester_user_id, requestRow.target_user_id, requestId, 'merged');
        const friendship = deps.upsertFriendship({
          userAId: requestRow.requester_user_id,
          userBId: requestRow.target_user_id,
          status: 'active',
          originRequestId: requestId,
          source: 'friend_request'
        });

        if (Number(requestRow.source_person_id || 0) > 0) {
          deps.upsertPersonAppLink({
            ownerUserId: requestRow.requester_user_id,
            personId: requestRow.source_person_id,
            linkedUserId: requestRow.target_user_id,
            matchKind: 'friendship'
          });
        }

        deps.ensureFriendPersonForUser({
          ownerUserId: requestRow.target_user_id,
          remoteUserId: requestRow.requester_user_id,
          preferredName: requestRow.requester_name_snapshot || requesterUser?.name || requesterUser?.email,
          preferredEmail: requestRow.requester_email_snapshot || requesterUser?.email
        });

        const resolvedFriendAcceptedMessage = deps.resolveCatalogText('notification.friendship.request_accepted', {
          pessoa: targetUser?.name || 'Essa pessoa'
        }, {
          fallbackTitle: 'Amizade ativada',
          fallbackBody: `${targetUser?.name || 'Essa pessoa'} aceitou seu pedido. Agora vocês estão conectados no AcerttaPay.`
        });
        deps.createNotification({
          userId: requestRow.requester_user_id,
          type: 'friendship_update',
          title: resolvedFriendAcceptedMessage.title,
          body: resolvedFriendAcceptedMessage.body,
          href: '/people',
          relatedType: 'friend_request',
          relatedId: requestId,
          groupKey: 'friendship_activity'
        });
      });

      return { redirectTo: '/people', flash: { type: 'success', message: `${requestRow.requester_name || 'Pedido aceito'} agora faz parte da sua rede.` } };
    }

    repository.rejectFriendRequest(userId, requestId, now);
    const resolvedFriendRejectedMessage = deps.resolveCatalogText('notification.friendship.request_rejected', {
      pessoa: targetUser?.name || 'Essa pessoa'
    }, {
      fallbackTitle: 'Pedido não aceito',
      fallbackBody: `${targetUser?.name || 'Essa pessoa'} preferiu não ativar a amizade agora.`
    });
    deps.createNotification({
      userId: requestRow.requester_user_id,
      type: 'friendship_update',
      title: resolvedFriendRejectedMessage.title,
      body: resolvedFriendRejectedMessage.body,
      href: '/people',
      relatedType: 'friend_request',
      relatedId: requestId,
      groupKey: 'friendship_activity'
    });

    return { redirectTo: '/people', flash: { type: 'success', message: 'Pedido recusado. A amizade não foi ativada.' } };
  }

  function unfriend({ userId, personId }) {
    const person = repository.getEditablePerson(userId, personId);
    if (!person) return { redirectTo: '/people', flash: { type: 'error', message: 'Contato não encontrado.' } };
    if (deps.isSelfPersonRow(person)) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Seu perfil não pode receber convites de amizade.' } };
    }

    const resolved = deps.getResolvedAppUserForPerson(userId, personId);
    if (!resolved?.linked_user_id) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Esse contato não está ligado a um usuário do app.' } };
    }

    const friendship = deps.getActiveFriendshipBetweenUsers(userId, resolved.linked_user_id);
    if (!friendship) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'O vínculo de amizade já estava inativo.' } };
    }

    const now = deps.nowIso();
    repository.endFriendship(friendship.id, userId, now);
    if (deps.purchaseSharingService && typeof deps.purchaseSharingService.detachFriendship === 'function') {
      deps.purchaseSharingService.detachFriendship(userId, resolved.linked_user_id);
    }
    deps.closeOtherPendingFriendRequestsBetweenUsers(userId, resolved.linked_user_id, null, 'merged');

    const actor = deps.getUserRecord(userId);
    const resolvedFriendEndedMessage = deps.resolveCatalogText('notification.friendship.ended', {
      pessoa: actor?.name || 'Um contato'
    }, {
      fallbackTitle: 'Amizade desfeita',
      fallbackBody: `${actor?.name || 'Um contato'} desfez a amizade no AcerttaPay. O histórico foi preservado e os compartilhamentos automáticos foram interrompidos.`
    });
    deps.createNotification({
      userId: resolved.linked_user_id,
      type: 'friendship_update',
      title: resolvedFriendEndedMessage.title,
      body: resolvedFriendEndedMessage.body,
      href: '/people',
      relatedType: 'friendship',
      relatedId: friendship.id,
      groupKey: 'friendship_activity'
    });

    return { redirectTo: '/people', flash: { type: 'success', message: `Amizade com ${person.name} desfeita. O histórico foi preservado e os próximos compartilhamentos automáticos foram interrompidos.` } };
  }

  function togglePerson({ userId, personId }) {
    const person = repository.getEditablePerson(userId, personId);
    if (!person) return { redirectTo: '/people', flash: { type: 'error', message: 'Contato não encontrado.' } };
    if (deps.isSelfPersonRow(person)) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Seu próprio perfil permanece ativo. Edite os dados nas configurações.' } };
    }

    const becameActive = Number(person.active || 0) === 0;
    repository.togglePerson(userId, personId, becameActive);
    return {
      redirectTo: '/people',
      flash: {
        type: 'success',
        message: becameActive
          ? `${person.name} voltou para sua lista ativa.`
          : `${person.name} foi desativado(a). O histórico foi preservado.`
      }
    };
  }

  function deletePerson({ userId, personId }) {
    const person = repository.getEditablePerson(userId, personId);
    if (!person) return { redirectTo: '/people', flash: { type: 'error', message: 'Pessoa não encontrada.' } };
    if (deps.isSelfPersonRow(person)) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Seu próprio perfil não pode ser excluído.' } };
    }

    try {
      deps.offboardContactFromActiveExperience(userId, personId);
      return { redirectTo: '/people', flash: { type: 'success', message: `${person.name} foi removido(a) da lista ativa. O histórico permanece disponível.` } };
    } catch (err) {
      return { redirectTo: '/people', flash: { type: 'error', message: deps.getFriendlyErrorMessage(err, { defaultMessage: `Não foi possível excluir ${person.name} agora.` }) } };
    }
  }

  function setOwner() {
    return { redirectTo: '/people', flash: { type: 'info', message: 'O perfil principal é fixo e não pode ser transferido.' } };
  }

  return {
    getPeoplePageViewModel,
    uploadProfilePhoto,
    uploadPersonPhoto,
    removePersonPhoto,
    useDefaultProfilePhoto,
    removeProfilePhoto,
    saveNotificationPreferences,
    savePerson,
    savePixProfile,
    savePixProfileAsync,
    sendFriendRequest,
    cancelFriendRequest,
    respondFriendRequest,
    unfriend,
    togglePerson,
    deletePerson,
    setOwner
  };
}

module.exports = {
  createPeopleService
};
