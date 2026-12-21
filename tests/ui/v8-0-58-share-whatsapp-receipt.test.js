'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const read = rel => fs.readFileSync(path.join(root, rel), 'utf8');
const receiptTemplate = read('views/partials/share-summary-card.ejs');
const shareTemplate = read('views/share.ejs');
const whatsappTemplate = read('views/whatsapp.ejs');
const styles = read('public/app.css');
function compile(source) {
  let code = 'let out=""; with(locals){\n';
  const tag = /<%([=-]?)([\s\S]*?)%>/g;
  let offset = 0, match;
  while ((match = tag.exec(source))) {
    code += `out += ${JSON.stringify(source.slice(offset, match.index))};\n`;
    if (match[1] === '=') code += `out += escapeHtml(${match[2]});\n`;
    else if (match[1] === '-') code += `out += String(${match[2]});\n`;
    else code += match[2] + '\n';
    offset = tag.lastIndex;
  }
  code += `out += ${JSON.stringify(source.slice(offset))};\n} return out;`;
  return new Function('locals','escapeHtml',code);
}
function escapeHtml(value) { return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch])); }
const render = compile(receiptTemplate);
const cents = item => Number(item.amount_cents || 0);
const formatBRL = amount => new Intl.NumberFormat('pt-BR', {style:'currency',currency:'BRL'}).format(amount/100);
const make = ({items,paid=0,pix=null,exportMode=false,periodLabel='12/2026',personName='Destinatário'}={}) => {
  items = items || [];
  const total = items.reduce((sum,item)=>sum+cents(item),0);
  return render({
    cardId:'cardExport', exportMode,captureScale:items.length>48?1.85:2,
    person:{name:personName},periodLabel,visibleItems:items,totalCents:total,
    paidCents:paid,remainingCents:Math.max(0,total-paid),sharePixContext:pix,
    itemDate:item=>item.date, getItemCents:cents,getDescription:item=>item.description,
    formatBRL, footerLeft:'Feito no AcerttaPay'
  },escapeHtml);
};
const baseItems=[
  {description:'Mercado',card_name:'Cartão A',date:'04/12/2026',amount_cents:32980},
  {description:'Farmácia',card_name:'Cartão B',date:'06/12/2026',amount_cents:8650}
];

test('8.0.58 retains the original integer-cent totals and payment status',()=>{
  const html=make({items:baseItems,paid:8650});
  assert.match(html,/Falta pagar[\s\S]*?R\$\s?329,80/);
  assert.match(html,/Total do período[\s\S]*?R\$\s?416,30/);
  assert.match(html,/Já pago[\s\S]*?R\$\s?86,50/);
  assert.match(html,/Pagamento parcial/);
  assert.match(html,/Mercado[\s\S]*?Cartão A/);
  assert.match(html,/Farmácia[\s\S]*?Cartão B/);
  assert.match(html,/04\/12/);
  assert.match(html,/DEZEMBRO 2026/);
});
test('8.0.58 shows fully paid and empty receipts without inventing Pix',()=>{
  const paid=make({items:baseItems,paid:41630,pix:{available:true,qrDataUrl:'data:image/png;base64,test'}});
  assert.match(paid,/Pagamento concluído/);
  assert.doesNotMatch(paid,/share-receipt__pix"/);
  const empty=make({items:[]});
  assert.match(empty,/Sem valor no período/);
  assert.match(empty,/Nenhuma compra neste período/);
  assert.doesNotMatch(empty,/share-receipt__pix"/);
});
test('8.0.58 uses actual configured Pix values and QR when due',()=>{
  const pix={available:true,amountCents:41630,qrDataUrl:'data:image/png;base64,AAAA',keyTypeLabel:'E-mail',maskedKey:'m***@exemplo.com',ownerName:'Titular Pix'};
  const html=make({items:baseItems,pix});
  assert.match(html,/Pix para pagamento/);
  assert.match(html,/Pix desta vez/);
  assert.match(html,/data:image\/png;base64,AAAA/);
  assert.match(html,/E-mail · m\*\*\*@exemplo.com/);
  assert.match(html,/Recebedor: Titular Pix/);
  assert.match(html,/R\$\s?416,30/);
  assert.doesNotMatch(html,/QR ilustrativo/);
});
test('8.0.58 renders every purchase, long labels and full precision in export mode',()=>{
  const items=Array.from({length:75},(_,i)=>({description:`Compra ${i+1}`,date:'04/12/2026',card_name:'Cartão com nome longo',amount_cents:1234+i}));
  const html=make({items,exportMode:true});
  assert.equal((html.match(/class="share-receipt__transaction"/g)||[]).length,75);
  assert.match(html,/Compra 75/);
  assert.match(html,/data-capture-width="860"/);
  assert.match(html,/data-capture-scale="1.85"/);
  assert.match(html,/share-summary-card--export/);
});
test('8.0.58 shares exactly the same receipt across preview and export on both routes',()=>{
  for (const source of [shareTemplate,whatsappTemplate]) {
    assert.equal((source.match(/include\('partials\/share-summary-card'/g)||[]).length,2);
    assert.match(source,/cardId: 'cardPreview'/);
    assert.match(source,/cardId: 'cardExport'/);
    assert.match(source,/buildCaptureClone\(sourceNode, baseWidth\)/);
    assert.match(source,/getCaptureSourceNode\(\)/);
    assert.match(source,/html2canvas\(node,/);
    assert.match(source,/data-op-rich-select/);
    assert.match(source,/op-social-share-refined/);
    assert.match(source,/name="order"/);
  }
});
test('8.0.58 fixes the receipt palette independently from the application theme',()=>{
  assert.match(receiptTemplate,/data-receipt-theme="light"/);
  assert.match(styles,/\.share-summary-card--v5\s*\{[\s\S]*?background:\s*#ffffff;/);
  assert.match(styles,/\.share-summary-card--v5\s*\{[\s\S]*?color-scheme:\s*light;/);
  assert.match(styles,/\.share-summary-card--v5\.share-summary-card--export\s*\{[\s\S]*?width:\s*860px;/);
  assert.match(styles,/not\(\.share-summary-card--export\)/);
});
test('8.0.58 retains sharing and WhatsApp action endpoints and copy controls',()=>{
  assert.match(shareTemplate,/id="btnShare"/);
  assert.match(shareTemplate,/id="btnPng"/);
  assert.match(whatsappTemplate,/id="btnEvolution"/);
  assert.match(whatsappTemplate,/id="btnPng"/);
  assert.match(whatsappTemplate,/fetch\('\/whatsapp\/send-summary'/);
  assert.match(read('src/routes/socialShare.routes.js'),/\/whatsapp\/send-summary/);
});
