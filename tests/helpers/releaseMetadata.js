'use strict';

// Uma fonte de verdade para metadados de release: testes historicos nao devem
// exigir a versao de um PATCH anterior quando verificam apenas coerencia atual.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

function assertReleaseMetadata() {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const sw = read('public/sw.js');

  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  assert.ok(sw.includes(`acerttapay-static-v${pkg.version}-`), 'Cache estatico difere do package.json');
  assert.ok(sw.includes(`acerttapay-runtime-v${pkg.version}-`), 'Cache de runtime difere do package.json');

  return { pkg, lock, sw };
}

module.exports = { assertReleaseMetadata };
