'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createPeopleService } = require('../../src/services/people.service');

const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('8.0.28: social layout preserves native navigation and separates profile, invitations, contacts', () => {
  const view = read('views/people.ejs');
  const profile = read('views/partials/people/my-profile-section.ejs');
  const invites = read('views/partials/people/friend-requests-section.ejs');
  const list = read('views/partials/people/network-list-section.ejs');
  assert.match(view, /include\("partials\/header"/);
  assert.match(view, /include\("partials\/footer"\)/);
  assert.match(view, /partials\/people\/my-profile-section/);
  assert.match(view, /pendingRequests\.length\)[\s\S]*?partials\/people\/friend-requests-section/);
  assert.match(view, /partials\/people\/network-list-section/);
  assert.match(profile, /id="peopleProfileEditButton"/);
  assert.match(profile, /aria-controls="profileSignatureForm"/);
  assert.match(invites, /\/friend-requests\/<%= request\.id %>\/respond/);
  assert.match(list, /data-person-card/);
  assert.match(list, /data-network-filter="all"/);
  assert.match(list, /data-network-filter="friend"/);
  assert.match(list, /data-network-filter="pending"/);
  assert.match(list, /data-network-filter="discover"/);
  assert.match(list, /data-network-filter="local"/);
});

test('8.0.28: cards are compact, socially legible, photo-aware, and omit redundant chips', () => {
  const css = read('public/people-social.css');
  const list = read('views/partials/people/network-list-section.ejs');
  const profile = read('views/partials/people/my-profile-section.ejs');
  assert.match(css, /@container \(min-width:310px\)/);
  assert.match(css, /@container \(min-width:1100px\)/);
  assert.match(css, /@media \(max-width:640px\)/);
  assert.match(list, /getAvatarUrl\(p\)/);
  assert.match(profile, /getAvatarUrl\(selfProfile\)/);
  assert.match(list, /p\.friendship_active && p\.profile_signature_text/);
  assert.doesNotMatch(list, /Contato salvo apenas na sua lista|Amizade ativa no aplicativo|Sem e-mail|xl:grid-cols-4|renderPersonStatusChips/);
  assert.doesNotMatch(profile, /op-network-metric-grid|Seu status por aqui|data-signature-vibe-option/);
});

test('8.0.28: all original contact and friendship actions remain available', () => {
  const list = read('views/partials/people/network-list-section.ejs');
  for (const action of [
    '/people/<%= p.id %>/unfriend',
    '/friend-requests/<%= p.outgoing_friend_request_id %>/cancel',
    '/friend-requests/<%= p.incoming_friend_request_id %>/respond',
    '/people/<%= p.id %>/send-friend-request',
    '/people/<%= p.id %>/toggle',
    '/people/<%= p.id %>/delete'
  ]) assert.ok(list.includes(action), action);
  for (const attr of ['data-local-photo','data-avatar-url','data-phone-country','data-initials']) assert.ok(list.includes(attr), attr);
  assert.match(list, /editContactFromButton\(this\)/);
  assert.match(list, /data-confirm-phrase="Eu confirmo"/);
  assert.match(read('views/partials/people/contact-modal.ejs'), /id="contactPhotoEditor"/);
});

test('8.0.28: only Recado rapido is editable and old vibe choices are not displayed or overwritten', () => {
  const profile = read('views/partials/people/my-profile-section.ejs');
  const list = read('views/partials/people/network-list-section.ejs');
  const view = read('views/people.ejs');
  assert.match(profile, /id="profileSignatureForm"/);
  assert.match(profile, /id="profileSignatureText"/);
  assert.match(profile, /id="profileSignatureCount"/);
  assert.doesNotMatch(profile, /id="profileSignaturePreviewText"|id="peopleProfileDialog"/);
  assert.match(profile, /Adicionar recado/);
  assert.doesNotMatch(profile+list+view, /data-signature-vibe-option|name="profile_signature_vibe"|Seu status por aqui|profileSignaturePreviewVibe/);
  assert.match(read('server.runtime.js'), /const visibleSignatureVibe = '';/);
  assert.match(view, /const selfSignatureVisible = !!selfSignatureText/);
  const recorded=[];
  const service=createPeopleService({
    repository: {
      getEditablePerson: ()=>({id:9,profile_kind:'self'}),
      updateUserProfileSignature: (...values)=>recorded.push(values)
    },
    isSelfPersonRow: p=>p?.profile_kind==='self',
    normalizeProfileSignatureText: s=>String(s||'').trim(),
    normalizeProfileSignatureVibe: s=>String(s||'').trim(),
    nowIso: ()=> '2026-12-19T00:00:00.000Z',
    resolvePeopleSettingsRedirectTarget: (_req, fallback)=>fallback
  });
  const currentUser={profile_signature_vibe:'legacy-vibe'};
  const result=service.savePerson({ userId:1, body:{id:9, profile_section:'signature', profile_signature_text:'Meu recado', profile_signature_vibe:'INJECTED'}, req:{body:{}}, currentUser });
  assert.equal(recorded.length,1);
  assert.deepEqual(recorded[0].slice(0,3),[1,'Meu recado','legacy-vibe']);
  assert.equal(result.redirectTo,'/people#my-profile');
  assert.equal(currentUser.profile_signature_text,'Meu recado');
});

test('8.0.28: new CSS is isolated and precached; version lockfile and release are consistent', () => {
  const p=require('../../package.json');
  const lock=require('../../package-lock.json');
  const sw=read('public/sw.js');
  assert.equal(p.version,'8.0.35');
  assert.equal(lock.version,'8.0.35');
  assert.equal(lock.packages[''].version,'8.0.35');
  assert.match(sw,/v8\.0\.35-global-rich-select1/);
  assert.match(sw,/'\/people-social\.css'/);
  assert.match(read('views/people.ejs'),/people-social\.css\?v=8\.0\.29/);
  assert.ok(fs.existsSync(path.join(root,'docs/releases/8.0.28.md')));
});
