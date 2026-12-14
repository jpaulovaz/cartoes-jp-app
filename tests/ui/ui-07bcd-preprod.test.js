'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=(rel)=>fs.readFileSync(path.join(root,rel),'utf8');

test('UI-07BCD exposes the pre-PreProd visual contract',()=>{
  const css=read('public/app.css');
  const header=read('views/partials/header.ejs');
  const settings=read('views/settings.ejs');
  const pluggySettings=read('views/partials/settings/pluggy-section.ejs');
  const js=read('public/app.js');
  const sw=read('public/sw.js');

  assert.match(header,/data-op-ui-stage="preprod"/);
  assert.match(css,/UI-07B \/ UI-07C \/ UI-07D - acabamento pre-PreProd/);
  assert.match(css,/:focus-visible/);
  assert.match(css,/@media \(prefers-reduced-motion:\s*reduce\)/);
  assert.match(css,/@media \(forced-colors:\s*active\)/);
  assert.match(css,/min-height:\s*44px/);
  assert.match(settings,/op-settings-layout/);
  assert.match(settings,/data-settings-search/);
  assert.match(settings,/aria-current/);
  assert.match(pluggySettings,/Credenciais e ações avançadas/);
  assert.match(pluggySettings,/data-pluggy-remove-credentials/);
  assert.match(pluggySettings,/action="\/pluggy\/credentials\/remove"/);
  assert.match(js,/UI-07B\/C\/D - acessibilidade, foco modal e acoes avancadas/);
  assert.match(js,/aria-modal="true"/);
  assert.match(js,/Remover credenciais Pluggy\?/);
  assert.match(sw,/acerttapay-static-(?:v5\.1\.1-ui07(?:bcd|e)|v5\.2\.[0123]|v5\.3\.0|v5\.4\.[01]|v5\.5\.1|v5\.6\.0|v5\.7\.2|v6\.(?:0\.[01]|1\.0|2\.[0123]))/);
  assert.match(sw,/acerttapay-runtime-(?:v5\.1\.1-ui07(?:bcd|e)|v5\.2\.[0123]|v5\.3\.0|v5\.4\.[01]|v5\.5\.1|v5\.6\.0|v5\.7\.2|v6\.(?:0\.[01]|1\.0|2\.[0123]))/);
});

test('UI-07BCD keeps destructive credential removal behind explicit confirmation',()=>{
  const routes=read('src/pluggy/routes.js');
  const settings=read('views/partials/settings/pluggy-section.ejs');
  assert.match(routes,/confirm_remove/);
  assert.match(routes,/Confirme a remoção das credenciais antes de continuar/);
  assert.match(settings,/name="confirm_remove"\s+value="1"/);
  assert.match(settings,/Interrompe todas as consultas Pluggy/);
  assert.match(settings,/compras já importadas/);
});
