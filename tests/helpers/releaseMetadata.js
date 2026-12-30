'use strict';

// Product release and browser asset revisions are independent on repository-only patches.
// Retain strict lockfile checks and ensure the actual PWA files use a single asset revision.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

function getPwaAssetVersion(pkg) {
  const version = pkg.pwaAssetVersion || pkg.version;
  assert.match(version, /^\d+\.\d+\.\d+$/, 'Invalid PWA asset revision');
  const numeric = v => v.split('.').map(Number);
  const [pMajor,pMinor,pPatch] = numeric(pkg.version);
  const [aMajor,aMinor,aPatch] = numeric(version);
  assert.ok(aMajor < pMajor || (aMajor === pMajor && (aMinor < pMinor || (aMinor === pMinor && aPatch <= pPatch))),
    'PWA asset revision must not be later than package version');
  return version;
}

function assertReleaseMetadata() {
  const pkg = JSON.parse(read('package.json'));
  const lock = JSON.parse(read('package-lock.json'));
  const sw = read('public/sw.js');
  const header = read('views/partials/header.ejs');
  const pwa = getPwaAssetVersion(pkg);

  assert.match(pkg.version, /^\d+\.\d+\.\d+$/);
  assert.equal(lock.version, pkg.version);
  assert.equal(lock.packages[''].version, pkg.version);
  assert.deepEqual(pkg.dependencies, lock.packages[''].dependencies);
  assert.ok(sw.includes(`acerttapay-static-v${pwa}-`), 'Static PWA cache differs from asset revision');
  assert.ok(sw.includes(`acerttapay-runtime-v${pwa}-`), 'Runtime PWA cache differs from asset revision');
  assert.ok(sw.includes(`'/app.js?v=${pwa}'`), 'App JS precache differs from asset revision');
  assert.ok(header.includes(`/app.js?v=${pwa}`), 'Header app JS differs from asset revision');

  return { pkg, lock, sw, pwa };
}

module.exports = { assertReleaseMetadata, getPwaAssetVersion };
