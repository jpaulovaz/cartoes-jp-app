'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('7.14.3: Conta Bancaria usa competencia do shell e nao cria seletor mensal proprio', () => {
  const runtime = read('server.runtime.js');
  const routes = read('src/routes/bankAccounts.routes.js');
  const view = read('views/bank-account.ejs');
  assert.match(runtime, /cards-overview\|bank-account/);
  assert.match(routes, /\/bank-account\/:year/);
  assert.doesNotMatch(view, /type="month"/i);
  assert.doesNotMatch(view, />Anterior</);
  assert.doesNotMatch(view, />Próximo</);
  assert.match(view, /const bankBase = `\/bank-account\/\$\{bankYear\}\/\$\{bankMonthNumber\}`/);
});

test('7.14.3: pagina segue composicao aprovada com KPIs, distribuicao, fluxo e extrato', () => {
  const view = read('views/bank-account.ejs');
  for (const marker of ['Saldo em contas','Cartões x entradas','Distribuição do saldo','Posição após cartões','Fluxo do mês','Principais categorias','Maiores gastos do mês','Movimentações recentes','Extrato','Contas bancárias']) {
    assert.match(view, new RegExp(marker));
  }
  assert.match(view, /data-bank-account-v2/);
  assert.match(view, /ap-bank-donut/);
  assert.match(view, /ap-bank-bars/);
});

test('7.14.3: logos reais das instituicoes aparecem nas contas e no extrato', () => {
  const service = read('src/services/bankAccounts.service.js');
  const view = read('views/bank-account.ejs');
  assert.match(service, /logoPath:`\/pluggy\/items\/\$\{row\.item_id\}\/logo`/);
  assert.match(view, /src="<%= a\.logoPath %>"/);
  assert.match(view, /src="<%= t\.logoPath %>"/);
});

test('7.14.3: card BANK do Item Pluggy so existe quando ha conta e nao exibe textos removidos', () => {
  const view = read('views/pluggy-item.ejs');
  assert.match(view, /if \(\(bankAccountModule\?\.accounts \|\| \[\]\)\.length\)/);
  assert.doesNotMatch(view, /Nenhuma conta bancária encontrada/);
  assert.doesNotMatch(view, /Ainda não verificada/);
  assert.doesNotMatch(view, /Acompanhamento opcional e separado dos cartões de crédito/);
  assert.doesNotMatch(view, /Ao ativar, o AcerttaPay importa o histórico bancário/);
});

test('7.14.3: modal de ativacao retorna ao mesmo Item Pluggy', () => {
  const view = read('views/pluggy-item.ejs');
  const controller = read('src/controllers/bankAccounts.controller.js');
  const modal = view.slice(view.indexOf('data-bank-activation-prompt'), view.indexOf('Contas e cartões financeiros'));
  assert.match(modal, /name="return_to" value="\/pluggy\/items\/<%= item\.item_id %>"/);
  assert.match(controller, /const expectedReturn=`\/pluggy\/items\/\$\{itemId\}`/);
  assert.match(controller, /===expectedReturn\?expectedReturn/);
});

test('7.14.3: cores da Conta Bancaria derivam da paleta AcerttaPay', () => {
  const css = read('public/rebrand.css');
  assert.match(css, /--ap-bank-series-1: #078c78/);
  assert.match(css, /--ap-bank-series-2: #2a9f6b/);
  assert.match(css, /--ap-bank-credit: #168657/);
  assert.match(css, /--ap-bank-debit: #b42339/);
  assert.doesNotMatch(css, /#6366f1|#8b5cf6|#7c3aed/i);
});
