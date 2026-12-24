'use strict';
// Admin-only API for MariaDB operational runtime. Not mounted by SQLite PM2.
function createMariaDbOperationalPairingController({service,onInternalFailure}={}){
  if(!service||!['status','open','close','pending','decide'].every(k=>typeof service[k]==='function'))
    throw Error('M5C_PAIRING_CONTROLLER_DEPS_REQUIRED');
  function denied(req,res){
    if(req.user?.role!=='admin') {res.sendStatus(403);return true;}
    return false;
  }
  function failure(error,res){
    if(typeof onInternalFailure==='function')onInternalFailure(error);
    if(!res.headersSent)res.status(409).json({error:'Não foi possível alterar a autorização de conexão.'});
  }
  return Object.freeze({
    async status(req,res){if(denied(req,res))return;try{return res.json(await service.status(req.user));}catch(e){return failure(e,res);}},
    async pending(req,res){if(denied(req,res))return;try{return res.json(await service.pending(req.user));}catch(e){return failure(e,res);}},
    async window(req,res){if(denied(req,res))return;
      const action=String(req.body?.action||'');
      if(!['open','close'].includes(action))return res.sendStatus(400);
      try{return res.json(await service[action](req.user));}catch(e){return failure(e,res);}
    },
    async decide(req,res){if(denied(req,res))return;
      try{return res.json(await service.decide(req.user,{requestId:req.params.id,
        decision:req.body?.decision,consent:req.body?.consent}));}catch(e){return failure(e,res);}
    }
  });
}
module.exports={createMariaDbOperationalPairingController};
