'use strict';
// M2-E: read-only Pluggy API -> complete, validated MariaDB snapshot shape.
// The API client is trusted and injected per user. No secrets/HTTP are ever
// loaded from the request, and no DB, bank card or financial import is touched.
// This module does NOT enable live API calls, webhooks or periodic execution.
const {positiveId}=require('../repositories/mariadbOperationalAuth.repository');
const {pluggyItemId}=require('../repositories/mariadbOperationalPluggy.repository');
const {parseSnapshot}=require('./mariadbPluggySnapshot.service');
const MAX_CENTS=9223372036854775807n;
function remoteMoney(value,{nullable=false}={}) {
  if((value==null||value==='')&&nullable)return null;
  const str=(typeof value==='number'&&Number.isFinite(value)?String(value):
    typeof value==='string'?value.trim():'');
  const match=/^(-?)(0|[1-9]\d{0,16})(?:\.(\d{1,2}))?$/.exec(str);
  if(!match)throw Error('M2E_REMOTE_AMOUNT_UNSAFE');
  const amount=BigInt(match[2])*100n+BigInt((match[3]||'').padEnd(2,'0')||'0');
  if(amount>MAX_CENTS)throw Error('M2E_REMOTE_AMOUNT_OVERFLOW');
  return (match[1]==='-'?-amount:amount).toString();
}
function remoteDate(value,{nullable=false}={}) {
  if(value==null||value===''){
    if(nullable)return null;
    throw Error('M2E_REMOTE_DATE_MISSING');
  }
  if(typeof value!=='string'||!/^(\d{4}-\d\d-\d\d)(?:T.*)?$/.test(value))
    throw Error('M2E_REMOTE_DATE_INVALID');
  const d=value.slice(0,10);
  const date=new Date(d+'T00:00:00Z');
  if(Number.isNaN(date.getTime())||date.toISOString().slice(0,10)!==d)
    throw Error('M2E_REMOTE_DATE_INVALID');
  return d;
}
function safeRemoteId(value,label) {
  if(typeof value!=='string'||!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/.test(value))
    throw Error('M2E_REMOTE_'+label+'_INVALID');
  return value;
}
function text(value,max=120) {
  if(value==null)return '';
  if(typeof value!=='string'||value.length>max)throw Error('M2E_REMOTE_TEXT_INVALID');
  return value;
}
function four(value) {
  const digits=String(value??'').replace(/\D/g,'');
  return digits?digits.slice(-4):'';
}
function completePage(value,name,max) {
  if(!value||!Array.isArray(value.results)||!Number.isSafeInteger(value.pages)||
    value.pages<1||value.pages>150||value.results.length>max)
    throw Error('M2E_REMOTE_'+name+'_INCOMPLETE');
  return value;
}
function createMariaDbPluggyRemoteCollector({getClient}={}) {
  if(typeof getClient!=='function')throw Error('M2E_TRUSTED_CLIENT_FACTORY_REQUIRED');
  return Object.freeze({
    async collect({userId,itemId}={}) {
      const uid=positiveId(userId),iid=pluggyItemId(itemId);
      const client=await getClient({userId:uid});
      if(!client||!['item','allAccounts','bills','transactions'].every(n=>typeof client[n]==='function'))
        throw Error('M2E_REMOTE_CLIENT_INVALID');
      const item=await client.item(iid);
      if(!item||item.id!==iid||item.status!=='UPDATED'||
        (item.executionStatus&&item.executionStatus!=='SUCCESS'))
        throw Error('M2E_REMOTE_ITEM_NOT_READY');
      const accounts=completePage(await client.allAccounts(iid),'ACCOUNTS',100);
      const collected={complete:true,pagesCount:accounts.pages,cardAccounts:[],
        bankAccounts:[],bills:[],transactions:[],bankTransactions:[]};
      for(const account of accounts.results) {
        const accountId=safeRemoteId(account?.id,'ACCOUNT_ID');
        if(account.type==='CREDIT'&&account.subtype==='CREDIT_CARD') {
          collected.cardAccounts.push({id:accountId,name:text(account.name||account.marketingName||'',100),
            last4:four(account.number),brand:text(account.creditData?.brand||'',50),
            status:text(account.creditData?.status||'',40),
            availableCreditLimitCents:remoteMoney(account.creditData?.availableCreditLimit,{nullable:true})});
          const bills=completePage(await client.bills(accountId),'BILLS',1000);
          const txns=completePage(await client.transactions(accountId),'TRANSACTIONS',5000);
          collected.pagesCount+=bills.pages+txns.pages;
          for(const bill of bills.results)collected.bills.push({
            id:safeRemoteId(bill?.id,'BILL_ID'),accountId,
            dueDate:remoteDate(bill.dueDate,{nullable:true}),
            closingDate:remoteDate(bill.billClosingDate,{nullable:true}),
            totalCents:remoteMoney(bill.totalAmount,{nullable:true})});
          for(const tx of txns.results){
            if(tx.accountId!==accountId)throw Error('M2E_REMOTE_TRANSACTION_OWNER_INVALID');
            const billForecast=tx.creditCardMetadata?.billForecastDate;
            let forecastMonth=null;
            if(billForecast!=null&&billForecast!=='') {
              if(typeof billForecast!=='string'||!/^\d{4}-(?:0[1-9]|1[0-2])(?:-\d\d)?$/.test(billForecast))
                throw Error('M2E_REMOTE_FORECAST_INVALID');
              forecastMonth=billForecast.slice(0,7);
            }
            collected.transactions.push({id:safeRemoteId(tx?.id,'TRANSACTION_ID'),accountId,
              transactionDate:remoteDate(tx.date,{nullable:true}),
              amountCents:remoteMoney(tx.amount),description:text(tx.description||'',250),
              type:text(tx.type||'',20),status:text(tx.status||'',20),
              categoryName:text(tx.category||'',120),categoryId:text(tx.categoryId||'',40),forecastMonth,
              operationType:text(tx.operationType||'',80),
              cardLast4:four(tx.creditCardMetadata?.cardNumber),
              billId:tx.creditCardMetadata?.billId?safeRemoteId(tx.creditCardMetadata.billId,'BILL_ID'):null,
              installmentNumber:tx.creditCardMetadata?.installmentNumber??null,
              totalInstallments:tx.creditCardMetadata?.totalInstallments??null,
              purchaseDate:remoteDate(tx.creditCardMetadata?.purchaseDate,{nullable:true})});
          }
        }else if(account.type==='BANK'){
          collected.bankAccounts.push({id:accountId,
            name:text(account.name||account.marketingName||'',100),
            last4:four(account.number),balanceCents:remoteMoney(account.balance,{nullable:true})});
          const txns=completePage(await client.transactions(accountId),'BANK_TRANSACTIONS',5000);
          collected.pagesCount+=txns.pages;
          for(const tx of txns.results) {
            if(tx.accountId!==accountId)throw Error('M2E_REMOTE_TRANSACTION_OWNER_INVALID');
            collected.bankTransactions.push({id:safeRemoteId(tx?.id,'TRANSACTION_ID'),accountId,
              transactionDate:remoteDate(tx.date),amountCents:remoteMoney(tx.amount),
              description:text(tx.description||'',250),type:text(tx.type||'',30),
              status:text(tx.status||'',30),categoryName:text(tx.category||'',120),
              categoryId:text(tx.categoryId||'',40)});
          }
        }else throw Error('M2E_REMOTE_UNSUPPORTED_ACCOUNT_TYPE');
      }
      // ParseSnapshot enforces whole-payload referential integrity and caps.
      // A missing page, inconsistent IDs or non-cent financial amount must
      // abort BEFORE the writer can open its transaction.
      parseSnapshot(collected);
      return collected;
    }
  });
}
module.exports={createMariaDbPluggyRemoteCollector,remoteMoney,remoteDate};
