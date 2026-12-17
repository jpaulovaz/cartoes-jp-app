'use strict';

const { createBankAccountsService } = require('../services/bankAccounts.service');

function monthFromRequest(req, res) {
  const y = Number(req.params?.year);
  const m = Number(req.params?.month);
  if (Number.isInteger(y) && y >= 2000 && Number.isInteger(m) && m >= 1 && m <= 12) {
    return `${y}-${String(m).padStart(2, '0')}`;
  }
  const nav = res.locals?.navigationMonth || {};
  const ny = Number(nav.year);
  const nm = Number(nav.month);
  if (Number.isInteger(ny) && ny >= 2000 && Number.isInteger(nm) && nm >= 1 && nm <= 12) {
    return `${ny}-${String(nm).padStart(2, '0')}`;
  }
  return String(req.query?.month || '');
}

function createBankAccountsController(deps = {}) {
  const service = deps.service || createBankAccountsService(deps);
  const { safeRenderView, setFlash, createCsrfToken } = deps;

  function index(req,res){
    const month = monthFromRequest(req, res);
    const view=service.pageView(req.user.id,{...(req.query||{}),month});
    return safeRenderView(res,'bank-account',{
      title:'AcerttaPay | Conta Bancária',
      bank:view,
      activeTab:['overview','flow','accounts'].includes(String(req.query.tab||''))?String(req.query.tab):'overview',
      bankCSRF:createCsrfToken(req)
    });
  }
  async function activate(req,res){
    const itemId=String(req.params.itemId||'');
    const ids=req.body?.account_ids || req.body?.account_id || [];
    try{
      const result=await service.activateAccounts({userId:req.user.id,itemId,accountIds:ids});
      const suffix=result.errors.length?` ${result.errors.length} conta(s) ficaram com erro de sincronização e serão tentadas novamente.`:'';
      setFlash(req,'success',`${result.activated} conta(s) bancária(s) ativada(s). ${result.transactions} movimentação(ões) históricas foram carregadas.${suffix}`);
      const expectedReturn=`/pluggy/items/${itemId}`;
      return res.redirect(String(req.body?.return_to||'')===expectedReturn?expectedReturn:'/bank-account?tab=accounts');
    }catch(error){
      const message=error?.message==='BANK_ACCOUNT_SELECTION_REQUIRED'?'Selecione ao menos uma conta bancária.':error?.message==='BANK_ACCOUNT_NOT_FOUND'?'A conta selecionada não está mais disponível nesta conexão.':'Não foi possível ativar a conta bancária agora. Nenhum histórico foi apagado.';
      setFlash(req,'error',message);return res.redirect(`/pluggy/items/${encodeURIComponent(itemId)}`);
    }
  }
  function deactivate(req,res){
    try{service.deactivateAccount({userId:req.user.id,itemId:req.params.itemId,accountId:req.params.accountId});setFlash(req,'success','Conta bancária desativada. O histórico local foi preservado.');}
    catch(_){setFlash(req,'error','Não foi possível desativar esta conta bancária.');}
    const nav = res.locals?.navigationMonth || {};
    const suffix = Number(nav.year) && Number(nav.month) ? `/${Number(nav.year)}/${Number(nav.month)}` : '';
    const fallback = `/bank-account${suffix}?tab=accounts`;
    const requestedReturn = String(req.body?.return_to || '');
    const safeReturn = /^\/bank-account\/\d{4}\/\d{1,2}\?tab=accounts(?:&accounts=[0-9a-f-]{36})*$/i.test(requestedReturn) ? requestedReturn : fallback;
    return res.redirect(safeReturn);
  }
  return { index,activate,deactivate,service };
}

module.exports = { createBankAccountsController, monthFromRequest };
