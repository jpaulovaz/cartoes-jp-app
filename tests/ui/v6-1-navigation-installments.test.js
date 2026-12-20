'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');

test('6.2 desktop keeps financial shortcuts while analytics naming is coherent',()=>{
  const pkg=JSON.parse(read('package.json'));
  assert.equal(pkg.version,'8.0.36');
  const header=read('views/partials/header.ejs');
  const footer=read('views/partials/footer.ejs');
  const home=read('views/home.ejs') + read('views/partials/geral-month-card.ejs');
  const month=read('views/month.ejs');
  const summary=read('views/summary.ejs');
  const analytics=read('views/analytics.ejs');
  const app=read('public/app.js');
  // 7.3.1 renders the same destinations from a declarative desktop navigation map.
  for (const [key,label] of [['geral','Visão Mensal'],['month','Compras'],['summary','Resumo'],['analytics','Análises']]) {
    assert.ok(header.includes(`key: '${key}'`), `desktop link missing: ${key}`);
    assert.ok(header.includes(`label: '${label}'`), `desktop label missing: ${label}`);
  }
  const mainNavOrder = ["label: 'Painel'", "label: 'Visão Mensal'", "label: 'Resumo'", "label: 'Compras'"].map((label) => header.indexOf(label));
  assert.ok(mainNavOrder.every((value) => value >= 0));
  assert.deepEqual([...mainNavOrder].sort((a,b)=>a-b), mainNavOrder, 'desktop primary order preserved');
  assert.match(footer,/data-nav-key="painel"[\s\S]*>Painel<\/span>/);
  assert.match(footer,/data-nav-key="month"[\s\S]*>Compras<\/span>/);
  assert.match(footer,/data-nav-key="cards-overview"[\s\S]*>Cartões<\/span>/);
  assert.match(footer,/data-global-purchase-open[\s\S]*data-nav-key="cards-overview"/);
  assert.match(footer,/href="\/summary\/<%= yFoot %>\/<%= mFoot %>"/);
  assert.match(footer,/data-mobile-more-open[\s\S]*>Mais<\/span>/);
  assert.match(footer,/href="\/geral"[\s\S]*<strong>Visão Mensal<\/strong>/);
  assert.match(home,/AcerttaPay \| Visão Mensal/);assert.match(home,/>Visão Mensal<\/h1>/);
  assert.match(month,/AcerttaPay \| Compras/);assert.match(month,/>Compras do mês —/);
  assert.match(summary,/AcerttaPay \| Resumo/);assert.match(summary,/>Resumo —/);
  assert.match(analytics,/AcerttaPay \| Análises/);assert.match(analytics,/\['overview','Visão geral'/);assert.match(analytics,/data-op-tab-target="<%= key %>"/);
  assert.match(app,/return 'Visão Mensal'/);assert.match(app,/return 'Compras'/);assert.match(app,/return 'Resumo'/);assert.match(app,/return 'Análises'/);
  assert.doesNotMatch([home,month,summary,analytics].join('\n'),/>\s*Ver m[eê]s\s*</i);
  assert.match(home,/>\s*Análises\s*</i);
  assert.match(footer,/href="\/month\/<%= yFoot %>\/<%= mFoot %>"/);
  assert.match(footer,/href="\/summary\/<%= yFoot %>\/<%= mFoot %>"/);
  assert.match(footer,/href="\/analytics\/<%= yFoot %>\/<%= mFoot %>"/);
  const navigationCorpus = [
    header, footer, home, month, summary, analytics,
    read('views/detalhamento.ejs'), read('views/share.ejs'), read('views/whatsapp.ejs'),
    read('server.runtime.js'), read('public/offline.html')
  ].join('\n');
  for (const obsolete of ['Meu Radar','Ver mês','Ver mes','Abrir fechamento','Revisar fechamento','Ver próximos meses','Ver proximos meses','Ver pessoas do mês','Ver pessoas do mes']) {
    assert.equal(navigationCorpus.includes(obsolete), false, `nomenclatura antiga ainda visível: ${obsolete}`);
  }
});

test('6.2 duplicate review shows installment suffix and marks inferred numbers',()=>{
  const view=read('views/partials/pluggy-duplicate-review.ejs');
  const service=read('src/pluggy/duplicates-fin07b1.js');
  assert.match(view,/Parcela provável/);
  assert.match(view,/dupWithInstallment/);
  assert.match(view,/local_installment_number/);
  assert.match(view,/pluggy_installment_number/);
  assert.match(service,/reported_installment_number/);
  assert.match(service,/inferred_installment_number/);
  assert.match(service,/manualChainStmt/);
});

test('6.1 allocation scope is separate from destructive manual installment scope',()=>{
  const server=read('server.runtime.js');
  const month=read('views/month.ejs');
  assert.match(server,/function getAllocationScopeRows/);
  assert.match(server,/function savePluggyInstallmentRuleFromPlan/);
  assert.match(server,/m\.installment_number < COALESCE\(g\.total_installments, m\.total_installments, 0\)/);
  assert.match(server,/allowProportionalExactAcrossDifferentAmounts/);
  assert.match(month,/has_future_allocation_scope/);
  assert.match(month,/allocationScope: true/);
  assert.match(month,/has_future_allocation_scope/);
  assert.match(month,/resolveSelectionScope\(items, /);
  assert.match(server,/getInstallmentScopeRows/);
});
