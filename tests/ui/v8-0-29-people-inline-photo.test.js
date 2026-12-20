'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createPeopleService } = require('../../src/services/people.service');
const { createPeopleController } = require('../../src/controllers/people.controller');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('8.0.29: recado stays inline, empty state is editable, and no preview/modal is mounted', () => {
  const profile = read('views/partials/people/my-profile-section.ejs');
  const page = read('views/people.ejs');
  assert.match(profile, /id="profileSignatureDisplay"/);
  assert.match(profile, /id="peopleProfileEditButton"/);
  assert.match(profile, /Adicionar recado/);
  assert.match(profile, /id="profileSignatureText"/);
  assert.match(profile, /maxlength="<%= signatureMaxLength %>"/);
  assert.match(profile, /id="profileSignatureCancel"/);
  assert.match(profile, /id="profileSignatureSave"/);
  assert.doesNotMatch(profile, /peopleProfileDialog|profileSignaturePreviewText|data-people-profile-open/);
  assert.match(page, /function bindProfileSignatureInline\(\)/);
  assert.match(page, /profileSignatureCardText/);
  assert.match(page, /X-AcerttaPay-Async/);
  assert.match(page, /credentials: 'same-origin'/);
});

test('8.0.29: contact grid adapts from 1 to 6 columns without hiding actions or photos', () => {
  const css = read('public/people-social.css');
  const partial = read('views/partials/people/network-list-section.ejs');
  assert.match(css, /container-type:inline-size/);
  for (const expected of ['310px','565px','760px','945px','1100px']) assert.ok(css.includes(`min-width:${expected}`));
  assert.match(css, /repeat\(6,minmax\(0,1fr\)\)/);
  assert.match(partial, /data-person-card/);
  assert.match(partial, /data-linked-avatar-url/);
  for (const route of ['unfriend','cancel','respond','send-friend-request','toggle','delete']) assert.ok(partial.includes(route));
});

test('8.0.29: contact modal keeps same fields and shows live photo feedback', () => {
  const form = read('views/partials/people/contact-modal.ejs');
  const script = read('views/people.ejs');
  for (const id of ['contactFormTitle','contactFormHint','contactPhotoEditor','contactPhotoImage','contactPhotoFallback',
    'contactPhotoFeedback','contactName','contactPhone','contactPhoneCountry','contactEmail']) assert.ok(form.includes(`id="${id}"`),id);
  for (const label of ['for="contactName"','for="contactPhone"','for="contactPhoneCountry"','for="contactEmail"']) assert.ok(form.includes(label),label);
  assert.match(script, /syncContactPhotoInPlace\(personId, photoUrl\)/);
  assert.match(script, /syncContactPhotoInPlace\(personId, null\)/);
  assert.doesNotMatch(script, /window\.location\.assign\(redirectTo\)/);
  assert.match(script, /setContactPhotoFeedback\(.*true\)/);
  assert.match(script, /return_to/);
});

test('8.0.29: photo service returns authorized contact path; other-user requests stay forbidden', async () => {
  const updated = [];
  const repository = {
    getEditablePerson: (_owner, id) => id === 7 ? { id, name: 'Maria', photo_url: '/uploads/profile-photos/old.jpg', profile_kind:'contact' } : undefined,
    updatePersonPhoto: (...args) => updated.push(args)
  };
  const removed = [];
  const service = createPeopleService({ repository, isSelfPersonRow: () => false, removeManagedProfilePhoto: async p => removed.push(p) });
  const uploaded = await service.uploadPersonPhoto({userId:3,personId:7,file:{ filename:'new.jpg' }});
  assert.equal(uploaded.photoUrl,'/uploads/profile-photos/new.jpg');
  assert.equal(uploaded.personId,7);
  assert.deepEqual(updated[0],[3,7,'/uploads/profile-photos/new.jpg']);
  assert.deepEqual(removed,['/uploads/profile-photos/old.jpg']);
  const denied = await service.uploadPersonPhoto({userId:3,personId:8,file:{ filename:'secret.jpg' }});
  assert.equal(denied.flash.type,'error');
  assert.equal(denied.photoUrl,undefined);
  assert.equal(updated.length,1);
  const removedOwn = await service.removePersonPhoto({userId:3,personId:7});
  assert.equal(removedOwn.photoUrl,null);
  assert.equal(removedOwn.personId,7);
  assert.deepEqual(updated[1],[3,7,null]);
});

test('8.0.29: async signature only returns authenticated service result; native POST still redirects', () => {
  const service = { savePerson: ({body}) => body.profile_signature_text === 'ERRO'
    ? {redirectTo:'/people',flash:{type:'error',message:'Inválido'}}
    : {redirectTo:'/people#my-profile', signatureText:'Nova frase',flash:{type:'success',message:'Gravado'}} };
  const controller = createPeopleController({ service, setFlash:()=>{}, profilePhotoUpload: {single:()=>()=>{}} });
  const makeRes = () => ({ statusCode:200, status(n){this.statusCode=n;return this;}, json(value){this.result=value;return this;}, redirect(value){this.redirectTo=value;return this;} });
  const req = {user:{id:1},body:{id:'7',profile_section:'signature',profile_signature_text:'OK'}, get:()=> '1'};
  const res = makeRes();
  controller.savePerson(req,res);
  assert.deepEqual(res.result,{ok:true,signatureText:'Nova frase',message:'Recado salvo.'});
  const err = makeRes();
  controller.savePerson({...req,body:{...req.body,profile_signature_text:'ERRO'}},err);
  assert.equal(err.statusCode,422);
  assert.equal(err.result.ok,false);
  assert.equal(err.result.signatureText,undefined);
  const normal = makeRes();
  controller.savePerson({...req,get:()=> '0'},normal);
  assert.equal(normal.redirectTo,'/people#my-profile');
});

test('8.0.29: patch metadata and PWA cache match the approved version', () => {
  const pkg = require('../../package.json');
  const lock = require('../../package-lock.json');
  assert.equal(pkg.version,'8.0.35');
  assert.equal(lock.version,'8.0.35');
  assert.equal(lock.packages[''].version,'8.0.35');
  assert.match(read('public/sw.js'),/v8\.0\.35-global-rich-select1/);
  assert.match(read('views/people.ejs'),/people-social\.css\?v=8\.0\.29/);
  assert.ok(fs.existsSync(path.join(root,'docs/releases/8.0.29.md')));
});
