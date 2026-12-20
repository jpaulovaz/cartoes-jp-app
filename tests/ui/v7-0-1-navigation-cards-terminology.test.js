'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const read=rel=>fs.readFileSync(path.join(root,rel),'utf8');

test('7.2.0 keeps the selected competence in desktop financial shortcuts until dashboard reset',()=>{
  const pkg=JSON.parse(read('package.json'));
  const runtime=read('server.runtime.js');
  const header=read('views/partials/header.ejs');
  assert.equal(pkg.version,'8.0.36');
  assert.match(runtime,/monthNavigationContext/);
  assert.match(runtime,/NAVIGATION_MONTH_PAGE_RE[\s\S]*?detalhamento\|month\|summary\|analytics\|cards-overview/);
  assert.match(runtime,/req\.path === '\/'[\s\S]{0,120}delete req\.session\.monthNavigationContext/);
  assert.match(runtime,/req\.session\.monthNavigationContext = requestedNavigationMonth/);
  assert.match(runtime,/app\.get\("\/geral"/);
  assert.ok(header.includes("key: 'month'"));
  assert.ok(header.includes("key: 'summary'"));
  assert.ok(header.includes("key: 'analytics'"));
  assert.match(header,/key: 'painel', href: defaultDashboardHref/);
  assert.match(header,/href="\/" class="ap-desktop-brand"/);
});

test('7.2.0 reuses the physical card face in Cards and Months while keeping month actions',()=>{
  const cards=read('views/cards.ejs');
  const home=read('views/home.ejs') + read('views/partials/geral-month-card.ejs');
  const partial=read('views/partials/credit-card-front.ejs');
  assert.match(cards,/partials\/credit-card-front[\s\S]{0,80}editable: true/);
  assert.match(home,/(?:partials\/)?credit-card-front[\s\S]{0,80}editable: false/);
  assert.match(home,/Ver compras desse cartão/);
  assert.match(home,/Apagar compras desse cartão/);
  assert.match(home,/Mês fechado/);
  assert.match(partial,/op-credit-card-face/);
  assert.match(partial,/cardFaceBrandMeta/);
});

test('7.2.0 card brand assets have transparent canvases',()=>{
  const brands=['visa','mastercard','elo','amex','hipercard','diners','discover','aura'];
  for(const brand of brands){
    const svg=read(`public/card-brands/${brand}.svg`);
    assert.doesNotMatch(svg,/<rect[^>]+width=["']160["'][^>]+height=["']96["'][^>]+fill=["']#(?:fff|ffffff)["']/i,brand);
    assert.doesNotMatch(svg,/<rect[^>]+width=["']100%["'][^>]+height=["']100%["']/i,brand);
  }
});

test('7.2.0 uses transaction as the generic visible Pluggy term and keeps legacy movement URLs only as aliases',()=>{
  const routes=read('src/pluggy/routes.js');
  const views=[
    'views/pluggy-item.ejs','views/pluggy-movements.ejs','views/pluggy-import.ejs','views/pluggy-account.ejs',
    'views/pluggy-diagnostics.ejs','views/pluggy-shares.ejs','views/partials/pluggy/movements-panel.ejs','views/partials/pluggy-duplicate-review.ejs'
  ].map(read).join('\n');
  assert.match(routes,/\/items\/:itemId\/transacoes/);
  assert.match(routes,/\/items\/:itemId\/movimentos[\s\S]{0,220}redirect/);
  assert.match(routes,/\/importacao\/transacoes\/:accountId\/:transactionId/);
  assert.doesNotMatch(views,/\b[Mm]ovimentos?\b/);
  assert.match(views,/Transações/);
});

test('7.2.0 exposes all new Pluggy notification texts in the admin message catalog',()=>{
  const catalog=read('src/messageCatalog.js');
  const keys=[
    'notification.pluggy.share.assigned.single','notification.pluggy.share.assigned.multi',
    'notification.pluggy.share.removed.single','notification.pluggy.share.removed.multi',
    'notification.pluggy.share.reassigned.single','notification.pluggy.share.reassigned.multi',
    'notification.pluggy.update.owner.single','notification.pluggy.update.owner.multi',
    'notification.pluggy.update.shared.single','notification.pluggy.update.shared.multi',
    'notification.pluggy.update.protected'
  ];
  for(const key of keys) assert.match(catalog,new RegExp(key.replace(/[.*+?^${}()|[\]\\]/g,'\\$&')));
  assert.match(catalog,/\{n_transacoes\}/);
});
