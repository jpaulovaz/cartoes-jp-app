'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..', '..');
const read = (name) => fs.readFileSync(path.join(root, name), 'utf8');

test('7.12.2 remove o wrapper de Settings da linguagem global de superficies', () => {
  const rebrand = read('public/rebrand.css');
  const appCss = read('public/app.css');

  assert.doesNotMatch(
    rebrand,
    /body\.op-rebrand-v73 :is\([^)]*\.op-settings-content[^)]*\)\s*(?:>|\{|\[)/,
    'op-settings-content nao pode voltar a herdar o card global de rebrand.css'
  );
  assert.match(
    appCss,
    /body\.op-rebrand-v73 \.op-settings-content\{[\s\S]*?border:0!important;[\s\S]*?background:transparent!important;[\s\S]*?box-shadow:none!important;/
  );
});

test('7.12.2 confirmacao global fica acima do gerenciador de categorias e Escape respeita a pilha', () => {
  const app = read('public/app.js');
  const settings = read('views/settings.ejs');
  const categories = read('views/partials/settings/categories-section.ejs');

  assert.match(categories, /purchaseCategoryManagerModal[\s\S]*?z-\[10060\]/);
  assert.match(app, /root\.className = 'fixed inset-0 z-\[10070\] hidden'/);
  assert.match(app, /root\.dataset\.appActionDialog = '1'/);
  assert.match(settings, /\[data-app-action-dialog\]\[aria-hidden="false"\]/);
  assert.match(settings, /if\(actionDialog instanceof HTMLElement\)return;/);
});

test('7.12.2 usa o texto canonico de Nova compra de month tambem em detalhamento e home', () => {
  const files = ['views/month.ejs', 'views/detalhamento.ejs', 'views/home.ejs'];
  const requiredCopy = [
    'Data da compra',
    'Valor total (R$)',
    'Vai cair em qual fatura?',
    'Sugestão feita pela data da compra e pelo fechamento do cartão. Ajuste se necessário.',
    'Categoria (opcional)',
    'Sem categoria',
    'Opcional. Você pode classificar depois sem perder o lançamento.',
    'Lançamento só meu',
    'Use quando o lançamento não precisar ser dividido.',
    'Repetir todo mês',
    'Indicado para despesas fixas. Disponível apenas com 1 parcela.'
  ];

  for (const file of files) {
    const view = read(file);
    for (const text of requiredCopy) {
      assert.ok(view.includes(text), `${file} perdeu o texto canonico: ${text}`);
    }
  }

  assert.doesNotMatch(read('views/detalhamento.ejs'), /Sem categoria por enquanto|Use para assinaturas, mensalidades e despesas fixas\. Funciona com 1 parcela\./);
  assert.doesNotMatch(read('views/home.ejs'), />Valor \(R\$\)<|>Fatura de destino<|>Compra 100% minha</);
});
