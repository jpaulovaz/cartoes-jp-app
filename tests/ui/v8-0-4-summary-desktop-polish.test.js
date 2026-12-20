'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname,'../..');
const read = (file) => fs.readFileSync(path.join(root,file),'utf8');
const ejs = read('views/summary.ejs');
const css = read('public/app.css');
const mobileCss = read('public/rebrand.css');
const appJs = read('public/app.js');
const sw = read('public/sw.js');
const oldBank = fs.readFileSync(path.join(root,'views/bank-account.ejs'));
const tag = /<%([=#-]?)([\s\S]*?)%>/g;
let script = 'function render(locals) { with(locals) { let out="";\n';
let index=0, match;
while((match=tag.exec(ejs))!==null) {
  script+=`out+=${JSON.stringify(ejs.slice(index,match.index))};\n`;
  if(match[1] === '=' || match[1] === '-') script+=`out+=(${match[2]});\n`;
  else if(match[1] !== '#') script+=match[2]+'\n';
  index=match.index+match[0].length;
}
script+=`out+=${JSON.stringify(ejs.slice(index))};\nreturn out; }}; render`;
const render = vm.runInNewContext(script, {}, {filename:'views/summary.ejs',timeout:2500});
const model={
  year:2026,month:12,isClosed:false,isAdmin:false,include:()=>'',formatBRLFromCents:n=>'R$ '+(Number(n||0)/100).toFixed(2),formatDateBR:()=> '15/01/2027',unassigned:[],
  cardsPanel:[{card_id:7,card_name:'Cartão QA',logo_path:'/brand-mark.svg',due_date:'2027-01-15',computed_due_date:'2027-01-15',total_cents:1350056,paid_cents:1286931}],
  personPanel:[{person_id:2,person_name:'Maria QA',total_cents:4000,paid_cents:3000,manual_paid_cents:3000}],
  people:[{id:2,name:'Maria QA',phone:''}],cards:[{id:7,name:'Cartão QA'}],rows:[{person_id:2,card_id:7,total_cents:4000}]
};

test('8.0.4: Desktop follows financial hierarchy and updates all duplicated progress figures',()=>{
 const html=render(model);
 assert.match(html,/op-summary-desktop-eyebrow[^>]*>Visão consolidada/);
 assert.match(html,/class="op-summary-metrics"/);
 assert.match(html,/data-summary-progress-caption-desktop/);
 assert.match(html,/data-summary-desktop-paid/);
 assert.match(html,/data-summary-desktop-remaining/);
 assert.match(css,/body\.op-device-large \.op-summary-screen-v5 \.op-summary-metrics \{[\s\S]*?grid-template-columns: minmax\(0,2fr\) minmax\(0,3fr\)/);
 assert.match(css,/\.op-mobile-pro-balance-card__cash \{[\s\S]*?border-left: 1px solid var\(--ap-line\)/);
 for(const ref of ['data-summary-desktop-paid','data-summary-desktop-remaining','data-summary-progress-caption-desktop']) assert.ok(appJs.includes(ref));
});

test('8.0.4: corrected desktop table sizes, scrollbar, numeric alignment and no break',()=>{
 assert.match(css,/\.op-summary-scroll-shell \{ scrollbar-gutter: auto; \}/);
 assert.match(css,/op-summary-cards-col-paid \{ width: 23%; \}/);
 assert.match(css,/op-summary-people-col-paid \{ width: 30%; \}/);
 assert.match(css,/\.op-summary-edit-display \{[\s\S]*?width: 100%; position: relative; padding-right: 2\.25rem;/);
 assert.match(css,/data-summary-edit-value\] \{[\s\S]*?white-space: nowrap; overflow-wrap: normal/);
 assert.match(css,/\.op-summary-cards-table th:nth-child\(4\) \{ padding-right: calc\(\.65rem \+ 2\.25rem\); \}/);
 assert.match(css,/\.op-summary-people-table th:nth-child\(3\) \{ padding-right: calc\(1rem \+ 2\.25rem\); \}/);
});

test('8.0.4: labels updated without changing mobile grid, schema, or edit protocol',()=>{
 const html=render(model);
 for(const label of ['Total devido','Valor recebido','Falta receber','Compartilhar','Pessoa']) assert.ok(html.includes(label));
 const tableHeader = html.match(/op-summary-people-table[\s\S]*?<\/thead>/)[0];
 for (const removed of ['Já entrou','Ainda falta','Pagamento']) assert.ok(!tableHeader.includes(`>${removed}</th>`));
 assert.ok(css.includes("content: 'Valor recebido'"));
 assert.ok(css.includes("content: 'Falta receber'"));
 assert.match(mobileCss,/grid-template-areas: "card card" "bill remaining" "due paid" !important/);
 assert.match(mobileCss,/grid-template-areas: "person person" "total received" "\. remaining" !important/);
 assert.match(html,/data-summary-card-paid/);
 assert.match(html,/data-summary-person-paid/);
 assert.match(html,/data-summary-edit-save/);
 assert.match(html,/data-summary-edit-cancel/);
 assert.match(html,/data-summary-edit-reset/);
 const closed=render({...model,isClosed:true});
 assert.doesNotMatch(closed,/data-summary-edit-trigger/);
});

test('8.0.4: sharing preserves permissions and offers neutral fallback when WhatsApp is not available',()=>{
 const normal=render({...model,isAdmin:false,people:[{id:2,name:'Maria QA',phone:'5511988888888'}]});
 const adminWithPhone=render({...model,isAdmin:true,people:[{id:2,name:'Maria QA',phone:'5511988888888'}]});
 const adminWithoutPhone=render({...model,isAdmin:true,people:[{id:2,name:'Maria QA',phone:''}]});
 assert.match(normal,/href="\/share\/2026\/12\/2"/);
 assert.doesNotMatch(normal,/href="\/whatsapp\/2026\/12\/2"/);
 assert.match(adminWithPhone,/href="\/whatsapp\/2026\/12\/2"/);
 assert.match(adminWithPhone,/aria-label="Abrir envio pelo WhatsApp para Maria QA"/);
 assert.match(adminWithoutPhone,/href="\/share\/2026\/12\/2"/);
 assert.doesNotMatch(adminWithoutPhone,/href="\/whatsapp\/2026\/12\/2"/);
 assert.match(adminWithoutPhone,/aria-label="Abrir compartilhamento do resumo de Maria QA"/);
 assert.match(css,/\.op-summary-share-action:focus-visible/);
 assert.doesNotMatch(normal,/Próximo passo|Gerar resumo/);
});

test('8.0.4/8.0.5: release and PWA cache updated; reference financial view untouched by CSS changes',()=>{
 assert.equal(JSON.parse(read('package.json')).version,'8.0.35');
 assert.equal(JSON.parse(read('package-lock.json')).packages[''].version,'8.0.35');
 assert.match(sw,/v8\.0\.35-global-rich-select1/);
 assert.ok(oldBank.length>1000);
});

test('8.0.4: person thumbnails follow local photo, active linked account, initials and privacy rules', () => {
 const peopleWithLocal = [{id:2,name:'Maria Fernanda Souza',photo_url:'/uploads/person-local.png',linked_user_photo_url:'https://photos.example/linked.png',friendship_active:true,phone:''}];
 const personPanel = [{...model.personPanel[0],person_name:'Maria Fernanda Souza'}];
 const withLocal = render({...model,people:peopleWithLocal,personPanel});
 assert.equal((withLocal.match(/src="\/uploads\/person-local.png"/g)||[]).length,2);
 assert.doesNotMatch(withLocal,/src="https:\/\/photos\.example\/linked\.png"/);
 assert.equal((withLocal.match(/op-summary-person-avatar/g)||[]).length,2);
 assert.match(withLocal,/title="Maria Fernanda Souza"/);
 assert.equal((withLocal.match(/>Maria Fernanda<\/span>/g)||[]).length,2);
 assert.doesNotMatch(withLocal,/>Maria Fernanda Souza<\/span>/);
 const withActiveFriend = render({...model,people:[{...peopleWithLocal[0],photo_url:''}],personPanel});
 assert.equal((withActiveFriend.match(/src="https:\/\/photos\.example\/linked\.png"/g)||[]).length,2);
 const withInactiveFriend = render({...model,people:[{...peopleWithLocal[0],photo_url:'',friendship_active:false}],personPanel});
 assert.doesNotMatch(withInactiveFriend,/src="https:\/\/photos\.example\/linked\.png"/);
 assert.equal((withInactiveFriend.match(/>MF<\/span>/g)||[]).length,2);
 assert.match(css,/\.op-summary-person-identity__name \{[^}]*white-space: nowrap/);
 assert.match(css,/\.op-summary-distribution-person \.op-summary-person-identity__name \{[^}]*overflow: visible/);
 assert.match(mobileCss,/min-width: 12rem;[\s\S]*?max-width: none;/);
});
