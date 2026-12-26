'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const script = read('public/month-action-continuity.js');

function fixture(url = '/month/2026/12', shouldThrowStorage = false) {
  const events = new Map();
  const storage = new Map([['acerttapay:month-action-transition:v1', 'legacy-state']]);
  const body = { appendChild() { throw new Error('Overlay de tela inteira não deve ser criado'); } };
  const document = { body, createElement() { throw new Error('DOM de transição removido'); } };
  const location = {
    pathname: url, assigned: null, reloadCount: 0,
    assign(url) { this.assigned = url; }, reload() { this.reloadCount++; }
  };
  const window = {
    location,
    sessionStorage: {
      removeItem(key) { if (shouldThrowStorage) throw new Error('Storage blocked'); storage.delete(key); }
    },
    addEventListener(name, fn) { events.set(name, fn); }
  };
  vm.runInNewContext(script, { window, document });
  return { window, document, storage, events };
}

test('8.4.3: POST mantém trava de duplo envio sem criar overlay', () => {
  const fx = fixture();
  assert.equal(fx.window.AcMonthActionContinuity.beginSubmission('Salvando divisão…'), true);
  assert.equal(fx.window.AcMonthActionContinuity.beginSubmission('Salvando divisão…'), false);
  assert.equal(fx.storage.has('acerttapay:month-action-transition:v1'), false);
  fx.window.AcMonthActionContinuity.cancel();
  assert.equal(fx.window.AcMonthActionContinuity.beginSubmission(), true);
});

test('8.4.3: AJAX confirmado navega imediatamente sem animação artificial', () => {
  const fx = fixture();
  assert.equal(fx.window.AcMonthActionContinuity.confirmAndNavigate(), true);
  assert.equal(fx.window.location.reloadCount, 1);
  assert.equal(fx.window.AcMonthActionContinuity.confirmAndNavigate(), false);
  const another = fixture();
  assert.equal(another.window.AcMonthActionContinuity.confirmAndNavigate('/month/2027/1'), true);
  assert.equal(another.window.location.assigned, '/month/2027/1');
});

test('8.4.3: páginas restauradas do cache liberam estado; storage indisponível não impede navegação', () => {
  const fx = fixture();
  fx.window.AcMonthActionContinuity.beginSubmission();
  fx.events.get('pageshow')({ persisted: true });
  assert.equal(fx.window.AcMonthActionContinuity.beginSubmission(), true);
  const blocked = fixture('/month/2026/12', true);
  assert.equal(blocked.window.AcMonthActionContinuity.confirmAndNavigate(), true);
  assert.equal(blocked.window.location.reloadCount, 1);
});

test('8.4.3: nenhuma transição é injetada nas páginas externas ou depois de voltar de um POST', () => {
  const outside = fixture('/summary/2026/12');
  assert.equal(outside.window.AcMonthActionContinuity, undefined);
  assert.doesNotMatch(script, /requestAnimationFrame|setTimeout|createElement|ap-month-action-transition__spinner/);
  assert.equal(fs.existsSync(path.join(root,'public/month-action-continuity.css')), false);
  assert.doesNotMatch(read('views/month.ejs'), /href="\/month-action-continuity\.css"/);
});

test('8.4.3: confirmação de rateio e outras ações financeiras conserva reload somente após sucesso', () => {
  const month = read('views/month.ejs');
  assert.match(month, /await fetch\(url,[\s\S]*?finishMonthAction\(true\);[\s\S]*?AcMonthActionContinuity\.confirmAndNavigate\(\)/);
  assert.match(month, /await fetch\(`\/txn\/\$\{item\.id\}\/edit`[\s\S]*?finishMonthAction\(true\);[\s\S]*?AcMonthActionContinuity\.confirmAndNavigate\(data\.redirect/);
  assert.match(month, /if \(done\)[\s\S]*?AcMonthActionContinuity\.confirmAndNavigate\(\)/);
  assert.match(month, /window\.alert\('Envio concluído\.'\);[\s\S]*?AcMonthActionContinuity\.confirmAndNavigate\(\)/);
  assert.match(month, /beginSubmission\('Registrando contestação…'\)/);
  assert.match(month, /beginSubmission\('Reenviando compra…'\)/);
  assert.match(read('public/app.js'), /function beginForm\(form, submitter = null, label = null\)[\s\S]*?AcMonthActionContinuity\?\.beginSubmission/);
  assert.match(read('public/app.js'), /function stopForm\(form\)[\s\S]*?AcMonthActionContinuity\?\.cancel/);
  assert.match(month, /<script defer src="\/month-action-continuity\.js\?v=8\.4\.4"><\/script>/);
});

test('8.4.3: versão, lockfile e cache mantêm apenas o script sem CSS de overlay', () => {
  const pkg=JSON.parse(read('package.json'));
  const lock=JSON.parse(read('package-lock.json'));
  const sw=read('public/sw.js');
  assert.equal(pkg.version,'8.4.4');
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  assert.match(sw, /v8\.4\.4-month-refinement1/);
  assert.match(sw, /'\/month-action-continuity\.js\?v=8\.4\.4'/);
  assert.doesNotMatch(sw, /'\/month-action-continuity\.css'/);
});
