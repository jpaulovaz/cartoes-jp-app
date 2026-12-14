'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=(rel)=>fs.readFileSync(path.join(root,rel),'utf8');

function assertBalanced(source, tags){
  const tokens=[];
  const wanted=new Set(tags);
  const re=/<\/?([a-zA-Z][\w:-]*)\b[^>]*>/g;
  let match;
  while((match=re.exec(source))){
    const full=match[0];
    const tag=String(match[1]||'').toLowerCase();
    if(!wanted.has(tag)) continue;
    if(full.startsWith('</')){
      const last=tokens.pop();
      assert.equal(last,tag,`fechamento </${tag}> sem abertura correspondente; topo=${last||'vazio'}`);
    } else if(!full.endsWith('/>')) {
      tokens.push(tag);
    }
  }
  assert.deepEqual(tokens,[],`tags sem fechamento: ${tokens.join(', ')}`);
}

test('UI-07BCD1 keeps the profile partial structurally balanced',()=>{
  const profile=read('views/partials/settings/profile-section.ejs');
  assertBalanced(profile,['section','div','form','label']);
  assert.equal((profile.match(/<div\b/g)||[]).length,(profile.match(/<\/div>/g)||[]).length);
  assert.equal((profile.match(/<section\b/g)||[]).length,(profile.match(/<\/section>/g)||[]).length);
});

test('UI-07BCD1 keeps every settings section after profile inside the settings content wrapper',()=>{
  const settings=read('views/settings.ejs');
  const contentStart=settings.indexOf('<div class="op-settings-content" data-settings-content>');
  const contentEnd=settings.indexOf('<div class="op-settings-no-results hidden"',contentStart);
  assert.ok(contentStart>=0,'container principal de Configurações ausente');
  assert.ok(contentEnd>contentStart,'fim lógico do container principal ausente');
  const block=settings.slice(contentStart,contentEnd);
  for(const partial of ['profile-section','alerts-section','pix-section','whatsapp-automation-section','security-section','pluggy-section']){
    assert.match(block,new RegExp(`partials/settings/${partial}`),`${partial} deve permanecer no container principal`);
  }
});
