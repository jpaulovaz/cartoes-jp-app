'use strict';
// A standalone JS/EJS structural renderer: helps catch template syntax and
// missing locals without pretending to replace the real Express/EJS test on Odroid.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const VIEWS=path.resolve(__dirname,'../../views');
function escapeHtml(input) {
  return String(input==null?'':input).replace(/[&<>"']/g,c=>({
    '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
  }[c]));
}
function compile(source) {
  const matcher=/<%([=-]?)([\s\S]*?)%>/g;
  let cursor=0,output='let __text = "";\n',match;
  while((match=matcher.exec(source))!==null){
    output+='__text += '+JSON.stringify(source.slice(cursor,match.index))+';\n';
    if(match[1]==='=')output+='__text += __escape('+match[2]+');\n';
    else if(match[1]==='-')output+='__text += String('+match[2]+');\n';
    else output+=match[2]+'\n';
    cursor=matcher.lastIndex;
  }
  output+='__text += '+JSON.stringify(source.slice(cursor))+';\nreturn __text;';
  return new Function('__locals','include','__escape','with (__locals) {\n'+output+'\n}');
}
function render(file, locals={}, stack=[]) {
  const target=path.resolve(VIEWS,file.endsWith('.ejs')?file:file+'.ejs');
  if(!target.startsWith(VIEWS+path.sep)||!fs.existsSync(target)||stack.includes(target))
    throw Error('M2_TEMPLATE_INVALID');
  const compiled=compile(fs.readFileSync(target,'utf8'));
  return compiled(locals,(included,subLocals={})=>render(included,{...locals,...subLocals},[...stack,target]),escapeHtml);
}
const csrf='a'.repeat(64);
const common={mariadbOperational:true,opCsrf:csrf,user:{id:41,name:'Titular teste',email:'41@example.invalid'},
  opFlash:null,currentPath:'/cards',purchaseSharingCSRF:'',getCardBrandMeta:()=>({asset:'/card-brands/visa.svg',label:'Visa'}),
  cardBrandOptions:[{value:'visa',label:'Visa'}]};
const card={id:401,name:'Cartao de teste',active:1,visual_tone:2,visual_color:'',visual_color_style:'',
  close_day:10,due_day:20,display_due:'Dia 20',display_close:'Dia 10',effective_last4:'1001',
  masked_number:'XXXX XXXX XXXX 1001',display_brand:'visa',synthetic_card:false,pluggy_linked:false,
  close_is_dynamic:false,due_is_dynamic:false,available_limit_label:'',last4:'1001'};
function month() {
  return {summary:{receipts:{total:123456,paid:0,count:1},fixed:{total:25000,paid:0,count:1},
    variables:{total:1800,paid:0,count:1}},receipts:[],variables:[],fixed:[],isClosed:false};
}
test('M2 actual cards EJS code compiles and renders with operational session CSRF',()=>{
  const html=render('cards',{...common,cards:[card]});
  assert.match(html,/Cartao de teste/);
  assert.match(html,/mariadb-operational\.css/);
  assert.match(html,/data-wallet-root/);
  assert.match(html,/name="_csrf" value="a{64}"/);
  assert.match(html,/action="\/cards\/401\/toggle"/);
  assert.match(html,/name="confirm" value="remove"/);
  assert.doesNotMatch(html,/action="\/sharing\/cards\/mapping"/);
  assert.match(html,/ap-mdb-labstrip/);
});
test('M2 operational EJS dashboard renders exact cents and never displays credentials',()=>{
  const html=render('mariadb-operational-home',{...common,currentPath:'/',selected:'2026-12',
    cards:[card],monthly:month(),transactions:[{id:501,description:'Compra teste',amount_cents:'10001',due_month:12,due_year:2026}],
    notifications:[{title:'Aviso teste',created_at:'2026-12-24'}],
    money:c=>{const n=BigInt(c),a=n<0n?-n:n;return `${n<0n?'-':''}R$ ${a/100n},${String(a%100n).padStart(2,'0')}`;}});
  assert.match(html,/R\$ 1234,56/);
  assert.match(html,/R\$ 100,01/);
  for(const route of ['/cards','/finance/receipt','/finance/variable','/finance/fixed/create','/purchases'])
    assert.ok(html.includes(route),route);
  assert.doesNotMatch(html,/action="\/sharing/);
});
test('M2 isolated login page accepts synthetic identities or OAuth but not both',()=>{
  const fixture=render('mariadb-operational-login',{syntheticAccess:true});
  assert.match(fixture,/action="\/lab\/fixture-login"/);
  assert.doesNotMatch(fixture,/href="\/auth\/google"/);
  const oauth=render('mariadb-operational-login',{syntheticAccess:false});
  assert.match(oauth,/href="\/auth\/google"/);
  assert.doesNotMatch(oauth,/action="\/lab\/fixture-login"/);
});
test('M2 operational purchase details and guarded error views compile',()=>{
  const details=render('mariadb-operational-purchase',{...common,
    purchase:{id:501,card_id:401,description:'Teste',amount_cents:101n,due_month:12,due_year:2026,
      allocations:[{person_id:51,share_cents:101n}]},money:c=>String(c)+' cents'});
  assert.match(details,/Teste/);
  assert.match(details,/101 cents/);
  const err=render('mariadb-operational-error',{...common,message:'Falha de operacao'});
  assert.match(err,/Falha de operacao/);
  assert.doesNotMatch(err,/SELECT.*FROM/);
});
test('M2B sharing view renders two separate user-facing decisions without leaking JSON/SQL',()=>{
  const eligible=[{id:501n,description:'Compra permitida',parent_txn_id:null,has_children:0,
    due_month:12,due_year:2026,linked_user_id:42n,recipient_name:'Destinatario ficticio',share_cents:'5000'},
    {id:602n,description:'Familia (02/03)',parent_txn_id:601n,has_children:0,
    due_month:2,due_year:2027,linked_user_id:42n,recipient_name:'Destinatario ficticio',share_cents:'5002'}];
  const out=render('mariadb-operational-sharing',{...common,currentPath:'/sharing',eligible,
    outgoing:[{id:88n,description:'Compra enviada',counterpart_name:'Destinatario',share_cents:'5000',
      state:'contested',due_month:12,due_year:2026}],
    incoming:[{id:99n,description:'Compra recebida',counterpart_name:'Titular',share_cents:'5000',
      state:'duplicate_pending',due_month:12,due_year:2026,candidates:[{id:91}]}],
    events:[{event_type:'contested',created_at:'2026-12-24T10:00:00Z'}],
    money:c=>String(c)+' centavos'});
  for(const endpoint of ['/sharing/one','/sharing/family','/sharing/88/respond',
    '/sharing/99/duplicate'])assert.ok(out.includes('action="'+endpoint+'"'),endpoint);
  assert.doesNotMatch(out,/action="\/sharing\/99\/contest"/);
  assert.match(out,/value="501:42"/);
  assert.match(out,/value="602:42:601"/);
  assert.match(out,/value="a{64}"/);
  assert.match(out,/91/);
  assert.doesNotMatch(out,/SELECT \* FROM|BANK_SECRET/);
  const contest=render('mariadb-operational-sharing',{...common,currentPath:'/sharing',
    eligible:[],outgoing:[],incoming:[{id:55,description:'Recebida',counterpart_name:'Titular',share_cents:'5000',
      due_month:12,due_year:2026,state:'active',candidates:[]}],events:[],money:String});
  assert.match(contest,/action="\/sharing\/55\/contest"/);
  assert.doesNotMatch(contest,/action="\/sharing\/55\/respond"/);
});

test('M2C Pluggy EJS escapes institution descriptions and renders exact cents without a sync action',()=>{
  const html=render('mariadb-operational-pluggy',{...common,currentPath:'/pluggy/items/item-demo-41',
    currentItem:{item_id:'item-demo-41',institution_name:'Banco <script>private</script>',
      remote_status:'UPDATED',consent_expires_at:null},
    items:[{item_id:'item-demo-41',institution_name:'Banco de teste',accounts_count:1n,
      transactions_count:1n,bills_count:1n,remote_status:'UPDATED',last_checked_at:null}],
    due:[{item_id:'item-demo-41',label:'Banco de teste',next_sync_at:'2026-12-23T10:00:00Z'}],
    accounts:[{account_id:'acc1',name:'Cartao ficticio',last4:'4589',brand:'visa',account_status:'ACTIVE',
      available_credit_limit_cents:'123456'}],
    bankAccounts:[{account_id:'bank1',name:'Conta ficticia',number_last4:'3481',enabled:1,
      balance_cents:'187651'}],
    transactions:[{transaction_id:'txn1',description:'Compra teste',amount_cents:'-2199',status:'POSTED',
      category_name:'Alimentacao',transaction_date:'2026-12-21'}],
    bankTransactions:[{transaction_id:'txn2',description:'Deposito de teste',amount_cents:'3255',
      category_name:'Recebimento'}],
    bills:[{bill_id:'bill1',due_date:'2027-01-10',closing_date:'2026-12-31',total_cents:'2199'}],
    webhookEvents:[],runs:[{status:'COMPLETED',started_at:'2026-12-22',finished_at:'2026-12-22',
      accounts_count:1,transactions_count:1,bills_count:1}],money:require('../../src/services/mariadbOperationalPresentation.service').money});
  assert.match(html,/R\$ 1\.234,56/);
  assert.match(html,/-R\$ 21,99/);
  assert.match(html,/R\$ 1\.876,51/);
  assert.match(html,/R\$ 32,55/);
  assert.doesNotMatch(html,/<script>private<\/script>/);
  assert.match(html,/Banco &lt;script&gt;private&lt;\/script&gt;/);
  assert.match(html,/href="\/pluggy\/items\/item-demo-41"/);
  assert.doesNotMatch(html,/action="\/pluggy|name="clientSecret"|name="api_key"/);
});
