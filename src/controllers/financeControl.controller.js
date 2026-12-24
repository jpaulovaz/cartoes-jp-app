'use strict';
const {createFinanceControlService,FinanceError}=require('../services/financeControl.service');
function createFinanceControlController(deps={}){
 const service=deps.service||createFinanceControlService(deps);
 // Express 4 não captura rejeições async; esperar o SQL e não anunciar
 // sucesso antes de COMMIT. O serviço SQLite síncrono segue compatível.
 const respond=async (res,fn)=>{
  try {
   const result=await fn();
   if(res.headersSent||res.writableEnded)return;
   return res.json({ok:true,message:'Alteração salva.',id:result==null?null:String(result)});
  } catch(e) {
   if(!(e instanceof FinanceError)) console.error('[finance-control]',e?.code||'FINANCE_PERSISTENCE_FAILED');
   if(res.headersSent||res.writableEnded)return;
   return res.status(e instanceof FinanceError?e.status:500).json({ok:false,message:e instanceof FinanceError?e.message:'Não foi possível salvar. Tente novamente.'});
  }
 };
 return {
  createOneoff(req,res){return respond(res,()=>service.saveOneoff(req.user.id,req.body.kind,req.body));},
  editOneoff(req,res){return respond(res,()=>service.saveOneoff(req.user.id,req.body.kind,req.body,req.params.id));},
  deleteOneoff(req,res){return respond(res,()=>service.deleteOneoff(req.user.id,req.body.kind,req.params.id));},
  paymentOneoff(req,res){return respond(res,()=>service.payOneoff(req.user.id,req.params.id,req.body.paid_at||null));},
  createFixed(req,res){return respond(res,()=>service.createFixed(req.user.id,req.body));},
  editFixed(req,res){return respond(res,()=>service.editFixed(req.user.id,req.params.id,req.body.month,req.body));},
  actionFixed(req,res){return respond(res,()=>service.fixedCommand(req.user.id,req.params.id,req.body.month,req.body.action,req.body.paid_at||null));}
 };
}
module.exports={createFinanceControlController};
