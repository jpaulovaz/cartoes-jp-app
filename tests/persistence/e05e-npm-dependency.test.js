'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const child = require('node:child_process');
const { verifyLock, verifyInstalled, REQUIRED_LOCK_PACKAGES, PIN } = require('../../scripts/verify-mariadb-e05e-dependency');
const root = path.resolve(__dirname, '../..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const lock = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8'));
const cloned = obj => JSON.parse(JSON.stringify(obj));

test('E05-E: pacote npm verdadeiro declara driver exato e lockfile integro', () => {
  const result = verifyLock(pkg, lock);
  assert.equal(result.driverVersion, PIN);
  // O verificador reporta a versao atual; o pin 8.3.15 era da release anterior.
  assert.equal(result.applicationVersion, pkg.version);
  assert.equal(lock.version, pkg.version);
  assert.equal(result.addedGraphEntriesVerified, 7);
});

test('E05-E: todas as dependencias diretas coincidem no package e lock', () => {
  assert.deepEqual(lock.packages[''].dependencies, pkg.dependencies);
  assert.equal(lock.packages['node_modules/mariadb'].version, pkg.dependencies.mariadb);
});

test('E05-E: rejeita versao de app divergente no lockfile', () => {
  const broken = cloned(lock); broken.version = '8.3.13';
  assert.throws(() => verifyLock(pkg, broken), /E05E_VERSION_MISMATCH/);
  broken.version = pkg.version; broken.packages[''].version = '8.3.13';
  assert.throws(() => verifyLock(pkg, broken), /E05E_ROOT_VERSION_MISMATCH/);
});

test('E05-E: rejeita versao diferente ou range aberto do driver', () => {
  const badPkg = cloned(pkg); badPkg.dependencies.mariadb = '^3.5.6';
  assert.throws(() => verifyLock(badPkg, lock), /E05E_MARIADB_EXACT_VERSION_REQUIRED/);
  const badLock = cloned(lock); badLock.packages['node_modules/mariadb'].version = '3.5.5';
  assert.throws(() => verifyLock(pkg, badLock), /E05E_MARIADB_LOCK_VERSION_MISMATCH/);
});

test('E05-E: recusa perda de integridade das dependencias do driver', () => {
  for (const packagePath of REQUIRED_LOCK_PACKAGES) {
    const broken = cloned(lock); delete broken.packages[packagePath].integrity;
    assert.throws(() => verifyLock(pkg, broken), /E05E_MISSING_INTEGRITY/);
  }
});

test('E05-E: recusa apontamento para pacote fora do registry previsto', () => {
  const broken = cloned(lock);
  broken.packages['node_modules/mariadb'].resolved = 'https://host-invalido.example/mariadb.tgz';
  assert.throws(() => verifyLock(pkg, broken), /E05E_UNEXPECTED_REGISTRY/);
});

test('E05-E: importacao do verificador nao carrega driver nem abre pool', () => {
  const body = fs.readFileSync(path.join(root, 'scripts/verify-mariadb-e05e-dependency.js'), 'utf8');
  assert.doesNotMatch(body, /\.createPool\s*\(/);
  assert.doesNotMatch(body, /\.getConnection\s*\(/);
  assert.doesNotMatch(body, /\.query\s*\(/);
});

test('E05-E: SQLite permanece padrao e MariaDB continua bloqueado no startup', () => {
  const { resolveEngine } = require('../../src/persistence/engine');
  assert.equal(resolveEngine(''), 'sqlite');
  assert.equal(resolveEngine('sqlite'), 'sqlite');
  assert.throws(() => resolveEngine('mariadb'), /MariaDB/i);
});

test('E05-E: modo de verificacao offline funciona sem node_modules nem acesso a banco', () => {
  const r = child.spawnSync(process.execPath,
    ['scripts/verify-mariadb-e05e-dependency.js', '--check'],
    { cwd: root, encoding: 'utf8', timeout: 12000, env: { PATH: process.env.PATH } });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /E05E_LOCKFILE_PASS/);
  assert.doesNotMatch(r.stdout, /E05E_LOCAL_DRIVER_PASS/);
});

test('E05-E: somente --check e --installed sao permitidos', () => {
  const r = child.spawnSync(process.execPath,
    ['scripts/verify-mariadb-e05e-dependency.js', '--exercise-tx'],
    { cwd: root, encoding: 'utf8', timeout: 12000 });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /E05E_USAGE/);
});

test('E05-E: modo installed recusa depender apenas de NODE_PATH externo', () => {
  const metadata = path.join(root, 'node_modules', 'mariadb', 'package.json');
  if (fs.existsSync(metadata)) {
    assert.equal(verifyInstalled(root).localInstall, true);
    return;
  }
  assert.throws(() => verifyInstalled(root), /E05E_DRIVER_NOT_INSTALLED_IN_PROJECT/);
});

// E05-E hotfix: mariadb@3.5.6 publishes an `exports` map with no `main`.
// Reproduce the real package layout without network access or database credentials.
test('E05-E 8.3.15: exports-only CommonJS package works without main', () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'acerttapay-e05e-exports-'));
  try {
    const driverDir = path.join(fixture, 'node_modules', 'mariadb');
    fs.mkdirSync(path.join(driverDir, 'dist'), { recursive: true });
    fs.writeFileSync(path.join(fixture, 'package.json'), '{"name":"fixture","version":"8.3.15"}');
    fs.writeFileSync(path.join(driverDir, 'package.json'), JSON.stringify({
      name: 'mariadb', version: PIN, type: 'module',
      exports: { '.': { require: './dist/promise.cjs', import: './promise.js' } }
    }));
    fs.writeFileSync(path.join(driverDir, 'dist', 'promise.cjs'),
      'module.exports = { createPool() { return {}; } };\n');
    // This was the buggy operation, since the package has exports but no main.
    assert.throws(() => require(driverDir), /Cannot find module/);
    assert.deepEqual(verifyInstalled(fixture),
      { driverVersion: PIN, localInstall: true, poolCreated: false });
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});

test('E05-E 8.3.15: installed checker does not accept an external package', () => {
  const fixture = fs.mkdtempSync(path.join(os.tmpdir(), 'acerttapay-e05e-empty-'));
  try {
    assert.throws(() => verifyInstalled(fixture), /E05E_DRIVER_NOT_INSTALLED_IN_PROJECT/);
  } finally { fs.rmSync(fixture, { recursive: true, force: true }); }
});
