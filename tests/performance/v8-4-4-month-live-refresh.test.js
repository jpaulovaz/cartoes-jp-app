'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=(p)=>fs.readFileSync(path.join(root,p),'utf8');
const runtime=read('server.runtime.js');
const month=read('views/month.ejs');
const app=read('public/app.js');

test('8.4.4: refresh mensal autenticado usa mesmo filtro e pagina de 40, sem mutacao',()=>{
  assert.match(runtime,/app\.get\("\/month\/:year\/:month\/refresh", ensureAuthenticated, renderMonthWithProgressiveRows\)/);
  const begin=runtime.indexOf('function renderMonthWithProgressiveRows');
  const refresh=runtime.indexOf('if (isRefreshFragment)',begin);
  const end=runtime.indexOf('// Mesmo contrato financeiro de /summary',refresh);
  const fragment=runtime.slice(refresh,end);
  assert.ok(begin>0&&refresh>begin&&end>refresh);
  for(const snippet of ['setNoStoreHeaders(res)','liveMonthSlice(monthLedgerRows, visibleCount)','monthRowsSignature(monthLedgerRows)','calculateMonthPageKpis(monthOverviewForKpis(userId, month, year))','monthLedgerRowsForView: page.rows','updatedEntries: txns.filter']) {
    assert.ok(runtime.slice(begin,end).includes(snippet),snippet);
  }
  assert.match(fragment,/res\.render\(template, locals/);
  assert.match(fragment,/res\.json\(\{/);
  assert.match(fragment,/kpisDesktopHtml, kpisMobileHtml/);
  assert.doesNotMatch(fragment,/\b(?:INSERT|UPDATE|DELETE|BEGIN TRANSACTION)\b/);
  assert.ok(runtime.indexOf('WHERE t.user_id = ? AND',begin)<refresh);
});

test('8.4.4: manual purchase awaits SQLite transaction and returns created installments for the correct competence',()=>{
  const route=runtime.slice(runtime.indexOf('app.post("/txn/manual"'),runtime.indexOf('app.post("/recurring/:id/state"'));
  assert.match(route,/db\.transaction\(\(\) => \{/);
  assert.match(route,/allCreatedTxnIds\.push\(txnIdCreated\)/);
  assert.ok(route.indexOf('db.transaction')<route.indexOf('if (jsonMode) {\n      return res.json('));
  assert.match(route,/createdTxnIds: allCreatedTxnIds/);
  assert.match(route,/competences: installmentMonths\.map\(\(item, index\) =>/);
  assert.match(route,/if \(lockedInstallment\)/);
  assert.match(route,/queueUnassignedPurchaseDiscovery\(userId\)/);
});

test('8.4.4: desktop e PWA enviam POST AJAX com mesmo contrato e tratam erro sem repetir automaticamente',()=>{
  const desktop=app.slice(app.indexOf('function setupManualPurchaseModal'),app.indexOf('function setupGlobalManualPurchaseModal'));
  const mobile=app.slice(app.indexOf('function setupGlobalManualPurchaseModal'),app.indexOf("document.addEventListener('DOMContentLoaded'",app.indexOf('function setupGlobalManualPurchaseModal')));
  for(const src of [desktop,mobile]){
    assert.match(src,/event\.preventDefault\(\)/);
    assert.match(src,/await fetch\(form\.action/);
    assert.match(src,/redirect: 'manual'/);
    assert.match(src,/credentials: 'same-origin'/);
    assert.match(src,/await clearManualPurchaseDraftRecord\(\)/);
    assert.match(src,/op:manual-purchase-created/);
    assert.match(src,/createdTxnIds: data\.createdTxnIds \|\| \[\]/);
    assert.match(src,/Não foi possível confirmar o salvamento/);
    assert.doesNotMatch(src,/setTimeout\([^]*?fetch\(form\.action/);
  }
  assert.match(desktop,/if \(submitting\) return/);
  assert.match(mobile,/if \(submitting\) return/);
  assert.match(app,/link\.textContent = 'Ver compra'/);
  assert.match(app,/samePeriod && !hasFilter/);
});

test('8.4.4: lista e KPIs atualizam sem reload, assinatura de rolagem renovada',()=>{
  assert.match(month,/window\.addEventListener\('op:manual-purchase-created'/);
  assert.match(month,/url\.search = params\.toString\(\)/);
  assert.match(month,/\+ '\/refresh'/);
  assert.match(month,/params\.set\('created_ids', createdIds\.join\(','\)\)/);
  assert.match(month,/if \(!relevant \|\| !tbody\) return/);
  assert.match(month,/pendingCreatedIds\.add\(id\)/);
  assert.match(month,/desktopKpis\.innerHTML = data\.kpisDesktopHtml/);
  assert.match(month,/mobileKpis\.innerHTML = data\.kpisMobileHtml/);
  assert.match(month,/tbody\.insertBefore/);
  assert.match(month,/existing\.outerHTML === fresh\.outerHTML/);
  assert.doesNotMatch(month,/tbody\.replaceChildren/);
  assert.match(month,/installRefreshedPaging\(data\)/);
  assert.match(month,/\+\+paginationEpoch/);
  assert.match(month,/if \(runEpoch !== paginationEpoch\) return/);
  assert.match(month,/rowById\.set\(id, row\)/);
  assert.match(month,/txnsById\.set\(String\(entry\.id\), entry\)/);
  assert.match(month,/if \(emptyState\) emptyState\.hidden = data\.total > 0/);
  assert.match(month,/if \(!relevant/);
  assert.doesNotMatch(month.slice(month.indexOf("window.addEventListener('op:manual-purchase-created'"),month.indexOf('enterSelectionBtn?.addEventListener',month.indexOf("window.addEventListener('op:manual-purchase-created'"))),/window\.location\.reload\(\)/);
});
