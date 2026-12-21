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


  assert.match(settings,/ss-layout/);


  assert.match(settings,/data-settings-search/);


  assert.match(settings,/data-settings-nav-link/);
  assert.match(read('public/settings-social.js'),/aria-current/);


  assert.match(pluggySettings,/data-settings-credentials-editor/);
  assert.match(pluggySettings,/data-settings-webhook-secrets/);


  assert.match(pluggySettings,/data-pluggy-remove-credentials/);


  assert.match(pluggySettings,/action="\/pluggy\/credentials\/remove"/);


  assert.match(js,/UI-07B\/C\/D - acessibilidade, foco modal e acoes avancadas/);


  assert.match(js,/aria-modal="true"/);


  assert.match(js,/Remover credenciais Pluggy\?/);


  assert.match(sw,/acerttapay-static-v8\.0\.50-settings-prototype-complete1/);


  assert.match(sw,/acerttapay-runtime-v8\.0\.50-settings-prototype-complete1/);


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


