'use strict';


const test = require('node:test');


const assert = require('node:assert/strict');


const fs = require('node:fs');


const path = require('node:path');


const vm = require('node:vm');





const root = path.resolve(__dirname, '../..');


const read = relative => fs.readFileSync(path.join(root, relative), 'utf8');


const footer = read('views/partials/footer.ejs');


const partial = read('views/partials/mobile-global-purchase.ejs');


const css = read('public/rebrand.css');


const js = read('public/app.js');


const runtime = read('server.runtime.js');





function registeredRoutes() {


  const start = runtime.indexOf('app.get("/txn/manual/options", ensureAuthenticated,');


  const end = runtime.indexOf('app.post("/recurring/:id/state", ensureAuthenticated,', start);


  assert.ok(start > 0 && end > start, 'the scoped options and manual endpoints exist');


  const handlers = new Map();


  const changes = [];


  const settings = { closed: false, blockCard: false, notices: 0 };


  let nextId = 200;


  const fakeDb = {


    prepare(sql) {


      const query = String(sql);


      return {


        get(...args) {


          if (query.includes('FROM cards c')) {


            if (settings.blockCard || args[0] !== 2 || args[1] !== 1) return undefined;


            return { id:2, close_day:25, due_day:3 };


          }


          throw new Error('Unexpected read: ' + query);


        },


        all(user) {


          if (query.includes('FROM people WHERE user_id = ?')) {


            assert.equal(user, 1);


            return [{id:10}];


          }


          throw new Error('Unexpected list: ' + query);


        },


        run(...args) {


          if (!query.includes('INSERT INTO')) throw new Error('Unexpected write: ' + query);


          changes.push({query, args});


          return {lastInsertRowid: nextId++};


        }


      };


    },


    transaction(cb) { return cb; }


  };


  const ctx = {


    app: {


      get:(route,_auth,handler)=>handlers.set('GET '+route,handler),


      post:(route,_auth,handler)=>handlers.set('POST '+route,handler)


    },


    ensureAuthenticated:()=>{},


    setNoStoreHeaders:res=>{res.noStore = true;},


    getActiveCards:user=>{ assert.equal(user,1);return [{id:2,name:'Black',brand:'visa',last4:'1234',close_day:25,due_day:3}]; },

    getCardBrandMeta:brand=>brand==='visa'?{asset:'/card-brands/visa.svg',label:'Visa'}:null,


    getPurchaseCategories:user=>{ assert.equal(user,1);return [{id:12,name:'Mercado'}]; },


    db: fakeDb,


    wantsJsonErrorResponse:req=>String(req.get('accept')).includes('application/json'),


    resolvePurchaseCategorySelection:(_user,id)=>id ? Number(id) : null,


    centsFromPtBrMoney:value=>Math.round(Number(String(value).replace(/\./g,'').replace(',','.')) * 100),


    resolveFirstDueMonth:({firstDue})=>firstDue,


    getInstallmentMonths:(year,month,n)=>Array.from({length:n},(_,i)=>({year:year + Math.floor((month+i-1)/12), month:(month+i-1)%12+1})),


    isMonthClosed:()=>settings.closed,


    getOwnerPerson:()=>({id:10}),


    queueUnassignedPurchaseDiscovery:()=>{settings.notices++;},


    redirectBackOr:(_req,fallback)=>fallback,


    setFlash:()=>{},


    monthLabel:(month,year)=>`${month}/${year}`,


    nowIso:()=> '2026-12-20T00:00:00Z',


    handleFriendlyErrorResponse:(req,res,e)=>res.status(500).json({ok:false,message:e.message}),


    Number, String, parseInt, isNaN, Math, Array


  };


  vm.runInNewContext(runtime.slice(start,end), ctx, {timeout:2000});


  return { handlers, changes, settings };


}


function request(accept='application/json', userId=1, body={}) {


  return { user:{id:userId}, get:header=>header.toLowerCase()==='accept'?accept:'', session:{},


    body:{date:'2026-12-20',description:'Compra teste',amount:'100,01',card_id:'2',first_due:'2027-01',installments:'2',assign_to_owner:'1',...body}


  };


}


function response() {


  return { code:200, data:null, to:null, status(n){this.code=n;return this;},json(data){this.data=data;return this;}, redirect(url){this.to=url;return this;} };


}





test('8.0.30: shared bottom navigation has exactly four destinations and a central raised purchase button', () => {


  const nav = footer.slice(footer.indexOf('<nav class="op-bottom-nav'),footer.indexOf('</nav>')+6);


  const positions = ['data-nav-key="painel"','data-nav-key="month"','data-global-purchase-open','data-nav-key="cards-overview"','data-mobile-more-open'];


  let last=-1;


  for (const marker of positions) {const idx=nav.indexOf(marker); assert.ok(idx>last,`navigation order: ${marker}`);last=idx;}


  assert.match(nav,/aria-label="Nova compra"/);


  assert.match(nav,/op-bottom-nav__quick-add/);


  assert.match(nav,/M12 4v16M4 12h16/);


  assert.match(nav,/cy="5"/);


  assert.match(nav,/cy="12"/);


  assert.match(nav,/cy="19"/);


  assert.match(footer,/<%- include\("mobile-global-purchase"\) %>/);


  assert.match(footer,/href="\/summary\//);


  assert.match(footer,/href="\/people"/);


  assert.match(css,/mask: radial-gradient\(circle 39px at 50% 6px/);


  assert.match(css,/grid-template-columns: repeat\(5, minmax\(0, 1fr\)\)/);


});





test('8.0.30: only Mobile hides old purchase entry points; Desktop retains existing forms', () => {


  for (const rel of ['views/month.ejs','views/home.ejs','views/detalhamento.ejs']) {


    assert.match(read(rel),/data-manual-modal-open/);


    // Since 8.3.5 all three Desktop pages reuse the same purchase form.
    assert.match(read(rel),/include\('partials\/manual-purchase-desktop'/);


  }


  assert.match(read('views/partials/manual-purchase-desktop.ejs'),/action="\/txn\/manual" method="POST"/);

  assert.match(css,/body\.op-rebrand-v73\.op-device-phone \[data-manual-modal-open\]/);


  assert.match(css,/body\.op-rebrand-v73\.op-device-phone \.op-month-ledger-new-purchase/);


  assert.match(css,/body:not\(\.op-device-phone\) \.op-global-purchase/);


  assert.match(partial,/data-global-purchase-form/);


  assert.match(partial,/data-auto-first-due-form/);


  assert.match(partial,/data-local-draft-flow="manual_purchase"/);


  for (const name of ['date','card_id','amount','installments','first_due','description','purchase_category_id','assign_to_owner','is_recurring']) {


    assert.ok(partial.includes(`name="${name}"`), `global purchase field ${name}`);


  }


  assert.match(js,/function setupGlobalManualPurchaseModal\(\)/);


  assert.match(js,/fetch\('\/txn\/manual\/options'/);


  assert.match(js,/redirect: 'manual'/);


  assert.match(js,/window\.dispatchEvent\(new CustomEvent\('op:manual-purchase-created'/);


  assert.match(js,/clearManualPurchaseDraftRecord\(\)/);


});





test('8.0.30: manual options are authenticated, scoped and only returned to the requesting user', () => {


  const {handlers}=registeredRoutes();


  const req=request();const res=response();


  handlers.get('GET /txn/manual/options')(req,res);


  assert.equal(res.noStore,true);


  assert.equal(res.data.ok,true);


  assert.equal(res.data.cards.length,1);


  assert.equal(res.data.cards[0].name,'Black');
  assert.equal(res.data.cards[0].brand_asset,'/card-brands/visa.svg');
  assert.equal(res.data.cards[0].last4,'1234');


  assert.equal(res.data.categories[0].name,'Mercado');


  assert.deepEqual(Object.keys(res.data.cards[0]).sort(),['brand_asset','brand_label','close_day','due_day','id','last4','name']);


});





test('8.0.30: async save keeps 2 installments and allocated cents identical to Desktop backend', () => {


  const {handlers,changes,settings}=registeredRoutes();


  const jsonReq=request();const jsonRes=response();


  handlers.get('POST /txn/manual')(jsonReq,jsonRes);


  assert.equal(jsonRes.code,200);


  assert.equal(jsonRes.data.ok,true);


  assert.deepEqual({year:jsonRes.data.competence.year,month:jsonRes.data.competence.month},{year:2027,month:1});


  assert.equal(jsonRes.to,null);


  assert.equal(settings.notices,1);


  const txns = changes.filter(c=>c.query.includes('INSERT INTO transactions'));


  const shares=changes.filter(c=>c.query.includes('INSERT INTO allocations'));


  assert.equal(txns.length,2);


  assert.equal(shares.length,2);


  assert.deepEqual(txns.map(c=>c.args[4]),[5000,5001]);


  assert.deepEqual(shares.map(c=>c.args[3]),[5000,5001]);


  assert.deepEqual(txns.map(c=>c.args.slice(5,7)).map(a=>Array.from(a)),[[1,2027],[2,2027]]);


  assert.equal(jsonReq.session.manualPurchaseDraftClearRequested,undefined);


  const regularReq=request('text/html');const regularRes=response();


  handlers.get('POST /txn/manual')(regularReq,regularRes);


  assert.equal(regularRes.to,'/month/2027/1');


  assert.equal(regularReq.session.manualPurchaseDraftClearRequested,'1');


  assert.equal(changes.filter(c=>c.query.includes('INSERT INTO transactions')).length,4);


});





test('8.0.30: async purchase rejects disabled card, closed month and recurring installments without writes', () => {


  const {handlers,changes,settings}=registeredRoutes();


  const save=handlers.get('POST /txn/manual');


  settings.blockCard=true;


  const invalid=response();save(request(),invalid);


  assert.equal(invalid.code,400);assert.equal(invalid.data.ok,false);


  assert.match(invalid.data.message,/Cartão/);


  settings.blockCard=false;settings.closed=true;


  const closed=response();save(request(),closed);


  assert.equal(closed.code,400);assert.match(closed.data.message,/fechado/);


  settings.closed=false;


  const repeat=response();save(request('application/json',1,{is_recurring:'1'}),repeat);


  assert.equal(repeat.code,400);assert.match(repeat.data.message,/1 parcela/);


  assert.equal(changes.length,0);


  assert.equal(settings.notices,0);


});





test('8.0.30: release metadata, PWA cache and documentation are consistent', () => {


  const pkg=JSON.parse(read('package.json'));


  const lock=JSON.parse(read('package-lock.json'));


  assert.equal(pkg.version,'8.0.50');


  assert.equal(lock.version,'8.0.50');


  assert.equal(lock.packages[''].version,'8.0.50');


  assert.match(read('public/sw.js'),/v8\.0\.50-settings-prototype-complete1/);


  assert.ok(fs.existsSync(path.join(root,'docs/releases/8.0.30.md')));


});


