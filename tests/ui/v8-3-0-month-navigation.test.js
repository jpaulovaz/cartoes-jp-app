'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const { parseShareMonthPath, shareMonthHref } = require('../../src/utils/shareMonthNavigationV830');
const server = fs.readFileSync(path.join(root, 'server.runtime.js'), 'utf8');

test('share and WhatsApp month routes keep the person in the URL', () => {
  assert.deepEqual(parseShareMonthPath('/share/2026/12/42'), {routeKey:'share', year:2026, month:12, personId:'42'});
  assert.deepEqual(parseShareMonthPath('/whatsapp/2027/1/27'), {routeKey:'whatsapp',year:2027,month:1,personId:'27'});
  assert.equal(parseShareMonthPath('/share/2026/13/42'), null);
  assert.equal(parseShareMonthPath('/share/2026/12/42/other'), null);
  assert.equal(parseShareMonthPath('/share/2026/12/not-an-id'), null);
  assert.equal(parseShareMonthPath('/bank-account/2026/12'), null);
});
test('navigation URLs preserve order and reject unapproved query parameters', () => {
  const page = parseShareMonthPath('/whatsapp/2026/12/9');
  assert.equal(shareMonthHref(page, {year:2027,month:1}, 'recent'), '/whatsapp/2027/1/9?order=recent');
  assert.equal(shareMonthHref(page, {year:2026,month:11}, 'oldest'), '/whatsapp/2026/11/9?order=oldest');
  assert.equal(shareMonthHref(page, {year:2026,month:11}, 'oldest&next=bad'), '/whatsapp/2026/11/9');
});
test('same global header is activated for person image routes; bank retains its guard', () => {
  assert.match(server, /const sharedPage = parseShareMonthPath\(pathname\)/);
  assert.match(server, /const isSharePage = page\.routeKey === 'share' \|\| page\.routeKey === 'whatsapp'/);
  assert.match(server, /const safeShareOrder = isSharePage \? \(parseChronologicalOrder\(query\?\.order\) \|\| 'oldest'\)/);
  assert.match(server, /nextHref: bankAtCurrentMonth \? null : nextHref/);
  assert.match(server, /delete req\.session\.monthNavigationContext/);
  const header = fs.readFileSync(path.join(root, 'views/partials/header.ejs'), 'utf8');
  assert.match(header, /safeMonthNavigation\.previousHref/);
  assert.match(header, /safeMonthNavigation\.nextHref/);
});

test('actual navigation view model preserves recipient and order across a year change', () => {
  const vm = require('node:vm');
  const begin = server.indexOf('// ===== CONTEXTO MENSAL DE NAVEGACAO =====');
  const end = server.indexOf('function currentNavigationMonth()', begin);
  assert.ok(begin >= 0 && end > begin);
  const source = server.slice(begin, end).replace('const { parseShareMonthPath, shareMonthHref } = require(\'./src/utils/shareMonthNavigationV830\');', '');
  const model = {};
  const shift = (year, month, by) => {
    const dt = new Date(Date.UTC(year,month-1+by,1));return {year:dt.getUTCFullYear(),month:dt.getUTCMonth()+1};
  };
  vm.runInNewContext(source + '\n__exports.page=navigationMonthPageFromPath;__exports.model=buildMonthNavigationViewModel;',{
    parseShareMonthPath,shareMonthHref,
    __exports:model,
    parseMonthYear:(m,y)=>Number(m)>=1 && Number(m)<=12 ? {year:Number(y),month:Number(m)} : null,
    shiftMonth:shift,
    currentNavigationMonth:()=>({year:2026,month:12}),
    parseChronologicalOrder:value=>['latest','recent'].includes(value)?'recent':(['oldest','asc'].includes(value)?'oldest':null),
    buildMonthFilterQuerySuffix:()=>''
  });
  const share=model.model('/share/2026/12/41',{year:2026,month:12},{order:'recent'});
  assert.equal(share.previousHref,'/share/2026/11/41?order=recent');
  assert.equal(share.nextHref,'/share/2027/1/41?order=recent');
  assert.equal(share.purchasesHref,'/month/2026/12');
  const whatsapp=model.model('/whatsapp/2026/12/41',{year:2026,month:12},{order:'latest',something:'unsafe'});
  assert.equal(whatsapp.nextHref,'/whatsapp/2027/1/41?order=recent');
  const bank=model.model('/bank-account/2026/12',{year:2026,month:12},{tab:'overview'});
  assert.equal(bank.nextDisabled,true);
  assert.equal(bank.nextHref,null);
});
