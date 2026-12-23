'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createPersistence } = require('../../src/persistence');
const { createPeopleRepository } = require('../../src/repositories/people.repository');
const { createPeopleService } = require('../../src/services/people.service');
const { createPeopleController } = require('../../src/controllers/people.controller');

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE users (id INTEGER PRIMARY KEY, status TEXT DEFAULT 'active', profile_photo_url TEXT, google_photo_url TEXT, profile_photo_mode TEXT);
    CREATE TABLE people (id INTEGER PRIMARY KEY, user_id INTEGER, name TEXT, phone TEXT, email TEXT, photo_url TEXT,
      active INTEGER DEFAULT 1, is_owner INTEGER DEFAULT 0, profile_kind TEXT, status TEXT DEFAULT 'active',
      pix_enabled INTEGER DEFAULT 0, pix_key_type TEXT, pix_key_value TEXT, pix_city TEXT, pix_state TEXT,
      pix_label TEXT, pix_updated_at TEXT);
    INSERT INTO users (id, status, profile_photo_url, google_photo_url) VALUES
      (1, 'active', '/uploads/profile-photos/old-self.jpg', '/google.jpg'),
      (2, 'active', '/uploads/profile-photos/other-user.jpg', '/other-google.jpg'),
      (3, 'deleted', '/uploads/profile-photos/deleted.jpg', NULL);
    INSERT INTO people (id,user_id,name,photo_url,profile_kind,status,is_owner) VALUES
      (11,1,'Contato A','/uploads/profile-photos/old-person.jpg','contact','active',0),
      (12,2,'Contato B','/uploads/profile-photos/secret.jpg','contact','active',0),
      (13,1,'Meu perfil',NULL,'self','active',1),
      (14,1,'Contato removido',NULL,'contact','deleted',0);
  `);
  const deleted = [];
  const repository = createPeopleRepository({ db, persistence: createPersistence({ connection: db }) });
  const defaults = {
    repository,
    isSelfPersonRow: person => person?.profile_kind === 'self',
    removeManagedProfilePhoto: async path => deleted.push(path),
    resolvePeopleSettingsRedirectTarget: (_req, fallback) => fallback,
    getUserRecord: (id) => db.prepare('SELECT * FROM users WHERE id = ?').get(id),
    looksLikeGoogleDefaultAvatar: () => false,
    normalizePixToggle: value => String(value) === '1',
    normalizePixState: value => String(value || '').trim(),
    guessPixStateByCity: () => 'RJ',
    validatePixProfile: ({ enabled, name, keyType, keyValue, city, state, label }) => enabled
      ? { valid: !!keyValue, reason: 'Chave obrigatoria', keyType, keyValue, city, state, label, name }
      : { valid: true },
    nowIso: () => '2026-12-23T00:00:00Z'
  };
  const service = createPeopleService(defaults);
  return { db, repository, service, deleted, defaults };
}

function mockRes() {
  return {
    headersSent: false, writableEnded: false, redirects: [], responses: [], statusCode: 200,
    redirect(href) { assert.equal(this.headersSent, false); this.redirects.push(href); this.headersSent = true; return this; },
    status(code) { this.statusCode = code; return this; },
    json(body) { assert.equal(this.headersSent, false); this.responses.push(body); this.headersSent = true; return this; }
  };
}

function controllerFixture(service, extra = {}) {
  const flashes = [];
  const controller = createPeopleController({
    service,
    setFlash: (_req, type, message) => flashes.push({ type, message }),
    profilePhotoUpload: { single: () => (req, res, callback) => callback(null) },
    removeManagedProfilePhoto: async () => {},
    ...extra
  });
  return { controller, flashes };
}

test('E03-B: tres SELECTs async e sincronos mantem escopo, status e perfil self', async () => {
  const { db, repository } = fixture();
  try {
    assert.deepEqual(await repository.getEditablePersonAsync(1, 11), repository.getEditablePerson(1, 11));
    assert.equal(await repository.getEditablePersonAsync(1, 12), null);
    assert.equal(await repository.getEditablePersonAsync(1, 14), null);
    assert.equal((await repository.getEditablePersonAsync(1, 13)).profile_kind, 'self');
    assert.deepEqual(await repository.getSelfPixProfileAsync(1), repository.getSelfPixProfile(1));
    assert.equal(await repository.getSelfPixProfileAsync(2), null);
    assert.equal((await repository.getProfilePhotoSourceAsync(1)).profile_photo_url, '/uploads/profile-photos/old-self.jpg');
    assert.equal(await repository.getProfilePhotoSourceAsync(3), null);
  } finally { db.close(); }
});

test('E03-B: foto de contato usa SELECT async e grava somente na conta solicitante', async () => {
  const { db, service, deleted } = fixture();
  try {
    const result = await service.uploadPersonPhoto({ userId: 1, personId: 11, file: { filename: 'new.jpg' } });
    assert.equal(result.flash.type, 'success');
    assert.equal(db.prepare('SELECT photo_url FROM people WHERE id = 11').get().photo_url, '/uploads/profile-photos/new.jpg');
    assert.equal(db.prepare('SELECT photo_url FROM people WHERE id = 12').get().photo_url, '/uploads/profile-photos/secret.jpg');
    assert.deepEqual(deleted, ['/uploads/profile-photos/old-person.jpg']);
    const removal = await service.removePersonPhoto({ userId: 1, personId: 11 });
    assert.equal(removal.photoUrl, null);
    assert.equal(db.prepare('SELECT photo_url FROM people WHERE id = 11').get().photo_url, null);
    assert.deepEqual(deleted, ['/uploads/profile-photos/old-person.jpg', '/uploads/profile-photos/new.jpg']);
  } finally { db.close(); }
});

test('E03-B: contatos de outro usuario, self ou removidos nao mudam foto', async () => {
  const { db, service, deleted } = fixture();
  try {
    for (const id of [12, 13, 14, 9999]) {
      const denied = await service.uploadPersonPhoto({ userId: 1, personId: id, file: { filename: `candidate-${id}.jpg` } });
      assert.equal(denied.flash.type, 'error');
    }
    const deniedRemoval = await service.removePersonPhoto({ userId: 1, personId: 12 });
    assert.equal(deniedRemoval.flash.type, 'error');
    assert.equal(db.prepare('SELECT photo_url FROM people WHERE id = 12').get().photo_url, '/uploads/profile-photos/secret.jpg');
    assert.equal(deleted.length, 4);
  } finally { db.close(); }
});

test('E03-B: consulta rejeitada nao grava foto e limpa o arquivo novo', async () => {
  const { db, defaults, deleted } = fixture();
  try {
    const service = createPeopleService({
      ...defaults,
      repository: {
        ...defaults.repository,
        getEditablePersonAsync: async () => { throw new Error('forced SQL error'); }
      }
    });
    const result = await service.uploadPersonPhoto({ userId: 1, personId: 11, file: { filename: 'orphan.jpg' } });
    assert.equal(result.flash.type, 'error');
    assert.deepEqual(deleted, ['/uploads/profile-photos/orphan.jpg']);
    assert.equal(db.prepare('SELECT photo_url FROM people WHERE id=11').get().photo_url, '/uploads/profile-photos/old-person.jpg');
    assert.equal((await service.removePersonPhoto({ userId: 1, personId: 11 })).flash.type, 'error');
  } finally { db.close(); }
});

test('E03-B: tres operacoes da foto de perfil leem snapshot por usuario', async () => {
  const { db, service, deleted } = fixture();
  try {
    const user = { id: 1 };
    assert.equal((await service.uploadProfilePhoto({ userId: 1, file: { filename:'new-self.jpg' }, currentUser: user })).flash.type, 'success');
    assert.equal(user.profile_photo_url, '/uploads/profile-photos/new-self.jpg');
    assert.equal(db.prepare('SELECT profile_photo_url FROM users WHERE id=1').get().profile_photo_url, user.profile_photo_url);
    assert.equal((await service.useDefaultProfilePhoto({ userId: 1, currentUser: user })).flash.type, 'success');
    assert.equal(db.prepare('SELECT profile_photo_mode FROM users WHERE id=1').get().profile_photo_mode, 'default');
    assert.equal((await service.removeProfilePhoto({ userId: 1, currentUser: user })).flash.type, 'success');
    assert.equal(db.prepare('SELECT profile_photo_mode FROM users WHERE id=1').get().profile_photo_mode, 'none');
    assert.deepEqual(deleted, ['/uploads/profile-photos/old-self.jpg','/uploads/profile-photos/new-self.jpg']);
    assert.equal(db.prepare('SELECT profile_photo_url FROM users WHERE id=2').get().profile_photo_url, '/uploads/profile-photos/other-user.jpg');
  } finally { db.close(); }
});

test('E03-B: perfil excluido falha fechado e remove foto temporaria', async () => {
  const { db, service, deleted } = fixture();
  try {
    const denied = await service.uploadProfilePhoto({ userId: 3, file: {filename: 'deleted-temp.jpg'}, currentUser: {id:3} });
    assert.equal(denied.flash.type, 'error');
    assert.deepEqual(deleted, ['/uploads/profile-photos/deleted-temp.jpg']);
    assert.equal(db.prepare('SELECT profile_photo_url FROM users WHERE id=3').get().profile_photo_url, '/uploads/profile-photos/deleted.jpg');
    const removal = await service.removeProfilePhoto({ userId: 3, currentUser: {id:3} });
    assert.equal(removal.flash.type, 'error');
  } finally { db.close(); }
});

test('E03-B: deps legadas sem persistence preservam metodos sincronos e consultas de fotos', async () => {
  const { db, defaults, deleted } = fixture();
  try {
    const legacyRepository = createPeopleRepository({db});
    assert.equal(typeof legacyRepository.getEditablePersonAsync, 'undefined');
    const service = createPeopleService({...defaults, repository: legacyRepository});
    assert.equal((await service.removePersonPhoto({userId:1,personId:11})).flash.type,'success');
    assert.equal((await service.useDefaultProfilePhoto({userId:1,currentUser:{id:1}})).flash.type,'success');
    assert.equal((await service.savePixProfileAsync({userId:1,body:{pix_enabled:'0'}})).flash.type,'success');
    assert.equal(deleted.length,2);
  } finally {db.close();}
});

test('E03-B: leitura Pix assincrona valida antes de gravar e conserva metodo legado', async () => {
  const { db, service } = fixture();
  try {
    const missing = await service.savePixProfileAsync({ userId: 2, body: { pix_enabled: '1', pix_key_value: 'key' } });
    assert.equal(missing.flash.type, 'error');
    const bad = await service.savePixProfileAsync({ userId: 1, body: { pix_enabled: '1' } });
    assert.equal(bad.flash.type, 'error');
    assert.equal(db.prepare('SELECT pix_enabled FROM people WHERE id=13').get().pix_enabled, 0);
    const ok = await service.savePixProfileAsync({userId:1, body:{pix_enabled:'1',pix_key_type:'email',pix_key_value:'chave',pix_city:'Rio',pix_state:'RJ',pix_label:'Principal'}});
    assert.equal(ok.flash.type, 'success');
    assert.equal(db.prepare('SELECT pix_key_value FROM people WHERE id=13').get().pix_key_value, 'chave');
    assert.equal(service.savePixProfile({userId:1,body:{pix_enabled:'0'}}).flash.type, 'success');
    assert.equal(db.prepare('SELECT pix_enabled FROM people WHERE id=13').get().pix_enabled, 0);
  } finally { db.close(); }
});

test('E03-B: controller Pix aguarda Promise e responde depois, sem duplicidade', async () => {
  let release;
  const waiting = new Promise(resolve => { release=resolve; });
  const { controller, flashes } = controllerFixture({
    savePixProfileAsync: async () => { await waiting; return { redirectTo:'/settings#pix', flash: { type:'success', message:'salvo' } }; }
  });
  const res = mockRes();
  const task = controller.savePixProfile({ user: { id: 1 }, body:{} }, res);
  assert.deepEqual(res.redirects, []);
  release();
  await task;
  assert.deepEqual(res.redirects, ['/settings#pix']);
  assert.deepEqual(flashes, [{type:'success',message:'salvo'}]);
});

test('E03-B: controller Pix captura rejeicao sem segunda resposta', async () => {
  const { controller } = controllerFixture({ savePixProfileAsync: async () => { throw new Error('SQL unavailable'); } });
  const original = console.error;
  try {
    console.error = () => {};
    const res = mockRes();
    await controller.savePixProfile({ user:{id:1},body:{} },res);
    assert.deepEqual(res.redirects, ['/settings#pix']);
    res.headersSent = true;
    await controller.savePixProfile({ user:{id:1},body:{} },res);
    assert.equal(res.redirects.length, 1);
  } finally { console.error = original; }
});

test('E03-B: callback de foto captura rejeicao e faz resposta unica', async () => {
  let resolveCallback;
  const taskDone = new Promise(resolve => { resolveCallback=resolve; });
  const { controller } = controllerFixture({
    uploadPersonPhoto: async () => { throw new Error('async rejection'); }
  }, {
    profilePhotoUpload: { single: () => (req,res,cb) => {
      Promise.resolve(cb(null)).then(resolveCallback);
    } },
    removeManagedProfilePhoto: async () => {}
  });
  const req = { user:{id:1},params:{id:'11'},file:{filename:'fresh.jpg'},get: () => '1' };
  const res = mockRes();
  const original = console.error;
  try {
    console.error = () => {};
    controller.uploadPersonPhoto(req,res);
    await taskDone;
    assert.equal(res.statusCode, 422);
    assert.equal(res.responses.length,1);
    assert.equal(res.responses[0].ok,false);
  } finally { console.error = original; }
});

let BetterSqlite3;
try { BetterSqlite3 = require('better-sqlite3'); } catch (_) { /* instalado no Odroid */ }
test('E03-B: SELECTs do modulo Pessoas usam adaptador better-sqlite3 real', {
  skip: !BetterSqlite3 ? 'better-sqlite3 nativo indisponivel neste ambiente' : false
}, async () => {
  const db=new BetterSqlite3(':memory:');
  try {
    db.exec("CREATE TABLE people (id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,photo_url TEXT,active INTEGER,is_owner INTEGER,profile_kind TEXT,status TEXT,phone TEXT,email TEXT,pix_enabled INTEGER,pix_key_type TEXT,pix_key_value TEXT,pix_city TEXT,pix_state TEXT,pix_label TEXT); CREATE TABLE users (id INTEGER PRIMARY KEY,status TEXT,profile_photo_url TEXT,google_photo_url TEXT); INSERT INTO people VALUES(11,1,'x',NULL,1,0,'contact','active',NULL,NULL,0,NULL,NULL,NULL,NULL,NULL); INSERT INTO users VALUES(1,'active',NULL,NULL)");
    const repo=createPeopleRepository({db,persistence:createPersistence({connection:db})});
    assert.equal((await repo.getEditablePersonAsync(1,11)).name,'x');
    assert.equal(await repo.getEditablePersonAsync(2,11),null);
    assert.equal((await repo.getProfilePhotoSourceAsync(1)).id,1);
  } finally {db.close();}
});
