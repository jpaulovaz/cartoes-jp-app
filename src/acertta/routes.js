'use strict';
const express=require('express');
const {createAcerttaRepository}=require('./repository');
const {createFinancialTools}=require('./finance');
const {createAcerttaService}=require('./service');
const {createPurchasesRepository}=require('./purchasesRepository');
const {createInsightsRepository}=require('./insightsRepository');
const {createAdvancedTools}=require('./advancedFinance');
const {createAcerttaController}=require('./controller');
const {createKnowledgeSearch}=require('./knowledge');
const {createQueryExecutor}=require('./query');
const {createPurchaseInsights}=require('./purchaseInsights');
const {createGeminiSettings}=require('./geminiSettings');
const {createDomainTools}=require('./domainTools');

function createAcerttaRouter({db,ensureAuthenticated,csrfCheck,createCsrfToken,getSummary,getAnalytics,fetchImpl,financeControlService}) {
  const repo=createAcerttaRepository(db);
  const purchases=createPurchasesRepository(db);
  const existing=createFinancialTools({getSummary,getAnalytics,getPurchases:purchases.list});
  const advanced=createAdvancedTools({getSummary,getAnalytics,insights:createInsightsRepository(db)});
  const purchaseInsights=createPurchaseInsights({purchases});
  const advancedNames=new Set(advanced.definitions.map(t=>t.function.name));
  const purchaseNames=new Set(purchaseInsights.definitions.map(t=>t.function.name));
  const finance={definitions:[...existing.definitions,...advanced.definitions,...purchaseInsights.definitions],
    execute:(name,args,context)=>purchaseNames.has(name)?purchaseInsights.execute(name,args,context):advancedNames.has(name)?advanced.execute(name,args,context):existing.execute(name,args,context)};
  const knowledge=createKnowledgeSearch();
  const domains=createDomainTools({db,financeControl:financeControlService});
  const queryExecutor=createQueryExecutor({finance,knowledge,domains});
  const service=createAcerttaService({repo,finance,getSummary,knowledge,queryExecutor,
    getGeminiConfig:createGeminiSettings(db),...(fetchImpl?{fetchImpl}:{})});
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
