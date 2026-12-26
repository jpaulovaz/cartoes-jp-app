'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = name => fs.readFileSync(path.join(root,name),'utf8');

function tinyEjs(template, values) {
  const tokens = template.split(/(<%[=-]?[\s\S]*?%>)/g);
  let script = 'let out="";with(locals){\n';
  for (const part of tokens) {
    if (!part) continue;
    if (part.startsWith('<%=')) script += `out += esc(${part.slice(3,-2)});\n`;
    else if (part.startsWith('<%-')) script += `out += String(${part.slice(3,-2)});\n`;
    else if (part.startsWith('<%')) script += part.slice(2,-2)+'\n';
    else script += 'out += '+JSON.stringify(part)+';\n';
  }
  script += '}return out;';
  return new Function('locals','esc',script)(values,(text)=>String(text ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])));
}

test('8.3.5: one Desktop purchase EJS partial is rendered in all three contexts',()=>{
 const partial=read('views/partials/manual-purchase-desktop.ejs');
 const fields=['date','card_id','amount','installments','first_due','description','purchase_category_id','purchase_category_custom','assign_to_owner','is_recurring','return_to'];
 for(const view of ['month','detalhamento','home']){
  const src=read(`views/${view}.ejs`);
  assert.match(src,/include\('partials\/manual-purchase-desktop'/);
  assert.doesNotMatch(src,/action="\/txn\/manual" method="POST"/);
 }
 const values={modalId:'modalManual',purchaseIsClosed:false,monthValue:'2027-01',returnToManual:'/month/2027/1',cardsForManual:[{id:9,name:'Meu Visa',brand:'visa',last4:'1234',close_day:12,due_day:22}],categoriesForManual:[{id:2,name:'Mercado'}],getCardBrandMeta:x=>x==='visa'?{asset:'/card-brands/visa.svg',label:'Visa'}:null};
 const html=tinyEjs(partial,values);
 assert.match(html,/data-local-draft-flow="manual_purchase"/);
 for(const field of fields) assert.ok(html.includes(`name="${field}"`),field);
 assert.match(html,/data-rich-icon="\/card-brands\/visa.svg"/);
 assert.match(html,/data-rich-meta="•••• 1234"/);
 assert.match(html,/value="2027-01"/);
 assert.match(html,/value="\/month\/2027\/1"/);
 assert.match(html,/Salvar compra/);
 const closed=tinyEjs(partial,{...values,purchaseIsClosed:true});
 assert.doesNotMatch(closed,/<button type="submit"/);
 assert.match(closed,/Este mês está fechado/);
});

test('8.3.5: recursive overview is guarded in both layouts, including all-ended case',()=>{
 const view=read('views/month.ejs');
 assert.equal((view.match(/if \(activeRecurringCount \+ pausedRecurringCount > 0\)/g)||[]).length,2);
 assert.match(view,/id="monthRecurringDialog"/);
 assert.match(view,/recurringItemsForView\.forEach\(rule/);
});

test('8.3.5: purchase origin allowlist never redirects to an arbitrary domain',()=>{
 const source=read('server.runtime.js');
 const match=source.match(/function manualPurchaseReturnPath\(raw\) \{[\s\S]*?\n\}\n\napp\.post\("\/txn\/manual"/);
 assert.ok(match);
 const fn=vm.runInNewContext(match[0].replace(/\n\napp\.post\("\/txn\/manual"$/,'')+';manualPurchaseReturnPath', { URL, URLSearchParams, Set });
 assert.equal(fn('/detalhamento/2027/1'),'/detalhamento/2027/1');
 assert.equal(fn('/month/2027/12?f_desc=Uber&bad=skip'),'/month/2027/12?f_desc=Uber');
 assert.equal(fn('/geral'),'/geral');
 assert.equal(fn('/'),'/');
 assert.equal(fn('//attacker.test'),null);
 assert.equal(fn('https://attacker.test'),null);
 assert.equal(fn('/admin'),null);
 assert.equal(fn('/month/2027/99'),null);
 assert.match(source,/manualPurchaseReturnPath\(req\.body\.return_to\)/);
 assert.match(read('public/app.js'),/returnTo\.value = window\.location\.pathname \+ window\.location\.search/);
});

test('8.3.5: PWA brand assets are whitelisted and loaded into existing rich-select',()=>{
 const runtime=read('server.runtime.js'); const app=read('public/app.js');
 assert.match(runtime,/brand_asset: brandMeta \? brandMeta\.asset : ''/);
 assert.match(runtime,/last4: card\.last4 \|\| ''/);
 assert.match(app,/option\.dataset\.richIcon = String\(item\.brand_asset \|\| ''\)/);
 assert.match(app,/option\.dataset\.richMeta = item\.last4/);
 assert.match(read('views/partials/mobile-global-purchase.ejs'),/data-global-purchase-form/);
});

class Element {
 constructor(tag){this.tag=tag;this.children=[];this.className='';this.value='';this.checked=false;this.textContent='';this.style={};this.innerHTML='';}
 appendChild(el){this.children.push(el);return el}
 append(...els){els.forEach(el=>this.appendChild(el))}
 querySelector(selector){
  const walk=(node)=>{for(const child of node.children){if(selector==='input[name="delete_scope_choice"]:checked'&&child.tag==='input'&&child.name==='delete_scope_choice'&&child.checked)return child;const value=walk(child);if(value)return value;}return null;};
  return walk(this);
 }
}
test('8.3.5: delete modal has a compact summary and radio follows actual chosen scope',async()=>{
 const view=read('views/month.ejs');
 const match=view.match(/function openDeleteSheet\(txnIds\) \{[\s\S]*?\n      \}\n\n      function executeDelete/);
 assert.ok(match);
 const inputs=[{id:2,description:'Almoço',amount_cents:1699,has_future_installments:true}];
 const doc={createElement(tag){return new Element(tag)}};
 let dialog,submitted;
 const fn=new Function('document','getTxnItems','formatMoney','sumAmounts','openMonthSheet','submitDelete','ensureMonthSheet', match[0].replace(/\n\n      function executeDelete$/,'')+'\n return openDeleteSheet;')(
  doc,()=>inputs,cents=>'R$ '+(cents/100).toFixed(2).replace('.',','),xs=>xs.reduce((n,x)=>n+x.amount_cents,0),opts=>{dialog=opts},async(ids,scope)=>{submitted={ids,scope};return true},()=>({close(){}})
 );
 fn([2]);
 assert.equal(dialog.title,'Excluir compra');
 assert.equal(dialog.body.children[0].textContent,'Almoço · R$ 16,99');
 const radios=dialog.body.children[1].children.slice(1).map(label=>label.children[0]);
 assert.deepEqual(radios.map(r=>r.value),['single','future']);
 assert.deepEqual(radios.map(r=>r.checked),[true,false]);
 radios[0].checked=false;radios[1].checked=true;
 await dialog.actions[0].onClick();
 assert.equal(submitted.scope,'future');
 fn([2]);
 assert.doesNotMatch(dialog.body.children[0].textContent,/Exclusão|Lançamentos parcelados|Isso remove/);
 const one=[{id:3,description:'Café',amount_cents:190,has_future_installments:false}];
 const oneFn=new Function('document','getTxnItems','formatMoney','sumAmounts','openMonthSheet','submitDelete','ensureMonthSheet', match[0].replace(/\n\n      function executeDelete$/,'')+'\n return openDeleteSheet;')(
  doc,()=>one,cents=>'R$ '+(cents/100).toFixed(2).replace('.',','),xs=>xs.reduce((n,x)=>n+x.amount_cents,0),opts=>{dialog=opts},async(ids,scope)=>{submitted={ids,scope};return true},()=>({close(){}})
 );
 oneFn([3]);
 assert.equal(dialog.body.children.length,2); // summary + irreversible warning, no installment radio
 await dialog.actions[0].onClick();assert.equal(submitted.scope,'single');
});

test('8.3.5: participants have equal-height cards with no redundant subtitles',()=>{
 const view=read('views/month.ejs');
 const section=view.slice(view.indexOf('function buildPersonCard'),view.indexOf('function buildEqualShareMapLocal'));
 assert.doesNotMatch(section,/Seu perfil|Entra na divisão/);
 assert.match(section,/ap-purchase-person-card/);
 assert.match(section,/ap-purchase-person-name/);
 assert.match(read('public/purchase-unified-v835.css'),/\.ap-purchase-person-card\{min-height:108px;height:100%/);
});

test('8.3.5: global surface theme and cache are versioned',()=>{
 const css=read('public/rebrand.css');
 assert.match(css,/:root\s*\{\s*--ap-bg: #ffffff/);
 assert.match(css,/html\.dark\s*\{\s*--ap-bg: #101a1e/);
 const sw=read('public/sw.js');
 const version=JSON.parse(read('package.json')).version;
 assert.ok(sw.includes('acerttapay-static-v'+version+'-'));
 assert.ok(sw.includes('purchase-unified-v835.css?v='+version));
 assert.equal(JSON.parse(read('package-lock.json')).version,version);
});
