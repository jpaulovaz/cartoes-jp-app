'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=(rel)=>fs.readFileSync(path.join(root,rel),'utf8');

test('5.6.0 aligns version and PWA cache',()=>{
  assert.equal(JSON.parse(read('package.json')).version,'8.0.35');
  assert.match(read('public/sw.js'),/acerttapay-static-v8\.0\.35-global-rich-select1/);
  assert.match(read('public/sw.js'),/acerttapay-runtime-v8\.0\.35-global-rich-select1/);
});

test('5.6.0 removes tutorial copy from Pluggy import while preserving controls',()=>{
  const view=read('views/pluggy-import.ejs');
  assert.doesNotMatch(view,/Entenda estas opções|Ainda não configurado|Consultas automáticas ocorrem a cada 6 horas/);
  assert.doesNotMatch(view,/Obrigatório somente quando você escolher uma fatura inicial específica/);
  assert.match(view,/data-import-policy-picker/);
  assert.match(view,/Primeira fatura considerada/);
  assert.match(view,/Salvar configuração/);
  assert.match(view,/Importar selecionadas/);
});

test('5.6.0 removes explanatory-only cards without hiding real features',()=>{
  const month=read('views/month.ejs');
  const analytics=read('views/analytics.ejs');
  const security=read('views/partials/settings/security-section.ejs');
  const admin=read('views/admin.ejs');
  const importView=read('views/import.ejs');
  assert.doesNotMatch(month,/Jeito mais fácil de fazer/);
  assert.match(month,/Partes iguais/);
  assert.match(month,/Valor definido/);
  assert.doesNotMatch(analytics,/Ajuda com nomes|Como os nomes são consolidados|Como isso ajuda|Memória que você ensinou pro app/);
  assert.doesNotMatch(analytics,/Regras já aprendidas|Sugestões para validar|Estabelecimentos|Maior pressão/);
  assert.match(analytics,/Visão geral/);
  assert.match(analytics,/Evolução das faturas/);
  assert.doesNotMatch(security,/>Como funciona<|>Recuperação de acesso</);
  assert.match(security,/PIN e bloqueio automático/);
  assert.doesNotMatch(admin,/Prioridades operacionais/);
  assert.doesNotMatch(importView,/Fluxo de revisão/);
});

test('5.6.0 hides empty summary sections and preserves sharing section hierarchy',()=>{
  const summary=read('views/summary.ejs');
  const shares=read('views/pluggy-shares.ejs');
  assert.match(summary,/if \(visiblePersonPanel\.length > 0\)/);
  assert.match(summary,/if \(visibleDetailPeople\.length > 0 && visibleDetailCards\.length > 0\)/);
  assert.doesNotMatch(summary,/Quando ninguém estiver com valor em aberto|O resumo detalhado só aparece quando/);
  assert.match(shares,/Reconciliar compras/);
  assert.doesNotMatch(shares,/id="shares-received-title"|id="shares-sent-title"|Convites e compartilhamentos que chegam até você|Compartilhamentos que você enviou pela configuração/);
});

test('5.6.0 keeps safety and destructive confirmations',()=>{
  const pluggySettings=read('views/partials/settings/pluggy-section.ejs');
  const shares=read('views/pluggy-shares.ejs');
  const month=read('views/month.ejs');
  assert.match(pluggySettings,/Remover credenciais/);
  assert.match(pluggySettings,/Interrompe todas as consultas Pluggy/);
  assert.match(shares,/data-reconcile-preview-button/);
  assert.match(shares,/data-reconcile-confirm/);
  assert.doesNotMatch(shares,/data-share-stop-form|Interromper compartilhamento\?/);
  assert.match(month,/período está fechado|Mês fechado|fechado/i);
});

test('5.6.0 shows Pix phone help only for phone keys',()=>{
  const pix=read('views/partials/settings/pix-section.ejs');
  const settings=read('views/settings.ejs');
  assert.match(pix,/data-pix-phone-help/);
  assert.match(pix,/selfPixKeyType === 'phone'/);
  assert.match(settings,/function bindSelfPixKeyHelp\(\)/);
  assert.match(settings,/type\.value !== 'phone'/);
});
