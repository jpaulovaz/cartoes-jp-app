'use strict';

// AcerttaPay 8.0.7: validate the effective Executive palette contract instead

// of merely checking the presence of legacy UI-v4 classes.

const fs = require('node:fs');

const path = require('node:path');

const assert = require('node:assert/strict');

const root = path.resolve(__dirname, '..');

const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

const errors = [];

const check = (ok, message) => { if (!ok) errors.push(message); };

const files = [];

function walk(dir) {

  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {

    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) walk(full);

    else if (entry.name.endsWith('.ejs')) files.push(full);

  }

}

walk(path.join(root, 'views'));

const palette = read('views/partials/theme-palette.ejs');

const appCss = read('public/app.css');

const themeCss = read('public/rebrand.css');

const designCss = read('public/design-system.css');

const header = read('views/partials/header.ejs');

const detail = read('views/detalhamento.ejs');

const bankView = read('views/bank-account.ejs');

const sw = read('public/sw.js');

const pkg = JSON.parse(read('package.json'));

check(pkg.version === '8.1.5', 'Versão inesperada');

for (const family of ['ap-neutral', 'ap-accent', 'ap-positive']) {

  check(palette.includes(`'${family}'`), `Paleta semântica ausente: ${family}`);

}

for (const file of ['views/partials/header.ejs','views/login_oauth.ejs','views/setup.ejs','views/lock.ejs','views/privacy-policy.ejs']) {

  const html = read(file);

  check(html.includes('href="/rebrand.css"'), `Tema base ausente: ${file}`);

  check(html.includes('href="/design-system.css"'), `Design system ausente: ${file}`);

  check(!html.includes('cdn.tailwindcss.com') && !html.includes('tailwind.config ='), `Tailwind runtime obsoleto: ${file}`);

}

const legacyUtility = /(?:^|[\s"'`])(?:[\w-]+:)*(?:bg|text|border|ring|divide|from|to|via|shadow)-(?:slate|gray|zinc|cyan|blue|sky|indigo|emerald|green|teal)-\d{2,3}\b/g;

for (const file of [...files, path.join(root, 'public/app.js')]) {

  const source = fs.readFileSync(file, 'utf8');

  const matches = [...source.matchAll(legacyUtility)];

  check(!matches.length, `Classe visual antiga em ${path.relative(root,file)}: ${matches.slice(0,3).map(m=>m[0].trim()).join(', ')}`);

}

for (const forbidden of ['#0b1220', '#0f172a', '#132c4a', '#0e7490', 'rgba(15, 23, 42']) {

  check(!appCss.includes(forbidden), `Cor legada no CSS base: ${forbidden}`);

}

check(appCss.includes('--op-preprod-surface: var(--ap-surface);'), 'Pre-Prod não utiliza a superfície semântica');

check(appCss.includes('--op-panel-bg-dark: var(--ap-surface'), 'Painel escuro não utiliza a superfície semântica');

check(designCss.includes('AcerttaPay 7.16.0 — canonical visual system'), 'Design system 7.16.0 ausente');

check(themeCss.includes('--ap-bg: #0b1519;') && themeCss.includes('--ap-surface: #142128;'), 'Cores do tema escuro divergentes');

for (const component of ['dv80-attention', 'dv80-finance-panel', 'dv80-finance-panel-head', 'dv80-finance-panel-body']) {

  check(detail.includes(component) && read('public/detalhamento-v80.css').includes(component), `Componente não consolidado: ${component}`);

}
check(detail.includes('Aguardando novos recebimentos') && detail.includes('Aguardando novas despesas'), 'Indicadores financeiros descontinuados nao foram sinalizados');
check(detail.includes('dv80-month-control') && detail.includes('Recebimentos, Despesas Fixas e Despesas Variáveis'), 'Area reservada ao novo controle financeiro ausente');
for (const action of ["saveNotes('math'", "saveNotes('text'", "calculatePad()", "toggleLock('open')", "toggleLock('close')"]) {
  check(detail.includes(action), `Ferramenta independente perdida: ${action}`);
}
check(!detail.includes('openFinanceCreator(') && !detail.includes('openVariableEditor('), 'Editor financeiro legado ainda presente');

check(!/op-detalhamento-finance-card--(?:income|expense|calc|notes) \.op-detalhamento-panel-head\s*\{[^}]*gradient/s.test(appCss), 'Cabeçalho financeiro ainda usa gradiente');

check(/body\.op-rebrand-v73 \.ap-finance-head__action/.test(themeCss), 'Botões financeiros não padronizados');

check(themeCss.includes('focus-visible') && themeCss.includes(':disabled'), 'Estados de foco/disabled não preservados');

check(appCss.includes('html.dark .op-rich-select-menu { border-color: var(--ap-line); background: var(--ap-surface);'), 'Picklist escura ainda usa fundo legado');

check(appCss.includes('html.dark .op-rich-select-toggle { border-color: var(--ap-line); background: var(--ap-surface);'), 'Botão da picklist escura não usa superfície semântica');

check(themeCss.includes('.op-month-screen-v5 .op-month-table-shell {'), 'Tabela de Compras sem estilo integrado');

check(themeCss.includes('grid-template-areas: "card card" "bill remaining" "due paid"'), 'Faturas mobile sem grade de dois campos alinhados');

check(themeCss.includes('height: 44px;') && themeCss.includes('min-height: 44px;') && read('public/app.css').includes('.op-summary-edit-controls .op-summary-date-input'), 'Inputs de vencimento e pagamento perderam a altura minima da edicao inline');

check(themeCss.includes('text-align: right !important;'), 'Coluna direita das parcerias sem alinhamento');

check(sw.includes('v8.1.5-retire-monthly-finances1') && sw.includes("'/design-system.css'") && sw.includes('/detalhamento-v80.css?v=8.0.80'), 'Cache PWA/design system não atualizado');

check(bankView.includes('Conta Bancária') && bankView.includes('Visão geral') && bankView.includes('Fluxo'), 'Pagina Conta Bancaria nao segue o shell atual');

check(!bankView.includes('ap-ui-screen') && !bankView.includes('ap-ui-card'), 'Conta Bancaria deixou de ser a referencia visual isolada');

check(detail.includes('Contas hoje') && detail.includes('dv80-bank-inner') && read('public/detalhamento-v80.css').includes('dv80-bank-inner'), 'Contas hoje nao tem composicao responsiva');

// Tailwind 3 is compiled in the build stage and no longer executes in the browser.
const config = require('../tailwind.config.cjs');
const utilityCss = read('public/tailwind-utilities-v3.css');
check(config.darkMode === 'class', 'Tailwind sem modo escuro por classe');
check(JSON.stringify(config.theme.extend.colors).includes('#0b1519'), 'Paleta Tailwind nao utiliza o tema existente');
check(utilityCss.includes('.text-ap-neutral-800') && utilityCss.includes('.dark\\:text-ap-neutral-200'), 'Classes essenciais ausentes no CSS estatico');
for (const file of ['views/partials/header.ejs','views/login_oauth.ejs','views/lock.ejs','views/privacy-policy.ejs']) {
  check(read(file).includes('tailwind-utilities-v3.css?v=8.1.4'), `Tailwind CSS estatico nao utilizado: ${file}`);
}
check(sw.includes("'/tailwind-utilities-v3.css?v=8.1.4'"), 'Cache PWA nao inclui Tailwind compilado');

if (errors.length) {
  console.error(errors.join('\n'));
  process.exit(1);
}
console.log(`OK - tema Executivo 8.1.5: ${files.length} EJS, CSS Tailwind 3 compilado, design system e componentes preservados.`);
