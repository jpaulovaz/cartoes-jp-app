'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { DatabaseSync } = require('node:sqlite');
const { createFinancesRepository } = require('../../src/repositories/finances.repository');
const { createFinancesService } = require('../../src/services/finances.service');

const root = path.resolve(__dirname, '../..');
function fixture() {
  const raw = new DatabaseSync(':memory:');
  raw.exec(`
    CREATE TABLE monthly_finances (
      id INTEGER PRIMARY KEY, user_id INTEGER, month INTEGER, year INTEGER,
      type TEXT, amount_mode TEXT, carry_key TEXT, description TEXT, category_id INTEGER,
      amount_cents INTEGER, formula TEXT DEFAULT '', is_paid INTEGER DEFAULT 0, paid_at TEXT,
      day_of_month INTEGER, schedule_kind TEXT
    );
    CREATE UNIQUE INDEX idx_test_unique_carry ON monthly_finances(user_id,month,year,carry_key) WHERE carry_key IS NOT NULL;
    CREATE TABLE monthly_finance_carry_exceptions (
      id INTEGER PRIMARY KEY, user_id INTEGER, carry_key TEXT, month INTEGER, year INTEGER,
      created_at TEXT, UNIQUE(user_id,carry_key,month,year)
    );
    CREATE TABLE monthly_finance_items (
      id INTEGER PRIMARY KEY, finance_id INTEGER, user_id INTEGER, item_date TEXT,
      item_source TEXT, amount_cents INTEGER, is_paid INTEGER, paid_at TEXT,
      created_at TEXT, updated_at TEXT
    );
    CREATE TABLE closed_months (user_id INTEGER, month INTEGER, year INTEGER);
  `);
  const db = {
    prepare: (sql) => raw.prepare(sql),
    transaction: (fn) => (...args) => {
      raw.exec('BEGIN IMMEDIATE');
      try { const out = fn(...args); raw.exec('COMMIT'); return out; }
      catch (error) { raw.exec('ROLLBACK'); throw error; }
    }
  };
  const getFinanceByIdForUser = (userId, id) => raw.prepare('SELECT * FROM monthly_finances WHERE id=? AND user_id=?').get(id, userId);
  const deps = {
    db, getFinanceByIdForUser,
    isMonthClosed: (userId, month, year) => Boolean(raw.prepare('SELECT 1 FROM closed_months WHERE user_id=? AND month=? AND year=?').get(userId, month, year)),
    getMonthLockMessage: () => 'Competência fechada.',
    normalizeMonthlyFinanceCarryKey: (value) => String(value || '').trim(),
    normalizeFinanceDayOfMonth: (value) => Number(value) || null,
    normalizeFinanceScheduleKind: (value) => value || null,
    normalizeFinanceType: (type) => type,
    normalizeFinanceAmountMode: (mode) => mode,
    sanitizeFinanceDescription: (value) => String(value || '').trim(),
    sanitizeVariableFinanceItems: (items) => items,
    normalizeFinancePaidFlag: (value) => Number(Boolean(value)),
    normalizePositiveInteger: (value) => Number(value) || 0,
    sumFinanceItemCents: (items) => items.reduce((sum, row) => sum + Number(row.amount_cents), 0),
    nowIso: () => '2026-12-19T12:00:00Z',
    serializeFinanceForApi: (userId, id) => getFinanceByIdForUser(userId, id),
    getFinanceItemsByFinanceId: (userId, financeId) => raw.prepare('SELECT * FROM monthly_finance_items WHERE finance_id=? AND user_id=?').all(financeId, userId),
    buildExpensePaymentProgress: () => ({}),
    syncFutureLegacyFixedFinanceScheduleFromRow: () => 0,
    getFriendlyErrorMessage: (error) => error.message,
    getFriendlyErrorDetails: (error) => ({ status: 500, message: error.message })
  };
  const repository = createFinancesRepository(deps);
  const service = createFinancesService({ repository });
  const add = ({ id, user=1, month, year=2027, type='expense', desc='Conta antiga', carry='series-a', mode='fixed', cents=0, paid=0 }) => {
    raw.prepare(`INSERT INTO monthly_finances(id,user_id,month,year,type,amount_mode,carry_key,description,
      amount_cents,formula,is_paid,paid_at,day_of_month,schedule_kind) VALUES(?,?,?,?,?,?,?,?,?,'',?,?,12,'due')`)
      .run(id, user, month, year, type, mode, carry, desc, cents, paid, paid ? '2027-01-01' : null);
  };
  return { raw, db, add, repository, service, close: () => raw.close() };
}

function description(f, id) { return f.raw.prepare('SELECT description FROM monthly_finances WHERE id=?').get(id)?.description; }

test('8.0.14: lápis em Saídas atualiza atual + futuros da mesma chave, sem mexer em valores, pagamentos, meses anteriores ou usuários', () => {
  const f = fixture();
  try {
    f.add({id:1,month:1,cents:12345,paid:1});
    f.add({id:2,month:2,cents:98765,paid:1});
    f.add({id:3,month:3,cents:1111});
    f.add({id:4,month:4,cents:2222});
    f.add({id:5,user:2,month:3,cents:3333});
    f.add({id:6,month:3,carry:'other',cents:4444});
    const originalFinancial = f.raw.prepare('SELECT id,amount_cents,is_paid,paid_at,day_of_month FROM monthly_finances ORDER BY id').all();
    const result = f.service.updateFinance(1,2,{field:'description',value:'Conta Tim',expected_description:'Conta antiga'});
    assert.equal(result.status,200);
    assert.deepEqual([1,2,3,4,5,6].map(id=>description(f,id)),
      ['Conta antiga','Conta Tim','Conta Tim','Conta Tim','Conta antiga','Conta antiga']);
    assert.deepEqual(f.raw.prepare('SELECT id,amount_cents,is_paid,paid_at,day_of_month FROM monthly_finances ORDER BY id').all(),originalFinancial);
    assert.equal(f.service.updateFinance(2,2,{field:'description',value:'Invasão'}).status,404);
  } finally { f.close(); }
});

test('8.0.14: modal de Entradas com vários lançamentos propaga só o nome principal e salva itens apenas no mês atual', () => {
  const f = fixture();
  try {
    f.add({id:10,month:10,year:2026,type:'income',desc:'Rendas',mode:'variable'});
    f.add({id:11,month:11,year:2026,type:'income',desc:'Rendas',mode:'variable'});
    f.raw.prepare(`INSERT INTO monthly_finance_items VALUES (10,10,1,'2026-10-05','Comissão',5000,0,NULL,'x','x')`).run();
    f.raw.prepare(`INSERT INTO monthly_finance_items VALUES (11,11,1,'2026-11-05','Bônus',7000,0,NULL,'x','x')`).run();
    const result = f.service.updateVariableFinance(1,10,{description:'Entradas diversas',expected_description:'Rendas',
      items:[{id:10,item_date:'2026-10-05',item_source:'Serviço atual',amount_cents:5500,is_paid:0}]});
    assert.equal(result.status,200);
    assert.equal(description(f,10),'Entradas diversas');
    assert.equal(description(f,11),'Entradas diversas');
    assert.equal(f.raw.prepare('SELECT item_source FROM monthly_finance_items WHERE id=10').get().item_source,'Serviço atual');
    assert.equal(f.raw.prepare('SELECT item_source FROM monthly_finance_items WHERE id=11').get().item_source,'Bônus');
  } finally { f.close(); }
});

test('8.0.14: modal de Saídas com vários lançamentos compartilha a regra da descrição principal', () => {
  const f=fixture();
  try {
    f.add({id:10,month:1,desc:'Contas',mode:'variable'});
    f.add({id:11,month:2,desc:'Contas',mode:'variable'});
    const result=f.service.updateVariableFinance(1,10,{description:'Despesas fixas',expected_description:'Contas',items:[]});
    assert.equal(result.status,200);
    assert.equal(description(f,11),'Despesas fixas');
  } finally { f.close(); }
});

test('8.0.14: modal de valor único em Entradas propaga nome sem modificar datas e valores', () => {
  const f=fixture();
  try {
    f.add({id:12,month:4,type:'income',desc:'Freela',cents:45600});
    f.add({id:13,month:5,type:'income',desc:'Freela',cents:0});
    assert.equal(f.service.updateFixedFinance(1,12,{description:'Serviços',expected_description:'Freela',day_of_month:12,schedule_kind:'receive'}).status,200);
    assert.equal(description(f,13),'Serviços');
    assert.equal(f.raw.prepare('SELECT amount_cents FROM monthly_finances WHERE id=12').get().amount_cents,45600);
  } finally { f.close(); }
});

test('8.0.14: diferença de nomes futuros gera confirmação; assinatura valida mudança concorrente', () => {
  const f=fixture();
  try {
    f.add({id:1,month:1,desc:'Original'});
    f.add({id:2,month:2,desc:'Nome manual'});
    const response=f.service.updateFinance(1,1,{field:'description',value:'Nova conta',expected_description:'Original'});
    assert.equal(response.status,409);
    assert.equal(response.body.reason,'future_description_conflict');
    assert.equal(description(f,1),'Original');
    assert.equal(description(f,2),'Nome manual');
    const bad=f.service.updateFinance(1,1,{field:'description',value:'Nova conta',expected_description:'Original',override_future_description:true,expected_future_signature:'errado'});
    assert.equal(bad.status,409);
    const approved=f.service.updateFinance(1,1,{field:'description',value:'Nova conta',expected_description:'Original',override_future_description:true,expected_future_signature:response.body.signature});
    assert.equal(approved.status,200);
    assert.equal(description(f,2),'Nova conta');
  } finally { f.close(); }
});

test('8.0.14: se mudar nome durante a confirmação, assinatura anterior perde validade', () => {
  const f=fixture();
  try {
    f.add({id:1,month:1,desc:'Original'});f.add({id:2,month:2,desc:'Outro'});
    const preview=f.service.updateFinance(1,1,{field:'description',value:'Novo',expected_description:'Original'});
    f.raw.prepare("UPDATE monthly_finances SET description='Outro mais recente' WHERE id=2").run();
    const result=f.service.updateFinance(1,1,{field:'description',value:'Novo',expected_description:'Original',override_future_description:true,expected_future_signature:preview.body.signature});
    assert.equal(result.status,409);
    assert.equal(description(f,1),'Original');
  } finally { f.close(); }
});

test('8.0.14: competência futura fechada impede alteração atômica na recorrência', () => {
  const f=fixture();
  try {
    f.add({id:1,month:1});f.add({id:2,month:2});
    f.raw.prepare('INSERT INTO closed_months VALUES(1,2,2027)').run();
    const result=f.service.updateFinance(1,1,{field:'description',value:'Novo nome',expected_description:'Conta antiga'});
    assert.equal(result.status,423);
    assert.equal(description(f,1),'Conta antiga');
    assert.equal(description(f,2),'Conta antiga');
  } finally { f.close(); }
});

test('8.0.14: interrupção registrada impede renomear ocorrências após o corte', () => {
  const f=fixture();
  try {
    f.add({id:1,month:1});f.add({id:2,month:2});f.add({id:3,month:3});
    f.raw.prepare("INSERT INTO monthly_finance_carry_exceptions(user_id,carry_key,month,year,created_at) VALUES(1,'series-a',3,2027,'x')").run();
    assert.equal(f.service.updateFinance(1,1,{field:'description',value:'Novo',expected_description:'Conta antiga'}).status,200);
    assert.equal(description(f,2),'Novo');
    assert.equal(description(f,3),'Conta antiga');
  } finally { f.close(); }
});

test('8.0.14: ausência de chave não permite renomeação silenciosamente limitada ao mês atual', () => {
  const f=fixture();
  try {
    f.add({id:1,month:1,carry:null});f.add({id:2,month:2,carry:null});
    const result=f.service.updateFinance(1,1,{field:'description',value:'Não pode'});
    assert.equal(result.status,409);
    assert.match(result.body.error,/chave de recorrência/);
    assert.equal(description(f,1),'Conta antiga');
  } finally { f.close(); }
});

test('8.0.14: scaffold legado ignora lançamentos sem chave, mas preserva replicação de chaves válidas', () => {
  const raw=new DatabaseSync(':memory:');
  try {
    raw.exec(`
      CREATE TABLE scratchpad(user_id INTEGER, month INTEGER, year INTEGER);
      CREATE TABLE monthly_finances(id INTEGER PRIMARY KEY, user_id INTEGER,month INTEGER,year INTEGER,type TEXT,
        category_id INTEGER,description TEXT,amount_mode TEXT,carry_key TEXT,day_of_month INTEGER,schedule_kind TEXT,
        formula TEXT,amount_cents INTEGER,created_at TEXT);
      CREATE TABLE monthly_finance_carry_exceptions(user_id INTEGER,carry_key TEXT,year INTEGER,month INTEGER);
      INSERT INTO monthly_finances(user_id,month,year,type,description,amount_mode,carry_key)
        VALUES(1,1,2027,'expense','Conta antiga','fixed',NULL);
      INSERT INTO monthly_finances(user_id,month,year,type,description,amount_mode,carry_key)
        VALUES(1,1,2027,'income','Salário','fixed','salary-key');
    `);
    const db={prepare:(sql)=>raw.prepare(sql), transaction:(fn)=>()=>{raw.exec('BEGIN');try{const result=fn();raw.exec('COMMIT');return result;}catch(e){raw.exec('ROLLBACK');throw e;}}};
    const source=fs.readFileSync(path.join(root,'server.runtime.js'),'utf8');
    const start=source.indexOf('function ensureMonthlyFinanceScaffold(userId, month, year) {');
    const end=source.indexOf('function getFinanceItemsByFinanceId(',start);
    assert.ok(start>-1 && end>start);
    const context={db,FINANCE_TYPES:['income','expense'],normalizeMonthlyFinanceCarryKey:(v)=>String(v||'').trim(),normalizeFinanceAmountMode:v=>v,
      normalizeFinanceDayOfMonth:v=>v||null,normalizeFinanceScheduleKind:v=>v||null};
    vm.runInNewContext(source.slice(start,end),context);
    context.ensureMonthlyFinanceScaffold(1,2,2027);
    const copied=raw.prepare('SELECT description,amount_cents FROM monthly_finances WHERE year=2027 AND month=2').all();
    assert.equal(copied.length,1);
    assert.equal(copied[0].description,'Salário');
    assert.equal(copied[0].amount_cents,0);
  }finally{raw.close();}
});

test('8.0.14: confirmação visual só reenvia nome dos meses futuros após aceite explícito', async () => {
  const detail=fs.readFileSync(path.join(root,'views/detalhamento.ejs'),'utf8');
  const first=detail.indexOf('async function confirmFinanceFutureNameOverride(error) {');
  const last=detail.indexOf('function detailToast(',first);
  assert.ok(first>=0 && last>first);
  const requests=[]; const prompts=[];
  let allow=true;
  const context={
    window:{showActionDialog:async (data)=>{prompts.push(data);return allow;}},
    fetchJson:async (url,opts)=>{
      const payload=JSON.parse(opts.body);requests.push(payload);
      if (!payload.override_future_description) {
        const error=new Error('nomes futuros diferentes');error.reason='future_description_conflict';error.signature='hash-123';error.periods=['03/2027'];throw error;
      }
      return {success:true};
    }
  };
  vm.runInNewContext(detail.slice(first,last),context);
  const result=await context.submitFinanceWithNameReview('/finances/update/21',{field:'description',value:'Conta Tim',expected_description:'Conta antiga'});
  assert.equal(result.success,true);
  assert.equal(prompts.length,1);
  assert.equal(requests.length,2);
  assert.equal(requests[1].override_future_description,true);
  assert.equal(requests[1].expected_future_signature,'hash-123');
  allow=false;
  const canceled=await context.submitFinanceWithNameReview('/finances/update/21',{field:'description',value:'Nova'});
  assert.equal(canceled,null);
  assert.equal(requests.length,3);
});

test('8.0.14: modal variável envia descrição original e usa o mesmo fluxo de confirmação do lápis externo', async () => {
  const detail=fs.readFileSync(path.join(root,'views/detalhamento.ejs'),'utf8');
  const first=detail.indexOf('async function saveFinanceModal() {');
  const last=detail.indexOf('function calculatePad()',first);
  assert.ok(first>=0 && last>first);
  const calls=[];let reload=0;
  const context={
    financeModalState:{action:'edit-variable',amountMode:'variable',financeId:31,readOnly:false},
    financeRefs:{modal:{querySelector:()=>null},descriptionInput:{value:'Nome ajustado'}},
    readVariableItems:()=>[{id:1,item_date:'2027-01-01',item_source:'Origem',amount_cents:1000}],
    submitFinanceWithNameReview:async (url,payload)=>{calls.push({url,payload});return {success:true};},
    location:{reload:()=>{reload++;}},
    detailToast:()=>{},detailAlert:()=>{}
  };
  context.financeModalState.originalDescription='Nome antes';
  vm.runInNewContext(detail.slice(first,last),context);
  await context.saveFinanceModal();
  assert.equal(calls.length,1);
  assert.equal(calls[0].url,'/finances/variable/31');
  assert.equal(calls[0].payload.expected_description,'Nome antes');
  assert.equal(calls[0].payload.description,'Nome ajustado');
  assert.equal(reload,1);
});
