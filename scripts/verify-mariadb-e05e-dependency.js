#!/usr/bin/env node
'use strict';

/**
 * E05-E: local-only lockfile + optional installed driver verification.
 * No database connection, credentials, DDL, environment edits or migrations.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { createRequire } = require('node:module');
const ROOT = path.resolve(__dirname, '..');
const PIN = '3.5.6';
const REQUIRED_LOCK_PACKAGES = Object.freeze([
  'node_modules/mariadb',
  'node_modules/@types/geojson',
  'node_modules/@types/node',
  'node_modules/denque',
  'node_modules/mariadb/node_modules/iconv-lite',
  'node_modules/mariadb/node_modules/lru-cache',
  'node_modules/undici-types'
]);

function verifyLock(packageJson, packageLock) {
  assert.ok(packageJson && packageLock, 'E05E_MANIFEST_REQUIRED');
  assert.ok(packageLock.packages && packageLock.packages[''], 'E05E_LOCK_ROOT_REQUIRED');
  assert.equal(packageLock.lockfileVersion, 3, 'E05E_LOCKFILE_V3_REQUIRED');
  assert.equal(packageJson.name, packageLock.name, 'E05E_PACKAGE_NAME_MISMATCH');
  assert.equal(packageJson.version, packageLock.version, 'E05E_VERSION_MISMATCH');
  assert.equal(packageJson.version, packageLock.packages[''].version, 'E05E_ROOT_VERSION_MISMATCH');
  assert.equal(packageJson.dependencies?.mariadb, PIN, 'E05E_MARIADB_EXACT_VERSION_REQUIRED');
  assert.deepEqual(packageLock.packages[''].dependencies, packageJson.dependencies, 'E05E_ROOT_DEPENDENCIES_DIFFER');
  assert.equal(packageLock.packages['node_modules/mariadb']?.version, PIN, 'E05E_MARIADB_LOCK_VERSION_MISMATCH');
  for (const packagePath of REQUIRED_LOCK_PACKAGES) {
    const resolved = packageLock.packages[packagePath];
    assert.ok(resolved, `E05E_MISSING_LOCK_PACKAGE: ${packagePath}`);
    assert.ok(typeof resolved.version === 'string' && resolved.version, `E05E_MISSING_VERSION: ${packagePath}`);
    assert.match(resolved.integrity || '', /^sha512-[A-Za-z0-9+/]+=*$/, `E05E_MISSING_INTEGRITY: ${packagePath}`);
    assert.ok(typeof resolved.resolved === 'string' && resolved.resolved.startsWith('https://registry.npmjs.org/'),
      `E05E_UNEXPECTED_REGISTRY: ${packagePath}`);
  }
  return { applicationVersion: packageJson.version, driverVersion: PIN,
    lockedPackages: Object.keys(packageLock.packages).length, addedGraphEntriesVerified: REQUIRED_LOCK_PACKAGES.length };
}

function verifyInstalled(root = ROOT) {
  // Requiring the driver validates its exports but does not call createPool().
  // Inspect only the project's own node_modules, never a temporary NODE_PATH fallback.
  const driverPath = path.join(root, 'node_modules', 'mariadb');
  const metadataPath = path.join(driverPath, 'package.json');
  if (!fs.existsSync(metadataPath)) throw new Error('E05E_DRIVER_NOT_INSTALLED_IN_PROJECT');
  const metadata = JSON.parse(fs.readFileSync(metadataPath, 'utf8'));
  assert.equal(metadata.version, PIN, 'E05E_INSTALLED_DRIVER_VERSION_MISMATCH');
  // The MariaDB 3.5.6 package uses conditional exports and has no 'main'.
  // Loading a directory via require(driverPath) ignores those exports and fails.
  // Resolve the package by name in the project's dependency graph instead.
  const projectRequire = createRequire(path.join(root, 'package.json'));
  const resolvedFile = fs.realpathSync(projectRequire.resolve('mariadb'));
  const localPackage = fs.realpathSync(driverPath);
  assert.ok(resolvedFile.startsWith(localPackage + path.sep),
    'E05E_DRIVER_OUTSIDE_PROJECT');
  const driver = projectRequire('mariadb');
  assert.equal(typeof driver.createPool, 'function', 'E05E_INVALID_DRIVER_EXPORT');
  return { driverVersion: metadata.version, localInstall: true, poolCreated: false };
}

function run(args = process.argv.slice(2)) {
  if (args.length !== 1 || !['--check', '--installed'].includes(args[0])) {
    throw new Error('E05E_USAGE: --check (offline lockfile) or --installed (local driver, no DB)');
  }
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const lock = JSON.parse(fs.readFileSync(path.join(ROOT, 'package-lock.json'), 'utf8'));
  const result = verifyLock(pkg, lock);
  console.log('E05E_LOCKFILE_PASS', JSON.stringify(result));
  const { resolveEngine } = require('../src/persistence/engine');
  assert.equal(resolveEngine('sqlite'), 'sqlite');
  assert.throws(() => resolveEngine('mariadb'), /MariaDB/i);
  if (args[0] === '--installed') console.log('E05E_LOCAL_DRIVER_PASS', JSON.stringify(verifyInstalled()));
  return result;
}

if (require.main === module) {
  try { run(); }
  catch (error) { console.error('E05E_FAIL', String(error?.message || error)); process.exitCode = 1; }
}
module.exports = { verifyLock, verifyInstalled, run, REQUIRED_LOCK_PACKAGES, PIN };
