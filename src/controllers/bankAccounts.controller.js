'use strict';

const { createBankAccountsService } = require('../services/bankAccounts.service');

function createBankAccountsController(deps = {}) {
  const service = deps.service || createBankAccountsService(deps);
  const { safeRenderView, setFlash, createCsrfToken } = deps;

  function index(req,res){
    const view=service.pageView(req.user.id,req.query||{});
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
      return res.redirect(String(req.body?.return_to||'').startsWith('/pluggy/items/')?String(req.body.return_to):'/bank-account?tab=accounts');
    }catch(error){
      const message=error?.message==='BANK_ACCOUNT_SELECTION_REQUIRED'?'Selecione ao menos uma conta bancária.':error?.message==='BANK_ACCOUNT_NOT_FOUND'?'A conta selecionada não está mais disponível nesta conexão.':'Não foi possível ativar a conta bancária agora. Nenhum histórico foi apagado.';
      setFlash(req,'error',message);return res.redirect(`/pluggy/items/${encodeURIComponent(itemId)}`);
    }
  }
  function deactivate(req,res){
    try{service.deactivateAccount({userId:req.user.id,itemId:req.params.itemId,accountId:req.params.accountId});setFlash(req,'success','Conta bancária desativada. O histórico local foi preservado.');}
    catch(_){setFlash(req,'error','Não foi possível desativar esta conta bancária.');}
    return res.redirect('/bank-account?tab=accounts');
  }
  return { index,activate,deactivate,service };
}

module.exports = { createBankAccountsController };
