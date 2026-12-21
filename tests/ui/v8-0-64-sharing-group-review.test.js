'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root,file),'utf8');

function ejsBalanced(s) { return (s.match(/<%/g)||[]).length === (s.match(/%>/g)||[]).length; }

test('8.0.64: contestacao e reenvio usam visual comum sem parciais legados', () => {
  for (const [file,kind] of [['views/sharing-contest.ejs','contest'],['views/sharing-resend.ejs','resend']]) {
    const html = read(file);
    assert.ok(ejsBalanced(html));
    assert.match(html, /partials\/sharing-group-review/);
    assert.match(html, new RegExp(`kind: '${kind}'`));
    assert.match(html, /sharing-group-review\.css/);
    assert.match(html, /sharing-group-review\.js/);
    assert.doesNotMatch(html, /max-w-3xl/);
  }
  assert.ok(ejsBalanced(read('views/partials/sharing-group-review.ejs')));
});

test('8.0.64: dois cards por linha no desktop, um no mobile e sanfonas acessiveis', () => {
  const css = read('public/sharing-group-review.css');
  const html = read('views/partials/sharing-group-review.ejs');
  const js = read('public/sharing-group-review.js');
  assert.match(css, /@media \(min-width:1180px\)[\s\S]*?grid-template-columns:repeat\(2,minmax\(0,1fr\)\)/);
  assert.match(css, /@media \(max-width:750px\)/);
  assert.match(html, /aria-expanded=/);
  assert.match(html, /aria-controls=/);
  assert.match(html, /data-group-card/);
  assert.match(html, /data-group-toggle/);
  assert.match(html, /data-group-detail/);
  assert.match(js, /setExpanded/);
  assert.match(js, /root\.addEventListener\('click'/);
});

test('8.0.64: formulario preserva POST individual de GRUPO e CSRF', () => {
  const html = read('views/partials/sharing-group-review.ejs');
  const route = read('src/routes/purchaseSharing.routes.js');
  const controller = read('src/controllers/purchaseSharing.controller.js');
  assert.match(html, /groupId/);
  assert.match(html, /\/respond/);
  assert.match(html, /name="_csrf"/);
  assert.match(html, /name="action" value="accept"/);
  assert.match(html, /name="action" value="reject"/);
  assert.match(html, /Aceitar contestação/);
  assert.match(html, /Rejeitar contestação/);
  assert.match(html, /Aceitar reenvio/);
  assert.match(html, /Recusar reenvio/);
  assert.match(route, /csrf, controller\.respondContest/);
  assert.match(route, /csrf, controller\.respondResend/);
  assert.match(controller, /service\.respondContest/);
  assert.match(controller, /service\.respondResend/);
});

test('8.0.64: interface identifica contato e descreve efeitos de decisao por grupo', () => {
  const view = read('views/partials/sharing-group-review.ejs');
  const repository = read('src/sharing/repository.js');
  assert.match(view, /recipientAvatar/);
  assert.match(view, /ownerAvatar/);
  assert.match(view, /data-group-avatar-image/);
  assert.match(view, /totalCents/);
  assert.match(view, /compra[s]? do grupo/i);
  assert.match(view, /A decisão vale para todo o grupo/);
  assert.match(repository, /getSenderAvatarForRecipient/);
  assert.match(repository, /COUNT\(DISTINCT contest_group_id\)/);
  assert.match(repository, /owner_user_id/);
  assert.match(repository, /recipient_user_id/);
});

test('8.0.64: apos resposta navega ao proximo grupo, e falha retorna ao grupo atual', () => {
  const { createPurchaseSharingController } = require('../../src/controllers/purchaseSharing.controller');
  const notifications = [];
  let shouldFail = false;
  const actions = [];
  const service = {
    respondContest(userId, groupId, action) {
      actions.push(['contest',userId,groupId,action]);
      if (shouldFail) throw Object.assign(new Error('Reabra o mês para responder à contestação.'),{code:'SHARE_MONTH_CLOSED'});
      return {accepted:action==='accept'};
    },
    getNextContestReviewGroupId() { return 'group2'; },
    respondResend(userId, groupId, action) {
      actions.push(['resend',userId,groupId,action]);
      if (shouldFail) throw new Error('Compra ainda fechada.');
      return {accepted:action==='accept'};
    },
    getNextResendReviewGroupId() { return 'group3'; }
  };
  const controller=createPurchaseSharingController({service,setFlash:(_r,k,msg)=>notifications.push([k,msg])});
  const req={user:{id:2},params:{groupId:'group1'},body:{action:'accept'}};
  const res={ redirect(url){this.target=url;return this;} };
  controller.respondContest(req,res);
  assert.equal(res.target,'/sharing/contests/group2');
  controller.respondResend(req,res);
  assert.equal(res.target,'/sharing/resends/group3');
  shouldFail=true;
  controller.respondContest(req,res);
  assert.equal(res.target,'/sharing/contests/group1');
  controller.respondResend(req,res);
  assert.equal(res.target,'/sharing/resends/group1');
  assert.equal(actions.length,4);
  assert.equal(notifications[2][0],'error');
  assert.equal(notifications[3][0],'error');
});
