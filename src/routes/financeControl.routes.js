'use strict';
const express=require('express');
const {createFinanceControlController}=require('../controllers/financeControl.controller');
function createFinanceControlRouter(deps={}) {
 const router=express.Router(),c=createFinanceControlController(deps);
 router.use('/finance-control',deps.ensureAuthenticated);
 router.post('/finance-control/oneoffs',deps.csrfCheck,c.createOneoff);
 router.post('/finance-control/oneoffs/:id/edit',deps.csrfCheck,c.editOneoff);
 router.post('/finance-control/oneoffs/:id/delete',deps.csrfCheck,c.deleteOneoff);
 router.post('/finance-control/oneoffs/:id/payment',deps.csrfCheck,c.paymentOneoff);
 router.post('/finance-control/fixed',deps.csrfCheck,c.createFixed);
 router.post('/finance-control/fixed/:id/edit',deps.csrfCheck,c.editFixed);
 router.post('/finance-control/fixed/:id/action',deps.csrfCheck,c.actionFixed);
 return router;
}
module.exports={createFinanceControlRouter};
