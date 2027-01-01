'use strict';
const { createSocialShareService } = require('../services/socialShare.service');
const { createMonthlyEmailSummaryService } = require('../services/monthlyEmailSummary.service');
const { validateUuid } = require('../pluggy/client');

function registerBackgroundHandlers(queue,deps) {
  const {getUserRecord,isAdminUser,normalizePhoneForWhatsapp,getSettingText,DEFAULT_PHONE_COUNTRY,
    parseMonthYear,buildMonthlyReviewViewModel,buildMonthTransactionsCsvExport,getEmailRuntimeConfig,
    isEmailConfigured,normalizeEmail,buildAppUrl,createEmailDeliveryEvent,finalizeEmailDeliveryEvent,
    getNextEmailAttemptNo,sendEmail,logEmailFlowError,buildEmailTransportLogContext,
    createServerBackup,pluggyL5SchedulerService,financeControlService} = deps;

  queue.register('whatsapp_summary',async ({userId,payload}) => {
    if (!getUserRecord(userId,{includeDeleted:false}) || !isAdminUser(userId))
      throw new Error('BACKGROUND_USER_NOT_AUTHORIZED');
    const service = createSocialShareService({isAdminUser,normalizePhoneForWhatsapp,
      getSettingText,DEFAULT_PHONE_COUNTRY});
    const response = await service.sendWhatsappSummary({userId,body:payload.body});
    if (response.status !== 200 || response.body?.success !== true) {
      const error = new Error('WHATSAPP_SEND_FAILED');
      error.publicMessage = 'Não foi possível confirmar o envio. Confira o WhatsApp antes de tentar novamente.';
      throw error;
    }
    return {message:'Resumo enviado pelo WhatsApp.',result:{href:'/geral'}};
  });

  queue.register('monthly_email',async ({userId,payload}) => {
    const currentUser = getUserRecord(userId,{includeDeleted:false});
    if (!currentUser) throw new Error('BACKGROUND_USER_NOT_FOUND');
    const service = createMonthlyEmailSummaryService({parseMonthYear,buildMonthlyReviewViewModel,
      buildMonthTransactionsCsvExport,getEmailRuntimeConfig,isEmailConfigured,normalizeEmail,
      buildAppUrl,createEmailDeliveryEvent,finalizeEmailDeliveryEvent,getNextEmailAttemptNo,
      sendEmail,logEmailFlowError,buildEmailTransportLogContext,financeControlService});
    await service.sendMonthlySummaryEmail({user:currentUser,
      params:{year:payload.year,month:payload.month},body:payload.body,urlsOverride:payload.urls});
    return {message:'Resumo enviado por e-mail.',result:{href:'/geral'}};
  });

  queue.register('manual_backup',async ({userId}) => {
    if (!getUserRecord(userId,{includeDeleted:false}) || !isAdminUser(userId))
      throw new Error('BACKGROUND_USER_NOT_AUTHORIZED');
    const result = await createServerBackup({triggerKind:'manual',createdByUserId:userId});
    return {message:result.status==='warning'?'Backup salvo. Confira o envio ao Drive.':'Backup concluído.',
      result:{href:'/geral',backupRunId:result.id}};
  });

  queue.register('pluggy_check',async ({userId,payload}) => {
    const itemId = validateUuid(payload.itemId);
    const item = pluggyL5SchedulerService.repo.getItem(userId,itemId);
    if (!getUserRecord(userId,{includeDeleted:false}) || !item || String(item.remote_status||'').toUpperCase()==='DELETED')
      throw new Error('BACKGROUND_PLUGGY_ITEM_UNAVAILABLE');
    const outcome = await pluggyL5SchedulerService.syncAndReconcile(userId,itemId,{
      triggerKind:payload.triggerKind==='initial'?'initial':'manual'});
    return {message:'Atualização concluída.',result:{href:`/pluggy/items/${itemId}`,
      runId:Number(outcome.runId||0)||null}};
  });
}
module.exports = {registerBackgroundHandlers};
