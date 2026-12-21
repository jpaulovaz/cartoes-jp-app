'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=(p)=>fs.readFileSync(path.join(root,p),'utf8');
const view=read('views/admin-messages.ejs');
const css=read('public/app.css');
const routes=read('src/routes/adminMessages.routes.js');
const pkg=JSON.parse(read('package.json'));
const lock=JSON.parse(read('package-lock.json'));

test('filtros com select canônico do aplicativo, GET e valores mantidos',()=>{
 assert.match(view, /<form action="\/admin\/messages" method="GET" class="am-filter-grid">/);
 for (const name of ['channel','category','status'])
   assert.match(view,new RegExp(`<select name="${name}"[^>]*data-op-rich-select`));
 assert.equal((view.match(/data-op-rich-select/g)||[]).length,3);
 for (const name of ['q','channel','category','status'])assert.match(view,new RegExp(`name="${name}"`));
 for (const state of ['custom','default','attention'])assert.match(view,new RegExp(`<option value="${state}"`));
 assert.match(view,/data-rich-searchable="1"/);
});
test('ações compactas acessíveis e retorno sem duplicidade',()=>{
 assert.match(view, /<a class="am-btn am-btn--primary" href="\/admin\/messages\/export\.csv">/);
 assert.match(view, /<a class="am-btn am-btn--neutral" href="\/admin\/messages">/);
 assert.equal((view.match(/Voltar para o painel/g)||[]).length,1);
 assert.doesNotMatch(view,/Voltar para administra[cç][aã]o/i);
 assert.match(view,/class="am-heading__count"/);
 assert.doesNotMatch(view,/Prévia contextual inclusa/);
 assert.doesNotMatch(view,/op-admin-v5-action-grid/);
});
test('listagem expansível mantém mensagens e sinalização de estados',()=>{
 assert.match(view,/messageItems\.forEach/);
 assert.match(view,/<details class="am-message-item/);
 assert.match(view,/data-message-editor/);
 assert.match(view,/am-message-status--warning/);
 assert.match(view,/am-message-status--custom/);
 assert.match(view,/am-message-status--default/);
 assert.match(view,/item\.placeholderSpec\.forEach/);
 assert.match(view,/data-message-preview-open/);
 assert.match(view,/data-message-preview-push-send/);
});
test('importação de CSV mantém revisão antes de gravar',()=>{
 assert.match(view,/<form action="\/admin\/messages\/import" method="POST" enctype="multipart\/form-data" class="am-import-form">/);
 assert.match(view, /name="catalog_csv" accept="\.csv,text\/csv"/);
 assert.match(view, /Conferir importação/);
 assert.match(view, /<form action="\/admin\/messages\/import\/confirm" method="POST"/);
 assert.match(view, /Aplicar lote/);
 assert.match(view, /<form action="\/admin\/messages\/import\/cancel" method="POST"/);
 assert.match(view, /Descartar prévia/);
});
test('contratos de rotas e autorização de exportação preservados',()=>{
 assert.match(routes,/router\.get\('\/messages\/export\.csv', deps\.ensureAuthenticated, controller\.exportCsv\)/);
 assert.match(routes,/router\.post\('\/messages\/import', deps\.ensureAuthenticated/);
});
test('CSS isolado e navegação responsiva',()=>{
 assert.match(css,/v8\.0\.57 \| Mensagens/);
 assert.match(css,/\.am-screen \.am-field \.op-rich-select-toggle/);
 assert.match(css,/\.am-screen \.am-filter-panel\{position:relative;z-index:11/);
 assert.match(css,/@media \(max-width:480px\)/);
 assert.match(css,/\.am-message-grid/);
});
test('versão, lockfile, cache e notas sincronizados',()=>{
 assert.equal(pkg.version,'8.0.57');
 assert.equal(lock.version,pkg.version);
 assert.equal(lock.packages[''].version,pkg.version);
 assert.match(read('public/sw.js'),/v8\.0\.57-admin-messages-polish1/);
 assert.match(read('README.md'),/8\.0\.56 → 8\.0\.57/);
 assert.match(read('docs/releases/8.0.57.md'),/Pré-Produção/);
});
