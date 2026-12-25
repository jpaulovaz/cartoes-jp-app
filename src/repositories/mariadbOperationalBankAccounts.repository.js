'use strict';
// M5-G: bank accounts and historical movements on the isolated MariaDB runtime.
// A disabled account keeps its account row, movements, manual categories and history.
const {assertPersistenceContract}=require('../persistence/contracts');
const {requireAsyncTransactionSupport}=require('../persistence/transactionPolicy');
const {positiveId}=require('./mariadbOperationalAuth.repository');
const {pluggyItemId}=require('./mariadbOperationalPluggy.repository');

function bankAccountId(value){
  const id=String(value??'');
  if(!/^[A-Za-z0-9][A-Za-z0-9_.:-]{0,150}$/.test(id))throw Error('M5G_BANK_ACCOUNT_ID_INVALID');
  return id;
}
function createMariaDbOperationalBankAccountsRepository({persistence,clock=()=>new Date().toISOString()}={}){
  const db=assertPersistenceContract(persistence);
  if(db.engine!=='mariadb')throw Error('M5G_BANK_MARIADB_REQUIRED');
  requireAsyncTransactionSupport(db);
  return Object.freeze({
    async accounts(userId){
      return db.queryAll(`SELECT b.item_id,b.account_id,b.institution_name,b.name,b.marketing_name,
          b.number_last4,b.subtype,b.currency_code,b.enabled,b.remote_present,b.last_success_at,
          CAST(b.balance_cents AS CHAR) AS balance_cents,
          CAST(b.automatically_invested_balance_cents AS CHAR) AS invested_cents,
          COALESCE(NULLIF(i.institution_custom_name,''),NULLIF(i.institution_friendly_name,''),
            NULLIF(i.institution_name,''),NULLIF(b.institution_name,''),'Instituicao') AS institution_label
        FROM pluggy_bank_accounts b
        LEFT JOIN pluggy_items i ON i.user_id=b.user_id AND i.item_id=b.item_id
        WHERE b.user_id=?
        ORDER BY b.enabled DESC,b.remote_present DESC,institution_label,b.account_id LIMIT 201`,
        [positiveId(userId)]);
    },
    async movements(userId,startDate,endDate,account){
      const params=[positiveId(userId),startDate,endDate];
      const filter=account ? ' AND t.item_id=? AND t.account_id=?' : '';
      if(account)params.push(pluggyItemId(account.itemId),bankAccountId(account.accountId));
      return db.queryAll(`SELECT t.item_id,t.account_id,t.transaction_id,t.transaction_date,
          t.description,t.type,t.status,t.category_name,t.is_self_transfer,
          t.is_credit_card_payment,t.remote_present,
          CAST(t.amount_cents AS CHAR) AS amount_cents,
          b.name AS account_name
        FROM pluggy_bank_transactions t
        INNER JOIN pluggy_bank_accounts b ON b.user_id=t.user_id
          AND b.item_id=t.item_id AND b.account_id=t.account_id
        WHERE t.user_id=? AND t.transaction_date>=? AND t.transaction_date<?${filter}
        ORDER BY t.transaction_date DESC,t.transaction_id DESC LIMIT 301`,params);
    },
    async deactivate(userId,itemId,accountId){
      const uid=positiveId(userId),iid=pluggyItemId(itemId),aid=bankAccountId(accountId);
      const now=clock();
      if(typeof now!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(now))
        throw Error('M5G_CLOCK_INVALID');
      return db.withTransaction(async tx=>{
        const current=await tx.queryOne(`SELECT enabled FROM pluggy_bank_accounts
          WHERE user_id=? AND item_id=? AND account_id=? FOR UPDATE`,[uid,iid,aid]);
        if(!current)return Object.freeze({state:'not_found'});
        if(Number(current.enabled)!==1)return Object.freeze({state:'already_inactive'});
        const result=await tx.execute(`UPDATE pluggy_bank_accounts
          SET enabled=0,disabled_at=?,next_sync_at=NULL,updated_at=?
          WHERE user_id=? AND item_id=? AND account_id=? AND enabled=1`,[now,now,uid,iid,aid]);
        if(Number(result?.changes)!==1)throw Error('M5G_BANK_DEACTIVATION_NOT_CONFIRMED');
        return Object.freeze({state:'deactivated'});
      });
    }
  });
}
module.exports={createMariaDbOperationalBankAccountsRepository,bankAccountId};
