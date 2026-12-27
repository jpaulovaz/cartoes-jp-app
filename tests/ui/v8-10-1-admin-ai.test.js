'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');
const appConfig=require('../../src/appConfig');
const {createAdminCoreService}=require('../../src/services/adminCore.service');
const {createKnowledgeSearch,loadDocuments}=require('../../src/acertta/knowledge');

const aiKeys=appConfig.getSettingDefinitionsBySection('ai').map(d=>d.key);
const fakeRepository=(stored)=>({
  isAdminUser:()=>true,
  getSettingSection:appConfig.getSettingSection,
  getSettingDefinitionsBySection:appConfig.getSettingDefinitionsBySection,
  getSettingValue:key=>stored[key]??appConfig.buildSeedValue(appConfig.getSettingDefinition(key),{}),
  sanitizeSettingValue:appConfig.sanitizeSettingValue,
  updateAppSettings:values=>Object.assign(stored,values),
  getFriendlyErrorMessage:e=>e.message
});

test('integrações de IA possuem um único menu e chave compartilhada sem alterar keys persistidas',()=>{
  const nav=appConfig.SETTING_SECTIONS;
  assert.equal(nav.filter(s=>s.key==='ai').length,1);
  assert.equal(nav.some(s=>['statementPdf','acertta'].includes(s.key)),false);
  assert.equal(new Set(aiKeys).size,aiKeys.length);
  assert.equal(aiKeys.length,16);
  for(const key of [
    'STATEMENT_PDF_GEMINI_API_KEY','STATEMENT_PDF_GEMINI_MODEL','STATEMENT_PDF_OPENAI_API_KEY',
    'ACERTTA_GEMINI_ENABLED','ACERTTA_GEMINI_MODEL','STATEMENT_PDF_ENABLED',
    'STATEMENT_PDF_GEMINI_ENABLED','STATEMENT_PDF_OPENAI_ENABLED']){
    assert.ok(aiKeys.includes(key),key);
    assert.equal(appConfig.getSettingDefinition(key).section,'ai');
  }
  assert.equal(appConfig.getSettingDefinition('STATEMENT_PDF_GEMINI_API_KEY').maskedInAdmin,true);
  assert.equal(appConfig.getSettingDefinition('STATEMENT_PDF_GEMINI_API_KEY').preserveWhenBlank,true);
  assert.equal(appConfig.getSettingDefinition('ACERTTA_GEMINI_ENABLED').defaultValue,'0');
});

test('admin apresenta todos os campos da IA em grupos sem duplicações e só um item de navegação',()=>{
  const view=read('views/admin.ejs');
  const match=view.match(/const fieldGroups = (\{[\s\S]*?\n  \});/);
  assert.ok(match);
  const groups=Function('return ('+match[1]+');')().ai;
  assert.ok(groups.length>=4);
  const keys=groups.flatMap(group=>group[2]);
  assert.equal(keys.length,aiKeys.length);
  assert.deepEqual(new Set(keys),new Set(aiKeys));
  assert.match(view,/key:'ai',title:'Integrações de IA'/);
  assert.doesNotMatch(view,/key:'acertta',title:/);
  assert.doesNotMatch(view,/key:'statementPdf',title:/);
  assert.match(view,/admin-prototype\.css\?v=8\.10\.1/);
});

test('salvar parcialmente a seção de IA mantém valores e switches não enviados',()=>{
  const stored={
    STATEMENT_PDF_GEMINI_API_KEY:'SEGREDO_FAKE_EXISTENTE',
    STATEMENT_PDF_GEMINI_ENABLED:'1',
    STATEMENT_PDF_ENABLED:'1',
    STATEMENT_PDF_OPENAI_ENABLED:'0',
    ACERTTA_GEMINI_ENABLED:'0'
  };
  const svc=createAdminCoreService({repository:fakeRepository(stored)});
  const result=svc.saveSettingsSection(1,'ai',{
    __present_ACERTTA_GEMINI_ENABLED:'1',ACERTTA_GEMINI_ENABLED:'1',
    ACERTTA_GEMINI_MODEL:'gemini-3.1-flash-lite',
    STATEMENT_PDF_GEMINI_API_KEY:'' // editor em branco não apaga a chave
  });
  assert.equal(result.state?.error,undefined);
  assert.equal(result.state?.activeSection,'ai');
  assert.equal(stored.ACERTTA_GEMINI_ENABLED,'1');
  assert.equal(stored.STATEMENT_PDF_ENABLED,'1');
  assert.equal(stored.STATEMENT_PDF_GEMINI_ENABLED,'1');
  assert.equal(stored.STATEMENT_PDF_GEMINI_API_KEY,'SEGREDO_FAKE_EXISTENTE');
});

test('desligar Acertta não desliga faturas; desmarcar switch precisa marcador presente',()=>{
  const stored={ACERTTA_GEMINI_ENABLED:'1',STATEMENT_PDF_ENABLED:'1',STATEMENT_PDF_GEMINI_ENABLED:'1',STATEMENT_PDF_GEMINI_API_KEY:'fake'};
  const svc=createAdminCoreService({repository:fakeRepository(stored)});
  const result=svc.saveSettingsSection(1,'ai',{__present_ACERTTA_GEMINI_ENABLED:'1'});
  assert.equal(result.state?.error,undefined);
  assert.equal(stored.ACERTTA_GEMINI_ENABLED,'0');
  assert.equal(stored.STATEMENT_PDF_ENABLED,'1');
  assert.equal(stored.STATEMENT_PDF_GEMINI_ENABLED,'1');
  assert.match(read('views/partials/admin-v2/field.ejs'),/name="__present_<%=key%>"/);
});

test('POST antigo de IA é recusado sem escrita e sem alterar outras integrações',()=>{
  const stored={ACERTTA_GEMINI_ENABLED:'1',STATEMENT_PDF_ENABLED:'1',STATEMENT_PDF_GEMINI_API_KEY:'test-only-key'};
  const svc=createAdminCoreService({repository:fakeRepository(stored)});
  for(const old of ['statementPdf','acertta']){
    const previous={...stored};
    const result=svc.saveSettingsSection(1,old,{ACERTTA_GEMINI_ENABLED:'0'});
    assert.match(result.state.error,/Integrações de IA/);
    assert.equal(result.state.activeSection,'ai');
    assert.deepEqual(stored,previous);
  }
  const runtime=read('server.runtime.js');
  assert.match(runtime,/\['acertta','statementPdf'\]\.includes\(legacy\) \? 'ai' : legacy/);
});

test('fundo Admin acompanha a paleta do aplicativo nos dois temas e componentes mantêm contraste',()=>{
  const css=read('public/admin-prototype.css');
  assert.match(css,/--bg:var\(--ap-bg,#ffffff\)/);
  assert.match(css,/html\.dark \.admin-v2\{[^\n]*--bg:var\(--ap-bg,#101a1e\)/);
  assert.match(css,/\.admin-v2\{margin:0;background:var\(--bg\)/);
  assert.match(css,/\.admin-v2 \.panel\{border:1px solid var\(--line\);background:var\(--panel\)/);
});

test('manual ativo ensina Gemini, chave compartilhada e privacidade sem modelo local obsoleto',()=>{
  const docs=loadDocuments();
  assert.equal(docs.length,32);
  assert.ok(docs.every(d=>d.version==='8.10.2'));
  const text=docs.map(d=>d.text).join('\n');
  assert.match(text,/API Gemini|Gemini do Google/);
  assert.match(text,/Integrações de IA/);
  assert.doesNotMatch(text,/Ollama|qwen3|11434/i);
  const knowledge=createKnowledgeSearch();
  const r=knowledge.search('O que é a Acertta e como usa a API?',{period:{year:2027,month:1}});
  assert.equal(r.ok,true);
});

test('não há dependência de runtime no motor local; script de limpeza é separado',()=>{
  for(const area of ['src/acertta','views/acertta.ejs','public/acertta.js']){
    const files=fs.statSync(path.join(root,area)).isDirectory()
      ? fs.readdirSync(path.join(root,area)).filter(x=>x.endsWith('.js')).map(x=>path.join(area,x)):[area];
    for(const file of files){
      const source=read(file);
      assert.doesNotMatch(source,/127\.0\.0\.1:11434|ollama\.com|\/api\/chat|qwen3/i,file);
    }
  }
  const installer=read('scripts/install-preprod-8.10.2.sh');
  assert.match(installer,/--plan-ollama-removal/);
  assert.match(installer,/--remove-ollama/);
  assert.doesNotMatch(installer,/sudo systemctl stop ollama/);
});

test('versão e cache da nova UI alinhados',()=>{
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  assert.equal(pkg.version,'8.10.2');
  assert.equal(lock.version,pkg.version);
  assert.equal(lock.packages[''].version,pkg.version);
  assert.match(read('public/sw.js'),/v8\.10\.2-acertta-mascote/);
  assert.match(read('README.md'),/Integrações de IA/);
});
