'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyAll}=require('../../src/pluggy/migrations');
const {createRepository}=require('../../src/pluggy/repository');
const {registerItem}=require('../../src/pluggy/collector');
const crypto=require('node:crypto');
const {createOpenFinanceDirectory}=require('../../src/pluggy/openfinance-directory');
const {similarity,chooseCandidate,chooseLogo,resolveInstitution}=require('../../src/pluggy/institution-resolver');

const ITEM='aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
function makeDb(){
  const db=new DatabaseSync(':memory:');
  db.transaction=fn=>(...args)=>{db.exec('BEGIN');try{const out=fn(...args);db.exec('COMMIT');return out;}catch(error){db.exec('ROLLBACK');throw error;}};
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT DEFAULT 'active');
    CREATE TABLE cards(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,close_day INTEGER,due_day INTEGER,holiday_scope TEXT,brand TEXT,created_at TEXT);
    CREATE TABLE people(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,name TEXT,active INTEGER DEFAULT 1,is_owner INTEGER DEFAULT 0,status TEXT DEFAULT 'active',profile_kind TEXT);
    CREATE TABLE imports(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,import_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE friendships(id INTEGER PRIMARY KEY AUTOINCREMENT,user_low_id INTEGER,user_high_id INTEGER,status TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE person_app_links(owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER,created_at TEXT,PRIMARY KEY(owner_user_id,person_id));
    CREATE TABLE notifications(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,type TEXT,title TEXT,body TEXT,href TEXT,related_type TEXT,related_id INTEGER,created_at TEXT);
  `);
  migratePluggyAll(db);
  return db;
}

function organisation({cnpj='12345678000190',legal='BANCO ALPHA S.A.',servers=[]}={}){
  return [{status:'Active',registrationNumber:cnpj,registeredName:legal,legalEntityName:legal,organisationName:legal,authorisationServers:servers}];
}
function server(name,logo,families=['customers-personal','credit-cards-accounts']){
  return {id:name,status:'Active',friendlyName:name,logoUrl:logo,apiFamilies:families};
}

test('5.6 generic scorer matches descriptive account text without institution hardcodes',()=>{
  assert.ok(similarity('MC ALPHA CLUB','Cartão Alpha Club')>0.9);
  const candidates=[server('Cartão Beta','https://logos.example/beta.svg'),server('Cartão Alpha Club','https://logos.example/alpha.svg'),server('Cartão Gamma','https://logos.example/gamma.svg')];
  const choice=chooseCandidate(candidates,[{type:'CREDIT',name:'MC ALPHA CLUB'}],{documentType:'CPF'});
  assert.equal(choice.selected.friendlyName,'Cartão Alpha Club');
  assert.equal(choice.source,'directory_scored_match');
  assert.ok(choice.confidence>=0.72);
});

test('5.6 refuses ambiguous brand but keeps legal institution',async()=>{
  const orgs=organisation({legal:'FINANCEIRA EXEMPLO S.A.',servers:[
    server('Cartão Azul','https://logos.example/azul.svg'),
    server('Cartão Verde','https://logos.example/verde.svg'),
    server('Cartão Roxo','https://logos.example/roxo.svg')
  ]});
  const result=await resolveInstitution({
    accounts:[{type:'CREDIT',name:'VISA HYBRID GOLD',owner:'Pessoa Teste'}],
    identity:{documentType:'CPF',fullName:'Pessoa Oficial',companiesCnpj:['12345678000190']},
    directory:{organisation:async()=>orgs}
  });
  assert.equal(result.automaticName,'FINANCEIRA EXEMPLO S.A.');
  assert.equal(result.nameSource,'directory_legal');
  assert.equal(result.friendlyName,'');
  assert.equal(result.logoUrl,'');
  assert.equal(result.matchSource,'directory_ambiguous');
  assert.equal(result.ownerName,'Pessoa Oficial');
});

test('5.6 can use one unique logo even when friendly names differ',()=>{
  const logo='https://logos.example/same.svg';
  const servers=[server('Banco Exemplo PF',logo),server('Banco Exemplo PJ',logo,['customers-business','credit-cards-accounts'])];
  const choice=chooseCandidate(servers,[{type:'BANK',name:'BANCO EXEMPLO'}],{});
  const selected=chooseLogo(servers,choice);
  assert.equal(selected.url,logo);
  assert.equal(selected.source,'directory_unique_logo');
});

test('5.6 does not treat a single populated logo as unique when other active candidates have no logo',()=>{
  const servers=[server('Marca A','https://logos.example/a.svg'),server('Marca B','')];
  const choice={selected:null,source:'directory_ambiguous'};
  const selected=chooseLogo(servers,choice);
  assert.equal(selected.url,'');
  assert.equal(selected.source,'directory_ambiguous');
});

test('5.6 keeps BANK.name as automatic display name while directory may independently supply logo',async()=>{
  const logo='https://logos.example/example.svg';
  const result=await resolveInstitution({
    accounts:[{type:'BANK',name:'BANCO EXEMPLO',owner:'Pessoa'}, {type:'CREDIT',name:'BLACK'}],
    identity:{documentType:'CPF',fullName:'Pessoa',companiesCnpj:['12345678000190']},
    directory:{organisation:async()=>organisation({servers:[server('Banco Exemplo PF',logo),server('Banco Exemplo PJ',logo)]})}
  });
  assert.equal(result.automaticName,'BANCO EXEMPLO');
  assert.equal(result.nameSource,'bank_account');
  assert.equal(result.logoUrl,logo);
});

test('5.6 directory cache and logo cache are local and reusable',async()=>{
  const db=makeDb();
  try{
    const repo=createRepository(db);let calls=0;
    const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"><rect width="1" height="1"/></svg>');
    const fetchImpl=async url=>{
      calls++;
      if(String(url).includes('/participants'))return {ok:true,json:async()=>[{
        OrganisationId:'org',Status:'Active',RegistrationNumber:'12345678000190',RegisteredName:'BANCO ALPHA S.A.',
        AuthorisationServers:[{AuthorisationServerId:'srv',Status:'Active',CustomerFriendlyName:'Banco Alpha',CustomerFriendlyLogoUri:'https://logos.example/alpha.svg',ApiResources:[{ApiFamilyType:'accounts'}]}]
      }]};
      return {ok:true,headers:{get:name=>name==='content-type'?'image/svg+xml':String(svg.length)},arrayBuffer:async()=>svg};
    };
    const directory=createOpenFinanceDirectory(repo,{fetchImpl,now:()=>new Date('2026-12-13T12:00:00Z')});
    const first=await directory.organisation('12345678000190');
    const second=await directory.organisation('12345678000190');
    assert.equal(first[0].registeredName,'BANCO ALPHA S.A.');
    assert.equal(second[0].registeredName,'BANCO ALPHA S.A.');
    assert.equal(calls,1);
    assert.equal(await directory.ensureLogo('https://logos.example/alpha.svg'),true);
    assert.equal(await directory.ensureLogo('https://logos.example/alpha.svg'),true);
    assert.equal(calls,2);
    const cached=repo.getInstitutionLogoCache('https://logos.example/alpha.svg');
    assert.equal(cached.content_type,'image/svg+xml');
    assert.ok(Buffer.from(cached.body).includes(Buffer.from('<svg')));
  }finally{db.close();}
});

test('5.6 stores automatic identity separately from user custom name',()=>{
  const db=makeDb();
  try{
    const repo=createRepository(db);
    repo.addItem(1,ITEM,{id:ITEM,status:'UPDATED',connector:{name:'MeuPluggy',imageUrl:'https://pluggy.example/logo.svg'}},[]);
    repo.applyInstitutionResolution(1,ITEM,{automaticName:'BANCO ALPHA S.A.',ownerName:'Pessoa',cnpj:'12345678000190',legalName:'BANCO ALPHA S.A.',friendlyName:'Banco Alpha',logoUrl:'https://logos.example/alpha.svg',nameSource:'directory_legal',logoSource:'directory_unique_candidate',matchSource:'directory_unique_candidate',matchConfidence:1,directoryAvailable:true});
    let item=repo.getItem(1,ITEM);
    assert.equal(item.institution_display_name,'Banco Alpha S.A.');
    repo.setCustomInstitutionName(1,ITEM,'Meu banco principal');
    item=repo.getItem(1,ITEM);
    assert.equal(item.institution_display_name,'Meu banco principal');
    assert.equal(item.institution_auto_display_name,'Banco Alpha S.A.');
    repo.applyInstitutionResolution(1,ITEM,{automaticName:'Banco Alpha',ownerName:'Pessoa',cnpj:'12345678000190',legalName:'BANCO ALPHA S.A.',friendlyName:'Banco Alpha',logoUrl:'https://logos.example/alpha.svg',nameSource:'bank_account',logoSource:'directory_unique_candidate',matchSource:'directory_unique_candidate',matchConfidence:1,directoryAvailable:true});
    assert.equal(repo.getItem(1,ITEM).institution_display_name,'Meu banco principal');
    repo.setCustomInstitutionName(1,ITEM,'');
    assert.equal(repo.getItem(1,ITEM).institution_display_name,'Banco Alpha');
  }finally{db.close();}
});



test('5.6 registration enriches a card-only Item through identity + public directory without importing finance',async()=>{
  const db=makeDb();
  try{
    db.prepare('INSERT INTO users(id,name,email) VALUES (1,?,?)').run('Pessoa','pessoa@example.test');
    const repo=createRepository(db);
    const env={PLUGGY_ENCRYPTION_KEY:crypto.randomBytes(32).toString('base64')};
    repo.saveCredentials(1,'client-id-test','client-secret-test',env);
    const accountId='bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    const pluggyFetch=async(url,opt)=>{
      const u=new URL(url);
      let data;
      if(u.pathname==='/auth')data={apiKey:'key'};
      else if(u.pathname==='/items/'+ITEM)data={id:ITEM,status:'UPDATED',executionStatus:'SUCCESS',connector:{name:'MeuPluggy',imageUrl:'https://pluggy.example/generic.svg'}};
      else if(u.pathname==='/accounts')data={results:[{id:accountId,type:'CREDIT',subtype:'CREDIT_CARD',name:'ALPHA CLUB',owner:null}],totalPages:1};
      else if(u.pathname==='/identity')data={documentType:'CPF',fullName:'Pessoa Oficial',companiesCnpj:['12345678000190']};
      else throw new Error('unexpected Pluggy path '+u.pathname);
      return {ok:true,status:200,json:async()=>data};
    };
    const svg=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>');
    const directoryFetch=async(url)=>{
      if(String(url).includes('/participants'))return {ok:true,json:async()=>[{
        OrganisationId:'org',Status:'Active',RegistrationNumber:'12345678000190',RegisteredName:'FINANCEIRA ALPHA S.A.',
        AuthorisationServers:[{AuthorisationServerId:'srv',Status:'Active',CustomerFriendlyName:'Cartão Alpha Club',CustomerFriendlyLogoUri:'https://logos.example/alpha.svg',ApiResources:[{ApiFamilyType:'customers-personal'},{ApiFamilyType:'credit-cards-accounts'}]}]
      }]};
      return {ok:true,headers:{get:name=>name==='content-type'?'image/svg+xml':String(svg.length)},arrayBuffer:async()=>svg};
    };
    await registerItem(repo,1,ITEM,{fetchImpl:pluggyFetch,directoryFetchImpl:directoryFetch,env});
    const item=repo.getItem(1,ITEM);
    assert.equal(item.institution_display_name,'Cartão Alpha Club');
    assert.equal(item.owner_display_name,'Pessoa Oficial');
    assert.equal(item.institution_cnpj,'12345678000190');
    assert.equal(item.institution_legal_name,'FINANCEIRA ALPHA S.A.');
    assert.equal(item.institution_friendly_name,'Cartão Alpha Club');
    assert.equal(item.institution_logo_url,'https://logos.example/alpha.svg');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n,0);
    assert.ok(repo.getInstitutionLogoCache(item.institution_logo_url));
  }finally{db.close();}
});

test('5.6 resolver contains no sample-bank or sample-CNPJ hardcodes',()=>{
  const root=path.resolve(__dirname,'../..');
  const source=fs.readFileSync(path.join(root,'src/pluggy/institution-resolver.js'),'utf8')+fs.readFileSync(path.join(root,'src/pluggy/openfinance-directory.js'),'utf8');
  assert.doesNotMatch(source,/08357240000150|60701190000104|00416968000101|18236120000158/i);
  assert.doesNotMatch(source,/sams|carrefour|itau|nubank|banco inter/i);
});

test('5.6 UI exposes cached official logo and editable display name',()=>{
  const root=path.resolve(__dirname,'../..');
  const list=fs.readFileSync(path.join(root,'views/pluggy.ejs'),'utf8');
  const item=fs.readFileSync(path.join(root,'views/pluggy-item.ejs'),'utf8');
  const routes=fs.readFileSync(path.join(root,'src/pluggy/routes.js'),'utf8');
  assert.match(list,/institution_effective_logo_url/);
  assert.match(list,/\/pluggy\/items\/.*\/logo/);
  assert.match(item,/partials\/pluggy\/institution-header/);
  assert.match(fs.readFileSync(path.join(root,'views/partials/pluggy/institution-header.ejs'),'utf8'),/data-institution-name-open/);
  assert.match(fs.readFileSync(path.join(root,'views/partials/pluggy/institution-edit-modal.ejs'),'utf8'),/Usar nome automático/);
  assert.match(routes,/\/items\/:itemId\/name/);
  assert.match(routes,/\/items\/:itemId\/logo/);
});
