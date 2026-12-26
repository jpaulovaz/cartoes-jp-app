'use strict';
const { assertReleaseMetadata } = require('../helpers/releaseMetadata');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = p => fs.readFileSync(path.join(root, p), 'utf8');
const { MONTH_FILTER_QUERY_KEYS, buildMonthFilterQuerySuffix } = require('../../src/services/monthFilterNavigation.service');
const sessionScript = read('public/month-filter-session.js');

function page(address, memory = new Map(), state = null) {
  const listeners = new Map();
  let uri = new URL(address, 'https://app.example.test');
  let reloadCount = 0;
  const location = {
    get pathname() { return uri.pathname; },
    get href() { return uri.href; },
    reload() { reloadCount++; }
  };
  const history = {
    state,
    replaceState(next, _title, target) {
      this.state = next;
      uri = new URL(target, uri);
    }
  };
  const window = {
    history,
    location,
    sessionStorage: {
      getItem(k) { return memory.has(k) ? memory.get(k) : null; },
      setItem(k, v) { memory.set(k, String(v)); }
    },
    addEventListener(event, cb) {
      const callbacks = listeners.get(event) || [];
      callbacks.push(cb);
      listeners.set(event, callbacks);
    }
  };
  vm.runInNewContext(sessionScript, { window, URL });
  return {
    location, history, memory,
    get reloadCount() { return reloadCount; },
    emit(event, payload = {}) { (listeners.get(event) || []).forEach(cb => cb(payload)); }
  };
}

test('8.0.78: somente filtros de compras e ordem seguem os links mensais, sem outros parametros', () => {
  assert.deepEqual(MONTH_FILTER_QUERY_KEYS.slice(0, 8), [
    'f_date', 'f_desc', 'f_card', 'f_number', 'f_amount', 'f_category', 'f_allocated', 'f_person'
  ]);
  const query = {
    f_date: '2026-12-15', f_desc: 'Mercado A&B', f_card: 'Black', f_number: '1702',
    f_amount: 'R$ 5,40', f_category: 'none', f_allocated: 'nao', f_person: '12',
    order: 'oldest', sort: 'date', dir: 'asc', focus_txn: '45', redirect: 'https://outro.site'
  };
  const suffix = buildMonthFilterQuerySuffix(query);
  const params = new URLSearchParams(suffix);
  Object.entries(query).filter(([k]) => MONTH_FILTER_QUERY_KEYS.includes(k)).forEach(([k, v]) => {
    assert.equal(params.get(k), v, k);
  });
  assert.equal(params.has('focus_txn'), false);
  assert.equal(params.has('redirect'), false);
  assert.equal(buildMonthFilterQuerySuffix({}), '');
  assert.equal(buildMonthFilterQuerySuffix({f_card:['x','y']}), '');
});

test('8.0.78: links Anterior, Proximo e mes atual preservam os filtros so na rota Compras', () => {
  const runtime = read('server.runtime.js');
  const fn = runtime.slice(runtime.indexOf('function buildMonthNavigationViewModel('), runtime.indexOf('\nfunction currentNavigationMonth()', runtime.indexOf('function buildMonthNavigationViewModel(')));
  assert.ok(fn.length > 500);
  const context = {
    navigationMonthPageFromPath(pathname) {
      const match = pathname.match(/^\/(month|summary|bank-account)\/(\d{4})\/(\d+)$/);
      return match ? {routeKey:match[1], year:Number(match[2]), month:Number(match[3])} : null;
    },
    shiftMonth(year,month,offset) {
      const dt = new Date(Date.UTC(year, month - 1 + offset, 1));
      return {year:dt.getUTCFullYear(),month:dt.getUTCMonth()+1};
    },
    currentNavigationMonth() {return {year:2027,month:1};},
    buildMonthFilterQuerySuffix,
    NAVIGATION_MONTH_NAMES_PT_BR:['','Janeiro','Fevereiro','Março','Abril','Maio','Junho','Julho','Agosto','Setembro','Outubro','Novembro','Dezembro'],
    parseMonthYear(m,y){return {month:Number(m),year:Number(y)};}
  };
  vm.runInNewContext(`${fn}; this.result = buildMonthNavigationViewModel('/month/2026/12',{year:2026,month:12},{f_card:'Black',f_person:'12',order:'oldest'});`,context);
  assert.match(context.result.previousHref,/^\/month\/2026\/11\?f_card=Black&f_person=12&order=oldest$/);
  assert.match(context.result.nextHref,/^\/month\/2027\/1\?f_card=Black&f_person=12&order=oldest$/);
  assert.match(context.result.purchasesHref,/^\/month\/2026\/12\?f_card=Black&f_person=12&order=oldest$/);
  vm.runInNewContext(`${fn}; this.bank = buildMonthNavigationViewModel('/bank-account/2026/12',{year:2026,month:12},{f_card:'Black',tab:'flow'});`,context);
  assert.equal(context.bank.previousHref,'/bank-account/2026/11?tab=flow');
  assert.equal(context.bank.purchasesHref,'/month/2026/12');
});

test('8.0.78: busca rapida PWA mantem outros filtros e a ordenacao sem duplicar descricao', () => {
  const month = (read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs'));
  const section = month.slice(month.indexOf('class="op-mobile-pro-search"'), month.indexOf('</form>',month.indexOf('class="op-mobile-pro-search"')));
  assert.match(section, /\['f_date','f_card','f_number','f_amount','f_category','f_allocated','f_person'\]/);
  assert.match(section, /type="hidden" name="<%= key %>" value="<%= filters\[key\] %>"/);
  assert.match(section, /name="sort" value="<%= sort %>"/);
  assert.match(section, /name="dir" value="<%= dir %>"/);
  assert.equal((section.match(/name="f_desc"/g)||[]).length,1);
  assert.match(month, /href="\/month\/<%= year %>\/<%= month %>">Limpar/);
});

test('8.0.78: filtros persistem entre meses e um novo acesso com link filtrado permanece valido', () => {
  const storage = new Map();
  const first = page('/month/2026/12?f_card=Black&f_person=12&sort=date&dir=asc',storage);
  assert.equal(first.memory.get('ap-month-filter-navigation-epoch'),'1');
  assert.equal(first.history.state.__apMonthFilterEpoch,'1');
  assert.equal(first.reloadCount,0);
  const second = page('/month/2027/1?f_card=Black&f_person=12&sort=date&dir=asc',storage);
  assert.equal(second.history.state.__apMonthFilterEpoch,'1');
  assert.equal(second.reloadCount,0);
  const outside=page('/summary/2027/1',storage);
  outside.emit('pageshow');
  assert.equal(storage.get('ap-month-filter-navigation-epoch'),'2');
  const explicit = page('/month/2027/1?f_category=none',storage);
  assert.ok(explicit.location.href.includes('f_category=none'));
  assert.equal(explicit.reloadCount,0);
  assert.equal(explicit.history.state.__apMonthFilterEpoch,'2');
});

test('8.0.78: retorno pelo historico limpa filtros antigos inclusive com BFCache', () => {
  const storage = new Map();
  const initial = page('/month/2026/12?f_card=Black&order=oldest&foo=1#lista',storage);
  const oldState = initial.history.state;
  page('/cards/2026/12',storage).emit('pageshow');
  const back = page('/month/2026/12?f_card=Black&order=oldest&foo=1#lista',storage,oldState);
  assert.equal(back.reloadCount,1);
  assert.equal(back.location.href,'https://app.example.test/month/2026/12?foo=1#lista');
  assert.equal(back.history.state.__apMonthFilterEpoch,'2');
  const cached=page('/month/2026/12?f_card=Black',storage,oldState);
  cached.emit('pageshow',{persisted:true});
  assert.equal(cached.reloadCount,1);
  assert.ok(!cached.location.href.includes('f_card'));
});

test('8.0.78: lock nao encerra a selecao; outras paginas encerram, por aba', () => {
  const storageA=new Map(), storageB=new Map();
  page('/month/2026/12?f_desc=Uber',storageA);
  page('/lock',storageA).emit('pageshow');
  assert.equal(storageA.get('ap-month-filter-navigation-epoch'),'1');
  page('/month/2026/12?f_card=A',storageB);
  page('/detalhamento/2026/12',storageA).emit('pageshow');
  assert.equal(storageA.get('ap-month-filter-navigation-epoch'),'2');
  assert.equal(storageB.get('ap-month-filter-navigation-epoch'),'1');
});

test('8.0.78: titulo sem quantidade redundante e filtros preservam contagem; Desktop tem respiro sem alterar Mobile', () => {
  const month = (read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs')), css = read('public/month-concept.css');
  const header = month.slice(month.indexOf('op-month-concept-hero op-fade-up'),month.indexOf('op-month-concept-desktop-kpis'));
  assert.doesNotMatch(header,/itens na lista|op-month-concept-hero__count/);
  assert.match(month, /<%= ledgerItemCount %> resultado\(s\) na lista/);
  assert.match(css, /@media \(min-width: 1024px\)[\s\S]*?td\.op-month-cell-amount\) \{ padding-right: 1rem;/);
  assert.match(css, /td\.op-month-cell-status\) \{ padding-left: 1rem; padding-right: 1rem;/);
  assert.match(css, /td\.op-month-cell-distribution\) \{ padding-left: 1rem;/);
  for (const cls of ['op-month-cell-amount','op-month-cell-status','op-month-cell-distribution']) assert.match(month,new RegExp(`<td class="[^"]*${cls}`));
});

test('8.0.78: versao, cache, instalacao e artefatos coerentes', () => {
  const pkg=JSON.parse(read('package.json')), lock=JSON.parse(read('package-lock.json'));
  assertReleaseMetadata();assert.equal(lock.version,pkg.version);assert.equal(lock.packages[''].version,pkg.version);
  const sw=read('public/sw.js');
  assertReleaseMetadata();
  assert.match(sw,/'\/month-filter-session\.js'/);
  assert.match(read('views/partials/header.ejs'),/<script src="\/month-filter-session\.js"><\/script>/);
  assert.match(read('README.md'),/Atualizacao 8\.0\.78/);
});
