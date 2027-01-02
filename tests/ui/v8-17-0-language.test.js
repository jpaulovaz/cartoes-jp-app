'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'../..');
const read = p => fs.readFileSync(path.join(root,p),'utf8');
const banned = /\brateios?\b|\bcompet[eê]ncias?\b/giu;

test('8.17.0: source EJS text excludes banned vocabulary, technical admin token remains stable', () => {
  const views=path.join(root,'views');
  function walk(dir) {
    for (const entry of fs.readdirSync(dir,{withFileTypes:true})) {
      const file=path.join(dir,entry.name);
      if (entry.isDirectory()) walk(file);
      else if (entry.name.endsWith('.ejs')) {
        const text=fs.readFileSync(file,'utf8');
        const visible = entry.name === 'admin-messages.ejs' ? text.replaceAll("'competencia'", "'technical_token'") : text;
        assert.doesNotMatch(visible,banned, entry.name);
      }
    }
  }
  walk(views);
  const admin=read('views/admin-messages.ejs');
  assert.match(admin,/data-message-insert-token="<%= placeholder.name %>"/);
  assert.match(admin,/Mês da fatura/);
  const catalog=read('src/messageCatalog.js');
  assert.match(catalog,/\{competencia\}/,'message interpolation contracts must not be renamed');
});
test('8.17.0: monthly email, financial messages and Pluggy UI use natural wording', () => {
  for (const file of [
    'src/emailMonthlySummaryTemplates.js',
    'src/acertta/advancedFinance.js',
    'src/acertta/finance.js',
    'src/acertta/purchaseInsights.js',
    'public/pluggy-institution-edit.js',
    'src/pluggy/routes.js'
  ]) assert.doesNotMatch(read(file).replace(/^\s*\/\/.*$/gm,''),banned,file);
  const service=read('src/acertta/service.js');
  assert.match(service,/\.replace\(\/\\brateios\\b/,'AI normalization must continue accepting historic user terms');
  assert.match(read('src/emailMonthlySummaryTemplates.js'),/Sua parte nas compras/);
});
test('8.17.0: wallet actually places linked accounts first in the browser and keeps other sorts', () => {
  const order=[];
  const nodes=[
    {dataset:{walletName:'AAA manual',walletOrigin:'manual',walletActive:'active',walletDue:'10'}},
    {dataset:{walletName:'ZZZ vinculado',walletOrigin:'pluggy',walletActive:'paused',walletDue:'25'}},
    {dataset:{walletName:'BBB vinculado',walletOrigin:'pluggy',walletActive:'active',walletDue:'15'}},
    {dataset:{walletName:'AAA recebido',walletOrigin:'shared',walletActive:'active',walletDue:'11'}}
  ];
  const sort={value:'linked',addEventListener() {}};
  const input={value:'',addEventListener() {}};
  const status={textContent:''};
  const clear={hidden:true,addEventListener() {}};
  const noResults={hidden:true};
  const grid={append(node) {order.push(node.dataset.walletName);}};
  const rootNode={querySelectorAll(name) {return name==='[data-wallet-card]'?nodes:[];},querySelector(name){
    return {'[data-wallet-grid]':grid,'[data-wallet-search]':input,'[data-wallet-origin]':input,'[data-wallet-sort]':sort,
      '[data-wallet-count]':status,'[data-wallet-clear]':clear,'[data-wallet-no-results]':noResults}[name] || null;
  }};
  const overlay={hidden:true,querySelector:()=>null,querySelectorAll:()=>[]};
  const doc={querySelector(name){return {'[data-wallet-root]':rootNode,'[data-wallet-overlay]':overlay}[name] || null;},querySelectorAll:()=>[],addEventListener() {},body:{classList:{remove() {},add() {}}}};
  vm.runInNewContext(read('public/cards-wallet.js'),{document:doc,window:{addEventListener() {}},console});
  assert.deepEqual(order,['BBB vinculado','ZZZ vinculado','AAA manual','AAA recebido']);
  order.length = 0;
  nodes[3].dataset.walletName = 'A Recebido';
  // Even a synthetic card that sorts alphabetically first stays after manual cards.
  vm.runInNewContext(read('public/cards-wallet.js'),{document:doc,window:{addEventListener() {}},console});
  assert.deepEqual(order,['BBB vinculado','ZZZ vinculado','AAA manual','A Recebido']);
});
