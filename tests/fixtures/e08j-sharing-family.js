'use strict';
// E08-J: somente dados inventados em SQLite :memory:; motor declarado MariaDB
// para testar o mesmo contrato assincrono do adaptador, sem rede nem banco real.
const { DatabaseSync } = require('node:sqlite');
const { SQL } = require('./e08i-tables');
const { createPurchaseSharingAsyncService } = require('../../src/services/purchaseSharingAsync.service');
const MONTHS = [[1,2027],[2,2027],[3,2027]];
const amounts = [10001,10001,10005];
const shares = [5002,5002,5003];
function setup({failedNotificationAt=0}={}) {
  const db = new DatabaseSync(':memory:');db.exec(SQL);
  const run=(sql,...p)=>db.prepare(sql).run(...p);
  const one=(sql,...p)=>db.prepare(sql).get(...p)||null;
  const all=(sql,...p)=>db.prepare(sql).all(...p);
  for(const id of [11,22,33])run('INSERT INTO users(id,name,email) VALUES(?,?,?)',id,`Ficticio ${id}`,`${id}@example.invalid`);
  run("INSERT INTO cards(id,user_id,name,due_day,close_day,holiday_scope,last4) VALUES(101,11,'Origem',20,10,'BR','9911')");
  run("INSERT INTO cards(id,user_id,name,due_day,close_day,holiday_scope,last4) VALUES(202,22,'Destino',15,7,'BR','7722')");
  for(const [id,owner,self] of [[1,11,1],[2,11,0],[3,22,1],[4,33,1]])
    run('INSERT INTO people(id,user_id,name,active,is_owner,profile_kind) VALUES(?,?,?,1,?,?)',id,owner,`Pessoa ${id}`,self,self?'self':'contact');
  run("INSERT INTO friendships(id,user_low_id,user_high_id,status) VALUES(1,11,22,'active')");
  run('INSERT INTO person_app_links(id,owner_user_id,person_id,linked_user_id) VALUES(1,11,2,22)');
  run("INSERT INTO purchase_categories(id,user_id,name,normalized_name,kind) VALUES(71,11,'Alimentação','alimentacao','custom')");
  MONTHS.forEach(([month,year],i)=>{
    run(`INSERT INTO transactions(id,user_id,card_id,txn_date,description,amount_cents,due_month,due_year,
      parent_txn_id,purchase_category_id,created_at)
      VALUES(?,11,101,'2026-12-09',?,?,?,?,?,71,'2026-12-24T00:00:00.000Z')`,
      501+i,`Compra familiar (${String(i+1).padStart(2,'0')}/03)`,amounts[i],month,year,i===0?null:501);
    run('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents) VALUES(11,?,?,?)',501+i,1,amounts[i]-shares[i]);
    run('INSERT INTO allocations(user_id,transaction_id,person_id,share_cents) VALUES(11,?,?,?)',501+i,2,shares[i]);
  });
  let committed=0,rolledBack=0,notifications=0;
  function connection(){return {
    queryOne:async(q,p=[])=>one(q.replace(/\s+FOR UPDATE\b/gi,''),...p),
    queryAll:async(q,p=[])=>all(q.replace(/\s+FOR UPDATE\b/gi,''),...p),
    execute:async(q,p=[])=>{
      if(q.includes('INSERT INTO notifications')){
        notifications++;
        if(failedNotificationAt&&notifications===failedNotificationAt)throw Error('E08J_SIMULATED_NOTIFICATION_FAILURE');
      }
      const out=run(q.replace(/\s+FOR UPDATE\b/gi,''),...p);
      return {changes:out.changes,lastInsertRowid:out.lastInsertRowid};
    }
  };}
  const persistence={engine:'mariadb',capabilities:{asyncTransactions:true},...connection(),withTransaction:async(fn)=>{
    db.exec('BEGIN IMMEDIATE');
    try {const value=await fn(connection());db.exec('COMMIT');committed++;return value;}
    catch(err){db.exec('ROLLBACK');rolledBack++;throw err;}
  }};
  const service=createPurchaseSharingAsyncService({persistence,now:()=> '2026-12-24T00:00:00.000Z',
    dueDate:({year,month,dueDay})=>`${year}-${String(month).padStart(2,'0')}-${String(dueDay).padStart(2,'0')}`});
  return {db,run,one,all,service,persistence,close:()=>db.close(),stats:()=>({committed,rolledBack,notifications})};
}
module.exports={setup,MONTHS,amounts,shares};
