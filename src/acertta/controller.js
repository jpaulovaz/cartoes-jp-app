'use strict';

function createAcerttaController({repo,service,createCsrfToken}) {
  function noStore(res) {res.set('Cache-Control','no-store, private');res.set('X-Content-Type-Options','nosniff');}
  function user(req) {return Number(req.user.id);}
  return {
    render(req,res) {
      noStore(res);
      return res.render('acertta', {
        title:'Acertta | Assistente financeiro',
        acerttaCsrfToken:createCsrfToken(req),
        acerttaFirstName:String(req.user.name||req.user.email||'').trim().split(/\s+/)[0].slice(0,50)||'você',
        initialThreads:repo.listConversations(user(req))
      });
    },
    conversations(req,res) {noStore(res);return res.json({threads:repo.listConversations(user(req))});},
    messages(req,res) {
      noStore(res);
      const rows=repo.listMessages(user(req),req.params.id);
      if (!rows) return res.status(404).json({error:'Conversa não encontrada.'});
      return res.json({messages:rows});
    },
    async send(req,res) {
      noStore(res);
      if (!req.is('application/json')) return res.status(415).json({error:'Formato de envio inválido.'});
      const question=req.body?.message;
      const threadId=req.body?.threadId == null ? null : req.body.threadId;
      if (typeof question !== 'string' || !question.trim() || question.length>700 || /[\u0000-\u0008\u000e-\u001f]/.test(question) || (threadId != null && typeof threadId !== 'string')) {
        return res.status(400).json({error:'Digite uma pergunta de até 700 caracteres.'});
      }
      const nav=req.session?.monthNavigationContext;
      const parts=Object.fromEntries(new Intl.DateTimeFormat('en-US',{timeZone:'America/Sao_Paulo',year:'numeric',month:'numeric'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
      const period=nav && Number(nav.year)>=2000 && Number(nav.month)>=1 && Number(nav.month)<=12
        ? {year:Number(nav.year),month:Number(nav.month)}
        : {year:Number(parts.year),month:Number(parts.month)};
      const result=await service.getReply({userId:user(req),userName:req.user.name||req.user.email,question:question.trim(),threadId,period,isAdmin:req.user.role==='admin'});
      return res.status(result.status).json(result.status===200 ? {ok:true,threadId:result.threadId,answer:result.answer} : {ok:false,error:result.error});
    },
    remove(req,res) {
      noStore(res);
      const success=repo.deleteConversation(user(req),req.params.id);
      if (!success) return res.status(404).json({error:'Conversa não encontrada.'});
      return res.json({ok:true});
    },
    removeAll(req,res) {
      noStore(res);
      const removed=repo.deleteAll(user(req));
      return res.json({ok:true,removed});
    }
  };
}

module.exports = { createAcerttaController };
