'use strict';

function createPurchaseSharingController(deps = {}) {
  const service = deps.service;
  if (!service) throw new Error('PURCHASE_SHARING_SERVICE_REQUIRED');
  const setFlash = deps.setFlash || (() => {});
  const safeRenderView = deps.safeRenderView;

  function friendly(error, fallback) {
    return error?.message && !String(error.message).includes('_') ? error.message : fallback;
  }
  function redirectBack(req, fallback = '/month') {
    const raw = String(req.body?.return_to || req.query?.return_to || '').trim();
    if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
    const referer = String(req.get?.('referer') || '').trim();
    try {
      if (referer) {
        const parsed = new URL(referer, 'http://acerttapay.local');
        if (parsed.origin === 'http://acerttapay.local' || parsed.host === String(req.get?.('host') || '')) return `${parsed.pathname}${parsed.search}`;
      }
    } catch (_) {}
    return fallback;
  }
  function sendJsonError(res, error, fallback) {
    const status = ['SHARE_MONTH_CLOSED'].includes(error?.code) ? 423 : 400;
    return res.status(status).json({ ok: false, error: friendly(error, fallback) });
  }

  return {
    duplicatePage(req, res) {
      const vm = service.getPendingDuplicateReviews(req.user.id, Number(req.params.id));
      if (!vm) return res.status(404).send('Revisão não encontrada.');
      return safeRenderView(res, 'sharing-duplicate', { ...vm, formatBRLFromCents: deps.formatBRLFromCents });
    },
    resolveDuplicate(req, res) {
      try {
        const decision = String(req.body.decision || '');
        service.resolveDuplicate(req.user.id, Number(req.params.id), decision, Number(req.body.candidate_txn_id || 0) || null);
        setFlash(req, 'success', 'Compra revisada.');
        const nextId = service.getNextDuplicateReviewId(req.user.id);
        return res.redirect(nextId ? `/sharing/duplicates/${nextId}` : '/month');
      } catch (error) {
        setFlash(req, 'error', friendly(error, 'Não consegui concluir essa revisão.'));
        return res.redirect(`/sharing/duplicates/${Number(req.params.id)}`);
      }
    },
    contestPage(req, res) {
      const vm = service.getPendingContestReviews(req.user.id, String(req.params.groupId || ''));
      if (!vm) return res.status(404).send('Contestação não encontrada.');
      return safeRenderView(res, 'sharing-contest', { ...vm, formatBRLFromCents: deps.formatBRLFromCents });
    },
    respondContest(req, res) {
      const groupId = String(req.params.groupId || '');
      try {
        const out = service.respondContest(req.user.id, groupId, String(req.body.action || ''));
        setFlash(req, 'success', out.accepted ? 'Contestação aceita.' : 'Contestação rejeitada.');
        const next = service.getNextContestReviewGroupId(req.user.id);
        return res.redirect(next ? `/sharing/contests/${encodeURIComponent(next)}` : '/month');
      } catch (error) {
        setFlash(req, 'error', friendly(error, 'Não consegui responder à contestação.'));
        return res.redirect(`/sharing/contests/${encodeURIComponent(groupId)}`);
      }
    },
    requestResend(req, res) {
      try {
        service.requestResend(req.user.id, String(req.params.groupId || ''));
        setFlash(req, 'success', 'Compra reenviada para aprovação.');
      } catch (error) {
        setFlash(req, 'error', friendly(error, 'Não consegui reenviar essa compra.'));
      }
      return res.redirect(redirectBack(req, '/month'));
    },
    resendPage(req, res) {
      const vm = service.getPendingResendReviews(req.user.id, String(req.params.groupId || ''));
      if (!vm) return res.status(404).send('Reenvio não encontrado.');
      return safeRenderView(res, 'sharing-resend', { ...vm, formatBRLFromCents: deps.formatBRLFromCents });
    },
    respondResend(req, res) {
      const groupId = String(req.params.groupId || '');
      try {
        const out = service.respondResend(req.user.id, groupId, String(req.body.action || ''));
        setFlash(req, 'success', out.accepted ? 'Compra aceita.' : 'Compra recusada.');
        const next = service.getNextResendReviewGroupId(req.user.id);
        return res.redirect(next ? `/sharing/resends/${encodeURIComponent(next)}` : '/month');
      } catch (error) {
        setFlash(req, 'error', friendly(error, 'Não consegui responder ao reenvio.'));
        return res.redirect(`/sharing/resends/${encodeURIComponent(groupId)}`);
      }
    },
    contest(req, res) {
      try {
        service.contest(req.user.id, Number(req.params.id), String(req.body.scope || 'single'));
        setFlash(req, 'success', 'Compra contestada.');
      } catch (error) {
        setFlash(req, 'error', friendly(error, 'Não consegui contestar essa compra.'));
      }
      return res.redirect(redirectBack(req, '/month'));
    },
    historicalPreview(req, res) {
      try {
        const out = service.previewHistoricalSend(req.user.id, req.body.txn_ids, { includeFuture: !!req.body.include_future });
        return res.json({ ok: true, ...out });
      } catch (error) { return sendJsonError(res, error, 'Não consegui preparar esse envio.'); }
    },
    historicalExecute(req, res) {
      try {
        const out = service.executeHistoricalSend(req.user.id, req.body.txn_ids, { includeFuture: !!req.body.include_future });
        return res.json({ ok: true, ...out });
      } catch (error) { return sendJsonError(res, error, 'Não consegui enviar essas compras.'); }
    },
    mapping(req, res) {
      try {
        service.setCardMapping(req.user.id, Number(req.body.owner_user_id), Number(req.body.owner_card_id), Number(req.body.recipient_card_id || 0) || null);
        setFlash(req, 'success', 'Cartão vinculado.');
      } catch (error) { setFlash(req, 'error', friendly(error, 'Não consegui salvar esse vínculo.')); }
      return res.redirect('/cards');
    },
    reconcilePreview(req, res) {
      try { return res.json({ ok: true, ...service.previewReconcile(req.user.id, Number(req.params.ruleId), req.body || {}) }); }
      catch (error) { return sendJsonError(res, error, 'Não consegui preparar a reconciliação.'); }
    },
    reconcileExecute(req, res) {
      try { return res.json({ ok: true, ...service.executeReconcile(req.user.id, Number(req.params.ruleId), req.body || {}) }); }
      catch (error) { return sendJsonError(res, error, 'Não consegui concluir a reconciliação.'); }
    }
  };
}

module.exports = { createPurchaseSharingController };
