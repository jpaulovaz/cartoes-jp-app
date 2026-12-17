'use strict';
const express=require('express');
const { createBankAccountsController }=require('../controllers/bankAccounts.controller');

function createBankAccountsRouter(deps={}){
  const router=express.Router();
  const controller=deps.controller||createBankAccountsController(deps);
  router.use(deps.ensureAuthenticated);
  router.get('/bank-account/:year(\\d{4})/:month(\\d{1,2})',controller.index);
  router.get('/bank-account',controller.index);
  router.post('/bank-account/items/:itemId/accounts/activate',deps.csrfCheck,controller.activate);
  router.post('/bank-account/items/:itemId/accounts/:accountId/deactivate',deps.csrfCheck,controller.deactivate);
  return router;
}
module.exports={createBankAccountsRouter};
