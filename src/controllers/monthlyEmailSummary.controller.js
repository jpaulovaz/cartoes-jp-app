const { createMonthlyEmailSummaryService } = require('../services/monthlyEmailSummary.service');

function createMonthlyEmailSummaryController(deps = {}) {
  const service = deps.service || createMonthlyEmailSummaryService(deps);

  function errorPayload(error) {
    const status = Number(error?.statusCode || error?.status || 500);
    const message = error?.publicMessage || error?.message || 'Nao consegui processar esse pedido agora.';
    return {
      status: status >= 400 && status <= 599 ? status : 500,
      body: {
        ok: false,
        success: false,
        code: error?.code || 'MONTHLY_SUMMARY_ERROR',
        message,
        error: message
      }
    };
  }

  return {
    async send(req, res) {
      try {
        if (deps.jobQueue) {
          await service.sendMonthlySummaryEmail({ user:req.user, params:req.params,
            body:req.body, req, validateOnly:true });
          const { year, month } = req.params;
          const job = deps.jobQueue.enqueue({ userId:req.user.id, kind:'monthly_email',
            scopeKey:`monthly_email:${req.user.id}:${year}:${month}`,
            payload: {
              year, month, body:req.body,
              urls: {
                appUrl: deps.buildAppUrl ? deps.buildAppUrl(req,'/geral') : '/geral',
                analyticsUrl: deps.buildAppUrl ? deps.buildAppUrl(req,`/analytics/${year}/${month}`) : `/analytics/${year}/${month}`
              }
            }
          });
          return res.status(202).json({ ok:true, success:true, accepted:true,
            jobId:job.id, statusUrl:`/background-jobs/${job.id}`, message:'Envio iniciado.' });
        }
        const result = await service.sendMonthlySummaryEmail({
          user: req.user, params: req.params, body: req.body, req
        });
        return res.json(result);
      } catch (error) {
        const payload = errorPayload(error);
        return res.status(payload.status).json(payload.body);
      }
    }
  };
}

module.exports = {
  createMonthlyEmailSummaryController
};
