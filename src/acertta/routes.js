'use strict';
const express=require('express');
const {createAcerttaRepository}=require('./repository');
const {createFinancialTools}=require('./finance');
const {createAcerttaService}=require('./service');
const {createPurchasesRepository}=require('./purchasesRepository');
const {createAcerttaController}=require('./controller');

function createAcerttaRouter({db,ensureAuthenticated,csrfCheck,createCsrfToken,getSummary,getAnalytics,fetchImpl}) {
  const repo=createAcerttaRepository(db);
  const finance=createFinancialTools({getSummary,getAnalytics,getPurchases:createPurchasesRepository(db).list});
  const service=createAcerttaService({repo,finance,getSummary, ...(fetchImpl?{fetchImpl}:{})});
  const ctrl=createAcerttaController({repo,service,createCsrfToken});
  const router=express.Router();
  router.use(ensureAuthenticated);
  router.get('/',ctrl.render);
  router.get('/api/conversations',ctrl.conversations);
  router.get('/api/conversations/:id',ctrl.messages);
  router.post('/api/ask',csrfCheck,ctrl.send);
  router.delete('/api/conversations/:id',csrfCheck,ctrl.remove);
  router.delete('/api/conversations',csrfCheck,ctrl.removeAll);
  return router;
}
module.exports={createAcerttaRouter};
