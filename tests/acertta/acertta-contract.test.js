'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'../..');
const get=x=>fs.readFileSync(path.join(root,x),'utf8');
test('rotas exigem auth e CSRF para todos os writes e não oferecem SQL',()=>{
  const s=get('src/acertta/routes.js');
  assert.match(s,/router\.use\(ensureAuthenticated\)/);
  assert.match(s,/router\.post\('\/api\/ask',csrfCheck/);
  assert.match(s,/router\.delete\('\/api\/conversations\/:id',csrfCheck/);
  assert.match(s,/router\.delete\('\/api\/conversations',csrfCheck/);
  assert.doesNotMatch(s,/router\.(put|patch)\(/);
});
test('repositório exige userId em consultas, updates e exclusões',()=>{
  const s=get('src/acertta/repository.js');
  assert.ok((s.match(/user_id\s*=\s*\?/g)||[]).length>=6);
  assert.match(s,/WHERE id = \? AND user_id = \?/);
  assert.match(s,/WHERE user_id=\? AND conversation_id=\?/);
});
test('migração é aditiva, identificada e tem índices de escopo',()=>{
  assert.match(get('scripts/migrate.js'),/migrateAcertta\(db\)/);
  const s=get('src/acertta/schema.js');
  assert.match(s,/CREATE TABLE IF NOT EXISTS acertta_conversations/);
  assert.match(s,/CREATE TABLE IF NOT EXISTS acertta_messages/);
  assert.match(s,/idx_acertta_messages_scope/);
});
test('layout EJS, navegação e cache PWA atualizados sem React/Ionic',()=>{
  assert.match(get('views/partials/header.ejs'),/href: '\/acertta'/);
  const footer=get('views/partials/footer.ejs');
  const menu=get('public/finance-quick-add-v820.js');
  assert.doesNotMatch(footer,/href="\/acertta"/);
  assert.match(menu,/data-quick-action="acertta"/);
  assert.match(menu,/window\.location\.assign\('\/acertta'\)/);
  assert.match(get('public/sw.js'),/acerttapay-static-v8\.10\.2-acertta-mascote/);
  assert.match(get('public/sw.js'),/acertta\.js\?v=8\.10\.2/);
  assert.doesNotMatch(get('package.json'),/react|ionic/i);
});
