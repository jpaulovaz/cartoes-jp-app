'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const {assertReleaseMetadata}=require('../helpers/releaseMetadata');
const root = path.resolve(__dirname, '../..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

function participantAvatar(person, statuses = {}) {
  const source = read('views/partials/month-ledger-rows.ejs');
  const start = source.indexOf('const participantPhoto =');
  const end = source.indexOf('%>', start);
  assert.ok(start !== -1 && end > start, 'fragmento de avatar preservado');
  const fragment = source.slice(start, end);
  const render = new Function('person', 't', `
    const participantPeople = [person];
    const getParticipantPhotoUrl = () => '';
    const getParticipantChipLabel = () => person.name || 'Contato';
    const getParticipantDisplayName = (p) => p.name || '';
    ${fragment}
    return { deliveryStatus, deliveryLabel, deliveryBorderWidth,
      border: deliveryBorders[deliveryStatus], title: participantTitle };
  `);
  return render(person, { share_delivery_by_person: statuses });
}

test('8.16.8: convite enviado ainda pendente recebe anel laranja com titulo acessivel', () => {
  const result = participantAvatar({id: 19, name: 'Alice', has_app_user: true, friendship_active: false, friendship_state: 'pending_sent'});
  assert.equal(result.deliveryStatus, 'orange');
  assert.equal(result.deliveryBorderWidth, 'border-4');
  assert.equal(result.border, 'op-month-participant-avatar--invite-sent');
  assert.equal(result.title, 'Alice · Convite enviado · Aguardando resposta');
  assert.doesNotMatch(result.title, /Recebida|Não enviada/);
});

test('8.16.8: pedido de amizade prevalece sobre azul local mesmo se cadastro nao trouxe usuario correspondente', () => {
  const result = participantAvatar({id: 20, name: 'Bob', has_app_user: false, friendship_active: false, friendship_state: 'pending_sent'});
  assert.equal(result.deliveryStatus, 'orange');
});

test('8.16.8: a entrega real de compras continua prioritária ao convite social pendente', () => {
  const person = {id: 21, name: 'Amigo', has_app_user: true, friendship_active: false, friendship_state: 'pending_sent'};
  for (const status of ['red', 'yellow', 'green', 'purple']) {
    const result = participantAvatar(person, {21: status});
    assert.equal(result.deliveryStatus, status, status);
    assert.equal(result.deliveryBorderWidth, 'border-4');
    assert.doesNotMatch(result.title, /Convite enviado/);
  }
});

test('8.16.8: convite recebido, sem convite, amizade aceita, self e excluido nao recebem laranja', () => {
  const data = [
    [{id: 1, name: 'Eu', is_self: true, friendship_state: 'pending_sent'}, 'green'],
    [{id: 2, name: 'Local', has_app_user: false}, 'blue'],
    [{id: 3, name: 'Recebido', has_app_user: true, friendship_active: false, friendship_state: 'pending_received'}, 'neutral'],
    [{id: 4, name: 'Sem convite', has_app_user: true, friendship_active: false, friendship_state: 'discoverable'}, 'neutral'],
    [{id: 5, name: 'Amizade aceita', has_app_user: true, friendship_active: true, friendship_state: 'active'}, 'neutral'],
    [{id: 6, name: 'Excluido', status: 'deleted', friendship_state: 'pending_sent', has_app_user: true}, 'neutral'],
  ];
  for (const [person, expected] of data) assert.equal(participantAvatar(person).deliveryStatus, expected, person.name);
  assert.equal(participantAvatar(data[4][0], {5: 'green'}).deliveryStatus, 'green');
});

test('8.16.8: a amizade pendente ja vem do fluxo financeiro de pessoas sem migracao', () => {
  const server = read('server.runtime.js');
  assert.match(server, /friendshipState\s*=\s*'pending_sent'/);
  assert.match(server, /friendship_state:\s*friendshipState/);
  assert.match(server, /function resolvePeopleWithHistory[\s\S]*?getPeopleAll\(userId\)/);
  assert.match(server, /function getVisiblePeopleForMonth[\s\S]*?resolvePeopleWithHistory\(userId, visibleIds\)/);
  assert.match(read('views/partials/month-ledger-rows.ejs'), /title="<%= participantTitle %>" aria-label="<%= participantTitle %>"/);
});

test('8.16.8: anel laranja mantem geometria e utiliza contraste em claro e escuro', () => {
  const css = read('public/month-concept.css');
  assert.match(css, /\.op-month-concept \.op-month-participant-avatar--invite-sent\s*\{\s*border-color:\s*#ea580c;/);
  assert.match(css, /html\.dark \.op-month-concept \.op-month-participant-avatar--invite-sent\s*\{\s*border-color:\s*#fb923c;/);
  assert.match(read('views/partials/month-ledger-rows.ejs'), /deliveryStatus === 'neutral' \? 'border-2' : 'border-4'/);
});

test('8.16.8: package, lockfile, arquivos CSS e cache PWA com a mesma revisao', () => {
  const pack = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  assert.match(pack.version, /^\d+\.\d+\.\d+$/);
  const {pwa}=assertReleaseMetadata();
  assert.equal(lock.version, pack.version);
  assert.equal(lock.packages[''].version, pack.version);
  const version = pwa;
  const sw = read('public/sw.js');
  const head = read('views/partials/header.ejs');
  const month = read('views/month.ejs');
  for (const asset of ['app.css', 'app.js', 'analytics-v813.css']) {
    assert.ok(sw.includes(`/${asset}?v=${version}`));
    assert.ok(head.includes(`/${asset}?v=${version}`));
  }
  assert.ok(month.includes(`/month-concept.css?v=${version}`));
  assert.ok(sw.includes(`/month-concept.css?v=${version}`));
  assert.ok(sw.includes(`acerttapay-static-v${version}-interface`));
  assert.ok(sw.includes(`acerttapay-runtime-v${version}-interface`));
});
