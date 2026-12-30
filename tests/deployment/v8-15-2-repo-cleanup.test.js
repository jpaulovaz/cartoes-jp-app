'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '../..');
const original = path.join(root, 'scripts/cleanup-repository-8.15.2.py');

function fixture(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ap8152-clean-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.mkdirSync(path.join(dir, 'scripts'), { recursive: true });
  fs.copyFileSync(original, path.join(dir, 'scripts/cleanup-repository-8.15.2.py'));
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({name:'acerttapay-app', version:'8.15.2'}));
  fs.writeFileSync(path.join(dir, 'package-lock.json'), JSON.stringify({version:'8.15.2', packages:{'':{version:'8.15.2'}}}));
  const old=path.join(dir,'DELETE_FILES_8.0.23.txt');
  fs.writeFileSync(old, Buffer.from('views/txn.ejs\r\n'));
  const run=(...args)=>spawnSync('python3',['scripts/cleanup-repository-8.15.2.py',...args], {cwd:dir,encoding:'utf8'});
  return {dir,old,run};
}

test('dry-run padrao lista a remocao sem alterar arquivo nem criar backup', (t) => {
  const x=fixture(t);
  const r=x.run();
  assert.equal(r.status,0,r.stderr);
  assert.match(r.stdout,/DRY_RUN_OK/);
  assert.match(r.stdout,/RETIRAVEIS: 1 arquivo/);
  assert.ok(fs.existsSync(x.old));
  assert.equal(fs.existsSync(path.join(x.dir,'data')), false);
});

test('execucao sem confirmacao falha sem remocao', (t) => {
  const x=fixture(t);
  const r=x.run('--execute');
  assert.notEqual(r.status,0);
  assert.match(r.stderr,/BLOQUEADO.*--confirm/);
  assert.ok(fs.existsSync(x.old));
});

test('somente o arquivo com hash aprovado e retirado e arquivado', (t) => {
  const x=fixture(t);
  const unrelated=path.join(x.dir,'src','arquivo-financeiro.txt');
  fs.mkdirSync(path.dirname(unrelated),{recursive:true});
  fs.writeFileSync(unrelated,'NAO REMOVER');
  const r=x.run('--execute','--confirm','LIMPAR_8_15_2');
  assert.equal(r.status,0,r.stderr);
  assert.match(r.stdout,/LIMPEZA_OK: removidos 1 arquivo/);
  assert.ok(!fs.existsSync(x.old));
  assert.equal(fs.readFileSync(unrelated,'utf8'),'NAO REMOVER');
  const backup=fs.readdirSync(path.join(x.dir,'data/backups/repository-cleanup-v8152'));
  assert.equal(backup.length,1);
  assert.ok(backup[0].endsWith('.zip'));
  assert.equal(x.run('--assert-clean').status,0);
});

test('hash divergente bloqueia todas as exclusoes sem alterar arquivo', (t) => {
  const x=fixture(t);
  fs.appendFileSync(x.old,'MUDANCA');
  const before=fs.readFileSync(x.old);
  const r=x.run('--execute','--confirm','LIMPAR_8_15_2');
  assert.notEqual(r.status,0);
  assert.match(r.stderr,/SHA-256 diferente/);
  assert.deepEqual(fs.readFileSync(x.old),before);
  assert.ok(!fs.existsSync(path.join(x.dir,'data')));
});

test('versao incorreta bloqueia dry-run e execucao', (t) => {
  const x=fixture(t);
  fs.writeFileSync(path.join(x.dir,'package.json'),JSON.stringify({name:'acerttapay-app',version:'8.15.1'}));
  for(const args of [[],['--execute','--confirm','LIMPAR_8_15_2']]) {
    const r=x.run(...args);
    assert.notEqual(r.status,0);
    assert.match(r.stderr,/package.json de outra versao/);
  }
  assert.ok(fs.existsSync(x.old));
});
