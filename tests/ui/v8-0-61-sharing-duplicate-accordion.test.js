'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('8.0.61 pagina exibe lista por destinatario com sanfonas por projecao', () => {
  const ejs = read('views/sharing-duplicate.ejs');
  const service = read('src/sharing/service.js');
  assert.match(service, /getPendingDuplicateReviews\(recipientUserId, selectedProjectionId\)/);
  assert.match(service, /listRecipientProjections\(recipientUserId, \['duplicate_pending'\]\)/);
  assert.match(ejs, /pendingReviews\.forEach/);
  assert.match(ejs, /data-duplicate-item/);
  assert.match(ejs, /data-duplicate-toggle/);
  assert.match(ejs, /aria-expanded/);
  assert.match(ejs, /aria-controls/);
  assert.match(ejs, /data-duplicate-detail/);
});

test('8.0.61 preserva decisao por compra, CSRF e selecao de candidata manual', () => {
  const ejs = read('views/sharing-duplicate.ejs');
  const controller = read('src/controllers/purchaseSharing.controller.js');
  assert.match(ejs, /action="\/sharing\/duplicates\/<%= projectionId %>"/);
  assert.match(ejs, /name="_csrf" value="<%= purchaseSharingCSRF %>"/);
  for (const decision of ['keep_existing', 'show_both', 'replace_manual']) {
    assert.ok(ejs.includes(`value="${decision}"`), decision);
  }
  assert.match(ejs, /if \(replaceable\.length\)/);
  assert.match(ejs, /candidate\.safeReplace/);
  assert.match(controller, /service\.resolveDuplicate\(req\.user\.id,/);
  assert.match(controller, /service\.getNextDuplicateReviewId\(req\.user\.id\)/);
  assert.match(read('src/routes/purchaseSharing.routes.js'), /csrf, controller\.resolveDuplicate/);
});

test('8.0.61 avatar do remetente e estilos nao modificam outras telas', () => {
  const view = read('views/sharing-duplicate.ejs');
  const repo = read('src/sharing/repository.js');
  const css = read('public/sharing-duplicate-review.css');
  assert.match(repo, /getSenderAvatarForRecipient/);
  assert.match(repo, /activeFriendship\(recipientUserId, senderUserId\)/);
  assert.match(view, /ownerAvatar/);
  assert.match(view, /ap-duplicate-avatar__initials/);
  assert.match(css, /\.ap-duplicate-screen/);
  assert.match(css, /max-width: 750px/);
  assert.match(read('public/sw.js'), /'\/sharing-duplicate-review\.css'/);
  assert.match(read('public/sw.js'), /'\/sharing-duplicate-review\.js'/);
});
