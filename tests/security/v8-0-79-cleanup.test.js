'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');
const { validateZipEntries, toDisplayPath } = require('../../src/backupEngine');

const root = path.resolve(__dirname, '../..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
  const absolute = path.join(dir, entry.name);
  return entry.isDirectory() ? walk(absolute) : [absolute];
});

test('dados inseridos como JSON em scripts inline nunca encerram a tag <script>', () => {
  const files = walk(path.join(root, 'views')).filter((file) => file.endsWith('.ejs'));
  let count = 0;
  for (const file of files) {
    const source = fs.readFileSync(file, 'utf8');
    const rawJsonTags = source.match(/<%-\s*JSON\.stringify\([\s\S]*?%>/g) || [];
    for (const tag of rawJsonTags) {
      // A sequencia JS precisa conter DUAS barras na fonte, para produzir um \u003c literal.
      assert.ok(tag.replace(/\s+/g, '').includes(String.raw`replace(/</g,'\\u003c')`), `JSON inline sem escape seguro em ${path.relative(root, file)}`);
      count++;
    }
  }
  assert.ok(count >= 30, `Esperados pelo menos 30 trechos sensiveis; obtidos ${count}`);

  const sample = read('views/people.ejs').match(/name:\s*<%-\s*(JSON\.stringify\(selfName\s*\|\|\s*''\)\.replace\([^%]+\))\s*%>/);
  assert.ok(sample, 'Serializacao do nome no perfil nao encontrada');
  const json = vm.runInNewContext(sample[1], { selfName: '</script><script>exemplo-inofensivo</script>' });
  assert.equal(json.includes('</script>'), false);
  assert.ok(json.includes('\\u003c/script>'));
});

test('validador de ZIP aceita arquivos oficiais e rejeita caminhos ambíguos', () => {
  assert.doesNotThrow(() => validateZipEntries(['manifest.json', 'files/', 'files/data/', 'files/data/app.db']));
  for (const unsafe of [
    '../other', 'files/../../outside', 'files\\..\\outside', '/absolute',
    'C:\\system\\file', '\\\\server\\share', 'files//nested', 'files/\nname', 'files/\0name'
  ]) {
    assert.throws(() => validateZipEntries(['manifest.json', unsafe]), /suspeitos/i, unsafe);
  }
  assert.throws(() => validateZipEntries(['manifest.json', 'manifest.json']), /duplicadas/i);
  assert.throws(() => validateZipEntries(['files/data/app.db']), /manifest.json/);
});

test('visualizacao do caminho distingue pasta do app de prefixos semelhantes', () => {
  const rootDir = path.join(path.sep, 'opt', 'acerttapay');
  assert.equal(toDisplayPath(rootDir, path.join(rootDir, 'data', 'backup.zip')), path.join('data', 'backup.zip'));
  assert.equal(toDisplayPath(rootDir, path.join(path.sep, 'opt', 'acerttapay-externo', 'backup.zip')),
    path.join(path.sep, 'opt', 'acerttapay-externo', 'backup.zip'));
});

test('verificador sintatico aceita scripts com shebang Node', () => {
  const filename = path.join(root, 'scripts', 'pluggy-webhook-item-map.js');
  const script = fs.readFileSync(filename, 'utf8');
  assert.match(script, /^#!/);
  assert.doesNotThrow(() => new vm.Script(script.replace(/^#![^\n]*(?:\n|$)/, '')));
  assert.match(read('scripts/verify-refactor.js'), /originalSource\.replace\(\/\^#!/);
});

test('guia duplicado nao faz parte da distribuicao e copia oficial permanece', () => {
  assert.equal(fs.existsSync(path.join(root, 'public', 'docs', 'guia-backup-organizapay.pdf')), false);
  assert.equal(fs.existsSync(path.join(root, 'public', 'docs', 'guia-backup-acerttapay.pdf')), true);
});


test('operacoes de upload possuem limite e tipo de foto restrito', () => {
  const runtime = read('server.runtime.js');
  assert.match(runtime, /multer\(\{\s*storage:\s*multer\.memoryStorage\(\),\s*limits:\s*\{\s*fileSize:\s*30\s*\*\s*1024\s*\*\s*1024/);
  for (const mime of ['image/jpeg', 'image/png', 'image/webp']) assert.ok(runtime.includes(mime));
  assert.ok(runtime.includes('type.accepted.has(ext)'));
  assert.ok(runtime.includes("res.set('X-Content-Type-Options', 'nosniff')"));
  assert.ok(runtime.includes("app.disable('x-powered-by')"));
});

test('scripts de limpeza historicos nao executam em versoes posteriores', () => {
  const script = read('scripts/remove-v7-legacy-automation.js');
  const upgrade = read('scripts/preprod-upgrade.sh');
  assert.match(script, /pkg\.name[^\n]+acerttapay-app/);
  assert.match(script, /\['7\.0\.0', '8\.0\.0'\]\.includes\(pkg\.version\)/);
  assert.match(upgrade, /CURRENT_VERSION.*8\.0\.0/);
  assert.ok(upgrade.indexOf('CURRENT_VERSION') < upgrade.indexOf('node scripts/remove-v7-legacy-automation.js'));
});
