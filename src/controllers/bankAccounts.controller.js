'use strict';

const { createBankAccountsService, currentBankMonth } = require('../services/bankAccounts.service');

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


function bankQuerySuffix(query = {}) {
  const params = new URLSearchParams();
  const tab = String(query.tab || '');
  if (['overview','flow','accounts'].includes(tab)) params.set('tab', tab);
  const accountValues = Array.isArray(query.accounts) ? query.accounts : (query.accounts ? [query.accounts] : []);
  for (const accountId of accountValues) {
    const value = String(accountId || '').trim();
    if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) params.append('accounts', value);
  }
  for (const key of ['direction','q','category']) {
    const value = String(query[key] || '').trim();
    if (value) params.set(key, value);
  }
  const value = params.toString();
  return value ? `?${value}` : '';
}

function isFutureBankMonth(month, currentMonth = currentBankMonth()) {
  return /^20\d{2}-(0[1-9]|1[0-2])$/.test(String(month || '')) && String(month) > String(currentMonth);
}

function createBankAccountsController(deps = {}) {
  const service = deps.service || createBankAccountsService(deps);
  const { safeRenderView, setFlash, createCsrfToken } = deps;

  function index(req,res){
    const requestedMonth = monthFromRequest(req, res);
    const currentMonth = currentBankMonth();
    const month = isFutureBankMonth(requestedMonth,currentMonth) ? currentMonth : requestedMonth;
    if (isFutureBankMonth(requestedMonth,currentMonth)) {
      const [year,mon]=currentMonth.split('-').map(Number);
      if (req.session) req.session.monthNavigationContext={year,month:mon};
      return res.redirect(`/bank-account/${year}/${mon}${bankQuerySuffix(req.query||{})}`);
    }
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

module.exports = { createBankAccountsController, monthFromRequest, bankQuerySuffix, isFutureBankMonth };
