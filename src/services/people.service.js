const { createPeopleRepository } = require('../repositories/people.repository');
const { createAutomationApiService } = require('./automationApi.service');

function createPeopleService(deps = {}) {
  const repository = deps.repository || createPeopleRepository(deps);
  const automationService = deps.automationService || createAutomationApiService(deps);

  function getPeoplePageViewModel(req) {
    return deps.buildPeoplePageViewModel(req);
  }

  async function uploadProfilePhoto({ userId, req, file, error, currentUser }) {
    const uploadedPath = file ? `/uploads/profile-photos/${file.filename}` : '';
    const redirectTo = deps.resolvePeopleSettingsRedirectTarget(req, '/settings#profile-photo');
    if (error) {
      if (uploadedPath) await deps.removeManagedProfilePhoto(uploadedPath);
      return { redirectTo, flash: { type: 'error', message: error.message || 'Não consegui salvar sua foto agora.' } };
    }

    if (!uploadedPath) {
      return { redirectTo, flash: { type: 'error', message: 'Escolha uma imagem antes de salvar a foto do perfil.' } };
    }

    try {
      const previousUser = deps.getUserRecord(userId, { includeDeleted: false });
      repository.updateUserProfilePhoto(userId, uploadedPath, 'manual');
      if (currentUser) {
        currentUser.profile_photo_url = uploadedPath;
        currentUser.profile_photo_mode = 'manual';
      }
      if (previousUser?.profile_photo_url) await deps.removeManagedProfilePhoto(previousUser.profile_photo_url);
      return { redirectTo, flash: { type: 'success', message: 'Foto nova no crachá! Já deixei seu perfil mais reconhecível por aqui.' } };
    } catch (err) {
      await deps.removeManagedProfilePhoto(uploadedPath);
      return { redirectTo, flash: { type: 'error', message: 'A foto tropeçou no caminho. Tenta de novo daqui a pouquinho.' } };
    }
  }

  async function uploadPersonPhoto({ userId, personId, file, error }) {
    const uploadedPath = file ? `/uploads/profile-photos/${file.filename}` : '';
    const redirectTo = '/people#network-list';
    const person = repository.getEditablePerson(userId, personId);
    if (!person || deps.isSelfPersonRow(person)) {
      if (uploadedPath) await deps.removeManagedProfilePhoto(uploadedPath);
      return { redirectTo, flash: { type: 'error', message: 'Não encontrei esse contato para atualizar a foto.' } };
    }
    if (error) {
      if (uploadedPath) await deps.removeManagedProfilePhoto(uploadedPath);
      return { redirectTo, flash: { type: 'error', message: error.message || 'Não consegui salvar a foto desse contato agora.' } };
    }
    if (!uploadedPath) return { redirectTo, flash: { type: 'error', message: 'Escolha uma imagem antes de salvar.' } };
    try {
      const previous = person.photo_url || '';
      repository.updatePersonPhoto(userId, personId, uploadedPath);
      if (previous) await deps.removeManagedProfilePhoto(previous);
      return { redirectTo, flash: { type: 'success', message: `Foto de ${person.name} atualizada.` } };
    } catch (saveError) {
      await deps.removeManagedProfilePhoto(uploadedPath);
      return { redirectTo, flash: { type: 'error', message: 'Não consegui salvar a foto desse contato agora.' } };
    }
  }

  async function removePersonPhoto({ userId, personId }) {
    const redirectTo = '/people#network-list';
    const person = repository.getEditablePerson(userId, personId);
    if (!person || deps.isSelfPersonRow(person)) return { redirectTo, flash: { type: 'error', message: 'Contato não encontrado.' } };
    try {
      const previous = person.photo_url || '';
      repository.updatePersonPhoto(userId, personId, null);
      if (previous) await deps.removeManagedProfilePhoto(previous);
      return { redirectTo, flash: { type: 'success', message: `Foto personalizada de ${person.name} removida.` } };
    } catch (removeError) {
      return { redirectTo, flash: { type: 'error', message: 'Não consegui remover essa foto agora.' } };
    }
  }

  async function useDefaultProfilePhoto({ userId, req, currentUser }) {
    const redirectTo = deps.resolvePeopleSettingsRedirectTarget(req, '/settings#profile-photo');
    try {
      const previousUser = deps.getUserRecord(userId, { includeDeleted: false });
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
            ? 'Voltei para sua foto do Google aqui no app.'
            : 'Voltei para o visual padrão com o ícone do app no cabeçalho.'
        }
      };
    } catch (error) {
      return { redirectTo, flash: { type: 'error', message: 'Não consegui voltar para o padrão agora.' } };
    }
  }

  async function removeProfilePhoto({ userId, req, currentUser }) {
    const redirectTo = deps.resolvePeopleSettingsRedirectTarget(req, '/settings#profile-photo');
    try {
      const previousUser = deps.getUserRecord(userId, { includeDeleted: false });
      repository.updateUserProfilePhoto(userId, null, 'none');
      if (currentUser) {
        currentUser.profile_photo_url = '';
        currentUser.profile_photo_mode = 'none';
      }
      if (previousUser?.profile_photo_url) await deps.removeManagedProfilePhoto(previousUser.profile_photo_url);
      return {
        redirectTo,
        flash: { type: 'success', message: 'Pronto, escondi sua foto por aqui e deixei o app no modo sem avatar.' }
      };
    } catch (error) {
      return { redirectTo, flash: { type: 'error', message: 'Não consegui remover a foto agora.' } };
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
        flash: { type: 'success', message: 'Pronto! Seus alertas por assunto ficaram salvos do seu jeitinho.' }
      };
    } catch (error) {
      return {
        redirectTo: deps.resolvePeopleSettingsRedirectTarget(req, '/settings#alerts'),
        flash: { type: 'error', message: error?.message || 'Não consegui salvar suas preferências de alerta agora.' }
      };
    }
  }

  function enableWhatsappAutomation({ userId, req }) {
    const redirectTo = deps.resolvePeopleSettingsRedirectTarget(req, '/settings#whatsapp-automation');
    try {
      const result = automationService.enableWhatsappForUser(userId);
      return {
        redirectTo,
        flash: {
          type: 'success',
          message: `WhatsApp do AcerttaPay ligado para ${result.display_phone || result.phone_e164}. Pode mandar compra que a gente tenta acertar a fatura sem drama.`
        }
      };
    } catch (error) {
      return {
        redirectTo,
        flash: {
          type: 'error',
          message: error?.message || 'Não consegui ativar o WhatsApp automático agora.'
        }
      };
    }
  }

  function disableWhatsappAutomation({ userId, req }) {
    const redirectTo = deps.resolvePeopleSettingsRedirectTarget(req, '/settings#whatsapp-automation');
    try {
      automationService.disableWhatsappForUser(userId);
      return {
        redirectTo,
        flash: {
          type: 'success',
          message: 'WhatsApp automático desligado. O app segue na paz, só sem lançar compras por mensagem.'
        }
      };
    } catch (error) {
      return {
        redirectTo,
        flash: {
          type: 'error',
          message: error?.message || 'Não consegui desligar o WhatsApp automático agora.'
        }
      };
    }
  }

  function savePerson({ userId, body, req, currentUser }) {
    const id = Number(body.id || 0) || null;
    const person = id ? repository.getEditablePerson(userId, id) : null;
    if (id && !person) {
      return { redirectTo: '/people', flash: { type: 'error', message: 'Não encontrei essa pessoa para atualizar.' } };
    }
    const isSelf = deps.isSelfPersonRow(person);
    const section = isSelf ? String(body.profile_section || '').trim().toLowerCase() : '';
    const redirectTo = deps.resolvePeopleSettingsRedirectTarget(req,
      isSelf ? (section === 'signature' ? '/people#profile-signature' : '/settings#profile') : '/people#network-lounge');

    if (isSelf && section === 'signature') {
      const signatureText = deps.normalizeProfileSignatureText(body.profile_signature_text);
      const signatureVibe = deps.normalizeProfileSignatureVibe(body.profile_signature_vibe);
      repository.updateUserProfileSignature(userId, signatureText, signatureVibe, (signatureText || signatureVibe) ? deps.nowIso() : null);
      if (currentUser) {
        currentUser.profile_signature_text = signatureText;
        currentUser.profile_signature_vibe = signatureVibe;
      }
      return { redirectTo, flash: { type: 'success', message: 'Sua assinatura foi salva.' } };
    }

    const name = String(body.name || '').trim();
    const country = String(body.phone_country || deps.DEFAULT_PHONE_COUNTRY).trim().toUpperCase() || deps.DEFAULT_PHONE_COUNTRY;
    const phoneInput = String(body.phone || '').trim();
    const normalizedPhone = deps.normalizePhoneForStorage(phoneInput, country, { allowEmpty: true });
    const email = deps.normalizeEmail(body.email);
    if (!name) return { redirectTo, flash: { type: 'error', message: 'Informe o nome para salvar.' } };
    if (!normalizedPhone.ok) return { redirectTo, flash: { type: 'error', message: normalizedPhone.reason || 'Revise o telefone.' } };
    if (deps.findPersonByNameForUser(userId, name, id)) {
      return { redirectTo, flash: { type: 'error', message: 'Já existe uma pessoa com esse nome.' } };
    }

    if (isSelf && section === 'identity') {
      const availability = automationService.ensurePhoneAvailableForUser(userId, normalizedPhone.value);
      if (!availability.ok) {
        return { redirectTo, flash: { type: 'error', message: availability.message || 'Esse telefone já está em uso.' } };
      }
    }

    const payload = { name, phone: normalizedPhone.value, email };
    if (id) repository.updatePerson(userId, id, payload);
    else repository.createPerson(userId, payload);

    const phoneSync = isSelf && section === 'identity'
      ? automationService.syncAuthorizationAfterSelfPhoneChange(userId, normalizedPhone.value)
      : { disabled: false };
    const message = phoneSync.disabled
      ? 'Perfil salvo. O WhatsApp foi pausado após a troca de telefone por segurança.'
      : (isSelf ? 'Seu perfil foi salvo.' : 'Contato salvo.');
    return { redirectTo, flash: { type: 'success', message } };
  }

  function savePixProfile({ userId, body = {} }) {
    const redirectTo = '/settings#pix';
    const current = repository.getSelfPixProfile(userId);
    if (!current) return { redirectTo, flash: { type: 'error', message: 'Não encontrei seu perfil para salvar o Pix.' } };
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
      ? 'Seu Pix foi salvo e pode acompanhar os resumos enviados pelo WhatsApp.'
      : 'Seu Pix foi desligado.' } };
  }

  function sendFriendRequest({ userId, personId }) {
    const person = repository.getEditablePerson(userId, personId);
    if (!person) {
      return { redirectTo: '/people', flash: { type: 'error', message: 'Não encontrei essa pessoa por aqui.' } };
    }
    if (deps.isSelfPersonRow(person)) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Seu perfil já está no comando por aqui. Esse pedido não precisa existir.' } };
    }
    if (Number(person.active || 0) === 0) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Reative essa pessoa antes de mandar um pedido de amizade.' } };
    }

    const resolved = deps.getResolvedAppUserForPerson(userId, personId);
    if (!resolved?.linked_user_id) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Essa pessoa ainda não apareceu como usuária do AcerttaPay. Quando isso rolar, o botão vem pra festa.' } };
    }
    if (Number(resolved.linked_user_id || 0) === Number(userId || 0)) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Pedido para você mesmo não entra na fila.' } };
    }
    if (deps.getActiveFriendshipBetweenUsers(userId, resolved.linked_user_id)) {
      return { redirectTo: '/people', flash: { type: 'success', message: `${person.name} já está com amizade ativa por aqui.` } };
    }

    const incomingPending = deps.getPendingFriendRequestBetweenUsers(resolved.linked_user_id, userId);
    if (incomingPending) {
      return { redirectTo: `/people?friendRequest=${incomingPending.id}`, flash: { type: 'info', message: 'Boa! Essa pessoa já te mandou um pedido. Você pode aceitar o convite agora.' } };
    }

    const outgoingPending = deps.getPendingFriendRequestBetweenUsers(userId, resolved.linked_user_id);
    if (outgoingPending) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Esse pedido já foi enviado e está só esperando o outro lado dar o ok.' } };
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

    return { redirectTo: '/people', flash: { type: 'success', message: `Pedido enviado para ${person.name}. Agora é só esperar o outro lado dar o joinha.` } };
  }

  function cancelFriendRequest({ userId, requestId }) {
    const requestRow = deps.getPendingFriendRequestById(requestId);
    if (!requestRow || Number(requestRow.requester_user_id || 0) !== userId || deps.normalizeFriendRequestStatus(requestRow.status) !== 'pending') {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Esse pedido já andou ou não existe mais.' } };
    }
    repository.cancelFriendRequest(userId, requestId, deps.nowIso());
    return { redirectTo: '/people', flash: { type: 'success', message: 'Pedido cancelado. Nada foi criado entre vocês.' } };
  }

  function respondFriendRequest({ userId, requestId, action }) {
    const requestRow = deps.getPendingFriendRequestById(requestId);
    if (!requestRow || Number(requestRow.target_user_id || 0) !== userId || deps.normalizeFriendRequestStatus(requestRow.status) !== 'pending') {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Esse pedido já mudou de estado ou não existe mais.' } };
    }
    if (!['accept', 'reject'].includes(action)) {
      return { redirectTo: '/people', flash: { type: 'error', message: 'Não entendi a resposta desse pedido.' } };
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

      return { redirectTo: '/people', flash: { type: 'success', message: `${requestRow.requester_name || 'Pedido aceito'} entrou para sua rede. A amizade está ativa.` } };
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
    if (!person) return { redirectTo: '/people', flash: { type: 'error', message: 'Não encontrei essa pessoa por aqui.' } };
    if (deps.isSelfPersonRow(person)) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Seu perfil não entra nessa dança de amizade. Ele já é você por definição.' } };
    }

    const resolved = deps.getResolvedAppUserForPerson(userId, personId);
    if (!resolved?.linked_user_id) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Esse contato não está ligado a um usuário do app.' } };
    }

    const friendship = deps.getActiveFriendshipBetweenUsers(userId, resolved.linked_user_id);
    if (!friendship) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'A amizade já não estava ativa.' } };
    }

    const now = deps.nowIso();
    repository.endFriendship(friendship.id, userId, now);
    deps.closeOtherPendingFriendRequestsBetweenUsers(userId, resolved.linked_user_id, null, 'merged');

    const actor = deps.getUserRecord(userId);
    const resolvedFriendEndedMessage = deps.resolveCatalogText('notification.friendship.ended', {
      pessoa: actor?.name || 'Um contato'
    }, {
      fallbackTitle: 'Amizade desfeita',
      fallbackBody: `${actor?.name || 'Um contato'} desfez a amizade no AcerttaPay. O histórico continua, mas novos envios automáticos param por aqui.`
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

    return { redirectTo: '/people', flash: { type: 'success', message: `Amizade com ${person.name} desfeita. O histórico ficou salvo, mas novos envios automáticos param daqui pra frente.` } };
  }

  function togglePerson({ userId, personId }) {
    const person = repository.getEditablePerson(userId, personId);
    if (!person) return { redirectTo: '/people', flash: { type: 'error', message: 'Não encontrei essa pessoa por aqui.' } };
    if (deps.isSelfPersonRow(person)) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Seu perfil fica sempre ativo por aqui. O que dá para ajustar nele são seus dados.' } };
    }

    const becameActive = Number(person.active || 0) === 0;
    repository.togglePerson(userId, personId, becameActive);
    return {
      redirectTo: '/people',
      flash: {
        type: 'success',
        message: becameActive
          ? `${person.name} voltou para sua lista ativa.`
          : `${person.name} foi tirado(a) de cena sem mexer no histórico.`
      }
    };
  }

  function deletePerson({ userId, personId }) {
    const person = repository.getEditablePerson(userId, personId);
    if (!person) return { redirectTo: '/people', flash: { type: 'error', message: 'Pessoa não encontrada.' } };
    if (deps.isSelfPersonRow(person)) {
      return { redirectTo: '/people', flash: { type: 'info', message: 'Seu perfil não pode ser excluído daqui. Ele é a base da sua conta.' } };
    }

    try {
      deps.offboardContactFromActiveExperience(userId, personId);
      return { redirectTo: '/people', flash: { type: 'success', message: `${person.name} saiu da sua lista ativa. O histórico ficou salvo, e se um dia voltar pode entrar como novo contato.` } };
    } catch (err) {
      return { redirectTo: '/people', flash: { type: 'error', message: deps.getFriendlyErrorMessage(err, { defaultMessage: `Não consegui excluir ${person.name} agora.` }) } };
    }
  }

  function setOwner() {
    return { redirectTo: '/people', flash: { type: 'info', message: 'Agora seu perfil já é fixo por aqui. Não precisa mais trocar quem é você.' } };
  }

  return {
    getPeoplePageViewModel,
    uploadProfilePhoto,
    uploadPersonPhoto,
    removePersonPhoto,
    useDefaultProfilePhoto,
    removeProfilePhoto,
    saveNotificationPreferences,
    enableWhatsappAutomation,
    disableWhatsappAutomation,
    savePerson,
    savePixProfile,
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
