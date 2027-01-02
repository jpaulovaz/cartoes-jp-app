'use strict';
const express = require('express');
const crypto = require('crypto');
const { recordTouchedPurchases, recordNoPurchaseMutation } = require('../sharing/requestReconciliation');
const { createRepository } = require('./repository');
const { createLinkService } = require('./links');
const { makeClient, validateUuid, safeError } = require('./client');
const { registerItem, syncItem } = require('./collector');
const { masterKey } = require('./crypto');
const { createPolicyService, policyReferenceMonth } = require('./policy-l3');
const { createPreviewService } = require('./preview-l3');
const { createFinanceService } = require('./finance-l4');
const { createL5Service } = require('./sync-l5');
const { createShareService } = require('./sharing-l5-2');
const { createDuplicateService } = require('./duplicates-fin07b1');
const { createOpenFinanceDirectory } = require('./openfinance-directory');
const { fold } = require('./institution-resolver');
const { createPluggyWebhookConfigService } = require('../services/pluggyWebhookConfig.service');
const { createBankAccountsService } = require('../services/bankAccounts.service');
const { createItemIdReplacementService, TTL_MS } = require('./item-id-replacement');
const {createItemIdReviewService}=require('./item-id-review-v814');
const {createItemReplacementOperations}=require('./item-replacement-operations-v8141');
const {createReconnectionImportService}=require('./reconnection-import-v8145');

const messages = {
  HTTP_400: 'Solicitacao rejeitada pela Pluggy.',
  HTTP_401: 'Credenciais Pluggy invalidas ou expiradas.',
  HTTP_403: 'A Pluggy negou o acesso a esta conexao. Confira a autorizacao e as credenciais.',
  HTTP_404: 'Conexao nao encontrada com este Item ID.',
  HTTP_429: 'Limite temporario de consultas Pluggy atingido. Tente novamente mais tarde.',
  HTTP_500: 'Servico Pluggy indisponivel. O snapshot anterior permanece intacto.',
  HTTP_503: 'Servico Pluggy indisponivel. O snapshot anterior permanece intacto.',
  ITEM_NOT_READY: 'A conexao ainda nao esta totalmente atualizada na Pluggy. Os dados anteriores foram preservados.',
  AUTHORIZATION_EXPIRED: 'Autorizacao Open Finance expirada. Renove no Meu Pluggy.',
  SYNC_ALREADY_RUNNING: 'Ja existe uma consulta em andamento para esta conexao.',
  CREDENTIALS_NOT_CONFIGURED: 'Cadastre e ative as credenciais antes de conectar.',
  INVALID_ITEM_ID: 'Informe um Item ID UUID valido.',
  MISMATCH_ITEM: 'O Item ID retornado pela Pluggy e diferente do solicitado.',
  ITEM_ALREADY_LINKED: 'Este Item ID já é usado por uma conexão cadastrada.',
  PREVIEW_STALE: 'A conexão mudou após a validação. Valide novamente antes de substituir.',
  REVALIDATION_REQUIRED: 'A validacao nao foi concluida. Nenhuma alteracao foi realizada.',
  WORKER_INTERRUPTED: 'A operacao foi interrompida. Confira o estado da conexao e valide novamente.',
  WORKER_START_FAILED: 'Nao foi possivel iniciar a substituicao. Confira o estado antes de tentar novamente.',
  WORKER_FAILED: 'A operacao nao foi concluida. Confira o estado antes de validar novamente.',
  BACKUP_INTEGRITY_FAILED: 'O backup nao passou na verificacao de integridade. A troca nao foi aplicada.',
  MIGRATION_REQUIRED: 'Execute npm run migrate antes de substituir o Item ID.',
  ACTIVE_OPERATION: 'Aguarde a conclusão das consultas ou tarefas pendentes.',
  BACKUP_NOT_AVAILABLE: 'Não foi possível gerar o backup SQLite consistente; nada foi alterado.',
  BACKUP_EMPTY: 'O backup SQLite não foi confirmado; nada foi alterado.',
  SQLITE_INTEGRITY_FAILED: 'A integridade do banco não foi confirmada; operação desfeita.',
  ALIAS_CONFLICT: 'O novo Item reutiliza um identificador associado a outra conta ou transação. Nenhum dado foi alterado.',
  REVIEW_INVALID_DECISION: 'Decisão de revisão inválida.',
  REVIEW_CONFIRM_REQUIRED: 'Confirme a decisão antes de continuar.',
  REVIEW_INVALID_SCOPE: 'Seleção de revisão inválida.',
  REVIEW_INVALID_SELECTION: 'Existem registros repetidos na seleção.',
  REVIEW_EMPTY_SELECTION: 'Selecione pelo menos uma transação elegível.',
  REVIEW_TOO_MANY: 'Há muitas pendências para esta operação. Faça lotes menores.',
  REVIEW_UNSAFE_BATCH: 'Esta ação em lote não é permitida para o grupo selecionado.',
  REVIEW_DUPLICATE_SUSPECTED: 'Existe compra local ou histórico ambíguo na seleção. Confira os registros antes de importar.',
  REVIEW_STALE: 'As pendências ou as compras locais mudaram. Recarregue a revisão antes de confirmar.',
  REVIEW_NOT_PENDING: 'A transação não está mais aguardando revisão.',
  REVIEW_ALREADY_LINKED: 'Esta transação já foi vinculada a um registro local.',
  IMPORT_SELECTION_INVALID: 'Selecione até 250 compras autorizadas, sem repetições.',
  IMPORT_CONFIRM_REQUIRED: 'Confirme o lote antes de iniciar a importação.',
  IMPORT_REPLACEMENT_REQUIRED: 'Esta instituição não possui reconexão substituída.',
  IMPORT_ITEM_DELETED: 'A conexão atual não está disponível na Pluggy.',
  IMPORT_ALREADY_RUNNING: 'Já existe um lote de importação em andamento.',
  IMPORT_STALE: 'O Item ID ou a seleção mudou. Atualize a página antes de continuar.',
  IMPORT_NOT_APPROVED: 'A seleção contém lançamentos que não foram autorizados como novos.',
  IMPORT_CARD_UNLINKED: 'Associe um cartão local ativo antes de importar.',
  IMPORT_ALREADY_SUPPRESSED: 'Há lançamentos excluídos ou bloqueados anteriormente; não serão recriados.',
  IMPORT_INTERRUPTED: 'A execução foi interrompida. Consulte o relatório antes de reenviar.',
  ITEM_REPLACEMENT_REVIEW_REQUIRED: 'Revise as transações pendentes antes de reativar a sincronização ou mudar a política.',
  ITEM_REPLACEMENT_PAUSED: 'Consultas pausadas. Reative as consultas desta instituição antes de salvar a configuração de importação.',
  NETWORK_OR_PARSE_ERROR: 'Falha na consulta. Confira a internet e tente novamente. Dados anteriores preservados.',
  TIMEOUT: 'A Pluggy demorou para responder. Os dados anteriores foram preservados.',
  ACCOUNT_NOT_FOUND: 'A conta nao pertence a esta conexao ou nao esta mais disponivel.',
  CARD_NOT_FOUND: 'Selecione um cartao ativo da sua carteira.',
  CARD_ALREADY_EXISTS: 'Ja existe um cartao com esse nome. Selecione-o na lista.',
  PERSON_ALREADY_EXISTS: 'Essa pessoa ja esta cadastrada. Selecione-a na lista.',
  PERSON_NOT_FOUND: 'Selecione uma pessoa ativa da sua lista.',
  PERSON_REQUIRES_CARD_CLASSIFICATION: 'Para atribuir uma pessoa, marque primeiro Cartão de compra. Nenhuma alteração foi salva.',
  INVALID_REFERENCE: 'A identificacao selecionada e invalida.',
  INVALID_DAY: 'Informe um dia entre 1 e 31 ou deixe em branco.',
  INVALID_BRAND: 'Bandeira invalida. Selecione uma das opcoes.',
  INVALID_NAME: 'Informe um nome valido (ate 90 caracteres).',
  INSTITUTION_NAME_INVALID: 'Informe um nome válido para a instituição (até 120 caracteres).',
  INSTITUTION_DIRECTORY_INVALID: 'Selecione uma instituição válida do Diretório Open Finance.',
  INVALID_ENDING: 'Informe exatamente quatro digitos do final.',
  ENDING_ALREADY_EXISTS: 'Este final ja foi detectado ou cadastrado para a conta.',
  ENDING_NOT_FOUND: 'Esse final nao pertence a conta selecionada.',
  ENDING_BATCH_INCOMPLETE: 'Recarregue a pagina antes de salvar os cartoes. A lista de finais mudou.',
  INVALID_CLASSIFICATION: 'Selecione uma classificacao valida.',
  L3_MONTH_INVALID: 'Informe um mês válido no formato AAAA-MM.',
  L3_SCOPE_INVALID: 'Abrangencia de importacao invalida.',
  L3_MODE_INVALID: 'Modalidade de importacao invalida.',
  L3_ITEM_NOT_FOUND: 'Conexao Pluggy nao encontrada.',
  L3_SNAPSHOT_REQUIRED: 'Execute Verificar agora com sucesso antes de configurar a importacao.',
  L3_POLICY_REQUIRED: 'Salve a politica de importacao antes de revisar transações.',
  L3_TXN_NOT_FOUND: 'Transação remota inexistente ou não pertence a esta instituição.',
  L3_DECISION_INVALID: 'Escolha de revisao invalida.',
  L3_CANNOT_INCLUDE: 'Associe o cartão, classifique o final e verifique o mês da fatura antes de selecionar esta transação.',
  L3_PREVIEW_STALE: 'A transacao ou a previa mudou desde a abertura da pagina. Recarregue e tente novamente.',
  L4_NOT_APPROVED: 'Confirme novamente a previa atual antes de executar a importacao financeira.',
  L4_CONFIRM_REQUIRED: 'Marque a confirmação explícita antes de gravar transações.',
  L4_RESTORE_FAILED: 'Não foi possível restaurar a transação excluída.',
  L4_SOURCE_NOT_FOUND: 'A transação não existe mais no último snapshot da Pluggy.',
  L4_SOURCE_BLOCKED: 'Revise o cartao, classificacao ou fatura antes de restaurar.',
  L4_CLOSED_MONTH: 'A fatura esta fechada e nao admite exclusao nesta etapa.',
  L4_DELETE_FAILED: 'Falha ao excluir a transação individual; nenhuma alteração parcial foi salva.',
  L5_ITEM_SYNC_TOGGLE_FAILED: 'Nao foi possivel alterar o agendamento desta conexao.',
  L5_POLICY_ACTIVATION_FAILED: 'A importacao ocorreu, mas a ativacao da rotina automatica nao foi concluida.',
  RECONCILE_FAILED: 'A coleta foi concluida, mas a conciliacao financeira falhou. O snapshot integro foi preservado para nova tentativa.',
  SHARE_RECIPIENT_TXN_MISSING: 'A compra vinculada a um compartilhamento nao foi encontrada no AcerttaPay. A consulta automatica foi pausada; revise o vinculo antes de reativar.',
  LOCAL_INTEGRITY_CONSTRAINT: 'A coleta Pluggy terminou, mas uma restricao local do SQLite impediu a conciliacao. A consulta automatica foi pausada para proteger os dados.',
  L5_ACTIVATION_CONFIRM_REQUIRED: 'Confirme explicitamente a ativacao desta politica.',
  L5_ACTIVATION_STALE: 'A previa mudou. Confirme novamente a previa atual antes de ativar a rotina.',
  L52_ACCOUNT_NOT_FOUND: 'Conta Pluggy não encontrada.',
  L52_CARD_LINK_REQUIRED: 'Vincule primeiro esta conta a um cartão ativo do AcerttaPay.',
  L52_ACTIVE_FRIEND_REQUIRED: 'O compartilhamento só pode ser enviado para uma amizade ativa em Minha Rede.',
  L52_ENDING_REQUIRED: 'Escolha um final de cartão válido.',
  L52_ENDING_PERSON_REQUIRED: 'O compartilhamento precisa estar ligado ao final e à pessoa configurada nesse cartão.',
  L52_SHARE_ALREADY_ACTIVE: 'Este cartão já está compartilhado com essa pessoa.',
  L52_SCOPE_INVALID: 'Escolha uma abrangência válida para o compartilhamento.',
  L52_MONTH_INVALID: 'Informe um mês válido no formato AAAA-MM.',
  L52_REFERENCE_REQUIRED: 'Informe a fatura de referência ou configure o dia de fechamento do cartão.',
  L52_SHARE_NOT_FOUND: 'Compartilhamento não encontrado.',
  L52_SHARE_NOT_PENDING: 'Este convite não está mais aguardando resposta.',
  L52_SHARE_NOT_ACTIVE: 'Este compartilhamento não está ativo.',
  L52_ACTION_INVALID: 'Ação de compartilhamento inválida.',
  SHARED_CARD_REQUIRED: 'Escolha em qual cartão seu este compartilhamento deve entrar.',
  SHARED_CARD_NAME_INVALID: 'Informe um nome válido para o novo cartão.',
  SHARED_CARD_ALREADY_EXISTS: 'Já existe um cartão com esse nome. Selecione-o na lista.',
  DUPLICATE_CASE_NOT_FOUND: 'Essa possível duplicidade não está mais disponível.',
  DUPLICATE_CASE_NOT_OPEN: 'Essa possível duplicidade já foi resolvida.',
  DUPLICATE_DECISION_INVALID: 'Escolha uma ação válida para essa possível duplicidade.',
  DUPLICATE_IMPORT_BLOCKED: 'A transação continua bloqueada por outra regra financeira. Ela permaneceu na fila para revisão.',
  DUPLICATE_OVERWRITE_TARGET_INVALID: 'Selecione uma compra manual compatível para substituir.',
  DUPLICATE_OVERWRITE_UNSAFE: 'Não é seguro substituir esta compra. Confira mês da fatura, parcelas, divisões e vínculos.',
  LOCAL_SHARE_CARD_NOT_FOUND: 'Selecione um cartão local ativo.',
  LOCAL_SHARE_FRIEND_REQUIRED: 'O destinatário deve estar vinculado a uma amizade ativa.',
  LOCAL_SHARE_LEGACY_ACTIVE: 'Encerre primeiro o compartilhamento antigo por final do cartão.',
  LOCAL_SHARE_NOT_PENDING: 'Este convite já foi respondido.',
  LOCAL_SHARE_NOT_FOUND: 'Compartilhamento não encontrado ou já encerrado.',
  LOCAL_SHARE_RECIPIENT_CARD_REQUIRED: 'Escolha um cartão local para receber as compras.',
  LOCAL_SHARE_CARD_NAME_INVALID: 'Informe um nome válido e ainda não utilizado para o cartão.',
  LOCAL_SHARE_ENTRY_NOT_PENDING: 'Esta compra não está mais aguardando revisão.',
  LOCAL_SHARE_SOURCE_NOT_ELIGIBLE: 'Esta compra não está mais atribuída ao destinatário.',
  LOCAL_SHARE_OVERWRITE_UNSAFE: 'A compra escolhida não pode ser substituída com segurança.',
  LOCAL_SHARE_MONTH_CLOSED: 'O mês está fechado. Não é possível modificar essa compra.',
  LOCAL_SHARE_DECISION_INVALID: 'Escolha uma decisão válida para esta compra.'
};
function friendly(error) {
  const code = error?.code && messages[error.code] ? error.code : safeError(error);
  return messages[code] || 'Não foi possível concluir a operação. Nenhuma transação do AcerttaPay foi alterada.';
}
function createCsrfToken(req) {
  if (!req.session.pluggyCsrfToken) req.session.pluggyCsrfToken = crypto.randomBytes(32).toString('hex');
  return req.session.pluggyCsrfToken;
}
function csrfCheck(req,res,next) {
  const expected=Buffer.from(String(req.session?.pluggyCsrfToken||''),'utf8');
  const received=Buffer.from(String(req.body?._csrf||''),'utf8');
  if (expected.length!==64 || received.length!==expected.length || !crypto.timingSafeEqual(expected,received)) {
    return res.status(403).send('Formulario expirado. Recarregue a pagina e tente novamente.');
  }
  next();
}
function createPluggyRouter({db,ensureAuthenticated,setFlash,safeRenderView,fetchImpl,directoryFetchImpl,onNewTransactions,onDuplicateCases,onTransactionChanges,notifyShareEvent,notifySharedTransactionEvent,shareService,duplicateService,localCardSharingService=null,purchaseSharingService=null,resolvePurchaseCategoryId=null,bankAccountService=null,jobQueue=null}={}) {
  const duplicates=duplicateService||createDuplicateService(db,{onNewCases:onDuplicateCases});
  const shares=shareService||createShareService(db,{notifyShareEvent,notifySharedTransactionEvent,duplicateService:duplicates,resolvePurchaseCategoryId});
  const bankAccounts=bankAccountService||createBankAccountsService({db,...(fetchImpl?{fetchImpl}:{} )});
  const l5=createL5Service(db,{...(fetchImpl?{fetchImpl}:{}),...(directoryFetchImpl!==undefined?{directoryFetchImpl}:{}),...(onNewTransactions?{onNewTransactions}:{}),...(onTransactionChanges?{onTransactionChanges}:{}),onDuplicateCases,duplicateService:duplicates,shareService:purchaseSharingService||shares,resolvePurchaseCategoryId,bankAccountService:bankAccounts});
  const repo=l5.repo;
  const directory=createOpenFinanceDirectory(repo,{fetchImpl:directoryFetchImpl===undefined?global.fetch:directoryFetchImpl});
  const links=createLinkService(db);
  const policies=l5.policies;
  const previewer=l5.previewer;
  const finance=l5.finance;
  const router=express.Router();
  router.use(ensureAuthenticated);
  router.use((req,res,next)=>{
    res.set('Cache-Control','no-store, private');
    res.locals.pluggyCSRF=createCsrfToken(req);
    next();
  });
  // GET-only progressive tab rendering. Normal links return the full page;
  // the authenticated tab loader can request just its HTML panel.
  function renderTabPage(req,res,view,locals,tab,startedAt) {
    const fragment=req.get('X-Requested-With')==='AcerttaPay-Pluggy-Tabs';
    const elapsedMs=Number(process.hrtime.bigint()-startedAt)/1e6;
    res.set('Server-Timing',`pluggy-data;dur=${elapsedMs.toFixed(1)}`);
    if (fragment) {
      res.vary('X-Requested-With');
      res.set('X-AcerttaPay-Tab-Fragment',tab);
      res.set('Cache-Control','no-store, private');
    }
    return safeRenderView(res,view,{...locals,tabOnly:fragment});
  }
  const clientOpts={...(fetchImpl?{fetchImpl}:{}),...(directoryFetchImpl!==undefined?{directoryFetchImpl}:{})};
  const itemChanger=createItemIdReplacementService({db,repo,clientOptions:clientOpts});
  // Other Pluggy pages must remain available if a deployment missed the
  // additive migration. Item replacement itself fails closed until migrated.
  const itemOperations=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_item_replacement_operations'").get()
    ? createItemReplacementOperations({db}):null;
  const itemReview=createItemIdReviewService(db,repo);
  const importApproved=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_reconnection_import_jobs'").get()
    ? createReconnectionImportService({db,repo,finance,fetchOptions:clientOpts,
        onImported:({userId,itemId,report})=>{
          if(duplicates){
            const newCases=report.created?duplicates.scanOwnerImported(userId,itemId,{notify:false}):0;
            if(newCases||report.duplicate_new)duplicates.emitNewCases(userId,newCases+Number(report.duplicate_new||0));
            if(report.created)duplicates.scanRecipientSharesForOwner(userId,itemId,{notify:true});
          }
          if(report.created)(purchaseSharingService||shares)?.syncRecipientProjectionsForOwner?.(userId,itemId,
            {notifyDuplicates:true,source:'reconnect_import'});
        }}) : null;
  const redirectAccount=(itemId,accountId)=>`/pluggy/items/${itemId}/accounts/${accountId}`;
  function itemFor(req) {
    const itemId=validateUuid(req.params.itemId);
    return [itemId,repo.getItem(req.user.id,itemId)];
  }
  function itemAccountFor(req) {
    const [itemId,item]=itemFor(req);
    if (!item) return null;
    const accountId=validateUuid(req.params.accountId);
    const account=links.getAccount(req.user.id,itemId,accountId);
    return account ? {item,itemId,account,accountId} : null;
  }
  function withAccountAction(action) {
    return (req,res)=>{
      let refs;
      try { refs=itemAccountFor(req); } catch (_) { refs=null; }
      if (!refs) return res.status(404).send('Conta nao encontrada.');
      try { action(req,refs); }
      catch(error) { setFlash(req,'error',friendly(error)); }
      return res.redirect(redirectAccount(refs.itemId,refs.accountId));
    };
  }

  const isActiveDirectoryValue=(value)=>!value||String(value).toLowerCase()==='active';
  async function ensureDirectoryFresh(){
    const meta=repo.openFinanceDirectoryMeta();
    if(meta?.expires_at && Date.parse(meta.expires_at)>Date.now() && repo.listOpenFinanceDirectoryOrganisations().length)return true;
    return directory.refreshDirectory();
  }
  function directorySearchResults(query){
    const q=fold(query||'');
    const rows=[];
    const seen=new Set();
    for(const organisation of repo.listOpenFinanceDirectoryOrganisations()){
      if(!isActiveDirectoryValue(organisation.status))continue;
      const legal=String(organisation.registeredName||organisation.legalEntityName||organisation.organisationName||'').trim();
      const orgName=String(organisation.organisationName||'').trim();
      const registration=String(organisation.registrationNumber||'').replace(/\D/g,'');
      for(const server of organisation.authorisationServers||[]){
        if(!isActiveDirectoryValue(server.status) || !server.id || seen.has(server.id))continue;
        const friendly=String(server.friendlyName||'').trim();
        if(!friendly)continue;
        const haystack=fold([friendly,legal,orgName,registration].join(' '));
        if(q && !haystack.includes(q))continue;
        const friendlyFold=fold(friendly),legalFold=fold(legal);
        let rank=0;
        if(q){
          if(friendlyFold===q)rank+=100;
          else if(friendlyFold.startsWith(q))rank+=70;
          else if(friendlyFold.includes(q))rank+=45;
          if(legalFold.startsWith(q))rank+=20;
          if(registration.startsWith(String(query||'').replace(/\D/g,'')) && /\d/.test(String(query||'')))rank+=30;
        }
        seen.add(server.id);
        rows.push({
          authorisationServerId:String(server.id),organisationId:String(organisation.organisationId||''),registrationNumber:registration,
          friendlyName:friendly,legalName:legal,logoAvailable:!!server.logoUrl,rank
        });
      }
    }
    return rows.sort((a,b)=>b.rank-a.rank||a.friendlyName.localeCompare(b.friendlyName,'pt-BR')).slice(0,30);
  }

  router.get('/directory/search',async(req,res)=>{
    const query=String(req.query.q||'').trim().slice(0,100);
    try{await ensureDirectoryFresh();}catch(_){}
    const results=directorySearchResults(query).map(row=>({...row,logoPath:`/pluggy/directory/logo/${encodeURIComponent(row.authorisationServerId)}`}));
    return res.json({results});
  });

  router.get('/directory/logo/:serverId',async(req,res)=>{
    const serverId=String(req.params.serverId||'').trim();
    if(!serverId||serverId.length>120)return res.status(404).end();
    let candidate=repo.findOpenFinanceAuthorisationServer(serverId);
    if(!candidate){try{await ensureDirectoryFresh();candidate=repo.findOpenFinanceAuthorisationServer(serverId);}catch(_){}}
    if(!candidate?.logoUrl)return res.status(404).end();
    try{await directory.ensureLogo(candidate.logoUrl);}catch(_){}
    const cached=repo.getInstitutionLogoCache(candidate.logoUrl);
    if(!cached?.body)return res.status(404).end();
    res.set('Content-Type',cached.content_type||'application/octet-stream');
    res.set('Cache-Control','private, max-age=86400');
    res.set('X-Content-Type-Options','nosniff');
    res.set('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'");
    return res.send(Buffer.from(cached.body));
  });

  router.get('/',(req,res)=>{
    const keyReady=(()=>{try{masterKey();return true;}catch(_){return false;}})();
    const pluggyItems=repo.listItems(req.user.id);
    const shareCenter=purchaseSharingService?purchaseSharingService.getPluggyShareCenter(req.user.id):{rules:[]};
    return safeRenderView(res,'pluggy',{
      title:'AcerttaPay | Pluggy',keyReady,
      pluggyCredentials:repo.credentialsStatus(req.user.id),pluggyItems,
      overviews:Object.fromEntries(pluggyItems.map(i=>[i.item_id,links.itemOverview(req.user.id,i.item_id)])),
      purchaseShareRuleCount:(shareCenter.rules||[]).length,
      duplicateCases:duplicates.listOpen(req.user.id),
      openDuplicateReview:String(req.query.duplicidades||'')==='1',
      openAddInstitution:String(req.query.adicionar||'')==='1'
    });
  });
  router.post('/credentials',csrfCheck,async(req,res)=>{
    recordNoPurchaseMutation(req);
    const userId=req.user.id,clientId=String(req.body.client_id||'').trim(),secret=String(req.body.client_secret||'').trim();
    if(clientId.length<8||clientId.length>180||secret.length<8||secret.length>1000){
      setFlash(req,'error','Informe Client ID e Client Secret válidos.');return res.redirect('/settings#pluggy');
    }
    try { masterKey(); const api=makeClient(clientId,secret,clientOpts);await api.auth();repo.saveCredentials(userId,clientId,secret);
      setFlash(req,'success','Credenciais validadas e armazenadas de forma criptografada.'); }
    catch(error) {setFlash(req,'error',friendly(error));}
    return res.redirect('/settings#pluggy');
  });
  router.post('/credentials/toggle',csrfCheck,(req,res)=>{
    recordNoPurchaseMutation(req);
    const enabled=req.body.enabled==='1',changed=repo.setEnabled(req.user.id,enabled);
    setFlash(req,changed?'success':'error',changed?(enabled?'Pluggy ativado.':'Pluggy pausado.'):'Cadastre as credenciais primeiro.');
    return res.redirect('/settings#pluggy');
  });
  router.post('/credentials/remove',csrfCheck,(req,res)=>{
    recordNoPurchaseMutation(req);
    const confirmed=String(req.body.confirm_remove||'')==='1';
    if(!confirmed){
      setFlash(req,'error','Confirme a remoção das credenciais antes de continuar.');
      return res.redirect('/settings#pluggy');
    }
    const changed=repo.removeCredentials(req.user.id);
    setFlash(req,changed?'success':'error',changed
      ? 'Credenciais Pluggy removidas. As consultas foram interrompidas; conexões, transações importadas e histórico foram preservados.'
      : 'Nenhuma credencial Pluggy estava configurada.');
    return res.redirect('/settings#pluggy');
  });
  router.post('/items',csrfCheck,async(req,res)=>{
    let itemId;
    try{itemId=validateUuid(req.body.item_id);}catch(error){setFlash(req,'error',friendly(error));return res.redirect('/pluggy?adicionar=1');}
    try {
      if(repo.findCurrentItemByRemoteId(req.user.id,itemId)){
        throw Object.assign(new Error('ITEM_ALREADY_LINKED'),{code:'ITEM_ALREADY_LINKED'});
      }
      const registered=await registerItem(repo,req.user.id,itemId,clientOpts);
      const bankDiscovery=bankAccounts.discoverAccounts(req.user.id,itemId,registered.accounts||[],registered.metadataWarning?{error:registered.metadataWarning}:{});
      if (jobQueue) {
        try {
          jobQueue.enqueue({ userId:req.user.id, kind:'pluggy_check',
            scopeKey:`pluggy:${req.user.id}:${itemId}`, payload:{ itemId, triggerKind:'initial' } });
          recordNoPurchaseMutation(req); // A fila executa a conciliação, não esta resposta HTTP.
          setFlash(req,'success','Instituição adicionada. Atualização iniciada.');
        } catch (error) {
          setFlash(req,'error','Instituição adicionada. Não foi possível iniciar a atualização.');
        }
      } else {
        try{
          const first=await l5.syncAndReconcile(req.user.id,itemId,{triggerKind:'initial'});
          recordNoPurchaseMutation(req); // O serviço já reconciliou os IDs afetados.
          setFlash(req,'success',`Instituição adicionada e primeira consulta concluida: ${first.accounts} conta(s), ${first.bills} fatura(s) e ${first.transactions} transação(ões). Configure os vinculos dos cartoes antes de definir como importar.`);
        }catch(syncError){
          setFlash(req,'error',`Instituição adicionada, mas a primeira consulta nao pode ser concluida. ${friendly(syncError)} A conexão foi preservada. Selecione Verificar agora para tentar novamente.`);
        }
      }
      return res.redirect(`/pluggy/items/${itemId}${bankDiscovery.available?'?bank=available':''}`);
    }catch(error){setFlash(req,'error',friendly(error));return res.redirect('/pluggy?adicionar=1');}
  });
  router.post('/items/:itemId/check',csrfCheck,async(req,res)=>{
    let itemId;
    try{itemId=validateUuid(req.params.itemId);}catch(_){return res.status(404).send('Conexao nao encontrada.');}
    const currentItem=repo.getItem(req.user.id,itemId);
    if(!currentItem)return res.status(404).send('Conexao nao encontrada.');
    if(itemOperations?.active(req.user.id,itemId)){
      setFlash(req,'error','Uma substituicao de Item ID esta em andamento. Aguarde a conclusao antes de consultar a Pluggy.');
      return res.redirect(`/pluggy/items/${itemId}`);
    }
    if(String(currentItem.remote_status||'').toUpperCase()==='DELETED'){
      setFlash(req,'error','Esta instituição foi desativada na Pluggy. O histórico foi preservado, mas novas consultas não estão disponíveis para este Item ID.');
      return res.redirect(`/pluggy/items/${itemId}`);
    }
    if (jobQueue) {
      try {
        const job = jobQueue.enqueue({ userId:req.user.id, kind:'pluggy_check',
          scopeKey:`pluggy:${req.user.id}:${itemId}`, payload:{ itemId, triggerKind:'manual' } });
        recordNoPurchaseMutation(req); // Enfileirar não altera compras locais.
        setFlash(req,'success',job.status==='done'?'Atualização já concluída.':job.reused?'Atualização em andamento.':'Atualização iniciada.');
      } catch (error) {setFlash(req,'error','Não foi possível iniciar a atualização.');}
    } else {
      try {const s=await l5.syncAndReconcile(req.user.id,itemId,{triggerKind:'manual'});
        recordNoPurchaseMutation(req); // Já tratado pela reconciliação do L5.
        const financeText=(s.imported||s.updated||s.confirmed||s.removed||s.review)
          ? ` Financeiro: ${s.imported||0} nova(s), ${s.updated||0} atualizada(s), ${s.confirmed||0} confirmada(s), ${s.removed||0} removida(s) e ${s.review||0} pendencia(s) para revisao.`
          : ' Nenhuma alteracao financeira foi necessaria.';
        setFlash(req,'success',`Consulta concluída: ${s.accounts} conta(s), ${s.bills} fatura(s), ${s.transactions} transação(ões).${financeText}`);
      }catch(error){setFlash(req,'error',friendly(error));}
    }
    return res.redirect(`/pluggy/items/${itemId}`);
  });
  router.post('/items/:itemId/sync/toggle',csrfCheck,(req,res)=>{
    // Em testes legados, este handler e executado isoladamente via vm.
    if (typeof recordNoPurchaseMutation === 'function') recordNoPurchaseMutation(req);
    let itemId,item;
    try{[itemId,item]=itemFor(req);}catch(_){return res.status(404).send('Conexao nao encontrada.');}
    if(!item)return res.status(404).send('Conexao nao encontrada.');
    if(itemOperations?.active(req.user.id,itemId)){
      setFlash(req,'error','A substituicao de Item ID precisa terminar antes de reativar a sincronizacao.');
      return res.redirect(`/pluggy/items/${itemId}`);
    }
    if(String(item.remote_status||'').toUpperCase()==='DELETED'){
      setFlash(req,'error','Esta instituição foi desativada na Pluggy e não pode retomar consultas com este Item ID.');
      return res.redirect(`/pluggy/items/${itemId}`);
    }
    try{
      const enabled=req.body.enabled==='1';
      l5.setItemAutoSync(req.user.id,itemId,enabled);
      setFlash(req,'success',enabled?'Consultas automáticas desta instituição retomadas.':'Consultas automáticas desta instituição pausadas. A opção Verificar agora permanece disponível.');
    }catch(error){setFlash(req,'error',friendly(error));}
    return res.redirect(req.body?.return_to==='importacao'
      ? `/pluggy/items/${itemId}/importacao` : `/pluggy/items/${itemId}`);
  });

  // Item ID replacement lives in the existing institution edit modal. Validation
  // is read-only and never registers a second Item or changes financial rows.
  router.post('/items/:itemId/item-id/preview',csrfCheck,async(req,res)=>{
    recordNoPurchaseMutation(req);
    let itemId,newId;
    try{[itemId]=itemFor(req);newId=validateUuid(req.body?.new_item_id);
      if(!repo.getItem(req.user.id,itemId))return res.status(404).json({ok:false,error:'Conexão não encontrada.'});
    }catch(_){return res.status(400).json({ok:false,error:'Informe um Item ID válido.'});}
    // One remote validation every 10s per session; the REST API can be expensive.
    const last=req.session?.pluggyItemPreviewAttempt||0;
    if(Date.now()-last<10000)return res.status(429).json({ok:false,error:'Aguarde alguns segundos antes de validar novamente.'});
    req.session.pluggyItemPreviewAttempt=Date.now();
    req.session.pluggyItemChange=null;
    try{
      if(!itemOperations)return res.status(503).json({ok:false,error:messages.MIGRATION_REQUIRED});
      if(itemOperations?.active(req.user.id,itemId))return res.status(409).json({ok:false,error:'Uma substituicao ja esta em andamento nesta instituicao.'});
      const plan=await itemChanger.preview(req.user.id,itemId,newId);
      let token=null;
      if(plan.ok){
        token=crypto.randomBytes(32).toString('hex');
        req.session.pluggyItemChange={userId:req.user.id,itemId,newId,token,
          expiresAt:Date.now()+TTL_MS,localEvidenceSha:plan.localEvidenceSha,
          remoteEvidenceSha:plan.remoteEvidenceSha,oldRemoteItemId:plan.oldRemoteItemId};
      }
      return res.status(plan.ok?200:409).json({ok:plan.ok,blockers:plan.blockers,counts:plan.counts,
        verifiedAccounts:plan.accountsVerified,verifiedBills:plan.billsVerified,
        verifiedTransactions:plan.transactionsVerified,review:plan.review,token});
    }catch(err){return res.status(503).json({ok:false,error:friendly(err)});}
  });

  // Always return the operation state from persisted SQLite, not a session
  // token or a response tied to the long-running reconciliation.
  router.get('/items/:itemId/item-id/operation/latest',(req,res)=>{
    try {
      if(!itemOperations)return res.status(503).json({ok:false,error:messages.MIGRATION_REQUIRED});
      const itemId=validateUuid(req.params.itemId);
      return res.json({ok:true,operation:itemOperations.latest(req.user.id,itemId)});
    }catch(e){return res.status(404).json({ok:false,error:friendly(e)});}
  });
  router.get('/items/:itemId/item-id/operation/:operationId',(req,res)=>{
    try {
      if(!itemOperations)return res.status(503).json({ok:false,error:messages.MIGRATION_REQUIRED});
      const itemId=validateUuid(req.params.itemId);
      const operationId=validateUuid(req.params.operationId);
      const operation=itemOperations.get(req.user.id,itemId,operationId);
      if(!operation)return res.status(404).json({ok:false,error:'Operacao nao encontrada.'});
      return res.json({ok:true,operation});
    }catch(e){return res.status(404).json({ok:false,error:friendly(e)});}
  });

  router.post('/items/:itemId/item-id/commit',csrfCheck,(req,res)=>{
    let itemId;
    const wantsJson=req.get('accept')?.includes('application/json');
    const finishError=(message,status=409)=>{
      if(wantsJson)return res.status(status).json({ok:false,error:message});
      setFlash(req,'error',message);
      return res.redirect(`/pluggy/items/${itemId}`);
    };
    try{itemId=validateUuid(req.params.itemId);}catch(_){return res.status(404).send('Conexao nao encontrada.');}
    if(!itemOperations)return finishError(messages.MIGRATION_REQUIRED,503);
    // Only a short, authenticated and explicitly confirmed request can enqueue
    // work. The worker is independent of the browser / reverse proxy lifetime.
    const state=req.session?.pluggyItemChange;
    const valid=state&&Number(state.userId)===Number(req.user.id)&&state.itemId===itemId&&
      state.expiresAt>Date.now()&&req.body?.confirm_phrase==='SUBSTITUIR'&&req.body?.confirm_change==='yes'&&
      typeof req.body?.token==='string'&&req.body.token.length===64&&
      crypto.timingSafeEqual(Buffer.from(state.token),Buffer.from(req.body.token));
    if(!valid)return finishError('Substituicao nao confirmada ou validacao expirada. Nenhuma nova operacao foi iniciada.');
    try{
      const operation=itemOperations.start({userId:req.user.id,itemId,newRemoteItemId:state.newId,
        oldRemoteItemId:state.oldRemoteItemId,localEvidenceSha:state.localEvidenceSha,
        remoteEvidenceSha:state.remoteEvidenceSha});
      req.session.pluggyItemChange=null;
      if(wantsJson)return res.status(202).json({ok:true,operation});
      setFlash(req,'info','Substituicao iniciada. Consulte o andamento no modal da instituicao.');
      return res.redirect(`/pluggy/items/${itemId}`);
    }catch(e){return finishError(friendly(e));}
  });

  router.get('/items/:itemId/item-id/review',(req,res)=>{
    try {
      const itemId=validateUuid(req.params.itemId);
      return res.json({ok:true,...itemReview.listPending(req.user.id,itemId,{offset:req.query?.offset,limit:20,group:req.query?.group})});
    }catch(e){return res.status(400).json({ok:false,error:friendly(e)});}
  });
  router.post('/items/:itemId/item-id/review/bulk',csrfCheck,(req,res)=>{
    try {
      const itemId=validateUuid(req.params.itemId);
      const body=req.body||{};
      // The server never trusts client-side eligibility or counts. All rows
      // are rechecked inside an immediate SQLite transaction before updating.
      const entries=Array.isArray(body.entries)?body.entries:[];
      const result=itemReview.decideBatch(req.user.id,itemId,{
        decision:body.decision,scope:body.scope,entries,
        confirm:body.confirm,expectedDigest:body.digest
      });
      return res.json({ok:true,...result});
    }catch(e){return res.status(409).json({ok:false,error:friendly(e)});}
  });

  // Owner-approved reconnection purchases: explicit one-time batch import.
  // Only signed-in owners; every remote identity and financial decision is
  // revalidated server-side. No general policy change or automatic import.
  router.get('/items/:itemId/item-id/import-approved',(req,res)=>{
    try{
      if(!importApproved)throw Object.assign(new Error('MIGRATION_REQUIRED'),{code:'MIGRATION_REQUIRED'});
      const itemId=validateUuid(req.params.itemId);
      return res.json({ok:true,...importApproved.list(req.user.id,itemId),job:importApproved.latest(req.user.id,itemId)});
    }catch(e){return res.status(409).json({ok:false,error:friendly(e)});}
  });
  router.post('/items/:itemId/item-id/import-approved/start',csrfCheck,(req,res)=>{
    try{
      if(!importApproved)throw Object.assign(new Error('MIGRATION_REQUIRED'),{code:'MIGRATION_REQUIRED'});
      const itemId=validateUuid(req.params.itemId);
      const result=importApproved.start(req.user.id,itemId,{
        entries:req.body?.entries,confirm:req.body?.confirm,expectedDigest:req.body?.digest});
      return res.status(202).json({ok:true,job:result});
    }catch(e){return res.status(409).json({ok:false,error:friendly(e)});}
  });
  router.get('/items/:itemId/item-id/import-approved/jobs/latest',(req,res)=>{
    try{
      if(!importApproved)throw Object.assign(new Error('MIGRATION_REQUIRED'),{code:'MIGRATION_REQUIRED'});
      const itemId=validateUuid(req.params.itemId);
      return res.json({ok:true,job:importApproved.latest(req.user.id,itemId)});
    }catch(e){return res.status(409).json({ok:false,error:friendly(e)});}
  });
  router.get('/items/:itemId/item-id/import-approved/jobs/:jobId',(req,res)=>{
    try{
      if(!importApproved)throw Object.assign(new Error('MIGRATION_REQUIRED'),{code:'MIGRATION_REQUIRED'});
      const itemId=validateUuid(req.params.itemId);
      return res.json({ok:true,job:importApproved.get(req.user.id,itemId,req.params.jobId)});
    }catch(e){return res.status(409).json({ok:false,error:friendly(e)});}
  });

  router.post('/items/:itemId/item-id/review',csrfCheck,(req,res)=>{
    try {
      const itemId=validateUuid(req.params.itemId);
      const result=itemReview.decide(req.user.id,itemId,req.body?.account_id,req.body?.transaction_id,
        req.body?.decision,String(req.body?.confirm_phrase||''));
      return res.json({ok:true,...result});
    }catch(e){return res.status(409).json({ok:false,error:friendly(e)});}
  });

  router.post('/items/:itemId/institution',csrfCheck,async(req,res)=>{
    recordNoPurchaseMutation(req);
    let itemId,item;
    try{[itemId,item]=itemFor(req);}catch(_){return res.status(404).send('Conexao nao encontrada.');}
    if(!item)return res.status(404).send('Conexao nao encontrada.');
    try{
      if(String(req.body.action||'')==='auto'){
        repo.setManualInstitutionIdentity(req.user.id,itemId,null);
        setFlash(req,'success','Identificação automática restaurada.');
      }else{
        const serverId=String(req.body.authorisation_server_id||'').trim();
        let candidate=repo.findOpenFinanceAuthorisationServer(serverId);
        if(!candidate){await ensureDirectoryFresh();candidate=repo.findOpenFinanceAuthorisationServer(serverId);}
        if(!candidate||!isActiveDirectoryValue(candidate.organisationStatus)||!isActiveDirectoryValue(candidate.serverStatus)){
          throw Object.assign(new Error('INSTITUTION_DIRECTORY_INVALID'),{code:'INSTITUTION_DIRECTORY_INVALID'});
        }
        repo.setManualInstitutionIdentity(req.user.id,itemId,candidate);
        if(candidate.logoUrl)try{await directory.ensureLogo(candidate.logoUrl);}catch(_){}
        setFlash(req,'success',`Instituição oficial definida como ${candidate.friendlyName}.`);
      }
    }catch(error){setFlash(req,'error',friendly(error));}
    return res.redirect(`/pluggy/items/${itemId}`);
  });

  router.post('/items/:itemId/name',csrfCheck,(req,res)=>{
    recordNoPurchaseMutation(req);
    let itemId,item;
    try{[itemId,item]=itemFor(req);}catch(_){return res.status(404).send('Conexao nao encontrada.');}
    if(!item)return res.status(404).send('Conexao nao encontrada.');
    try{
      if(String(req.body.action||'')==='auto'){
        repo.setCustomInstitutionName(req.user.id,itemId,'');
        setFlash(req,'success','Nome automático restaurado.');
      }else{
        const custom=String(req.body.custom_name||'').trim();
        if(!custom||custom.length>120)throw Object.assign(new Error('INSTITUTION_NAME_INVALID'),{code:'INSTITUTION_NAME_INVALID'});
        repo.setCustomInstitutionName(req.user.id,itemId,custom);
        setFlash(req,'success','Nome da instituição atualizado.');
      }
    }catch(error){setFlash(req,'error',friendly(error));}
    return res.redirect(`/pluggy/items/${itemId}`);
  });

  router.get('/items/:itemId/logo',async(req,res)=>{
    let itemId;
    try{itemId=validateUuid(req.params.itemId);}catch(_){return res.status(404).end();}
    let result=repo.getInstitutionLogoForItem(req.user.id,itemId);
    if(!result)return res.status(404).end();
    if(!result.cached?.body && result.item.institution_effective_logo_url){
      try{await directory.ensureLogo(result.item.institution_effective_logo_url);result=repo.getInstitutionLogoForItem(req.user.id,itemId)||result;}catch(_){}
    }
    if(result.cached?.body){
      res.set('Content-Type',result.cached.content_type||'application/octet-stream');
      res.set('Cache-Control','private, max-age=86400');
      res.set('X-Content-Type-Options','nosniff');
      res.set('Content-Security-Policy',"default-src 'none'; style-src 'unsafe-inline'");
      res.set('ETag',`"${result.cached.sha256}"`);
      if(req.get('if-none-match')===`"${result.cached.sha256}"`)return res.status(304).end();
      return res.send(Buffer.from(result.cached.body));
    }
    const fallback=String(result.item.connector_image_url||'');
    if(/^https:\/\//i.test(fallback))return res.redirect(302,fallback);
    return res.redirect(302,'/institutions/default.svg');
  });

  router.post('/items/:itemId/remove',csrfCheck,(req,res)=>{
    let itemId,item;
    try{[itemId,item]=itemFor(req);}catch(_){return res.status(404).send('Conexao nao encontrada.');}
    if(!item)return res.status(404).send('Conexao nao encontrada.');
    try{
      if(purchaseSharingService) purchaseSharingService.deactivatePluggyRulesForItem(req.user.id,itemId);
      if(duplicates.resolveByItem)duplicates.resolveByItem(req.user.id,itemId);
      bankAccounts.handleItemRemoved(req.user.id,itemId);
      repo.removeItem(req.user.id,itemId);
      setFlash(req,'success','Instituição removida do Pluggy. Transações já importadas e suas credenciais foram preservadas.');
      return res.redirect('/pluggy');
    }catch(error){
      setFlash(req,'error',friendly(error));
      return res.redirect(`/pluggy/items/${itemId}`);
    }
  });

  router.get('/items/:itemId/accounts/:accountId',(req,res)=>{
    let refs;
    try{refs=itemAccountFor(req);}catch(_){refs=null;}
    if(!refs)return res.status(404).send('Conta nao encontrada.');
    return safeRenderView(res,'pluggy-account',{
      title:'AcerttaPay | Vinculos do cartao',...refs,
      cards:links.listCards(req.user.id),people:links.listPeople(req.user.id),
      endings:links.detectEndings(req.user.id,refs.itemId,refs.accountId),
      shareCandidates:shares.candidates(req.user.id),
      accountShares:purchaseSharingService?purchaseSharingService.listPluggyRules(req.user.id).filter(r=>r.item_id===refs.itemId&&r.account_id===refs.accountId):[]
    });
  });
  router.post('/items/:itemId/accounts/:accountId/link',csrfCheck,withAccountAction((req,{itemId,accountId})=>{
    if(String(req.body.card_id||'')==='__new__'){
      links.createCardFromAccountAndLink(req.user.id,itemId,accountId);
      setFlash(req,'success','Cartão criado automaticamente com os dados da Pluggy e vinculado a esta conta. Nenhuma transação foi modificada.');
      return;
    }
    links.accountCardLink(req.user.id,itemId,accountId,req.body.card_id);
    setFlash(req,'success','Vínculo atualizado. O cartão local passou a usar o nome identificado pela Pluggy. Nenhuma transação foi modificada.');
  }));
  router.post('/items/:itemId/accounts/:accountId/create-card',csrfCheck,withAccountAction((req,{itemId,accountId})=>{
    links.createCardAndLink(req.user.id,itemId,accountId,req.body);
    setFlash(req,'success','Cartão criado na carteira e vinculado a esta conta. Nenhuma transação foi criada.');
  }));
  router.post('/items/:itemId/accounts/:accountId/create-person',csrfCheck,withAccountAction((req)=>{
    links.createLocalPerson(req.user.id,req.body.name);
    setFlash(req,'success','Pessoa local cadastrada. Ela já pode ser associada a um final bancário. Nenhuma amizade foi enviada.');
  }));
  router.post('/items/:itemId/accounts/:accountId/manual-ending',csrfCheck,withAccountAction((req,{itemId,accountId})=>{
    links.addManualEnding(req.user.id,itemId,accountId,req.body.last4);
    setFlash(req,'success','Final cadastrado para revisão, sem vínculo automático.');
  }));
  router.post('/items/:itemId/accounts/:accountId/endings',csrfCheck,withAccountAction((req,{itemId,accountId})=>{
    const detected=links.detectEndings(req.user.id,itemId,accountId);
    const rows=detected.map(e=>({
      last4:e.last4,
      classification:req.body[`classification_${e.last4}`],
      person_id:req.body[`person_id_${e.last4}`]
    }));
    const saved=links.saveEndingsBatch(req.user.id,itemId,accountId,rows);
    if(purchaseSharingService){
      for(const row of saved) purchaseSharingService.syncPluggyEndingRule(req.user.id,itemId,accountId,row.last4);
    }
    setFlash(req,'success','Cartões atualizados.');
  }));

  // Compatibilidade defensiva com links antigos: salvar um único final continua
  // permitido, usando a mesma regra prospectiva do salvamento em lote.
  router.post('/items/:itemId/accounts/:accountId/endings/:last4',csrfCheck,withAccountAction((req,{itemId,accountId})=>{
    const result=links.saveEnding(req.user.id,itemId,accountId,req.params.last4,req.body.classification,req.body.person_id);
    if(purchaseSharingService) purchaseSharingService.syncPluggyEndingRule(req.user.id,itemId,accountId,result.last4);
    setFlash(req,'success','Cartão atualizado.');
  }));
  router.get('/compartilhamentos',(req,res)=>{
    const center=purchaseSharingService?purchaseSharingService.getPluggyShareCenter(req.user.id):{rules:[]};
    return safeRenderView(res,'pluggy-shares',{
      title:'AcerttaPay | Compartilhamentos Pluggy',
      rules:center.rules||[]
    });
  });

  // Fluxos antigos preservados apenas no código para rollback.
  // A partir da 8.0.0 eles não aceitam novas gravações.
  router.post(['/cartoes-locais/convites','/cartoes-locais/:shareId/responder','/cartoes-locais/pendencias/:entryId/decidir','/cartoes-locais/pendencias/decidir-lote','/cartoes-locais/:shareId/encerrar','/shares/:shareId/respond','/shares/:shareId/card','/shares/:shareId/revoke','/shares/:shareId/leave'],csrfCheck,(req,res)=>{
    setFlash(req,'info','Esse fluxo foi substituído pelo compartilhamento por compra.');
    return res.redirect('/pluggy/compartilhamentos');
  });

  // L3: optional import policies and review. All writes below go exclusively
  // to pluggy_import_* / pluggy_review_* tables, never to financial purchases.
  router.get('/items/:itemId/importacao',(req,res)=>{
    const startedAt=process.hrtime.bigint();
    let itemId,item;
    try{[itemId,item]=itemFor(req);}catch(_){return res.status(404).send('Conexao nao encontrada.');}
    if(!item)return res.status(404).send('Conexao nao encontrada.');
    const policy=policies.getPolicy(req.user.id,itemId);
    // No modo automatico, a importacao e as decisoes continuam nos servicos;
    // esta tela nao precisa calcular a previa nem a lista de revisao manual.
    // A recreated connection uses the existing Importacao listing, including
    // when its normal policy is automatic. No second reconnection inbox.
    const isReconnected=!!(item.remote_item_id&&item.remote_item_id!==item.item_id);
    const inspectNative=String(req.query.state||'')==='review'||String(req.query.state||'')==='all'||
      String(req.query.state||'')==='selected'||String(req.query.state||'')==='outside';
    const needsManualReview=Boolean(policy && (policy.mode!=='auto'||(isReconnected&&inspectNative)));
    const preview=needsManualReview&&item.last_success_at?previewer.preview(req.user.id,itemId,policy,req.query):null;
    return renderTabPage(req,res,'pluggy-import',{
      title:'AcerttaPay | Política de importação',item,policy,preview,
      effectiveReferenceMonth:policyReferenceMonth(policy),
      financeSummary:needsManualReview?finance.summary(req.user.id,itemId):null,
      financeDeleted:policy?finance.excluded(req.user.id,itemId):[],
      reconciliationIssues:l5.openIssues(req.user.id,itemId),
      auditEvents:l5.audits(req.user.id,itemId,15),
      duplicateCases:duplicates.listOpen(req.user.id),
      openDuplicateReview:String(req.query.duplicidades||'')==='1'
    },'import',startedAt);
  });
  router.post('/items/:itemId/importacao/politica',csrfCheck,(req,res)=>{
    let itemId,item;
    try{[itemId,item]=itemFor(req);}catch(_){return res.status(404).send('Conexao nao encontrada.');}
    if(!item)return res.status(404).send('Conexao nao encontrada.');
    try{
      // Do not persist the selected import mode before checking the pause:
      // an error must not leave a partially saved policy.
      const replaced=!!(item.remote_item_id &&
        String(item.remote_item_id).toLowerCase()!==String(item.item_id).toLowerCase());
      if(replaced && Number(item.replacement_review_required)===1){
        throw Object.assign(new Error('ITEM_REPLACEMENT_REVIEW_REQUIRED'),{code:'ITEM_REPLACEMENT_REVIEW_REQUIRED'});
      }
      if(replaced && Number(item.auto_sync_enabled)!==1){
        throw Object.assign(new Error('ITEM_REPLACEMENT_PAUSED'),{code:'ITEM_REPLACEMENT_PAUSED'});
      }
      const saved=policies.savePolicy(req.user.id,itemId,req.body);
      const applied=l5.activateConfiguredPolicy(req.user.id,itemId);
      // O servico ja concluiu a conciliacao; a resposta nao deve repeti-la.
      if (typeof recordNoPurchaseMutation === 'function') recordNoPurchaseMutation(req);
      const dup=applied.importResult?.duplicate_review||0;
      if(saved.mode==='auto'){
        const imported=applied.imported||0;
        const parts=[`Automático ativo. ${imported} transação(ões) elegível(is) foram importadas agora.`];
        if(dup)parts.push(`${dup} possível(is) duplicidade(s) ficaram para sua decisão.`);
        parts.push('As próximas consultas serão feitas automaticamente a cada 6 horas.');
        setFlash(req,'success',parts.join(' '));
      }else if(saved.mode==='review'){
        setFlash(req,'success','Modo Com revisão ativado. A conexão será consultada automaticamente a cada 6 horas e as transações novas ficarão aguardando sua decisão.');
      }else{
        setFlash(req,'success','Modo manual ativado. As consultas automáticas estão desativadas. Selecione Verificar agora para buscar transações.');
      }
    }catch(error){setFlash(req,'error',friendly(error));}
    return res.redirect(`/pluggy/items/${itemId}/importacao`);
  });
  const saveTransactionDecision=(req,res)=>{
    let itemId,item,accountId,transactionId;
    try{
      [itemId,item]=itemFor(req);
      accountId=validateUuid(req.params.accountId);
      transactionId=validateUuid(req.params.transactionId);
    }catch(_){return res.status(404).send('Transação não encontrada.');}
    if(!item)return res.status(404).send('Transação não encontrada.');
    try{
      const policy=policies.getPolicy(req.user.id,itemId);
      if(!policy)throw Object.assign(new Error('L3_POLICY_REQUIRED'),{code:'L3_POLICY_REQUIRED'});
      if(req.body.decision==='include'&&!previewer.canChooseInclude(req.user.id,itemId,policy,accountId,transactionId)){
        throw Object.assign(new Error('L3_CANNOT_INCLUDE'),{code:'L3_CANNOT_INCLUDE'});
      }
      policies.saveDecision(req.user.id,itemId,accountId,transactionId,req.body.decision,req.body.fingerprint);
      if(policy.mode==='auto'&&policy.activated_at&&req.body.decision==='include'){
        const applied=finance.applyAutomatic(req.user.id,itemId);
        if(!recordTouchedPurchases(req,applied.touchedTxnIds))recordNoPurchaseMutation(req);
        const extra=applied.duplicate_review?` ${applied.duplicate_review} possível(is) duplicidade(s) ficaram para sua decisão.`:'';
        setFlash(req,'success',`${applied.created||0} transação(ões) importada(s) automaticamente após sua escolha.${extra}`);
      }else{
        recordNoPurchaseMutation(req); // Apenas decisão de revisão; nenhum lançamento local.
        setFlash(req,'success',policy.mode==='auto'?'Decisão salva. A importação automática continuará processando as transações elegíveis.':'Decisão salva. Importe as selecionadas quando terminar sua revisão.');
      }
    }catch(error){setFlash(req,'error',friendly(error));}
    const state=['all','ready','review','ignored','outside','blocked','selected'].includes(req.body.return_state)?req.body.return_state:'all';
    return res.redirect(`/pluggy/items/${itemId}/importacao?state=${state}`);
  };
  router.post('/items/:itemId/importacao/transacoes/:accountId/:transactionId',csrfCheck,saveTransactionDecision);
  router.post('/items/:itemId/importacao/movimentos/:accountId/:transactionId',csrfCheck,saveTransactionDecision);
  // Compatibilidade com formulários antigos: salvar a configuração já ativa
  // a política. Não existe mais uma segunda etapa de confirmação/ativação.
  router.post('/items/:itemId/importacao/confirmar-previa',csrfCheck,(req,res)=>{
    let itemId,item;
    try{[itemId,item]=itemFor(req);}catch(_){return res.status(404).send('Conexao nao encontrada.');}
    if(!item)return res.status(404).send('Conexao nao encontrada.');
    recordNoPurchaseMutation(req);
    setFlash(req,'success','A configuração já está ativa. Não é mais necessário confirmar uma prévia separadamente.');
    return res.redirect(`/pluggy/items/${itemId}/importacao`);
  });
  router.post('/items/:itemId/importacao/ativar',csrfCheck,(req,res)=>{
    let itemId,item;
    try{[itemId,item]=itemFor(req);}catch(_){return res.status(404).send('Conexao nao encontrada.');}
    if(!item)return res.status(404).send('Conexao nao encontrada.');
    try{l5.activateConfiguredPolicy(req.user.id,itemId);recordNoPurchaseMutation(req);setFlash(req,'success','A configuração já está ativa.');}
    catch(error){setFlash(req,'error',friendly(error));}
    return res.redirect(`/pluggy/items/${itemId}/importacao`);
  });

  router.post('/items/:itemId/importacao/aplicar',csrfCheck,(req,res)=>{
    let itemId,item;
    try{[itemId,item]=itemFor(req);}catch(_){return res.status(404).send('Conexao nao encontrada.');}
    if(!item)return res.status(404).send('Conexao nao encontrada.');
    try{
      const result=finance.apply(req.user.id,itemId,String(req.body.digest||''));
      if(!recordTouchedPurchases(req,result.touchedTxnIds))recordNoPurchaseMutation(req);
      const duplicateText=result.duplicate_review?` ${result.duplicate_review} possível(is) duplicidade(s) ficaram para sua decisão.`:'';
      setFlash(req,'success',`${result.created} transação(ões) importada(s). Ignorados: ${result.already} já existentes, ${result.suppressed} excluídos anteriormente, ${result.closed} meses fechados, ${result.blocked} bloqueados e ${result.date} sem data.${duplicateText}`);
      if(result.duplicate_review)return res.redirect(`/pluggy/items/${itemId}/importacao?duplicidades=1`);
    }catch(error){setFlash(req,'error',friendly(error));}
    return res.redirect(`/pluggy/items/${itemId}/importacao`);
  });
  router.post('/items/:itemId/importacao/restaurar/:accountId/:transactionId',csrfCheck,(req,res)=>{
    let itemId,item;
    try{[itemId,item]=itemFor(req);}catch(_){return res.status(404).send('Transação não encontrada.');}
    if(!item)return res.status(404).send('Transação não encontrada.');
    try{
      const accountId=validateUuid(req.params.accountId),transactionId=validateUuid(req.params.transactionId);
      const restored=finance.restore(req.user.id,itemId,accountId,transactionId);
      purchaseSharingService?.syncRecipientProjectionsForOwner(req.user.id,itemId,{
        notifyDuplicates:true,source:'pluggy.route',txnIds:restored?.localId?[Number(restored.localId)]:null
      });
      recordNoPurchaseMutation(req);
      setFlash(req,'success','Transação restaurada na fatura original informada pelo banco.');
    }catch(error){setFlash(req,'error',friendly(error));}
    return res.redirect(`/pluggy/items/${itemId}/importacao`);
  });

  function resolveDuplicateCase(userId,caseId,decision,targetId=null){
    const current=duplicates.getCase(userId,caseId);
    if(!current)throw Object.assign(new Error('DUPLICATE_CASE_NOT_FOUND'),{code:'DUPLICATE_CASE_NOT_FOUND'});
    if(current.status!=='open')throw Object.assign(new Error('DUPLICATE_CASE_NOT_OPEN'),{code:'DUPLICATE_CASE_NOT_OPEN'});
    if(current.context==='owner'){
      if(decision==='keep_existing'){
        if(current.pluggy_local_txn_id){
          finance.deleteIndividual(userId,Number(current.pluggy_local_txn_id));
          purchaseSharingService?.syncRecipientProjectionsForOwner(userId,current.item_id,{notifyDuplicates:true,source:'pluggy.route'});
        }
        return duplicates.resolve(userId,current.id,'keep_existing');
      }
      if(decision==='overwrite_existing'){
        targetId=Number(targetId||0);
        const result=finance.overwriteRemote(userId,current.item_id,current.account_id,current.transaction_id,targetId,current.id);
        purchaseSharingService?.syncRecipientProjectionsForOwner(userId,current.item_id,{notifyDuplicates:true,source:'pluggy.route'});
        return result;
      }
      if(decision==='import_anyway'){
        const resolved=duplicates.resolve(userId,current.id,'import_anyway');
        if(current.pluggy_local_txn_id)return resolved;
        try{
          const imported=finance.importRemote(userId,current.item_id,current.account_id,current.transaction_id);
          if(!imported?.localId&&imported?.reason&&imported.reason!=='already'){
            duplicates.reopen(userId,current.id);
            throw Object.assign(new Error('DUPLICATE_IMPORT_BLOCKED'),{code:'DUPLICATE_IMPORT_BLOCKED'});
          }
          purchaseSharingService?.syncRecipientProjectionsForOwner(userId,current.item_id,{notifyDuplicates:true,source:'pluggy.route'});
          return duplicates.getCase(userId,current.id);
        }catch(error){
          const latest=duplicates.getCase(userId,current.id);
          if(latest?.status==='resolved'&&latest.decision==='import_anyway')duplicates.reopen(userId,current.id);
          throw error;
        }
      }
    }else if(current.context==='shared'){
      if(decision==='keep_existing'||decision==='show_both'){
        const resolved=duplicates.resolve(userId,current.id,decision);
        shares.syncShare(current.share_id,{notifyDuplicates:false});
        return resolved;
      }
    }
    throw Object.assign(new Error('DUPLICATE_DECISION_INVALID'),{code:'DUPLICATE_DECISION_INVALID'});
  }
  router.post('/duplicidades/:caseId/resolve',csrfCheck,(req,res)=>{
    try{
      resolveDuplicateCase(req.user.id,Number(req.params.caseId||0),String(req.body.decision||''),Number(req.body.target_id||0));
      setFlash(req,'success','Decisão salva. A lista foi atualizada.');
    }catch(error){setFlash(req,'error',friendly(error));}
    const left=duplicates.countOpen(req.user.id);
    return res.redirect(left?'/pluggy?duplicidades=1':'/pluggy');
  });
  router.post('/duplicidades/resolve-bulk',csrfCheck,(req,res)=>{
    const action=String(req.body.action||'');
    if(!['keep_all','include_all','overwrite_all'].includes(action)){
      setFlash(req,'error','Escolha uma ação válida.');return res.redirect('/pluggy?duplicidades=1');
    }
    const cases=duplicates.listOpen(req.user.id);let ok=0,failed=0,skipped=0;
    for(const row of cases){
      if(action==='overwrite_all'){
        const matches=Array.isArray(row.details?.matches)?row.details.matches:[];
        const manualCandidates=matches.filter(candidate=>candidate?.origin==='MANUAL');
        const eligible=row.context==='owner'&&!row.details?.bankIdentityMatch&&matches.length===1&&manualCandidates.length===1;
        if(!eligible){skipped++;continue;}
        try{resolveDuplicateCase(req.user.id,row.id,'overwrite_existing',Number(manualCandidates[0].id||0));ok++;}catch(_){failed++;}
        continue;
      }
      const decision=action==='keep_all'?'keep_existing':(row.context==='owner'?'import_anyway':'show_both');
      try{resolveDuplicateCase(req.user.id,row.id,decision);ok++;}catch(_){failed++;}
    }
    if(action==='overwrite_all'){
      const remaining=failed+skipped;
      if(ok){
        const pendingText=remaining?` ${remaining} item(ns) permaneceram na fila por ambiguidade, compartilhamento ou proteção financeira.`:'';
        setFlash(req,'success',`${ok} compra(s) importada(s) e sobrescrita(s). IDs locais, categorias manuais e divisões foram preservadas.${pendingText}`);
      }else if(remaining){
        setFlash(req,'error',`${remaining} item(ns) permaneceram na fila por ambiguidade, compartilhamento ou proteção financeira.`);
      }
    }else{
      if(ok)setFlash(req,'success',`${ok} possível(is) duplicidade(s) resolvida(s).`);
      if(failed)setFlash(req,'error',`${failed} item(ns) permaneceram na fila porque exigem outra verificação.`);
    }
    const left=duplicates.countOpen(req.user.id);
    return res.redirect(left?'/pluggy?duplicidades=1':'/pluggy');
  });

  function movementFilters(query={}){
    return {
      page:query.page,status:query.status,month:query.month,card:query.card,account:query.account,
      q:query.q,date_from:query.date_from,date_to:query.date_to,amount_min:query.amount_min,amount_max:query.amount_max,
      imported:query.imported,run:query.run,seen_from:query.seen_from,seen_to:query.seen_to
    };
  }
  router.get('/items/:itemId/movimentos',(req,res)=>{
    const query=req.originalUrl.includes('?')?req.originalUrl.slice(req.originalUrl.indexOf('?')):'';
    return res.redirect(302,`/pluggy/items/${encodeURIComponent(String(req.params.itemId||''))}/transacoes${query}`);
  });
  router.get('/items/:itemId/transacoes',(req,res)=>{
    const startedAt=process.hrtime.bigint();
    let itemId,item;
    try {[itemId,item]=itemFor(req);}catch(_){return res.status(404).send('Conexao nao encontrada.');}
    if(!item)return res.status(404).send('Conexao nao encontrada.');
    const filters=movementFilters(req.query);
    return renderTabPage(req,res,'pluggy-movements',{
      title:'AcerttaPay | Transações Pluggy',item,
      accounts:repo.listAccounts(req.user.id,itemId),movements:repo.movements(req.user.id,itemId,filters),
      runs:repo.runs(req.user.id,itemId),filters
    },'transactions',startedAt);
  });
  router.get('/items/:itemId/diagnostico',(req,res)=>{
    let itemId,item;
    try {[itemId,item]=itemFor(req);}catch(_){return res.status(404).send('Conexao nao encontrada.');}
    if(!item)return res.status(404).send('Conexao nao encontrada.');
    const filters=movementFilters(req.query);
    return safeRenderView(res,'pluggy-diagnostics',{
      title:'AcerttaPay | Diagnostico Pluggy',item,
      accounts:repo.listAccounts(req.user.id,itemId),bills:repo.listBills(req.user.id,itemId),
      stats:repo.stats(req.user.id,itemId),movements:repo.movements(req.user.id,itemId,filters),
      runs:repo.runs(req.user.id,itemId),
      importPolicy:policies.getPolicy(req.user.id,itemId),filters
    });
  });
  router.get('/items/:itemId',(req,res)=>{
    const startedAt=process.hrtime.bigint();
    let itemId,item;
    try{[itemId,item]=itemFor(req);}catch(_){return res.status(404).send('Conexao nao encontrada.');}
    if(!item)return res.status(404).send('Conexao nao encontrada.');
    return renderTabPage(req,res,'pluggy-item',{
      title:'AcerttaPay | Conexao Pluggy',item,
      activeTab: ['links','history'].includes(String(req.query.tab||'')) ? String(req.query.tab) : 'overview',
      accounts:links.listAccounts(req.user.id,itemId),overview:links.itemOverview(req.user.id,itemId),
      runs:repo.runs(req.user.id,itemId),
      importPolicy:policies.getPolicy(req.user.id,itemId),
      bankAccountModule:bankAccounts.getItemView(req.user.id,itemId),
      openBankActivationPrompt:String(req.query.bank||'')==='available'
    },['links','history'].includes(String(req.query.tab||''))?String(req.query.tab):'overview',startedAt);
  });
  return router;
}
function createSettingsPluggyMiddleware(db){
  const repo=createRepository(db);
  const webhookConfigService=createPluggyWebhookConfigService({db});
  return(req,res,next)=>{
    if(req.path!=='/settings'||!req.isAuthenticated?.()||!req.user?.id)return next();
    res.locals.pluggyCredentials=repo.credentialsStatus(req.user.id);
    res.locals.pluggyWebhookConfig=webhookConfigService.getViewModel(req.user.id);
    res.locals.pluggyCSRF=createCsrfToken(req);
    try{masterKey();res.locals.pluggyKeyReady=true;}catch(_){res.locals.pluggyKeyReady=false;}
    next();
  };
}
module.exports={createPluggyRouter,createSettingsPluggyMiddleware,friendly,createCsrfToken,csrfCheck};
