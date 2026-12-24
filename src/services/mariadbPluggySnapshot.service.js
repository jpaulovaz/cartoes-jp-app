'use strict';
// M2-D: complete, already-collected Pluggy snapshots. MariaDB only; no API,
// scheduling, source deletions, financial imports, local category mutation,
// engine switch or startup hook. All mutations are one pinned transaction.
const {assertPersistenceContract}=require('../persistence/contracts');
const {requireAsyncTransactionSupport}=require('../persistence/transactionPolicy');
const {positiveId}=require('../repositories/mariadbOperationalAuth.repository');
const {pluggyItemId}=require('../repositories/mariadbOperationalPluggy.repository');
const {runId}=require('./mariadbPluggyJobLease.service');

const MAX_CENTS=9223372036854775807n;
function cents(value,{nullable=false}={}) {
  if(value===null && nullable)return null;
  const text=typeof value==='bigint'?value.toString():typeof value==='string'?value:'';
  if(!/^-?(?:0|[1-9]\d{0,18})$/.test(text)||text==='-0'||
    (text[0]==='-'?-BigInt(text):BigInt(text))>MAX_CENTS)
    throw Error('M2D_MONEY_CENTS_INVALID');
  return BigInt(text);
}
function safeId(value,label) {
  const text=String(value??'');
  if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/.test(text))throw Error('M2D_'+label+'_INVALID');
  return text;
}
function clean(value,max,{empty=true}={}) {
  if(value==null)return '';
  if(typeof value!=='string'||value.length>max*4)throw Error('M2D_TEXT_INVALID');
  const text=value.replace(/[\u0000-\u001f\u007f]/g,' ').trim();
  if(text.length>max||(!empty&&!text))throw Error('M2D_TEXT_INVALID');
  return text;
}
function date(value,{nullable=false}={}) {
  if(value==null && nullable)return null;
  if(typeof value!=='string'||!/^\d{4}-(?:0[1-9]|1[0-2])-(?:0[1-9]|[12]\d|3[01])$/.test(value)||
    Number.isNaN(Date.parse(value+'T00:00:00Z')) || new Date(value+'T00:00:00Z').toISOString().slice(0,10)!==value)
    throw Error('M2D_DATE_INVALID');
  return value;
}
function iso(value) {
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)||
    Number.isNaN(Date.parse(value)))throw Error('M2D_TIMESTAMP_INVALID');
  return value;
}
function list(value,name,max) {
  if(!Array.isArray(value)||value.length>max)throw Error('M2D_'+name+'_INVALID');
  return value;
}
function installmentPart(value) {
  if(value==null)return null;
  if(!Number.isSafeInteger(value)||value<1||value>120)throw Error('M2F_INSTALLMENT_INVALID');
  return value;
}
function verifyUnique(rows,key) {
  const seen=new Set();
  for(const row of rows) {
    const identity=key(row);
    if(seen.has(identity))throw Error('M2D_DUPLICATE_SNAPSHOT_ID');
    seen.add(identity);
  }
}
function parseSnapshot(raw) {
  if(!raw||Object.getPrototypeOf(raw)!==Object.prototype||raw.complete!==true||
    !Number.isInteger(raw.pagesCount)||raw.pagesCount<1||raw.pagesCount>1000)
    throw Error('M2D_COMPLETE_SNAPSHOT_REQUIRED');
  const cardAccounts=list(raw.cardAccounts,'CARD_ACCOUNTS',100).map(a=>({
    id:safeId(a?.id,'ACCOUNT_ID'),name:clean(a.name,100),last4:clean(a.last4||'',4),
    brand:clean(a.brand||'',50),status:clean(a.status||'',40),
    availableCreditLimitCents:cents(a.availableCreditLimitCents,{nullable:true})
  }));
  const bankAccounts=list(raw.bankAccounts,'BANK_ACCOUNTS',100).map(a=>({
    id:safeId(a?.id,'ACCOUNT_ID'),name:clean(a.name,100),
    last4:clean(a.last4||'',4),balanceCents:cents(a.balanceCents,{nullable:true})
  }));
  const accounts=new Set(cardAccounts.map(a=>a.id));
  const banks=new Set(bankAccounts.map(a=>a.id));
  const bills=list(raw.bills,'BILLS',1000).map(b=>({
    id:safeId(b?.id,'BILL_ID'),accountId:safeId(b?.accountId,'ACCOUNT_ID'),
    dueDate:date(b.dueDate,{nullable:true}),closingDate:date(b.closingDate,{nullable:true}),
    totalCents:cents(b.totalCents,{nullable:true})
  }));
  const transactions=list(raw.transactions,'TRANSACTIONS',5000).map(t=>({
    id:safeId(t?.id,'TRANSACTION_ID'),accountId:safeId(t?.accountId,'ACCOUNT_ID'),
    transactionDate:date(t.transactionDate,{nullable:true}),
    amountCents:cents(t.amountCents),description:clean(t.description||'',250),
    type:clean(t.type||'',20),status:clean(t.status||'',20),
    categoryName:clean(t.categoryName||'',120),categoryId:clean(t.categoryId||'',40),
    operationType:clean(t.operationType||'',80),cardLast4:clean(t.cardLast4||'',4),
    billId:t.billId==null?null:safeId(t.billId,'BILL_ID'),
    installmentNumber:installmentPart(t.installmentNumber),
    totalInstallments:installmentPart(t.totalInstallments),
    purchaseDate:date(t.purchaseDate,{nullable:true}),
    forecastMonth:t.forecastMonth==null?null:(/^\d{4}-(?:0[1-9]|1[0-2])$/.test(t.forecastMonth)?t.forecastMonth:(()=>{throw Error('M2D_MONTH_INVALID');})())
  }));
  const bankTransactions=list(raw.bankTransactions,'BANK_TRANSACTIONS',5000).map(t=>({
    id:safeId(t?.id,'TRANSACTION_ID'),accountId:safeId(t?.accountId,'ACCOUNT_ID'),
    transactionDate:date(t.transactionDate),
    amountCents:cents(t.amountCents),description:clean(t.description||'',250),
    type:clean(t.type||'',30),status:clean(t.status||'',30),
    categoryName:clean(t.categoryName||'',120),categoryId:clean(t.categoryId||'',40)
  }));
  for(const a of [...cardAccounts,...bankAccounts]) {
    if(a.last4&&!/^\d{4}$/.test(a.last4))throw Error('M2D_LAST4_INVALID');
  }
  for(const t of transactions) {
    if(t.cardLast4 && !/^\d{4}$/.test(t.cardLast4))throw Error('M2F_LAST4_INVALID');
    if(t.installmentNumber!=null && t.totalInstallments!=null &&
       t.installmentNumber>t.totalInstallments)throw Error('M2F_INSTALLMENT_INVALID');
  }
  for(const b of [...bills,...transactions])if(!accounts.has(b.accountId))throw Error('M2D_CARD_ACCOUNT_MISSING');
  for(const t of bankTransactions)if(!banks.has(t.accountId))throw Error('M2D_BANK_ACCOUNT_MISSING');
  verifyUnique(cardAccounts,a=>a.id);
  verifyUnique(bankAccounts,a=>a.id);
  verifyUnique(bills,b=>b.accountId+'\u0000'+b.id);
  verifyUnique(transactions,t=>t.accountId+'\u0000'+t.id);
  verifyUnique(bankTransactions,t=>t.accountId+'\u0000'+t.id);
  return Object.freeze({cardAccounts,bankAccounts,bills,transactions,bankTransactions,pagesCount:raw.pagesCount});
}
function confirmed(result) {
  const n=Number(result?.changes);
  if(!Number.isInteger(n)||n<0||n>2)throw Error('M2D_SQL_WRITE_UNCONFIRMED');
}
function createMariaDbPluggySnapshotService({persistence,clock=()=>new Date().toISOString()}={}) {
  const db=assertPersistenceContract(persistence);
  if(db.engine!=='mariadb')throw Error('M2D_MARIADB_REQUIRED');
  requireAsyncTransactionSupport(db);
  return Object.freeze({
    async commit(userId,itemId,runIdValue,snapshot) {
      // Validate the *entire* collected snapshot before opening a transaction.
      const uid=positiveId(userId),iid=pluggyItemId(itemId),rid=runId(runIdValue);
      const parsed=parseSnapshot(snapshot),now=iso(clock());
      return db.withTransaction(async tx=>{
        const item=await tx.queryOne(`SELECT item_id FROM pluggy_items
          WHERE user_id=? AND item_id=? FOR UPDATE`,[uid,iid]);
        if(!item)throw Error('M2D_ITEM_NOT_FOUND');
        const run=await tx.queryOne(`SELECT id,status FROM pluggy_sync_runs
          WHERE id=? AND user_id=? AND item_id=? FOR UPDATE`,[rid,uid,iid]);
        if(!run)throw Error('M2D_RUN_NOT_FOUND');
        if(run.status==='SUCCESS')return {applied:false,reason:'already_completed'};
        if(run.status!=='RUNNING')throw Error('M2D_RUN_NOT_RUNNING');
        for(const a of parsed.cardAccounts)confirmed(await tx.execute(`INSERT INTO pluggy_accounts
          (user_id,item_id,account_id,name,last4,brand,account_status,available_credit_limit_cents)
          VALUES (?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE
          name=VALUES(name),last4=VALUES(last4),brand=VALUES(brand),
          account_status=VALUES(account_status),available_credit_limit_cents=VALUES(available_credit_limit_cents)`,
          [uid,iid,a.id,a.name,a.last4,a.brand,a.status,a.availableCreditLimitCents]));
        for(const a of parsed.bankAccounts)confirmed(await tx.execute(`INSERT INTO pluggy_bank_accounts
          (user_id,item_id,account_id,name,number_last4,balance_cents,
           first_discovered_at,last_discovered_at,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE
          name=VALUES(name),number_last4=VALUES(number_last4),balance_cents=VALUES(balance_cents),
          last_discovered_at=VALUES(last_discovered_at),updated_at=VALUES(updated_at)`,
          [uid,iid,a.id,a.name,a.last4,a.balanceCents,now,now,now,now]));
        for(const b of parsed.bills)confirmed(await tx.execute(`INSERT INTO pluggy_bills
          (user_id,item_id,account_id,bill_id,due_date,closing_date,total_cents)
          VALUES (?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE
          due_date=VALUES(due_date),closing_date=VALUES(closing_date),total_cents=VALUES(total_cents)`,
          [uid,iid,b.accountId,b.id,b.dueDate,b.closingDate,b.totalCents]));
        for(const t of parsed.transactions)confirmed(await tx.execute(`INSERT INTO pluggy_transactions
          (user_id,item_id,account_id,transaction_id,transaction_date,description,amount_cents,
            type,status,category_name,category_id,forecast_month,
            operation_type,card_last4,bill_id,installment_number,total_installments,purchase_date)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE
          transaction_date=VALUES(transaction_date),description=VALUES(description),
          amount_cents=VALUES(amount_cents),type=VALUES(type),status=VALUES(status),
          operation_type=VALUES(operation_type),card_last4=VALUES(card_last4),
          bill_id=VALUES(bill_id),installment_number=VALUES(installment_number),
          total_installments=VALUES(total_installments),purchase_date=VALUES(purchase_date),
          category_name=CASE WHEN VALUES(category_name)<>'' THEN VALUES(category_name)
            ELSE category_name END,
          category_id=CASE WHEN VALUES(category_id)<>'' THEN VALUES(category_id)
            ELSE category_id END,forecast_month=VALUES(forecast_month)`,
          [uid,iid,t.accountId,t.id,t.transactionDate,t.description,t.amountCents,
            t.type,t.status,t.categoryName,t.categoryId,t.forecastMonth,
            t.operationType,t.cardLast4,t.billId,t.installmentNumber,t.totalInstallments,t.purchaseDate]));
        for(const t of parsed.bankTransactions)confirmed(await tx.execute(`INSERT INTO pluggy_bank_transactions
          (user_id,item_id,account_id,transaction_id,transaction_date,description,amount_cents,
            type,status,category_name,category_id,first_seen_at,last_seen_at,created_at,updated_at)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?) ON DUPLICATE KEY UPDATE
          transaction_date=VALUES(transaction_date),description=VALUES(description),
          amount_cents=VALUES(amount_cents),type=VALUES(type),status=VALUES(status),
          category_name=CASE WHEN VALUES(category_name)<>'' THEN VALUES(category_name)
            ELSE category_name END,
          category_id=CASE WHEN VALUES(category_id)<>'' THEN VALUES(category_id)
            ELSE category_id END,last_seen_at=VALUES(last_seen_at),updated_at=VALUES(updated_at)`,
          [uid,iid,t.accountId,t.id,t.transactionDate,t.description,t.amountCents,
            t.type,t.status,t.categoryName,t.categoryId,now,now,now,now]));
        const counts={accounts:parsed.cardAccounts.length+parsed.bankAccounts.length,
          bills:parsed.bills.length,transactions:parsed.transactions.length+parsed.bankTransactions.length,
          pages:parsed.pagesCount};
        const runUpdate=await tx.execute(`UPDATE pluggy_sync_runs SET status='SUCCESS',finished_at=?,
          accounts_count=?,bills_count=?,transactions_count=?,pages_count=?
          WHERE id=? AND user_id=? AND item_id=? AND status='RUNNING'`,
          [now,counts.accounts,counts.bills,counts.transactions,counts.pages,rid,uid,iid]);
        if(Number(runUpdate.changes)!==1)throw Error('M2D_RUN_COMMIT_UNCONFIRMED');
        const itemUpdate=await tx.execute(`UPDATE pluggy_items SET last_checked_at=?,last_success_at=?,
          last_error=NULL,updated_at=? WHERE user_id=? AND item_id=?`,[now,now,now,uid,iid]);
        // MariaDB affectedRows=0 is valid when a repeated snapshot has the
        // same last_success_at/updated_at. Ownership was locked above.
        if(![0,1].includes(Number(itemUpdate.changes)))throw Error('M2D_ITEM_COMMIT_UNCONFIRMED');
        return {applied:true,counts};
      });
    }
  });
}
module.exports={createMariaDbPluggySnapshotService,parseSnapshot,cents};
