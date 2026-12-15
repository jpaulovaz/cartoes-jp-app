'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'../..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');

test('06A2 renders Tipo with the same visual listbox language used by Pessoa',()=>{
  const account=read('views/pluggy-account.ejs');
  assert.doesNotMatch(account,/<select name="classification_/);
  assert.match(account,/data-pluggy-classification-picker/);
  assert.match(account,/data-pluggy-classification-toggle/);
  assert.match(account,/data-pluggy-classification-display/);
  assert.match(account,/data-pluggy-classification-menu/);
  assert.match(account,/data-pluggy-classification-option/);
  assert.match(account,/type="hidden" name="classification_/);
  assert.match(account,/data-pluggy-person-picker/);
  const sharedVisual='rounded-2xl border border-ap-neutral-300 bg-white px-3 py-2.5 text-left shadow-sm transition';
  assert.ok(account.split(sharedVisual).length-1>=2,'Tipo e Pessoa devem compartilhar a mesma linguagem visual do campo fechado');
});

test('06A2 keeps the four classification values and person enablement tied to card type',()=>{
  const account=read('views/pluggy-account.ejs');
  for(const value of ['review','card','administrative','ignored']){
    assert.match(account,new RegExp("value:'"+value+"'"));
  }
  assert.match(account,/classification\.value==='card'/);
  assert.match(account,/chooseClassification/);
  assert.match(account,/refresh\(\);/);
});
