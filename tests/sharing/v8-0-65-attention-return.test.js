'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createPurchaseSharingController } = require('../../src/controllers/purchaseSharing.controller');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root,file), 'utf8');

function harness() {
  const flashes=[];
  const service={
    getPendingDuplicateReviews(){return { reviews:[], pendingCount:0 };},
    getPendingContestReviews(){return { groups:[], pendingCount:0 };},
    getPendingResendReviews(){return { groups:[], pendingCount:0 };},
    resolveDuplicate(){},
    respondContest(){return {accepted:true};},
    respondResend(){return {accepted:true};},
    getNextDuplicateReviewId(){return 11;},
    getNextContestReviewGroupId(){return 'group-2';},
    getNextResendReviewGroupId(){return 'group-3';}
  };
  const controller = createPurchaseSharingController({service, setFlash:(_r,k,v)=>flashes.push([k,v]),
    safeRenderView:(_res,view,data)=>({view,data})});
  const req = {
    user:{id:2},params:{id:'10',groupId:'group-1'},query:{},body:{action:'accept',decision:'show_both'},
    get(key){return ({ host:'acerttapay.com.br',referer:'https://acerttapay.com.br/detalhamento/2026/12' })[key.toLowerCase()] || '';}
  };
  const res = { locals:{ dashboardHref:'/detalhamento/2026/12' },
    redirect(target){ this.target=target; return this; }, status(code){ this.code=code; return this; }, send(text){this.body=text;return this;} };
  return {controller,service,req,res,flashes};
}

test('8.0.65: as tres telas apresentam retorno real e mantem CSRF e return_to em seus formularios', () => {
  const {controller,req,res}=harness();
  req.query.return_to='/month/2026/11';
  const duplicate=controller.duplicatePage(req,res);
  const contest=controller.contestPage(req,res);
  const resend=controller.resendPage(req,res);
  assert.equal(duplicate.data.backHref,'/month/2026/11');
  assert.equal(contest.data.backHref,'/month/2026/11');
  assert.equal(resend.data.backHref,'/month/2026/11');
  for(const view of ['views/sharing-duplicate.ejs','views/partials/sharing-group-review.ejs']) {
    const html=read(view);
    assert.match(html,/name="return_to"/);
    assert.match(html,/name="_csrf"/);
    assert.match(html,/href="<%= backHref \|\| '\/' %>"/);
    assert.doesNotMatch(html,/href="\/month"/);
  }
});

test('8.0.65: proxima pendencia preserva origem e finalizacao retorna a pagina correta', () => {
  const {controller,req,res,service}=harness();
  req.body.return_to='/month/2026/11?filter=active';
  controller.resolveDuplicate(req,res);
  assert.equal(res.target,'/sharing/duplicates/11?return_to=%2Fmonth%2F2026%2F11%3Ffilter%3Dactive');
  controller.respondContest(req,res);
  assert.equal(res.target,'/sharing/contests/group-2?return_to=%2Fmonth%2F2026%2F11%3Ffilter%3Dactive');
  controller.respondResend(req,res);
  assert.equal(res.target,'/sharing/resends/group-3?return_to=%2Fmonth%2F2026%2F11%3Ffilter%3Dactive');
  service.getNextDuplicateReviewId=()=>null;
  service.getNextContestReviewGroupId=()=>null;
  service.getNextResendReviewGroupId=()=>null;
  controller.resolveDuplicate(req,res);assert.equal(res.target,'/month/2026/11?filter=active');
  controller.respondContest(req,res);assert.equal(res.target,'/month/2026/11?filter=active');
  controller.respondResend(req,res);assert.equal(res.target,'/month/2026/11?filter=active');
});

test('8.0.65: retorno invalido ou de origem externa usa dashboard e nunca /month sem competencia',()=>{
  const {controller,req,res,service}=harness();
  const malicious = ['//evil.tld','https://evil.tld','/month','/sharing/contests/id','/lock','/%2fevil.com','/\\evil'];
  for(const raw of malicious){
    req.body.return_to=raw;
    req.query.return_to='';
    req.get=(key)=>key==='host'?'acerttapay.com.br':key==='referer'?'https://evil.tld/month/2026/10':'';
    service.getNextDuplicateReviewId=()=>null;
    service.getNextContestReviewGroupId=()=>null;
    service.getNextResendReviewGroupId=()=>null;
    controller.resolveDuplicate(req,res);assert.equal(res.target,'/detalhamento/2026/12');
    controller.respondContest(req,res);assert.equal(res.target,'/detalhamento/2026/12');
    controller.respondResend(req,res);assert.equal(res.target,'/detalhamento/2026/12');
  }
  req.body.return_to=''; req.query.return_to='';
  req.get=(key)=>key==='host'?'acerttapay.com.br':key==='referer'?'https://acerttapay.com.br/geral/2026/12':'';
  assert.equal(controller.duplicatePage(req,res).data.backHref,'/geral/2026/12');
});

test('8.0.65: erro de decisao conserva a origem e reabre o mesmo grupo',()=>{
  const {controller,req,res,service}=harness();
  req.body.return_to='/detalhamento/2026/12';
  service.respondContest=()=>{throw new Error('Mes fechado');};
  service.respondResend=()=>{throw new Error('Mes fechado');};
  service.resolveDuplicate=()=>{throw new Error('Erro');};
  controller.respondContest(req,res);
  assert.equal(res.target,'/sharing/contests/group-1?return_to=%2Fdetalhamento%2F2026%2F12');
  controller.respondResend(req,res);
  assert.equal(res.target,'/sharing/resends/group-1?return_to=%2Fdetalhamento%2F2026%2F12');
  controller.resolveDuplicate(req,res);
  assert.equal(res.target,'/sharing/duplicates/10?return_to=%2Fdetalhamento%2F2026%2F12');
});

test('8.0.65: painel acrescenta contestacoes e reenvios com contagem por grupo, em qualquer mes',()=>{
  const route=read('server.runtime.js');
  const start=route.indexOf('const detailReturnHref');
  const stop=route.indexOf('const pluggyDuplicateOpenCount',start);
  assert.ok(start>0 && stop>start);
  const section=route.slice(start,stop);
  assert.match(section,/getDuplicateAttentionSummary\(userId\)/);
  assert.match(section,/getContestAttentionSummary\(userId\)/);
  assert.match(section,/getResendAttentionSummary\(userId\)/);
  assert.match(section,/href: `\/sharing\/contests\//);
  assert.match(section,/href: `\/sharing\/resends\//);
  assert.match(section,/firstGroupId/);
  assert.match(section,/actionLabel: 'Revisar'/);
  assert.doesNotMatch(section,/WHERE|SELECT|related_type|closed_month/);
  assert.match(read('src/sharing/service.js'),/countPendingDecisionGroups\(ownerUserId, 'contest'\)/);
  assert.match(read('src/sharing/service.js'),/countPendingDecisionGroups\(recipientUserId, 'resend'\)/);
});
