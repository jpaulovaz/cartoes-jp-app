'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
// Standalone e-mail tests run even in sanitized CI environments without npm install.
const originalLoad = Module._load;
Module._load = function(request, parent, isMain) {
  if (request === './utils' && /src[\\/]emailMonthlySummaryTemplates\.js$/.test(parent?.filename || '')) {
    return { formatBRLFromCents:(cents) => (Number(cents || 0) / 100).toLocaleString('pt-BR', {style:'currency',currency:'BRL'}) };
  }
  return originalLoad.apply(this, arguments);
};
let buildMonthlySummaryEmailTemplate;
let createMonthlyEmailSummaryService;
try {
  ({ buildMonthlySummaryEmailTemplate } = require('../../src/emailMonthlySummaryTemplates'));
  ({ createMonthlyEmailSummaryService } = require('../../src/services/monthlyEmailSummary.service'));
} finally {
  Module._load = originalLoad;
}
const { renderEmailLayout, safeHttpUrl } = require('../../src/emailLayout');
const root = path.resolve(__dirname, '..', '..');

function model() {
  return {
    year: 2027, month: 1, isClosed: false,
    analyticsCharts: {
      kpis: { totalSpentCents: 243960, totalRemainingCardsCents: 3250 },
      categories: [{ label: 'Alimentação', total_cents: 93500, share_pct: 38 }],
      monthlyTrend: [{label:'01/2027', total_cents:243960, is_current:true}]
    },
    cardsPanel: [
      { card_name:'Cartão Inter', total_cents:512090, paid_cents:370060, due_date:'2027-01-11' }
    ],
    personPanel: [{ person_name:'Ana', total_cents:8000 }]
  };
}

function financeData() {
  return { month:'2027-01', receiptsCents:520000, pendingCents:72050 };
}

function inspectMarkup(html) {
  assert.match(html, /<table role="presentation"/);
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /@media screen and \(max-width:620px\)/);
  assert.match(html, /display:none!important/); // inbox preheader
  assert.doesNotMatch(html, /linear-gradient|display:flex|display:grid|width:calc\(/i);
  assert.doesNotMatch(html, /<script[\s>]|<iframe[\s>]/i);
}

test('monthly HTML uses new brand and readable mobile layout with separate financial perspectives', () => {
  const result = buildMonthlySummaryEmailTemplate({
    viewModel:model(), financeControl:financeData(),
    sections:{overview:true,cards:true,analytics:true,people:true},
    attachments:{transactionsCsv:false},
    appUrl:'https://app.acerttapay.com.br/geral', analyticsUrl:'https://app.acerttapay.com.br/analytics/2027/1'
  });
  inspectMarkup(result.html);
  assert.match(result.html, /#066c5d/);
  assert.match(result.html, /logo\.png/);
  assert.match(result.html, /Sua parte nas compras e rateios/);
  assert.match(result.html, /R\$\s*2\.439,60/);
  assert.match(result.html, /Total das faturas/);
  assert.match(result.html, /R\$\s*5\.120,90/);
  assert.match(result.html, /Recebimentos do mês/);
  assert.match(result.html, /R\$\s*5\.200,00/);
  assert.match(result.html, /Fixas e variáveis a pagar/);
  assert.match(result.html, /R\$\s*720,50/);
  assert.match(result.html, /não representam recebimentos/);
  assert.match(result.html, /Categorias e histórico de gastos/);
  assert.doesNotMatch(result.html, /CSV de compras anexado/);
  assert.match(result.text, /Sua parte nas compras e rateios/);
  assert.equal(result.audit.financePendingCents, 72050);
  assert.equal(result.audit.csvAttached, false);
});

test('disabled sections remove their data and CSV is explicit opt-in', () => {
  const result = buildMonthlySummaryEmailTemplate({
    viewModel:model(), financeControl:financeData(),
    sections:{ overview:true,cards:false,analytics:false,people:false },
    attachments:{ transactionsCsv:true }, csvMeta:{filename:'compras.csv',rowCount:8}
  });
  assert.doesNotMatch(result.html, /Compras por cartão|Categorias e histórico de gastos|Distribuição por pessoa/);
  assert.match(result.html, /CSV de compras anexado: compras\.csv/);
  assert.equal(result.audit.csvAttached,true);
  assert.equal(result.audit.csvRowCount,8);
  const noFinance = buildMonthlySummaryEmailTemplate({viewModel:model()});
  assert.doesNotMatch(noFinance.html, /Recebimentos do mês/);
});

test('period mismatch and invalid financial cents are not silently represented', () => {
  const notThisMonth = buildMonthlySummaryEmailTemplate({viewModel:model(),financeControl:{...financeData(),month:'2026-12'}});
  assert.doesNotMatch(notThisMonth.html,/Recebimentos do mês/);
  assert.throws(() => buildMonthlySummaryEmailTemplate({viewModel:model(),financeControl:{...financeData(),pendingCents:-1}}), /INVALID_MONTHLY_EMAIL_FINANCE_CENTS/);
});

test('dynamic values and links are safely escaped and protocol constrained', () => {
  const vm=model(); vm.cardsPanel[0].card_name='<svg onload=alert(1)>';
  const html=buildMonthlySummaryEmailTemplate({viewModel:vm,analyticsUrl:'javascript:alert(1)',appUrl:'https://app.acerttapay.com.br/geral'}).html;
  assert.match(html,/&lt;svg onload=alert\(1\)&gt;/);
  assert.doesNotMatch(html,/<svg onload=/);
  assert.doesNotMatch(html,/href="javascript:/);
  assert.equal(safeHttpUrl('javascript:alert(1)'), '');
  assert.equal(safeHttpUrl('https://name:secret@example.com/'),'');
  assert.match(renderEmailLayout({heading:'A & B',contentHtml:'OK'}),/A &amp; B/);
});

function withEmailResolver(resultBuilder, callback) {
  const filename=require.resolve('../../src/emailTemplates');
  const previous=Module._load;
  delete require.cache[filename];
  Module._load=function(request,parent,isMain){
    if (request==='./messageResolver' && parent?.filename===filename) {
      return {resolveMessage: resultBuilder};
    }
    return previous.apply(this,arguments);
  };
  try {return callback(require(filename));}
  finally {Module._load=previous; delete require.cache[filename];}
}

test('welcome keeps custom catalog text, special characters, administrator subject and safe CTA', () => {
  withEmailResolver((_key,_vars,_options)=>({title:'Título catálogo',body:'Olá, Ana!\n\nMensagem <interna> & pessoal.\nLink de entrada: https://app.acerttapay.com.br/login'}), ({buildWelcomeEmailTemplate})=>{
    const email=buildWelcomeEmailTemplate({appName:'AcerttaPay',recipientName:'Ana',loginUrl:'https://app.acerttapay.com.br/login',role:'user',customMessage:'Uma mensagem',subject:'Assunto definido no admin'});
    assert.equal(email.subject,'Assunto definido no admin');
    inspectMarkup(email.html);
    assert.match(email.html,/Seu acesso foi liberado/);
    assert.match(email.html,/Mensagem &lt;interna&gt; &amp; pessoal/);
    assert.match(email.html,/Acessar AcerttaPay/);
    assert.equal((email.html.match(/https:\/\/app\.acerttapay\.com\.br\/login/g)||[]).length>=2,true); // CTA and fallback
    assert.doesNotMatch(email.html,/Oi, Ana!.*Oi, Ana!/s);
    assert.match(email.text,/Link de entrada/);
  });
});

test('test message keeps editable copy and has a clear no-action completion message',()=>{
  withEmailResolver((_key,_vars,options)=>({title:options.fallbackTitle,body:'Teste recebido!\n\nTexto personalizado.'}), ({buildTestEmailTemplate})=>{
    const email=buildTestEmailTemplate({loginUrl:'https://app.acerttapay.com.br/login'});
    inspectMarkup(email.html);
    assert.match(email.html,/Teste de envio realizado/);
    assert.match(email.html,/Texto personalizado/);
    assert.match(email.html,/Nenhuma ação é necessária/);
    assert.match(email.html,/AcerttaPay/);
  });
});

test('service uses canonical user-scoped finance month and does not attach CSV by default', async()=>{
  const events=[];
  const requested=[];
  let csvCalls=0;
  let mailData;
  const repo={
    parseMonthYear:(month,year)=>({month:Number(month),year:Number(year)}),
    normalizeEmail:(email)=>email,
    getEmailRuntimeConfig:()=>({host:'smtp.local',port:587}),
    isEmailConfigured:()=>true,
    buildMonthlyReviewViewModel:(userId,month,year)=>{requested.push(['review',userId,year,month]);return model();},
    buildMonthTransactionsCsvExport:()=>{csvCalls++;return {filename:'export.csv',content:'header',rowCount:1};},
    buildAppUrl:(_req,path)=>'https://app.acerttapay.com.br'+path,
    getNextEmailAttemptNo:()=>1,
    createEmailDeliveryEvent:(event)=>{events.push(event);return 8;},
    finalizeEmailDeliveryEvent:(...args)=>events.push(args),
    sendEmail:async (_config,payload)=>{mailData=payload;return {messageId:'ok'};}
  };
  const svc=createMonthlyEmailSummaryService({repository:repo,financeControlService:{monthView:(userId,year,month)=>{
    requested.push(['finance',userId,year,month]);
    return {month:'2027-01',summary:{receipts:{total:520000},fixed:{pending:48000},variables:{pending:24050}}};
  }}});
  const result=await svc.sendMonthlySummaryEmail({user:{id:9169,name:'Teste',email:'example@example.com'},params:{month:'1',year:'2027'},body:{recipientMode:'self'}});
  assert.equal(result.ok,true);
  assert.deepEqual(requested,[['review',9169,2027,1],['finance',9169,2027,1]]);
  assert.equal(csvCalls,0);
  assert.equal(mailData.attachments.length,0);
  assert.match(mailData.html,/R\$\s*720,50/);
  assert.match(mailData.text,/Fixas e variáveis a pagar/);
  assert.equal(events[0].targetUserId,9169);
  assert.equal(events[0].payload.attachments.transactionsCsv,false);
});

test('opt-in CSV remains supported and is limited to login e-mail', async()=>{
  const sent=[];
  const repo={
    parseMonthYear:(month,year)=>({month:Number(month),year:Number(year)}),
    getEmailRuntimeConfig:()=>({}),isEmailConfigured:()=>true,
    buildMonthlyReviewViewModel:()=>model(),
    buildMonthTransactionsCsvExport:()=>({filename:'arquivo.csv',content:'valor',rowCount:1,byteLength:5}),
    buildAppUrl:()=>'/geral',getNextEmailAttemptNo:()=>1,
    createEmailDeliveryEvent:()=>1,finalizeEmailDeliveryEvent:()=>{},
    sendEmail:async (_cfg,payload)=>{sent.push(payload);return {messageId:'x'};}
  };
  const svc=createMonthlyEmailSummaryService({repository:repo});
  const user={id:9170,email:'conta@acerttapay.com.br'};
  await assert.rejects(svc.sendMonthlySummaryEmail({user,params:{year:2027,month:1},body:{recipientMode:'external',attachments:{transactionsCsv:true}}}),/seguranca|segurança/i);
  const out=await svc.sendMonthlySummaryEmail({user,params:{year:2027,month:1},body:{recipientMode:'self',attachments:{transactionsCsv:true}}});
  assert.equal(sent.length,1);
  assert.equal(sent[0].to,user.email);
  assert.equal(sent[0].attachments.length,1);
  assert.equal(out.csv.rowCount,1);
});

test('UI and worker keep the same privacy default and finance dependency',()=>{
  const modal=fs.readFileSync(path.join(root,'views/partials/monthly-email-summary-modal.ejs'),'utf8');
  const js=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
  const background=fs.readFileSync(path.join(root,'src/background/handlers.js'),'utf8');
  const runtime=fs.readFileSync(path.join(root,'server.runtime.js'),'utf8');
  assert.match(modal,/data-monthly-email-attachment="transactionsCsv"\s*>/);
  assert.match(js,/input\.checked = input\.defaultChecked/);
  assert.match(background,/buildEmailTransportLogContext,financeControlService/);
  assert.match(runtime,/createServerBackup,pluggyL5SchedulerService,financeControlService/);
});
