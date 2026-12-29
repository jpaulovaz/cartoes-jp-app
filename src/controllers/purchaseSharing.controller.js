'use strict';

function createPurchaseSharingController(deps = {}) {
  const service = deps.service;
  if (!service) throw new Error('PURCHASE_SHARING_SERVICE_REQUIRED');
  const setFlash = deps.setFlash || (() => {});
  const safeRenderView = deps.safeRenderView;

  function friendly(error, fallback) {
    return error?.message && !String(error.message).includes('_') ? error.message : fallback;
  }
  function redirectBack(req, fallback = '/geral') {
    const requested = safeReviewReturnPath(req.body?.return_to || req.query?.return_to);
    return requested || refererReviewReturnPath(req) || safeReviewReturnPath(fallback) || '/geral';
  }
  // Apenas caminhos internos de paginas do app podem ser usados como retorno.
  // O referer e utilizado somente quando pertence ao mesmo host. A navegacao
  // pelo proximo grupo preserva a origem por query/formulario, evitando voltar
  // para uma decisao ja resolvida ou para /month (que nao e uma rota valida).
  function safeReviewReturnPath(value) {
    const raw = String(value || '').trim();
    if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || /[\u0000-\u001f\u007f]/.test(raw)) return '';
    if (/%(?:2f|5c|0[0-9a-f]|1[0-9a-f]|7f)/i.test(raw)) return '';
    try {
      const parsed = new URL(raw, 'https://acerttapay.invalid');
      if (parsed.origin !== 'https://acerttapay.invalid') return '';
      const path = parsed.pathname;
      if (path === '/month' || /^\/(?:sharing|notifications|auth)(?:\/|$)/i.test(path)) return '';
      if (/^\/(?:logout|login|lock|setup)(?:\/|$)/i.test(path)) return '';
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    } catch (_) { return ''; }
  }
  function refererReviewReturnPath(req) {
    const raw = String(req.get?.('referer') || '');
    const host = String(req.get?.('host') || '').toLowerCase();
    if (!host || !raw) return '';
    try {
      const parsed = new URL(raw);
      if (!['https:', 'http:'].includes(parsed.protocol) || parsed.host.toLowerCase() !== host) return '';
      return safeReviewReturnPath(`${parsed.pathname}${parsed.search}${parsed.hash}`);
    } catch (_) { return ''; }
  }
  function reviewReturnPath(req, res) {
    const fallback = safeReviewReturnPath(res?.locals?.dashboardHref) || '/';
    const requested = safeReviewReturnPath(req.body?.return_to || req.query?.return_to);
    return requested || refererReviewReturnPath(req) || fallback;
  }
  function continueWithReturn(path, returnTo) {
    return returnTo && returnTo !== '/' ? `${path}${path.includes('?') ? '&' : '?'}return_to=${encodeURIComponent(returnTo)}` : path;
  }
  function sendJsonError(res, error, fallback) {
    const status = ['SHARE_MONTH_CLOSED'].includes(error?.code) ? 423 : 400;
    return res.status(status).json({ ok: false, error: friendly(error, fallback) });
  }

  return {
    duplicatePage(req, res) {
      const vm = service.getPendingDuplicateReviews(req.user.id, Number(req.params.id));
      if (!vm) return res.status(404).send('Revisão não encontrada.');
      return safeRenderView(res, 'sharing-duplicate', { ...vm, backHref: reviewReturnPath(req, res), formatBRLFromCents: deps.formatBRLFromCents });
    },
    resolveDuplicate(req, res) {
      try {
        const decision = String(req.body.decision || '');
        service.resolveDuplicate(req.user.id, Number(req.params.id), decision, Number(req.body.candidate_txn_id || 0) || null);
        setFlash(req, 'success', 'Compra revisada.');
        const nextId = service.getNextDuplicateReviewId(req.user.id);
        const returnTo = reviewReturnPath(req, res);
        return res.redirect(nextId ? continueWithReturn(`/sharing/duplicates/${nextId}`, returnTo) : returnTo);
      } catch (error) {
        setFlash(req, 'error', friendly(error, 'Não foi possível concluir a revisão.'));
        return res.redirect(continueWithReturn(`/sharing/duplicates/${Number(req.params.id)}`, reviewReturnPath(req, res)));
      }
    },
    contestPage(req, res) {
      const vm = service.getPendingContestReviews(req.user.id, String(req.params.groupId || ''));
      if (!vm) return res.status(404).send('Contestação não encontrada.');
      return safeRenderView(res, 'sharing-contest', { ...vm, backHref: reviewReturnPath(req, res), formatBRLFromCents: deps.formatBRLFromCents });
    },
    respondContest(req, res) {
      const groupId = String(req.params.groupId || '');
      try {
        const out = service.respondContest(req.user.id, groupId, String(req.body.action || ''));
        setFlash(req, 'success', out.accepted ? 'Contestação aceita.' : 'Contestação rejeitada.');
        const next = service.getNextContestReviewGroupId(req.user.id);
        const returnTo = reviewReturnPath(req, res);
        return res.redirect(next ? continueWithReturn(`/sharing/contests/${encodeURIComponent(next)}`, returnTo) : returnTo);
      } catch (error) {
        setFlash(req, 'error', friendly(error, 'Não foi possível responder à contestação.'));
        return res.redirect(continueWithReturn(`/sharing/contests/${encodeURIComponent(groupId)}`, reviewReturnPath(req, res)));
      }
    },
    requestResend(req, res) {
      const asyncMode = req.get?.('X-Requested-With') === 'XMLHttpRequest' && req.accepts?.('json');
      try {
        service.requestResend(req.user.id, String(req.params.groupId || ''));
        if (asyncMode) return res.json({ ok: true, message: 'Compra reenviada para aprovação.' });
        setFlash(req, 'success', 'Compra reenviada para aprovação.');
      } catch (error) {
        if (asyncMode) return sendJsonError(res, error, 'Não foi possível reenviar a compra.');
        setFlash(req, 'error', friendly(error, 'Não foi possível reenviar a compra.'));
      }
      return res.redirect(redirectBack(req, '/geral'));
    },
    resendPage(req, res) {
      const vm = service.getPendingResendReviews(req.user.id, String(req.params.groupId || ''));
      if (!vm) return res.status(404).send('Reenvio não encontrado.');
      return safeRenderView(res, 'sharing-resend', { ...vm, backHref: reviewReturnPath(req, res), formatBRLFromCents: deps.formatBRLFromCents });
    },
    respondResend(req, res) {
      const groupId = String(req.params.groupId || '');
      try {
        const out = service.respondResend(req.user.id, groupId, String(req.body.action || ''));
        setFlash(req, 'success', out.accepted ? 'Compra aceita.' : 'Compra recusada.');
        const next = service.getNextResendReviewGroupId(req.user.id);
        const returnTo = reviewReturnPath(req, res);
        return res.redirect(next ? continueWithReturn(`/sharing/resends/${encodeURIComponent(next)}`, returnTo) : returnTo);
      } catch (error) {
        setFlash(req, 'error', friendly(error, 'Não foi possível responder ao reenvio.'));
        return res.redirect(continueWithReturn(`/sharing/resends/${encodeURIComponent(groupId)}`, reviewReturnPath(req, res)));
      }
    },
    contest(req, res) {
      const asyncMode = req.get?.('X-Requested-With') === 'XMLHttpRequest' && req.accepts?.('json');
      try {
        service.contest(req.user.id, Number(req.params.id), String(req.body.scope || 'single'));
        if (asyncMode) return res.json({ ok: true, message: 'Compra contestada.' });
        setFlash(req, 'success', 'Compra contestada.');
      } catch (error) {
        if (asyncMode) return sendJsonError(res, error, 'Não foi possível contestar a compra.');
        setFlash(req, 'error', friendly(error, 'Não foi possível contestar a compra.'));
      }
      return res.redirect(redirectBack(req, '/geral'));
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
      } catch (error) { setFlash(req, 'error', friendly(error, 'Não foi possível salvar o vínculo.')); }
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
