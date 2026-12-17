'use strict';

const {
  WEBHOOK_HEADER_NAME,
  SIGNATURE_HEADER_NAME,
  PluggyWebhookHttpError,
  createPluggyWebhookService
} = require('../services/pluggyWebhook.service');

function createPluggyWebhookController(deps = {}) {
  const service = deps.service || createPluggyWebhookService(deps);

  return {
    receive(req, res) {
      try {
        if (!Buffer.isBuffer(req.rawBodyBuffer)) {
          throw new PluggyWebhookHttpError('Corpo bruto indisponível para validar a assinatura.', 400, 'RAW_BODY_UNAVAILABLE');
        }

        const result = service.acceptWebhook({
          headerSecret: req.get(WEBHOOK_HEADER_NAME),
          signatureHeader: req.get(SIGNATURE_HEADER_NAME),
          rawBodyBuffer: req.rawBodyBuffer,
          body: req.body
        });

        res.status(202).json({
          ok: true,
          accepted: true,
          duplicate: !!result.duplicate,
          eventId: result.eventId,
          event: result.event
        });

        if (result.scheduleProcessing) service.scheduleProcessing();
        return undefined;
      } catch (error) {
        const status = error instanceof PluggyWebhookHttpError
          ? Number(error.status || 400)
          : 500;
        if (!(error instanceof PluggyWebhookHttpError)) {
          (deps.logger || console).error?.('[pluggy-webhook] Falha ao receber webhook:', error?.message || error);
        }
        return res.status(status).json({
          ok: false,
          error: error?.code || 'PLUGGY_WEBHOOK_FAILED'
        });
      }
    }
  };
}

module.exports = { createPluggyWebhookController };
