'use strict';
const {money}=require('../services/mariadbOperationalPresentation.service');
const {pluggyItemId}=require('../repositories/mariadbOperationalPluggy.repository');
function createMariaDbOperationalPluggyController({repository,onInternalFailure}={}) {
  if(!repository||!['items','item','accounts','transactions','bills','bankAccounts',
    'bankTransactions','runs','dueCandidates','webhookEvents'].every(k=>typeof repository[k]==='function'))
    throw Error('M2C_PLUGGY_CONTROLLER_REPOSITORY_REQUIRED');
  function failure(res,error) {
    if(error?.message==='M2C_PLUGGY_ITEM_ID_INVALID')return res.sendStatus(400);
    if(typeof onInternalFailure==='function')onInternalFailure(error);
    if(!res.headersSent)return res.status(500).render('mariadb-operational-error',{
      message:'Nao foi possivel consultar os vinculos bancarios neste momento.'});
  }
  return Object.freeze({
    async page(req,res) {
      try {
        const items=await repository.items(req.user.id);
        const due=await repository.dueCandidates(req.user.id);
        return res.render('mariadb-operational-pluggy',{
          currentItem:null,items,due,accounts:[],transactions:[],bills:[],
          bankAccounts:[],bankTransactions:[],runs:[],webhookEvents:[],money});
      }catch(error){return failure(res,error);}
    },
    async detail(req,res) {
      try {
        const id=pluggyItemId(req.params.id);
        const currentItem=await repository.item(req.user.id,id);
        // Never enumerate another user's Item IDs or contents.
        if(!currentItem)return res.sendStatus(404);
        const items=await repository.items(req.user.id);
        // The single-leased TEMPORARY MariaDB preview and normal MariaDB
        // services both support this sequential read-only operation.
        const accounts=await repository.accounts(req.user.id,id);
        const transactions=await repository.transactions(req.user.id,id);
        const bills=await repository.bills(req.user.id,id);
        const bankAccounts=await repository.bankAccounts(req.user.id,id);
        const bankTransactions=await repository.bankTransactions(req.user.id,id);
        const runs=await repository.runs(req.user.id,id);
        const webhookEvents=await repository.webhookEvents(req.user.id,id);
        const due=await repository.dueCandidates(req.user.id);
        return res.render('mariadb-operational-pluggy',{
          currentItem,items,due,accounts,transactions,bills,
          bankAccounts,bankTransactions,runs,webhookEvents,money});
      }catch(error){return failure(res,error);}
    }
  });
}
module.exports={createMariaDbOperationalPluggyController};
