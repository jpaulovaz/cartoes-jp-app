'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
// Este manifesto pertence apenas ao upgrade inicial; nao apagar arquivos de versões posteriores.
if (pkg.name !== 'acerttapay-app' || !['7.0.0', '8.0.0'].includes(pkg.version)) {
  throw new Error(`Limpeza legada v7 bloqueada para a versao atual: ${pkg.version || '?'}.`);
}
const manifest = path.join(root, 'DELETE_FILES_7.0.0.txt');
if (!fs.existsSync(manifest)) {
  throw new Error('DELETE_FILES_7.0.0.txt não foi encontrado.');
}

const targets = fs.readFileSync(manifest, 'utf8')
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter(Boolean);

let removed = 0;
for (const relativePath of targets) {
  const target = path.resolve(root, relativePath);
  if (target === root || !target.startsWith(`${root}${path.sep}`)) {
    throw new Error(`Caminho recusado no manifesto: ${relativePath}`);
  }
  if (!fs.existsSync(target)) continue;
  fs.rmSync(target, { recursive: true, force: true });
  removed += 1;
  console.log(`removido: ${relativePath}`);
}

for (const relativeDir of ['n8n', 'postman']) {
  const target = path.join(root, relativeDir);
  try { fs.rmdirSync(target); } catch (_) {}
}

console.log(`Limpeza 7.0.0 concluída: ${removed} caminho(s) removido(s).`);
