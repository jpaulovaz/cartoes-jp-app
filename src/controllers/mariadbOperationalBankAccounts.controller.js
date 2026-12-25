'use strict';
const {monthKey,currentMonth}=require('../services/mariadbOperationalPresentation.service');
function createMariaDbOperationalBankAccountsController({service,onInternalFailure}={}){
  if(!service||typeof service.page!=='function'||typeof service.deactivate!=='function')
    throw Error('M5G_BANK_CONTROLLER_SERVICE_REQUIRED');
  function fail(res,error){
    if(/^(M5G_BANK_ACCOUNT_ID_INVALID|M2C_PLUGGY_ITEM_ID_INVALID|MARIADB_OPERATIONAL_MONTH_INVALID)$/.test(error?.message||''))
      return res.sendStatus(400);
    if(error?.message==='M5G_BANK_ACCOUNT_NOT_OWNED')return res.sendStatus(404);
    if(typeof onInternalFailure==='function')onInternalFailure(error);
    if(!res.headersSent)return res.status(500).render('mariadb-operational-error',{
      message:'Nao foi possivel consultar as contas bancarias.'});
  }
  return Object.freeze({
    async page(req,res){
      try{
        const month=req.params?.year&&req.params?.month ?
          `${req.params.year}-${String(req.params.month).padStart(2,'0')}`:
          (req.query?.month||currentMonth());
        const filter=String(req.query?.account||'');
        const [accountItem,accountId]=filter ? filter.split('|') : ['',''];
        if(filter && (filter.split('|').length!==2||!accountItem||!accountId))return res.sendStatus(400);
        const bank=await service.page(req.user.id,{month,accountItem,accountId});
        return res.render('mariadb-operational-bank-account',{bank});
      }catch(error){return fail(res,error);}
    },
    async deactivate(req,res){
      try{
        if(req.body?.confirm!=='PAUSAR_CONTA')return res.sendStatus(400);
        const outcome=await service.deactivate(req.user.id,req.params.itemId,req.params.accountId);
        if(outcome.state==='not_found')return res.sendStatus(404);
        req.session.opFlash=outcome.state==='deactivated'?
          'Conta pausada. O historico de movimentacoes foi preservado.':
          'Esta conta ja estava pausada.';
        return res.redirect('/bank-account');
      }catch(error){return fail(res,error);}
    }
  });
}
module.exports={createMariaDbOperationalBankAccountsController};
