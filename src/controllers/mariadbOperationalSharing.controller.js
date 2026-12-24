'use strict';
const { positiveId } = require('../repositories/mariadbOperationalAuth.repository');
const { money } = require('../services/mariadbOperationalPresentation.service');
function selectedReference(raw, family=false) {
  const text=String(raw ?? '');
  const match=family?/^([1-9]\d{0,15}):([1-9]\d{0,15}):([1-9]\d{0,15})$/.exec(text):
    /^([1-9]\d{0,15}):([1-9]\d{0,15})$/.exec(text);
  if (!match) throw Error('SHARING_INVALID_ID');
  return match.slice(1).map(positiveId);
}
function createMariaDbOperationalSharingController({ sharing, view, onInternalFailure } = {}) {
  if (!sharing || !view || !['syncOne','syncInstallments','decideDuplicate','contest','respondContest'].every(k=>
    typeof sharing[k]==='function') ||
    !['eligible','outgoing','incoming','events'].every(k=>typeof view[k]==='function'))
    throw Error('MARIADB_SHARING_CONTROLLER_DEPS_REQUIRED');
  function failure(res,err) {
    const code=String(err?.code||err?.message||'');
    const expected=/^SHARING_[A-Z0-9_]+$/.test(code) || code==='MARIADB_AUTH_ID_INVALID';
    const notFound=code==='SHARING_PROJECTION_NOT_FOUND';
    if (!expected && typeof onInternalFailure==='function') onInternalFailure(err);
    if (!res.headersSent) return res.status(notFound?404:expected?409:500)
      .render('mariadb-operational-error',{message:
        expected?'Operacao indisponivel para este compartilhamento. Confira o estado e a autorizacao.':
          'Nao foi possivel concluir o compartilhamento.'});
  }
  async function execute(req,res,action) {
    try {
      await action();
      req.session.opFlash='Operacao de compartilhamento concluida.';
      return res.redirect('/sharing');
    } catch(error) { return failure(res,error); }
  }
  return Object.freeze({
    async page(req,res) {
      try {
        const [eligible,outgoing,incoming,events]=await Promise.all([
          view.eligible(req.user.id),view.outgoing(req.user.id),view.incoming(req.user.id),view.events(req.user.id)
        ]);
        return res.render('mariadb-operational-sharing',{eligible,outgoing,incoming,events,money});
      } catch(error) { return failure(res,error); }
    },
    one(req,res) { return execute(req,res,()=>sharing.syncOne(req.user.id,
      ...selectedReference(req.body.txn_ref))); },
    family(req,res) { return execute(req,res,()=>{
      const [start,recipient,root]=selectedReference(req.body.txn_ref,true);
      return sharing.syncInstallments(req.user.id,root,recipient,{
        scope:req.body.scope,startTxnId:req.body.scope==='all'?null:start
      });
    }); },
    duplicate(req,res) { return execute(req,res,()=>sharing.decideDuplicate(req.user.id,
      positiveId(req.params.id),req.body.decision,
      req.body.decision==='replace_manual'?positiveId(req.body.candidate_txn_id):undefined)); },
    contest(req,res) { return execute(req,res,()=>sharing.contest(req.user.id,positiveId(req.params.id))); },
    respond(req,res) { return execute(req,res,()=>sharing.respondContest(req.user.id,
      positiveId(req.params.id),req.body.decision)); }
  });
}
module.exports={createMariaDbOperationalSharingController};
