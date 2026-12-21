'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('8.0.62 atencao de duplicidades consultada por destinatario e independente do mes', () => {
  const repo = read('src/sharing/repository.js');
  const svc = read('src/sharing/service.js');
  const route = read('server.runtime.js');
  assert.match(repo, /WHERE recipient_user_id=\? AND state='duplicate_pending'/);
  assert.match(repo, /COUNT\(\*\) AS pending_count, MIN\(id\) AS first_projection_id/);
  assert.match(svc, /getDuplicateAttentionSummary\(recipientUserId\)/);
  assert.match(route, /purchaseSharingService\.getDuplicateAttentionSummary\(userId\)/);
  assert.match(route, /href: `\/sharing\/duplicates\/\$\{sharedDuplicateAttention\.firstProjectionId\}`/);
  assert.match(route, /actionLabel: 'Revisar'/);
  assert.doesNotMatch(route.slice(route.indexOf('const sharedDuplicateAttention'), route.indexOf('const pluggyDuplicateOpenCount')), /currentMonth|currentYear|SELECT .*notifications/);
});

test('8.0.62 pontos de atencao usa UI existente, preserva outras chamadas e mobile', () => {
  const detail = read('views/detalhamento.ejs');
  assert.match(detail, /alerts\.forEach\(alert/);
  assert.match(detail, /alert\.actionLabel \|\| 'Abrir'/);
  assert.match(detail, /alert\.href/);
  assert.match(detail, /op-mobile-pro-review-banner/);
  assert.match(detail, /Veja seus pontos de atenção/);
  assert.match(read('src/controllers/purchaseSharing.controller.js'), /service\.getPendingDuplicateReviews/);
  assert.match(read('src/sharing/service.js'), /getNextDuplicateReviewId/);
  // As acoes reais migraram para a partial comum na 8.0.64.
  assert.match(read('views/sharing-contest.ejs'), /partials\/sharing-group-review/);
  assert.match(read('views/sharing-resend.ejs'), /partials\/sharing-group-review/);
  const groupReview = read('views/partials/sharing-group-review.ejs');
  assert.match(groupReview, /Aceitar contestação/);
  assert.match(groupReview, /Recusar reenvio/);
  assert.match(groupReview, /name=\"_csrf\"/);
});
