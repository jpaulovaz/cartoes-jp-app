'use strict';
// Tests the imported purchase's source identity and scope, independently of production data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const identity = require('../src/importEditIdentity');

const root = path.join(__dirname, '..');
const runtime = fs.readFileSync(path.join(root, 'server.runtime.js'), 'utf8');
const month = fs.readFileSync(path.join(root, 'views/month.ejs'), 'utf8');
const details = fs.readFileSync(path.join(root, 'views/txn.ejs'), 'utf8');

function extractFunction(name) {
  const marker = `function ${name}(`;
  const start = runtime.indexOf(marker);
  assert.ok(start !== -1, `Missing function: ${name}`);
  const opening = runtime.indexOf('{', start);
  let depth = 0;
  for (let i = opening; i < runtime.length; i++) {
    if (runtime[i] === '{') depth++;
    else if (runtime[i] === '}' && --depth === 0) return runtime.slice(start, i + 1);
  }
  throw new Error(`Cannot extract ${name}`);
}

const original = {
  import_id: 51, card_id: 3, month: 12, year: 2026,
  txn_date: '2026-11-28', description: 'Mercado (01/03)', amount_cents: 333,
  card_number: '1234', raw_json: JSON.stringify({descricao:'Mercado 01/03', valor:'3,33', source:'statement_import'})
};
const savedRaw = identity.preserveOriginalImportedTransaction(original, '2026-12-11T10:00:00.000Z');
const saved = identity.originalForTransaction({raw_json:savedRaw});
assert.equal(saved.amountCents, 333);
assert.equal(saved.description, 'Mercado (01/03)');
assert.equal(saved.statementDescription, 'Mercado 01/03');
assert.equal(saved.month, 12);
assert.equal(identity.originalForTransaction({raw_json:identity.preserveOriginalImportedTransaction({...original, raw_json:savedRaw, amount_cents:334, description:'Mercado corrigido'}, '2026-12-12T10:00:00Z')}).amountCents, 333, 'Source must never be overwritten by later edits');
assert.equal(identity.preserveOriginalImportedTransaction({import_id:null}, 'x'), null);

const sourceItem = {isoDate:'2026-11-28',description:'Mercado 01/03',amountCents:333,cardNumber:'1234'};
const sourceKey = identity.previewItemIdentity(sourceItem,3,12,2026);
assert.ok(identity.originalIdentityKeys(saved).includes(sourceKey), 'Statement description must match the preserved import origin');
assert.notEqual(sourceKey, identity.previewItemIdentity({...sourceItem,amountCents:334},3,12,2026), 'A cent adjustment must not rewrite the imported origin');

const testContext = {
  Map, Number, Array, Set,
  previewItemIdentity:identity.previewItemIdentity,
  originalIdentityKeys:identity.originalIdentityKeys,
  buildImportDayAmountKey:({txnDate,amountCents})=>`${txnDate}::${Number(amountCents)||0}`,
  compareImportExistingMatches:(a,b)=>a.id-b.id,
  normalizeImportDuplicateText:(value)=>String(value||'').trim().toLowerCase(),
  normalizeImportCardNumber:(value)=>String(value||'').trim(),
  getEditedImportedRowsForOriginalPeriod:()=>[],
  getExistingImportMonthRows:()=>[]
};
vm.createContext(testContext);
for (const fn of ['getImportMatchesForItem','validateEditedImportedReimport']) {
  vm.runInContext(extractFunction(fn),testContext,{timeout:2000});
}
const editedRow = {
  id:15, isImported:true, cardId:3, month:12, year:2026,
  txnDate:'2026-11-29',description:'Mercado corrigido',amountCents:334,
  cardNumber:'1234', editedOriginal:saved,
  installment:{position:1,total:3}, normalizedBaseDescription:'mercado'
};
const found = testContext.getImportMatchesForItem(sourceItem,new Map(),new Map([[sourceKey,[editedRow]]]),3,12,2026,[]);
assert.equal(found.length,1,'An edited purchase must match the original statement when re-importing');
assert.equal(found[0].id,15);

const futureItem = {isoDate:'2026-11-28',description:'Mercado (02/03)',amountCents:334,cardNumber:'1234',installment:{position:2,total:3,baseDescription:'Mercado'}};
const generatedFuture = {...editedRow,id:16,month:1,year:2027,installment:{position:2,total:3},amountCents:333};
const futureMatches = testContext.getImportMatchesForItem(futureItem,new Map(),new Map(),3,1,2027,[generatedFuture]);
assert.equal(futureMatches.length,1,'Projected future installment with cent difference must be shown for review');

const existingExact = {...editedRow,id:16,editedOriginal:null,txnDate:'2026-11-28',description:'Mercado 01/03',amountCents:333};
testContext.getEditedImportedRowsForOriginalPeriod=()=>[editedRow];
testContext.getExistingImportMonthRows=()=>[editedRow,existingExact];
const preview = {cardId:3,month:12,year:2026,items:[sourceItem,{...sourceItem}]};
assert.throws(()=>testContext.validateEditedImportedReimport(1,preview,[sourceItem]), /já foi importada e editada/,'Two existing identical entries cannot be imported a third time');
assert.doesNotThrow(()=>testContext.validateEditedImportedReimport(1,{...preview,items:[...preview.items,{...sourceItem}]},[sourceItem]),'An actual third occurrence in the statement can be imported');
assert.doesNotThrow(()=>testContext.validateEditedImportedReimport(1,preview,[]));

// Source financial edits are never propagated, but local assignment remains independent.
const scopeContext = {
  Number, String,
  getRecurringCategoryScopeRows:(_uid,row)=>[row,{id:99}],
  getInstallmentScopeRows:(_uid,row,scope)=>scope==='future'?[row,{id:99}]:[row],
  getMonthDelta:(y1,m1,y2,m2)=>(y2-y1)*12+m2-m1,
  shiftMonth:(year,month,delta)=>({year,month:month+delta})
};
vm.createContext(scopeContext);
vm.runInContext(extractFunction('getPurchaseCategoryScopeRows'),scopeContext,{timeout:2000});
vm.runInContext(extractFunction('buildMoveTargets'),scopeContext,{timeout:2000});
const imported={id:5,import_id:9,month:12,year:2026};
const manual={id:6,import_id:null,month:12,year:2026};
assert.equal(scopeContext.getPurchaseCategoryScopeRows(1,imported,'future').length,1);
assert.equal(scopeContext.getPurchaseCategoryScopeRows(1,manual,'future').length,2);
assert.equal(scopeContext.buildMoveTargets(1,[imported],1,2027,'future').length,1);
assert.equal(scopeContext.buildMoveTargets(1,[manual],1,2027,'future').length,2);
assert.match(month, /resolveSelectionScope\(items\.filter\(\(item\) => !item\.import_id\), \{ actionLabel: 'mudar a categoria'/);
assert.match(month, /resolveSelectionScope\(items\.filter\(\(item\) => !item\.import_id\), \{ actionLabel: 'mover para outra fatura'/);
assert.match(details, /!txn\.import_id && \(hasFutureInstallments \|\| txn\.recurring_rule_id\)\) \? '1' : '0'/);
assert.match(runtime, /const applyScope = Number\(txn\.import_id \|\| 0\) > 0\s*\? 'single'/);
assert.match(runtime, /raw_json = COALESCE\(\?, raw_json\)/);
assert.match(runtime, /validateEditedImportedReimport,/);
assert.ok(!runtime.includes('Compras importadas ainda não entram na edição completa'));
assert.match(month, /if \(!item\.import_id && \(item\.has_future_installments \|\| item\.recurring_rule_id\)\)/);
assert.match(details, /!txn\.import_id && \(hasFutureInstallments \|\| txn\.recurring_rule_id\)/);
assert.match(details, /data-installment-scope-form="delete"/);
assert.match(details, /data-txn-save-button/);
assert.match(runtime, /const targetRows = getInstallmentScopeRows\(userId, txn, applyScope\);/);
assert.match(runtime, /replaceAllocationsForTransactions\(userId, targetRows, allocationPlan\)/);
assert.match(runtime, /isMonthClosed\(userId, txn\.month, txn\.year\)/);
console.log('OK - edição de importadas por mês, identidade de origem, revisão de centavos e escopo de atribuição preservado.');
