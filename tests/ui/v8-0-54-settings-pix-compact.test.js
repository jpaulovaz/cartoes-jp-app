'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname,'..','..');
const read = (name) => fs.readFileSync(path.join(root,name),'utf8');
const js=read('public/settings-prototype.js');
const css=read('public/settings-prototype.css');
const app=read('public/app.js');
const view=read('views/settings.ejs');

test('8.0.54 Pix: valores apenas como texto, sem caixa no modo leitura',()=>{
 assert.match(js,/class="section-panel asp-pix-panel"/);
 assert.match(js,/class="asp-pix-field-label"/);
 assert.match(js,/class="asp-pix-value" data-pix-value/);
 assert.match(css,/\.asp-pix-value-wrap\{[\s\S]*?padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;/);
 assert.match(css,/\.asp-pix-field\.is-editing \.asp-pix-value,[\s\S]*?\.asp-pix-field\.is-editing \.asp-pix-pencil\{display:none\}/);
});

test('8.0.54 Pix: painel compacto responsivo, com linhas discretas',()=>{
 assert.match(js,/class="asp-pix-grid" id="aspPixFields"/);
 assert.match(css,/\.asp-pix-grid\{\s*display:grid;grid-template-columns:repeat\(2,minmax\(0,1fr\)\);/);
 assert.match(css,/@media\(max-width:740px\)\{[\s\S]*?\.asp-pix-grid\{grid-template-columns:1fr\}/);
 assert.match(css,/\.asp-pix-field\{[\s\S]*?border-bottom:1px solid var\(--line-soft\)/);
});

test('8.0.54 Pix: resumo salvo e ação única de persistência no mesmo rodapé',()=>{
 const pix = js.split('function pixView(){')[1].split('function securityView(){')[0];
 assert.match(pix,/asp-pix-footer/);
 assert.match(pix,/Configuração salva/);
 assert.match(pix,/maskPix\(state\.pix\.key\)/);
 assert.match(pix,/Confirme cada edição e depois salve as alterações/);
 assert.match(pix,/action="\/settings\/pix"/);
 assert.match(pix,/type="submit">Salvar Pix/);
 assert.match(js,/form\.id==='aspPixForm'/);
});

test('8.0.54 Pix: os cinco campos seguem usando lápis e ações locais',()=>{
 for(const id of ['type','key','state','city','label'])assert.ok(js.includes(`pixInlineField('${id}'`),id);
 for(const action of ['edit-pix-inline','apply-pix-inline','cancel-pix-inline'])assert.ok(js.includes(`data-action="${action}"`),action);
 for(const name of ['pix_key_type','pix_key_value','pix_state','pix_city','pix_label','pix_enabled'])assert.ok(js.includes(`name="${name}"`),name);
 assert.match(js,/if\(!apply&&control&&snapshot\)\{/);
 assert.match(js,/if\(apply\)pixDisplay\(field\)/);
});

test('8.0.54 Pix: rich selects do padrão global e opções flutuantes em mobile',()=>{
 assert.match(js,/name="pix_key_type" id="aspPixType" data-op-rich-select/);
 assert.match(js,/name="pix_state" id="aspPixState" data-op-rich-select/);
 assert.match(js,/window\.enhanceOpRichSelects\?\.\(field\)/);
 assert.match(app,/const shouldFloat=\(\)=>!!select\.closest\([^\n]*\.asp-pix-panel/);
 assert.match(app,/const width=Math\.max\(180,Math\.min\(rect\.width,viewportWidth-\(margin\*2\)\)\)/);
});

test('8.0.54 Pix: mesma página, servidor e proteção de secret existentes',()=>{
 assert.equal(view.includes('pluggySecret'),false);
 assert.match(view,/data-settings-prototype="8\.0\.54"/);
 assert.match(read('public/sw.js'),/v8\.0\.54-settings-pix-compact1/);
 assert.match(read('README.md'),/Atualização 8\.0\.54/);
 assert.match(read('docs\/releases\/8.0.54.md'),/POST \/settings\/pix/);
 const pkg=JSON.parse(read('package.json'));const lock=JSON.parse(read('package-lock.json'));
 assert.equal(pkg.version,'8.0.54');assert.equal(lock.version,pkg.version);assert.equal(lock.packages[''].version,pkg.version);
});
