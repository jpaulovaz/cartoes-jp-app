'use strict';

const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const root = path.resolve(__dirname, '..');
const testsRoot = path.join(root, 'tests');

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (entry.isFile() && entry.name.endsWith('.test.js')) out.push(full);
  }
  return out;
}

let tests = walk(testsRoot).sort();
const nodeMajor = Number(process.versions.node.split('.')[0] || 0);
if (nodeMajor < 22) {
  const before = tests.length;
  tests = tests.filter((file) => !fs.readFileSync(file, 'utf8').includes("node:sqlite"));
  const skipped = before - tests.length;
  if (skipped) console.log(`Node ${nodeMajor}: ${skipped} arquivo(s) de teste que exigem node:sqlite (Node 22+) serao pulados.`);
}
if (!tests.length) {
  console.log('Nenhum teste .test.js encontrado. Rodando verificação estrutural.');
  const verify = spawnSync(process.execPath, [path.join(root, 'scripts', 'verify-refactor.js')], { stdio: 'inherit' });
  process.exit(verify.status || 0);
}

console.log(`Executando ${tests.length} arquivo(s) de teste...`);
const run = spawnSync(process.execPath, ['--test', '--test-concurrency=1', ...tests], {
  cwd: root,
  stdio: 'inherit',
  env: process.env
});
process.exit(run.status || 0);
