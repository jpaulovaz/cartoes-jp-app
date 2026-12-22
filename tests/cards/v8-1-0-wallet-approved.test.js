'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createCardsService } = require('../../src/services/cards.service');
const { selectDashboardCardPreview } = require('../../src/services/dashboardPreview.service');

const root = path.join(__dirname, '../..');
const read = (relative) => fs.readFileSync(path.join(root, relative), 'utf8');

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.transaction = (callback) => (...args) => {db.exec('BEGIN'); try {const value=callback(...args);db.exec('COMMIT');return value;} catch(error){db.exec('ROLLBACK');throw error;}};
  db.exec(`
    CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,due_day INTEGER,close_day INTEGER,holiday_scope TEXT,brand TEXT,last4 TEXT,active INTEGER DEFAULT 1,visual_color TEXT);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER);
    CREATE TABLE card_statements(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER);
    CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,card_id INTEGER);
    CREATE TABLE pluggy_items(user_id INTEGER,item_id TEXT,label TEXT,owner_name TEXT,connector_name TEXT,connector_image_url TEXT,institution_name TEXT,institution_legal_name TEXT,institution_friendly_name TEXT,institution_custom_name TEXT,institution_logo_url TEXT,institution_manual_legal_name TEXT,institution_manual_friendly_name TEXT,institution_manual_logo_url TEXT);
    CREATE TABLE pluggy_accounts(user_id INTEGER,item_id TEXT,account_id TEXT,name TEXT,last4 TEXT,brand TEXT,level TEXT,account_status TEXT,available_credit_limit_cents INTEGER);
    CREATE TABLE pluggy_account_links(user_id INTEGER,item_id TEXT,account_id TEXT,card_id INTEGER,updated_at TEXT);
    CREATE TABLE pluggy_bills(user_id INTEGER,item_id TEXT,account_id TEXT,bill_id TEXT,due_date TEXT,closing_date TEXT,total_cents INTEGER);
  `);
  const deps = {
    db, normalizeDayNumber: (v) => {const n=Number(v);return Number.isInteger(n)&&n>0&&n<=31?n:null;},
    normalizeCardBrand: (v) => ['visa','mastercard'].includes(String(v))?String(v):null,
    findCardByNameForUser: (user,name,exclude) => db.prepare('SELECT id FROM cards WHERE user_id=? AND name=? AND id<>?').get(user,name,exclude||-1)
  };
  return {db,service:createCardsService(deps)};
}

test('8.1.0: cards begin with auto tone, and optional color is persisted only after editing', () => {
  const {db,service} = fixture();
  try {
    service.saveCard(1,{name:'Banco Teste',brand:'visa',last4:'1234',due_day:'12',close_day:'6'});
    const original=service.getCardsPage(1).cards[0];
    assert.equal(original.visual_color,'');
    assert.ok(original.visual_tone>=1&&original.visual_tone<=8);
    assert.equal(db.prepare('SELECT visual_color FROM cards WHERE id=?').get(original.id).visual_color,null);
    service.updateCard(1,original.id,{name:'Banco Teste',brand:'visa',last4:'1234',due_day:'12',close_day:'6',visual_color_changed:'1',visual_color:'#0b9986'});
    const updated=service.getCardsPage(1).cards[0];
    assert.equal(updated.visual_color,'#0B9986');
    assert.match(updated.visual_color_style,/^--card-a:#[0-9a-f]{6};--card-b:#[0-9a-f]{6};--card-c:#[0-9a-f]{6}$/);
    service.updateCard(1,original.id,{name:'Banco Teste editado',brand:'visa',last4:'1234',due_day:'12',close_day:'6'});
    assert.equal(service.getCardsPage(1).cards[0].visual_color,'#0B9986','unrelated updates keep preference');
    service.updateCard(1,original.id,{name:'Banco Teste editado',brand:'visa',last4:'1234',due_day:'12',close_day:'6',visual_color_changed:'1',visual_color:''});
    assert.equal(service.getCardsPage(1).cards[0].visual_color,'','automatic tone is restored');
  } finally {db.close();}
});

test('8.1.0: color is validated server-side and constrained to card owner', () => {
  const {db,service} = fixture();
  try {
    db.prepare("INSERT INTO cards(id,user_id,name,due_day,close_day,brand,last4,active) VALUES(3,1,'Cartão A',12,6,'visa','1234',1)").run();
    const invalid=service.updateCard(1,3,{name:'Cartão A',last4:'1234',visual_color_changed:'1',visual_color:'#0f0;display:none'});
    assert.equal(invalid.flash.type,'error');
    assert.equal(db.prepare('SELECT visual_color FROM cards WHERE id=3').get().visual_color,null);
    const forbidden=service.updateCard(2,3,{name:'Cartão A',last4:'1234',visual_color_changed:'1',visual_color:'#ABCDEF'});
    assert.equal(forbidden.flash.type,'error');
    assert.equal(db.prepare('SELECT visual_color FROM cards WHERE id=3').get().visual_color,null);
  } finally {db.close();}
});

test('8.1.0: Pluggy bank fields stay read-only even if the card has a local visual color', () => {
  const {db,service}=fixture();
  try {
    db.prepare("INSERT INTO cards(id,user_id,name,due_day,close_day,brand,last4,active) VALUES(10,1,'Inter',12,6,'visa','1234',1)").run();
    db.prepare("INSERT INTO pluggy_items(user_id,item_id,label,owner_name,institution_name) VALUES(1,'p1','Inter','Teste','Inter')").run();
    db.prepare("INSERT INTO pluggy_accounts(user_id,item_id,account_id,name,last4,brand,account_status) VALUES(1,'p1','a1','Inter Black','9876','mastercard','ACTIVE')").run();
    db.prepare("INSERT INTO pluggy_account_links(user_id,item_id,account_id,card_id,updated_at) VALUES(1,'p1','a1',10,'2026-12-20')").run();
    db.prepare("INSERT INTO pluggy_bills(user_id,item_id,account_id,bill_id,due_date,closing_date,total_cents) VALUES(1,'p1','a1','b1','2027-01-12','2027-01-06',1000)").run();
    service.updateCard(1,10,{name:'Inter',last4:'0000',brand:'visa',due_day:1,close_day:1,visual_color_changed:'1',visual_color:'#234567'});
    const row=db.prepare('SELECT * FROM cards WHERE id=10').get();
    assert.equal(row.visual_color,'#234567');
    assert.equal(row.last4,'1234');
    assert.equal(row.brand,'visa');
    assert.equal(row.close_day,6);
    assert.equal(row.due_day,12);
  } finally {db.close();}
});

test('8.1.0: wallet uses approved physical design and the app-standard rich listboxes', () => {
  const view=read('views/cards.ejs');
  const front=read('views/partials/credit-card-front.ejs');
  const css=read('public/cards-wallet.css');
  const js=read('public/cards-wallet.js');
  for(const token of ['ap-wallet-toolbar','ap-wallet-grid','ap-wallet-preview','data-wallet-add','data-wallet-search','data-wallet-status','data-wallet-origin','data-wallet-sort','data-wallet-color','data-wallet-color-custom','data-wallet-map-form']) assert.ok(view.includes(token),token);
  assert.ok((view.match(/data-op-rich-select/g)||[]).length>=4,'origin, sort, brand and mapping use existing rich select');
  assert.doesNotMatch(view, /<select[^>]*data-wallet-sort[^>]*onchange=/);
  assert.match(front,/op-credit-card-chip/);
  assert.match(front,/<svg viewBox="0 0 52 39"/);
  assert.match(css,/aspect-ratio:1\.586\/1/);
  assert.match(js,/ap-wallet-modal-open/);
  assert.doesNotMatch(view,/\.op-credit-card-back/,'old inline flipped form is replaced');
});

test('8.1.0: migration is additive and original auto colors remain unchanged until customized', () => {
  const migrate=read('scripts/migrate.js');
  assert.match(migrate,/if \(!columnExists\("cards", "visual_color"\)\)/);
  assert.match(migrate,/ALTER TABLE cards ADD COLUMN visual_color TEXT/);
  const repo=read('src/repositories/cards.repository.js');
  assert.match(repo,/WHERE id=\? AND user_id=\?/);
  assert.match(repo,/visual_color=\?/);
});

test('8.1.0: open invoices first then paid, both sorted by due date; analytics search is a single control',()=>{
  const invoices=[
    {card_id:1,card_name:'Quitado A',due_date:'2026-12-02',remaining_cents:0},
    {card_id:2,card_name:'Aberto B',due_date:'2026-12-14',remaining_cents:200},
    {card_id:3,card_name:'Aberto A',due_date:'2026-12-07',remaining_cents:100},
    {card_id:4,card_name:'Quitado B',due_date:'2026-12-01',remaining_cents:0}
  ];
  assert.deepEqual(selectDashboardCardPreview(invoices).map(row=>row.card_id),[3,2,4,1]);
  assert.match(read('public/rebrand.css'),/Single search control: the wrapper owns the border and focus ring/);
  assert.match(read('views/analytics.ejs'),/data-analytics-category-search/);
});
