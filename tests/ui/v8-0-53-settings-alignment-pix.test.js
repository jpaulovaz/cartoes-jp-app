'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const js=read('public/settings-prototype.js');
const css=read('public/settings-prototype.css');
const view=read('views/settings.ejs');

test('8.0.53 perfil edita nome, e-mail e país/telefone no lugar do texto',()=>{
 assert.match(css,/\.asp-editable-row\.is-editing\{\s*display:grid;grid-template-columns:/);
 assert.match(css,/\.asp-editable-row\.is-editing>\.asp-inline-editor\{[^}]*grid-column:2;grid-row:1;/);
 assert.match(css,/justify-self:end/);
 assert.match(css,/\.asp-editable-row\[data-profile-row="phone"\]/);
 for(const key of ['name','email','phone'])assert.ok(js.includes(`profileInlineRow('${key}'`));
 assert.match(js,/data-action="edit-profile-inline"/);
 assert.match(js,/data-action="cancel-profile-inline"/);
 assert.match(js,/name="phone_country" data-op-rich-select/);
});

test('8.0.53 categoria troca o nome in-place, com confirmação/cancelamento',()=>{
 assert.match(css,/\.asp-editable-category\.is-editing\{display:flex;flex-wrap:nowrap/);
 assert.match(css,/\.asp-editable-category\.is-editing>\.asp-inline-editor\{[^}]*flex-basis:0;/);
 assert.match(js,/data-asp-form="category-inline"/);
 assert.match(js,/data-action="cancel-category-inline"/);
 assert.match(js,/\/purchase-categories\/\$\{encodeURIComponent\(c.id\)\}\/rename/);
});

test('8.0.53 push desativado usa vermelho escuro e indicador do dispositivo real',()=>{
 assert.match(css,/\.asp-push-button\.is-inactive,\s*\.ap-settings-prototype \.asp-push-button\.is-inactive:hover\s*\{\s*background:#971a30;/);
 assert.doesNotMatch(js,/new CustomEvent\('acerttapay:push-state'/); // only listener, not simulated state
 assert.match(js,/document\.addEventListener\('acerttapay:push-state'/);
 assert.match(js,/\['Desativado'/);
});

test('8.0.53 todos os campos de Pix têm lápis e edição no lugar do valor',()=>{
 for(const field of ['type','key','state','city','label'])assert.ok(js.includes(`pixInlineField('${field}'`),field);
 for(const action of ['edit-pix-inline','apply-pix-inline','cancel-pix-inline'])assert.ok(js.includes(`data-action="${action}"`),action);
 assert.match(css,/\.asp-pix-field\.is-editing \.asp-pix-value/);
 assert.match(css,/\.asp-pix-editor\{flex:1;min-width:0;display:flex/);
 for(const name of ['pix_key_type','pix_key_value','pix_state','pix_city','pix_label','pix_enabled'])assert.ok(js.includes(`name="${name}"`),name);
 assert.ok(js.includes('id="aspPixForm"'));
 assert.ok(js.includes('action="/settings/pix"'));
 assert.match(js,/Confirme cada edição e depois salve as alterações\./);
});

test('8.0.53 tipo de chave e estado Pix usam a mesma listbox de Segurança',()=>{
 assert.match(js,/name="pix_key_type" id="aspPixType" data-op-rich-select/);
 assert.match(js,/name="pix_state" id="aspPixState" data-op-rich-select/);
 assert.match(js,/name="pin_idle_seconds" data-op-rich-select/);
 assert.match(js,/window\.enhanceOpRichSelects\?\.\(form\)/);
});

test('8.0.53 Pix desfaz edição do estado sem perder cidade anterior',()=>{
 assert.match(js,/field\.__pixSnapshot=\{value:control\.value,city:form\.querySelector\('#aspPixCity'\)\?\.value\|\|''\}/);
 assert.match(js,/control\.dataset\.pixUndoing='1'/);
 assert.match(js,/syncCity\(st\.dataset\.pixUndoing!=='1'\)/);
 assert.match(js,/if\(form\.id==='aspPixForm'\)\{if\(form\.querySelector\('\.asp-pix-field\.is-editing'\)\)\{event\.preventDefault\(\)/);
});

test('8.0.53 versão, lockfile, SW, documentação e arquivos da página',()=>{
 const pkg=JSON.parse(read('package.json'));
 const lock=JSON.parse(read('package-lock.json'));
 assert.equal(pkg.version,'8.0.53');assert.equal(lock.version,pkg.version);assert.equal(lock.packages[''].version,pkg.version);
 assert.match(read('public/sw.js'),/v8\.0\.53-settings-final-alignment1/);
 assert.match(view,/data-settings-prototype="8\.0\.53"/);
 assert.match(view,/settings-prototype\.css\?v=8\.0\.53/);
 assert.match(view,/settings-prototype\.js\?v=8\.0\.53/);
 assert.match(read('docs/releases/8.0.53.md'),/8\.0\.53/);
 assert.match(read('README.md'),/8\.0\.53/);
});
