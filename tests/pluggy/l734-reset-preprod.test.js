'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {migratePluggyAll}=require('../../src/pluggy/migrations');
const {run,argsOf}=require('../../scripts/reset-pluggy-preprod');

class DbCompat{
  constructor(file,opts){this.db=new DatabaseSync(file,opts);}
  prepare(...args){return this.db.prepare(...args);}
  exec(...args){return this.db.exec(...args);}
  pragma(sql,opts){
    if(/^foreign_keys\s*=/.test(sql)){this.db.exec('PRAGMA '+sql);return;}
    const rows=this.db.prepare('PRAGMA '+sql).all();
    return opts?.simple?Object.values(rows[0]||{})[0]:rows;
  }
  transaction(fn){return (...args)=>{this.db.exec('BEGIN');try{const r=fn(...args);this.db.exec('COMMIT');return r;}catch(e){this.db.exec('ROLLBACK');throw e;}};}
  async backup(file){this.db.exec(`VACUUM INTO '${String(file).replaceAll("'","''")}'`);}
  close(){this.db.close();}
}
function fixture(){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'acerttapay-reset-'));
  const file=path.join(dir,'app.db');
  const db=new DbCompat(file,{});
  db.exec(`
    CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT,email TEXT,status TEXT);
    INSERT INTO users VALUES(1,'Titular','user1@example.test','active'),(2,'Outro','user2@example.test','active');
    CREATE TABLE cards(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,close_day INTEGER,due_day INTEGER,holiday_scope TEXT,brand TEXT,created_at TEXT);
    INSERT INTO cards VALUES(1,1,'Cartao manual',1,5,12,NULL,'VISA','x'),(2,1,'Cartao vinculado Pluggy',1,7,14,NULL,'VISA','x'),(3,2,'Outro usuario',1,5,12,NULL,'VISA','x');
    CREATE TABLE people(id INTEGER PRIMARY KEY,user_id INTEGER,name TEXT,active INTEGER,is_owner INTEGER,status TEXT);
    CREATE TABLE imports(id INTEGER PRIMARY KEY,user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE transactions(id INTEGER PRIMARY KEY,user_id INTEGER,import_id INTEGER,card_id INTEGER,txn_date TEXT,description TEXT,amount_cents INTEGER,card_number TEXT,raw_json TEXT,due_month INTEGER,due_year INTEGER,parent_txn_id INTEGER,recurring_rule_id INTEGER,purchase_category_id INTEGER,created_at TEXT);
    CREATE TABLE allocations(id INTEGER PRIMARY KEY,user_id INTEGER,transaction_id INTEGER,person_id INTEGER,share_cents INTEGER,created_at TEXT);
    CREATE TABLE closed_months(user_id INTEGER,month INTEGER,year INTEGER);
    CREATE TABLE friendships(id INTEGER PRIMARY KEY,user_low_id INTEGER,user_high_id INTEGER,status TEXT,created_at TEXT,updated_at TEXT);
    CREATE TABLE person_app_links(owner_user_id INTEGER,person_id INTEGER,linked_user_id INTEGER,created_at TEXT);
    CREATE TABLE notifications(id INTEGER PRIMARY KEY,user_id INTEGER,type TEXT,title TEXT,body TEXT,href TEXT,related_type TEXT,related_id INTEGER,created_at TEXT);
    INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,due_month,due_year,created_at)
      VALUES(1,1,1,'2026-12-05','Manual preservada',1111,1,2027,'x'),(3,2,3,'2026-12-05','Outro usuario',3333,1,2027,'x');
  `);
  migratePluggyAll(db);
  db.prepare("INSERT INTO pluggy_credentials(user_id,client_id,encrypted_secret,enabled,created_at,updated_at) VALUES(1,'ID-NOVO','SEGREDO-CRIPTO',1,'x','x')").run();
  db.prepare("INSERT INTO pluggy_items(user_id,item_id,label,created_at,updated_at) VALUES(1,'ITEM-1','Inter','x','x')").run();
  db.prepare("INSERT INTO pluggy_account_links(user_id,item_id,account_id,card_id,updated_at) VALUES(1,'ITEM-1','ACCOUNT-1',2,'x')").run();
  db.prepare("INSERT INTO pluggy_transactions(user_id,item_id,account_id,transaction_id,description,amount_cents) VALUES(1,'ITEM-1','ACCOUNT-1','TX-1','Drogaria',8097)").run();
  db.prepare(`INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,due_month,due_year,raw_json,created_at)
    VALUES(2,1,2,'2026-12-05','Drogaria',8097,1,2027,'{"pluggy":true,"itemId":"ITEM-1","accountId":"ACCOUNT-1","transactionId":"TX-1"}','x')`).run();
  db.prepare(`INSERT INTO pluggy_financial_links
    (user_id,item_id,account_id,transaction_id,local_txn_id,state,bank_status,kind,source_digest,imported_at,updated_at)
    VALUES(1,'ITEM-1','ACCOUNT-1','TX-1',2,'active','PENDING','purchase','digest','x','x')`).run();
  db.prepare("INSERT INTO pluggy_installment_groups(user_id,item_id,account_id,total_installments,created_at,updated_at) VALUES(1,'ITEM-1','ACCOUNT-1',2,'x','x')").run();
  db.close();
  return {dir,file,cleanup:()=>fs.rmSync(dir,{recursive:true,force:true})};
}
const quiet={log(){}};
test('7.3.4 reset CLI exige escopo e confirmacao para operacao destrutiva',()=>{
  assert.deepEqual(argsOf(['--db','/tmp/test.db','--user-id','1','--include-shared']).includeshared,true);
  assert.throws(()=>argsOf(['--unknown']),/Opcao desconhecida/);
});
test('7.3.4 reset dry-run nao altera compras, cards ou credenciais',async()=>{
  const x=fixture();try{
    const before=fs.statSync(x.file).size;
    const out=await run({argv:['--db',x.file,'--user-id','1'],Database:DbCompat,log:quiet});
    assert.equal(out.mode,'dry-run');assert.equal(out.plan.activePurchases,1);
    assert.equal(out.plan.localManual,1);assert.equal(out.plan.localCards,2);
    assert.equal(fs.statSync(x.file).size,before);
    const db=new DbCompat(x.file,{readonly:true});
    assert.equal(db.prepare('SELECT COUNT(*) n FROM transactions').get().n,3);
    db.close();
  }finally{x.cleanup();}
});
test('7.3.4 reset apply exige backup e preserva cards manuais, compras manuais, outros usuarios e credenciais',async()=>{
  const x=fixture();try{
    const backup=path.join(x.dir,'backup.db');
    await assert.rejects(run({argv:['--db',x.file,'--user-id','1','--apply','--preprod','--confirm','ERRADO','--backup',backup],Database:DbCompat,log:quiet}),/confirm/);
    assert.equal(fs.existsSync(backup),false);
    const out=await run({argv:['--db',x.file,'--user-id','1','--apply','--preprod','--confirm','RESET-PLUGGY-1','--backup',backup],Database:DbCompat,log:quiet});
    assert.equal(out.mode,'apply');assert.equal(fs.existsSync(backup),true);
    const db=new DbCompat(x.file,{readonly:true});
    assert.deepEqual(db.prepare('SELECT id FROM transactions ORDER BY id').all().map(x=>x.id),[1,3]);
    assert.deepEqual(db.prepare('SELECT id FROM cards ORDER BY id').all().map(x=>x.id),[1,2,3]);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM pluggy_installment_groups').get().n,0);
    assert.equal(db.prepare('SELECT COUNT(*) n FROM pluggy_items WHERE user_id=1').get().n,0);
    assert.equal(db.prepare('SELECT encrypted_secret FROM pluggy_credentials WHERE user_id=1').get().encrypted_secret,'SEGREDO-CRIPTO');
    db.close();
    const old=new DbCompat(backup,{readonly:true});
    assert.equal(old.prepare('SELECT COUNT(*) n FROM transactions').get().n,3);
    old.close();
  }finally{x.cleanup();}
});
test('7.3.4 reset exige consentimento explicito para compartilhar impacto em outro usuario',async()=>{
  const x=fixture();try{
    const db=new DbCompat(x.file,{});
    db.prepare(`INSERT INTO pluggy_card_ending_shares
      (owner_user_id,recipient_user_id,owner_person_id,item_id,account_id,card_last4,local_card_id,card_label,status,created_at,updated_at)
      VALUES(1,2,1,'ITEM-1','ACCOUNT-1','1702',2,'Inter','accepted','x','x')`).run();
    db.close();
    const backup=path.join(x.dir,'backup.db');
    await assert.rejects(run({argv:['--db',x.file,'--user-id','1','--apply','--preprod','--confirm','RESET-PLUGGY-1','--backup',backup],Database:DbCompat,log:quiet}),/include-shared/);
    assert.equal(fs.existsSync(backup),false);
    const preview=await run({argv:['--db',x.file,'--user-id','1'],Database:DbCompat,log:quiet});
    assert.ok(preview.plan.crossUser>0);
    const result=await run({argv:['--db',x.file,'--user-id','1','--apply','--preprod','--confirm','RESET-PLUGGY-1','--backup',backup,'--include-shared'],Database:DbCompat,log:quiet});
    assert.equal(result.mode,'apply');
    const after=new DbCompat(x.file,{readonly:true});
    assert.equal(after.prepare('SELECT COUNT(*) n FROM pluggy_card_ending_shares').get().n,0);
    assert.equal(after.prepare('SELECT COUNT(*) n FROM transactions WHERE user_id=2').get().n,1);
    after.close();
  }finally{x.cleanup();}
});
