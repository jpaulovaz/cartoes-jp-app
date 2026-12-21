'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=(rel)=>fs.readFileSync(path.join(root,rel),'utf8');

test('5.5.1 keeps import page safe when policy and preview are null',()=>{
  const route=read('src/pluggy/routes.js');
  const view=read('views/pluggy-import.ejs');
  assert.match(route,/const preview=needsManualReview&&item\.last_success_at\?previewer\.preview\([^\n]+\):null;/);
  assert.match(view,/if\(policy && policy\.mode!=='auto' && !preview\)/);
  assert.match(view,/else if\(policy && policy\.mode!=='auto' && preview\)/);
  assert.doesNotMatch(view,/if\(policy && policy\.mode!=='auto' && !preview\)[\s\S]{0,500}else\{/);
});

test('5.5.1 still keeps cleanup behavior without the old empty-state card',()=>{
  const view=read('views/pluggy-import.ejs');
  assert.doesNotMatch(view,/Ainda não configurado/);
  assert.match(view,/Resumo encontrado/);
  assert.match(view,/preview\.count\.total/);
});
