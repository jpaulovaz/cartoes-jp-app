const { createSocialShareService } = require('../services/socialShare.service');

function createSocialShareController(deps = {}) {
  const service = deps.service || createSocialShareService(deps);
  const { safeRenderView, formatBRLFromCents, setFlash } = deps;

  function applyFlash(req, flash) {
    if (flash) setFlash(req, flash.type, flash.message);
  }

  return {
    async renderSharePage(req, res) {
      const result = await service.getSharePage({
        userId: req.user.id,
        params: req.params,
        query: req.query
      });
      if (result.badRequest) return res.status(400).send(result.badRequest);
      return safeRenderView(res, 'share', { ...result.viewModel, formatBRLFromCents });
    },

    async renderWhatsappPage(req, res) {
      const result = await service.getWhatsappPage({
        userId: req.user.id,
        params: req.params,
        query: req.query
      });
      if (result.badRequest) return res.status(400).send(result.badRequest);
      if (result.redirectTo) {
        applyFlash(req, result.flash);
        return res.redirect(result.redirectTo);
      }
      return safeRenderView(res, 'whatsapp', { ...result.viewModel, formatBRLFromCents });
    },

    async sendWhatsappSummary(req, res) {
      if (!deps.jobQueue) {
        const result = await service.sendWhatsappSummary({ userId:req.user.id, body:req.body });
        return res.status(result.status || 200).json(result.body);
      }
      const validated = await service.sendWhatsappSummary({ userId:req.user.id, body:req.body, validateOnly:true });
      if (validated.status !== 200) return res.status(validated.status || 400).json(validated.body);
      try {
        const job = deps.jobQueue.enqueue({
          userId:req.user.id, kind:'whatsapp_summary', scopeKey:`whatsapp:${req.user.id}`,
          payload:{ body:req.body }
        });
        return res.status(202).json({ success:true, accepted:true, jobId:job.id,
          statusUrl:`/background-jobs/${job.id}`, message:'Envio iniciado.' });
      } catch (error) {
        return res.status(error.statusCode || 500).json({ error:error.statusCode === 413
          ? 'A imagem é muito grande para enviar.' : 'Não foi possível iniciar o envio.' });
      }
    }
  };
}

module.exports = {
  createSocialShareController
};
