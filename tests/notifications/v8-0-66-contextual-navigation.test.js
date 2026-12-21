'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { DatabaseSync } = require('node:sqlite');
const { createNotificationNavigationRepository } = require('../../src/repositories/notificationNavigation.repository');
const { createNotificationNavigationService, safeInternalHref } = require('../../src/services/notificationNavigation.service');
const { createNotificationsService } = require('../../src/services/notifications.service');

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(`
    CREATE TABLE purchase_share_projections(id INTEGER PRIMARY KEY,owner_user_id INTEGER,recipient_user_id INTEGER,owner_txn_id INTEGER,recipient_txn_id INTEGER,state TEXT,contest_group_id TEXT);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,due_month INTEGER,due_year INTEGER,import_id INTEGER,description TEXT);
    CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE allocations(user_id INTEGER,transaction_id INTEGER,person_id INTEGER);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE friend_requests(id INTEGER PRIMARY KEY,target_user_id INTEGER,status TEXT);
    CREATE TABLE statement_import_jobs(id INTEGER PRIMARY KEY,user_id INTEGER,status TEXT);
    CREATE TABLE pluggy_items(user_id INTEGER,item_id TEXT,remote_status TEXT);
    CREATE TABLE pluggy_duplicate_cases(viewer_user_id INTEGER,status TEXT);
    CREATE TABLE notifications(id INTEGER PRIMARY KEY,user_id INTEGER,type TEXT,title TEXT,href TEXT,related_id INTEGER,is_read INTEGER);
  `);
  const repo = createNotificationNavigationRepository({db});
  const nav = createNotificationNavigationService({repository:repo});
  const notif = (type, id=5, href='/month', user_id=2) => ({type,related_id:id,href,user_id,id:40});
  return {db,repo,nav,notif};
}

test('avisos apenas informativos e URLs inseguras nao oferecem navegacao', () => {
  const {nav,notif} = fixture();
  for (const type of ['purchase_share_removed','purchase_share_resend_answer','pluggy_item_deleted','pluggy_shared_removed']) {
    assert.equal(nav.resolve(notif(type),2).href, null,type);
  }
  for (const url of ['/month','//evil.net','/sharing/contests/abcd','/notifications/55/open','/month/2026/13','https://outro.site/','/month/2026/12%0aevil','/admin']) {
    assert.equal(safeInternalHref(url), null, url);
  }
  assert.equal(safeInternalHref('/month/2026/12'), '/month/2026/12');
});

test('duplicidade pendente abre, resolvida nao abre, outro usuario nao le', () => {
  const {db,nav,notif} = fixture();
  db.prepare(`INSERT INTO purchase_share_projections(id,owner_user_id,recipient_user_id,state) VALUES(5,1,2,'duplicate_pending')`).run();
  assert.equal(nav.resolve(notif('purchase_share_duplicate',5,'/sharing/duplicates/5'),2).href,'/sharing/duplicates/5');
  assert.equal(nav.resolve(notif('purchase_share_duplicate',5,'/sharing/duplicates/5',3),3).href,null);
  db.prepare(`UPDATE purchase_share_projections SET state='active' WHERE id=5`).run();
  assert.equal(nav.resolve(notif('purchase_share_duplicate',5,'/sharing/duplicates/5'),2).href,null);
});

test('contestacao e reenvio preservam escopo do grupo e o momento da decisao', () => {
  const {db,nav,notif} = fixture();
  db.prepare(`INSERT INTO purchase_share_projections(id,owner_user_id,recipient_user_id,state,contest_group_id) VALUES(5,1,2,'contested','uuid-1')`).run();
  assert.equal(nav.resolve(notif('purchase_share_contested',5,'/sharing/contests/uuid-1',1),1).href, '/sharing/contests/uuid-1');
  assert.equal(nav.resolve(notif('purchase_share_contested',5,'/sharing/contests/uuid-1',2),2).href,null);
  db.prepare(`UPDATE purchase_share_projections SET state='resend_pending' WHERE id=5`).run();
  assert.equal(nav.resolve(notif('purchase_share_contested',5,'/sharing/contests/uuid-1',1),1).href,null);
  assert.equal(nav.resolve(notif('purchase_share_resend',5,'/sharing/resends/uuid-1',2),2).href,'/sharing/resends/uuid-1');
  db.prepare(`UPDATE purchase_share_projections SET state='active' WHERE id=5`).run();
  assert.equal(nav.resolve(notif('purchase_share_resend',5,'/sharing/resends/uuid-1',2),2).href,null);
});

test('compra recebida removida desaparece e uma ativa abre a competencia real', () => {
  const {db,nav,notif} = fixture();
  db.prepare(`INSERT INTO transactions VALUES(7,2,11,2026,NULL,'compra recebida')`).run();
  db.prepare(`INSERT INTO purchase_share_projections VALUES(5,1,2,99,7,'active',NULL)`).run();
  assert.equal(nav.resolve(notif('purchase_share_received',5,'/month/2026/10'),2).href,'/month/2026/11');
  db.prepare(`DELETE FROM transactions WHERE id=7`).run();
  assert.equal(nav.resolve(notif('purchase_share_received',5,'/month/2026/10'),2).href,null);
});

test('PDF, amizade, Pluggy e compra sem pessoa verificam estado atual', () => {
  const {db,nav,notif} = fixture();
  db.prepare(`INSERT INTO statement_import_jobs VALUES(8,2,'review_ready')`).run();
  assert.equal(nav.resolve(notif('statement_import_job_ready',8,'/import/pdf/jobs/8/review'),2).href,'/import/pdf/jobs/8/review');
  db.prepare(`UPDATE statement_import_jobs SET status='cancelled' WHERE id=8`).run();
  assert.equal(nav.resolve(notif('statement_import_job_ready',8,'/import/pdf/jobs/8/review'),2).href,null);
  db.prepare(`INSERT INTO friend_requests VALUES(5,2,'pending')`).run();
  assert.equal(nav.resolve(notif('friend_request',5,'/people?friendRequest=5'),2).href,'/people?friendRequest=5');
  db.prepare(`UPDATE friend_requests SET status='accepted' WHERE id=5`).run();
  assert.equal(nav.resolve(notif('friend_request',5,'/people?friendRequest=5'),2).href,null);
  db.prepare(`INSERT INTO transactions VALUES(12,2,12,2026,NULL,'compra sem pessoas')`).run();
  assert.equal(nav.resolve(notif('purchase_unassigned_new',12,'/month/2026/12?f_allocated=nao'),2).href,'/month/2026/12?f_allocated=nao');
  db.prepare(`INSERT INTO allocations VALUES(2,12,7)`).run();
  assert.equal(nav.resolve(notif('purchase_unassigned_new',12,'/month/2026/12?f_allocated=nao'),2).href,null);
  db.prepare(`INSERT INTO pluggy_duplicate_cases VALUES(2,'open')`).run();
  assert.equal(nav.resolve(notif('pluggy_duplicate_review',0,'/pluggy?duplicidades=1'),2).href,'/pluggy?duplicidades=1');
  db.prepare(`UPDATE pluggy_duplicate_cases SET status='resolved'`).run();
  assert.equal(nav.resolve(notif('pluggy_duplicate_review',0,'/pluggy?duplicidades=1'),2).href,null);
  db.prepare(`INSERT INTO pluggy_items VALUES(2,'item_123','updated')`).run();
  assert.equal(nav.resolve(notif('pluggy_new_transaction',0,'/pluggy/items/item_123/transacoes'),2).href,'/pluggy/items/item_123/transacoes');
  db.prepare(`DELETE FROM pluggy_items`).run();
  assert.equal(nav.resolve(notif('pluggy_new_transaction',0,'/pluggy/items/item_123/transacoes'),2).href,null);
});

test('avisos antigos usam resolver e sao marcados como lidos sem abrir erro', () => {
  const {db,repo,nav,notif} = fixture();
  db.prepare(`INSERT INTO purchase_share_projections(id,owner_user_id,recipient_user_id,state) VALUES(5,1,2,'removed')`).run();
  const notification=notif('purchase_share_duplicate',5,'/sharing/duplicates/5');
  let marked=0;
  const service=createNotificationsService({repository:{
    getNotificationForUser(id,userId){return id===40 && userId===2 ? notification : null;},
    getNotificationByHrefForUser(href,userId){return href===notification.href && userId===2 ? notification : null;},
    markNotificationAsRead(id,userId){marked++; assert.equal(userId,2);},
    resolveNotificationDestination(item,userId){return nav.resolve(item,userId);}
  }});
  const result=service.openNotification(40,2);
  assert.equal(result.redirectTo,'/geral');
  assert.match(result.flash.message,/informativo|resolvido/);
  assert.equal(marked,1);
  const legacy=service.openLegacyNotification(2,'/sharing/duplicates/5');
  assert.equal(legacy.redirectTo,'/geral');
  assert.equal(service.openLegacyNotification(2,'//evil.test').redirectTo,'/geral');
});
