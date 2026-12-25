'use strict';
const assert = require('node:assert/strict');
const {test} = require('node:test');
const Module = require('node:module');

function loadController(file, serviceModule, serviceCreator) {
  const original = Module._load;
  Module._load = function(request,parent,isMain) {
    if (request === serviceModule) return serviceCreator;
    return original.call(this,request,parent,isMain);
  };
  try {return require(file);}
  finally {Module._load = original;}
}
function response() {
  return {statusCode:200,body:null,status(code){this.statusCode=code;return this;},json(body){this.body=body;return this;}};
}

test('monthly email: request is validated, then accepted without sending',async () => {
  let validated = 0, sent = 0, queued = null;
  const {createMonthlyEmailSummaryController} = loadController('../../src/controllers/monthlyEmailSummary.controller',
    '../services/monthlyEmailSummary.service', {createMonthlyEmailSummaryService:()=>({})});
  const svc={async sendMonthlySummaryEmail(args){if(args.validateOnly)validated++;else sent++;return {ready:true};}};
  const controller=createMonthlyEmailSummaryController({service:svc,
    jobQueue:{enqueue(args){queued=args;return{id:7}}}, buildAppUrl:(_req,p)=>`https://example.test${p}`});
  const res=response();
  await controller.send({user:{id:3},params:{year:'2026',month:'12'},body:{sections:{overview:true}}},res);
  assert.equal(validated,1);assert.equal(sent,0);assert.equal(res.statusCode,202);
  assert.equal(queued.userId,3);assert.equal(queued.kind,'monthly_email');
  assert.equal(queued.payload.urls.appUrl,'https://example.test/geral');
  assert.equal(res.body.jobId,7);
});

test('WhatsApp: denied request is never accepted for a background send',async () => {
  let queued=0;
  const {createSocialShareController}=loadController('../../src/controllers/socialShare.controller',
    '../services/socialShare.service',{createSocialShareService:()=>({})});
  const controller=createSocialShareController({
    service:{async sendWhatsappSummary(){return{status:403,body:{error:'Acesso negado.'}};}},
    jobQueue:{enqueue(){queued++;return{id:2}}}
  });
  const res=response();
  await controller.sendWhatsappSummary({user:{id:1},body:{imageBase64:'abc'}},res);
  assert.equal(res.statusCode,403);assert.equal(queued,0);
});

test('WhatsApp: valid request queues one delivery, no network wait',async () => {
  let validations=0, enqueued=null;
  const {createSocialShareController}=loadController('../../src/controllers/socialShare.controller',
    '../services/socialShare.service',{createSocialShareService:()=>({})});
  const controller=createSocialShareController({
    service:{async sendWhatsappSummary({validateOnly}){assert.equal(validateOnly,true);validations++;return{status:200,body:{success:true}};}},
    jobQueue:{enqueue(v){enqueued=v;return{id:20}}}
  });
  const res=response();
  await controller.sendWhatsappSummary({user:{id:1},body:{imageBase64:'abc'}},res);
  assert.equal(res.statusCode,202);assert.equal(validations,1);
  assert.equal(enqueued.kind,'whatsapp_summary');assert.equal(enqueued.scopeKey,'whatsapp:1');
});

test('manual backup: only administrators can enqueue it',async () => {
  const {createAdminCoreController}=require('../../src/controllers/adminCore.controller');
  let queued=0;
  const service={async runBackup(){throw Error('backup should not run inside request');}};
  const make = isAdminUser => createAdminCoreController({service,isAdminUser,
    jobQueue:{enqueue(){queued++;return {id:3}}},renderAdmin:(_res,state)=>state});
  const res1={status(code){this.code=code;return this;},send(text){this.body=text;return this;}};
  await make(()=>false).runBackup({user:{id:1}},res1);
  assert.equal(res1.code,403);assert.equal(queued,0);
  const result = await make(()=>true).runBackup({user:{id:1}},{});
  assert.equal(result.success,'Backup iniciado.');assert.equal(queued,1);
});
