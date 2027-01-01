'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Module = require('node:module');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const catalog = require('../../src/messageCatalog');
const { getMessagePreviewFixture } = require('../../src/messagePreviewFixtures');
const { buildPluggyNotificationContext, itemNames } = require('../../src/pluggy/notificationMessageContext');

function withMockImports(handler) {
  const old = Module._load;
  Module._load = function(request, parent, isMain) {
    if (request === './db' && parent?.filename?.startsWith(path.join(ROOT, 'src'))) return {};
    return old.apply(this, arguments);
  };
  try { return handler(); } finally { Module._load = old; }
}

const resolver = withMockImports(() => require('../../src/messageResolver'));

test('60 model keys and IDs are unique; all default placeholders remain declared', () => {
  assert.equal(catalog.MESSAGE_CATALOG.length, 60);
  assert.equal(new Set(catalog.MESSAGE_CATALOG.map(x => x.catalogId)).size, 60);
  assert.equal(new Set(catalog.MESSAGE_CATALOG.map(x => x.messageKey)).size, 60);
  for (const entry of catalog.MESSAGE_CATALOG) {
    const vars = resolver.getCatalogPlaceholderMap(entry);
    const names = new Set(vars.map(v=>v.name));
    assert.equal(names.size, vars.length, entry.catalogId);
    for (const token of resolver.extractTemplatePlaceholders(entry.defaultTitle+' '+entry.defaultBody)) {
      assert.ok(names.has(token), `${entry.catalogId}: ${token}`);
    }
    const sample = getMessagePreviewFixture(entry.messageKey);
    for (const v of vars.filter(v=>v.required)) {
      assert.ok(String(sample[v.name]??'').length > 0, `preview missing ${entry.catalogId}: ${v.name}`);
    }
  }
});

test('Pluggy 043/044 tokens include custom institution, official name and safe card/summary options', () => {
  for (const id of ['NTF-043','NTF-044']) {
    const entry=catalog.getMessageCatalogById(id);
    const names=new Set(entry.variables.map(v=>v.name));
    for (const name of ['instituicao','instituicao_original','cartao','cartoes','final_cartao','banco','conta','data_atualizacao','valor_total','n_transacoes']) {
      assert.ok(names.has(name), `${id} missing ${name}`);
    }
    assert.equal(entry.variables.some(v=>v.required),false);
    assert.equal(resolver.validateTemplateField(entry,'body','{cartao} recebeu {valor_total}',{enforceKnownVariables:true}).valid,true);
    assert.equal(resolver.validateTemplateField(entry,'body','{campo_inexistente}',{enforceKnownVariables:true}).valid,false);
  }
});

test('more variables available in due date, WhatsApp, sharing and Pluggy update templates', () => {
  const cases = [
    ['WPP-004','valor_pago'],['PUSH-001A','competencia'],['PUSH-002A','valor_total'],
    ['NTF-071','final_cartao'],['NTF-072','descricao_primeira'],['NTF-073','cartao'],
    ['NTF-052','competencia'],['NTF-054','valor_total'],['NTF-057','quantidade']
  ];
  for (const [id,name] of cases) assert.ok(catalog.getMessageCatalogById(id).variables.some(v=>v.name===name),`${id}.${name}`);
});

test('fallback for unknown optionals suppresses optional sections', () => {
  const key = catalog.getMessageCatalogById('NTF-044');
  assert.equal(resolver.validateTemplateField(key,'body','Compras em [Cartão {cartao}] {instituicao}',{enforceKnownVariables:true}).valid,true);
  assert.equal(resolver.interpolateTemplate('Compras em [Cartão {cartao}] {instituicao}',{cartao:'',instituicao:'Carrefour'}),'Compras em Carrefour');
  assert.equal(resolver.interpolateTemplate('Compras em [Cartão {cartao}] {instituicao}',{cartao:'Carrefour',instituicao:'Carrefour'}),'Compras em Cartão Carrefour Carrefour');
});

test('institution prioritizes name customized by user and maintains official name separately', () => {
  const names=itemNames({institution_custom_name:'Meu Carrefour',institution_official_display_name:'BANCO CSF S/A',label:'BANCO CSF S/A'});
  assert.equal(names.instituicao,'Meu Carrefour');
  assert.equal(names.instituicao_original,'BANCO CSF S/A');
  assert.equal(names.banco,'BANCO CSF S/A');
});

function scopedDb() {
  const rows=[
    {user_id:1,item_id:'abc',account_id:'acc1',account_name:'Cartao 1',card_id:10,card_name:'Carrefour',card_last4:'0402'},
    {user_id:1,item_id:'abc',account_id:'acc2',account_name:'Cartao 2',card_id:11,card_name:'Inter Black',card_last4:'7125'},
    {user_id:2,item_id:'abc',account_id:'acc1',account_name:'Outro',card_id:99,card_name:'Outro usuario',card_last4:'9090'}
  ];
  const calls=[];
  return {
    calls,
    prepare(sql) {
      assert.match(sql,/a\.user_id=\?/);
      assert.match(sql,/a\.item_id=\?/);
      assert.match(sql,/c\.user_id=a\.user_id/);
      return { all(user,item,...accounts) {calls.push([user,item,...accounts]);return rows.filter(r=>r.user_id===user&&r.item_id===item&&accounts.includes(r.account_id));} };
    }
  };
}

test('single-card notice supplies local card only when all transactions belong to it', () => {
  const db=scopedDb();
  const x=buildPluggyNotificationContext({db,userId:1,itemId:'abc',item:{institution_custom_name:'Instituicao 1'},rows:[{account_id:'acc1',card_last4:'0402',transaction_date:'2026-12-31'}]});
  assert.equal(x.cartao,'Carrefour'); assert.equal(x.final_cartao,'0402');
  assert.equal(x.n_cartoes,'1'); assert.equal(x.data_transacao,'31/12/2026');
  assert.equal(db.calls[0][0],1);
});

test('multi-card notice lists cards but never labels the entire batch as one card', () => {
  const db=scopedDb();
  const x=buildPluggyNotificationContext({db,userId:1,itemId:'abc',rows:[{account_id:'acc1',card_last4:'0402'},{account_id:'acc2',card_last4:'7125'}]});
  assert.equal(x.cartao,''); assert.equal(x.final_cartao,'');
  assert.equal(x.cartoes,'Carrefour, Inter Black'); assert.equal(x.n_cartoes,'2');
  const missing=buildPluggyNotificationContext({db,userId:1,itemId:'abc',rows:[{account_id:'acc1'},{account_id:'unknown'}]});
  assert.equal(missing.cartao,'');assert.equal(missing.cartoes,''); assert.equal(missing.n_cartoes,'');
});

test('CSV export always uses canonical catalog rather than stored/previously imported variables', () => {
  const old = Module._load;
  const filepath=require.resolve('../../src/messageCsvService');
  delete require.cache[filepath];
  const stale={catalogId:'NTF-044',messageKey:'notification.pluggy.new.multi',channel:'App',category:'Pluggy',flow:'Conexão',purpose:'Avisar',previewRenderer:'notification',defaultTitle:'A',defaultBody:'B',currentTitleTemplate:'Texto do usuário {instituicao}',currentBodyTemplate:'Seu texto personalizado {instituicao}',placeholderSpec:[{name:'instituicao',required:true}],updatedAt:'',updatedByLabel:'Admin'};
  Module._load = function(request,parent,isMain) {
    if(request==='csv-parse/sync') return {parse:()=>[{ID:'NTF-044','Chave técnica':'notification.pluggy.new.multi','Variáveis':'{instituicao}', 'Título atual':stale.currentTitleTemplate, 'Texto atual':stale.currentBodyTemplate}]};
    if(request==='./db') return {};
    if(request==='./messageCatalog' && parent?.filename===filepath) return {...catalog, ensureMessageTemplateTables:()=>{}, syncMessageCatalogWithDatabase:()=>{}};
    if(request==='./messageAdminService' && parent?.filename===filepath) return {listMessageTemplatesForAdmin:()=>({allItems:[stale]}),saveMessageTemplateCustomization:()=>{},validateAdminMessageDraft:()=>{}};
    return old.apply(this,arguments);
  };
  try {
    const csv=require('../../src/messageCsvService');
    const exported=csv.buildMessageCsvExport();
    assert.equal(exported.rowCount,1);
    const record=exported.content.split('\r\n')[1];
    for(const v of ['{cartao}?','{cartoes}?','{banco}?','{instituicao_original}?','{n_transacoes}?']) assert.ok(record.includes(v),v);
    assert.ok(record.includes(stale.currentBodyTemplate));
    const preview=csv.buildImportPreviewFromBuffer({fileBuffer:Buffer.from('legacy'),fileName:'antigo.csv'});
    assert.equal(preview.rowCount,1);
    assert.equal(preview.errorRows,0);
  } finally { Module._load=old; delete require.cache[filepath]; }
});

test('admin editor has insert-variable controls and matching PWA cache', () => {
  const view=fs.readFileSync(path.join(ROOT,'views/admin-messages.ejs'),'utf8');
  const css=fs.readFileSync(path.join(ROOT,'public/app.css'),'utf8');
  assert.match(view,/data-message-insert-token/);
  assert.match(view,/setRangeText\(token/);
  assert.match(css,/\.am-variable-token:focus-visible/);
  const pkg=JSON.parse(fs.readFileSync(path.join(ROOT,'package.json'),'utf8'));
  const assetVersion=pkg.pwaAssetVersion||pkg.version;
  const cssHref=`/app.css?v=${assetVersion}`;
  assert.ok(fs.readFileSync(path.join(ROOT,'public/sw.js'),'utf8').includes(`'${cssHref}'`));
  assert.ok(fs.readFileSync(path.join(ROOT,'views/partials/header.ejs'),'utf8').includes(cssHref));
});

test('8.15.2 cleanup checks the exact manifest with tolerant CRLF/LF representation only', () => {
  const program=[
    'import hashlib,importlib.util,sys',
    'p=sys.argv[1]',
    'spec=importlib.util.spec_from_file_location("cleanup_tool",p)',
    'm=importlib.util.module_from_spec(spec);spec.loader.exec_module(m)',
    'x=b"linha 1\\r\\nlinha 2\\r\\n"',
    'h=hashlib.sha256(x).hexdigest()',
    'assert m._matches_expected_hash_bytes(x,h)',
    'assert m._matches_expected_hash_bytes(x.replace(b"\\r\\n",b"\\n"),h)',
    'assert not m._matches_expected_hash_bytes(b"linha 1\\nLINHA ALTERADA\\n",h)',
    'print("CLEANUP_HASH_OK")'
  ].join('\n');
  const r=spawnSync('python3',['-c',program,path.join(ROOT,'scripts/cleanup-repository-8.15.2.py')],{encoding:'utf8'});
  assert.equal(r.status,0,r.stderr); assert.match(r.stdout,/CLEANUP_HASH_OK/);
});
