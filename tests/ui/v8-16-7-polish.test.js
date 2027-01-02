'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {assertReleaseMetadata}=require('../helpers/releaseMetadata');
const root=path.resolve(__dirname,'../..');
const read=file=>fs.readFileSync(path.join(root,file),'utf8');

function computeAvatar(person,shareDelivery={}) {
  const tpl=read('views/partials/month-ledger-rows.ejs');
  const begin=tpl.indexOf('const participantPhoto =');
  const end=tpl.indexOf('%>',begin);
  assert.ok(begin>0&&end>begin);
  const script=tpl.slice(begin,end);
  const fn=new Function('person','t',`
    const participantPeople=[person];
    const getParticipantPhotoUrl=()=>'';
    const getParticipantChipLabel=()=> 'Você';
    const getParticipantDisplayName=p=>p.name||'';
    ${script}
    return {deliveryStatus,deliveryLabel,deliveryBorderWidth,participantTitle,deliveryBorder:deliveryBorders[deliveryStatus]};
  `);
  return fn(person,{share_delivery_by_person:shareDelivery});
}

test('8.16.7: self is green with registered label, never received',()=>{
  const person={id:1,name:'Você',profile_kind:'self',is_self:true,has_app_user:false};
  const result=computeAvatar(person);
  assert.equal(result.deliveryStatus,'green');
  assert.equal(result.deliveryBorderWidth,'border-4');
  assert.match(result.participantTitle,/Registrada/);
  assert.doesNotMatch(result.participantTitle,/Recebida/);
});

test('8.16.7: purely local is blue, historical and unlinked network do not imply delivery',()=>{
  const local=computeAvatar({id:2,name:'Contato local',profile_kind:'contact',has_app_user:false});
  assert.equal(local.deliveryStatus,'blue');
  assert.equal(local.deliveryBorderWidth,'border-4');
  assert.equal(local.deliveryLabel,'Cadastro local');
  assert.equal(local.deliveryBorder,'op-month-participant-avatar--local');
  const historic=computeAvatar({id:2,name:'Ex',status:'deleted',has_app_user:false});
  assert.equal(historic.deliveryStatus,'neutral');
  const awaitingFriendship=computeAvatar({id:3,name:'App',has_app_user:true,friendship_active:false});
  assert.equal(awaitingFriendship.deliveryStatus,'neutral');
  assert.equal(awaitingFriendship.deliveryBorderWidth,'border-2');
});

test('8.16.7: actual network delivery status takes priority and keeps all four original colors',()=>{
  for(const state of ['red','yellow','green','purple']){
    const result=computeAvatar({id:2,name:'Network',has_app_user:true,friendship_active:true},{2:state});
    assert.equal(result.deliveryStatus,state);
    assert.equal(result.deliveryBorderWidth,'border-4');
  }
  // A historical local person with an actual delivery state still shows the actual status.
  const actual=computeAvatar({id:2,name:'Ex',status:'deleted',has_app_user:false},{2:'purple'});
  assert.equal(actual.deliveryStatus,'purple');
});

test('8.16.7: selector focus is drawn inside scrollable list, trigger remains outside',()=>{
  const css=read('public/analytics-v813.css');
  assert.match(css,/__option:focus-within\s*\{[^}]*outline-offset:-2px/);
  assert.match(css,/__toggle:focus-visible\s*\{[^}]*outline-offset:2px/);
  assert.match(css,/__list\s*\{[^}]*overflow:auto/);
  assert.match(css,/__option input\s*\{[^}]*accent-color/);
});

test('8.16.7: Pluggy connection exchange loses only redundant introduction text',()=>{
  const modal=read('views/partials/pluggy/institution-edit-modal.ejs');
  assert.doesNotMatch(modal,/Vincule uma conex[aã]o recriada/);
  for(const essential of ['Novo Item ID','Item ID atual','data-item-id-preview-form','data-item-id-confirm-form','SUBSTITUIR']) {
    assert.ok(modal.includes(essential),essential);
  }
});

test('8.16.7: monthly blue ring and new selector CSS have explicit PWA cache bust',()=>{
  const css=read('public/month-concept.css');
  const sw=read('public/sw.js');
  const header=read('views/partials/header.ejs');
  const month=read('views/month.ejs');
  const pack=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  assert.match(pack.version,/^\d+\.\d+\.\d+$/);
  assert.equal(lock.version,pack.version);
  assert.equal(lock.packages[''].version,pack.version);
  const {pwa}=assertReleaseMetadata();
  assert.match(css,/\.op-month-participant-avatar--local\s*\{\s*border-color:/);
  assert.match(css,/html\.dark .op-month-concept .op-month-participant-avatar--local/);
  for(const source of [sw,month]) assert.ok(source.includes(`/month-concept.css?v=${pwa}`));
  for(const source of [sw,header]) assert.ok(source.includes(`/analytics-v813.css?v=${pwa}`));
  for(const source of [sw,header]) {
    assert.ok(source.includes(`/app.css?v=${pwa}`));
    assert.ok(source.includes(`/app.js?v=${pwa}`));
  }
  assert.ok(sw.includes(`acerttapay-static-v${pwa}`));
});
