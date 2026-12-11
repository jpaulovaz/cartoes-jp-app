
'use strict';
const fs = require('fs');
const path = require('path');
const assert = require('assert');
const root = path.resolve(__dirname, '..');
const header = fs.readFileSync(path.join(root, 'views/partials/header.ejs'), 'utf8');
const css = fs.readFileSync(path.join(root, 'public/app.css'), 'utf8');
const bodyTag = header.match(/<body\b[^>]*>/);
assert(bodyTag, 'Body não encontrado no cabeçalho');
for (const cls of ['op-shell-v4', 'op-ui-v4-beta6', 'op-ui-v4-release']) {
  assert(new RegExp('\\b' + cls + '\\b').test(bodyTag[0]), 'Classe visual ausente: ' + cls);
}
assert(!/\bop-ui-v5\b/.test(bodyTag[0]), 'Classe op-ui-v5 indevida no body');
assert(/html\[data-op-ui="v4"\]\s+body\.op-ui-v4-release\s*\{[^}]*--op-release-border\s*:/.test(css),
  'A cor de borda da interface original não está definida');
assert(/border-color\s*:\s*var\(--op-release-border\)/.test(css),
  'Regra que utiliza a variável de cor de borda não encontrada');
console.log('OK: classes e variável de cor da interface original preservadas.');
