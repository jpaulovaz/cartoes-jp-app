'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..', '..');
const script = "const { getRuntimeConfig } = require('./src/bootstrap/runtimeConfig'); getRuntimeConfig();";

function probe(engine, dbPath) {
  return spawnSync(process.execPath, ['-e', script], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, ACERTTAPAY_DB_ENGINE: engine, ORGANIZAPAY_DB_PATH: dbPath }
  });
}

test('E02-A: runtime sem configuracao continua SQLite sem abrir arquivo', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acerttapay-e02a-engine-'));
  try {
    const target = path.join(dir, 'never-opened.db');
    const result = probe('sqlite', target);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(fs.existsSync(target), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('E02-A: runtime rejeita MariaDB antes de migrations e criacao de SQLite', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acerttapay-e02a-engine-'));
  try {
    const target = path.join(dir, 'should-not-exist.db');
    const result = probe('mariadb', target);
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /ACERTTAPAY_DB_ENGINE|mariadb|nao disponivel/i);
    assert.equal(fs.existsSync(target), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('E02-A: bootstrap rejeita MariaDB antes de invocar scripts/migrate', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acerttapay-e02a-bootstrap-'));
  try {
    const dbPath = path.join(dir, 'no-migration.db');
    const scriptBootstrap = "require('./src/bootstrap/databaseBootstrap').bootstrapDatabase();";
    const result = spawnSync(process.execPath, ['-e', scriptBootstrap], {
      cwd: root,
      encoding: 'utf8',
      env: {
        ...process.env,
        ACERTTAPAY_DB_ENGINE: 'mariadb',
        ORGANIZAPAY_DB_PATH: dbPath
      }
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /mariadb|nao disponivel/i);
    assert.equal(fs.existsSync(dbPath), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('E02-A: runtime bloqueia outros motores desconhecidos', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acerttapay-e02a-engine-'));
  try {
    const target = path.join(dir, 'also-should-not-exist.db');
    const result = probe('mysql', target);
    assert.notEqual(result.status, 0);
    assert.equal(fs.existsSync(target), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
