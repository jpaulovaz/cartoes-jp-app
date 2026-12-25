'use strict';
// Financial representation and filtering are handled here, never inside EJS.
const {monthKey,currentMonth,money}=require('./mariadbOperationalPresentation.service');
const {positiveId}=require('../repositories/mariadbOperationalAuth.repository');
const {bankAccountId}=require('../repositories/mariadbOperationalBankAccounts.repository');
const {pluggyItemId}=require('../repositories/mariadbOperationalPluggy.repository');
function exactCents(raw){
  if(!/^-?\d{1,20}$/.test(String(raw??'')))throw Error('M5G_BANK_CENTS_INVALID');
  const cents=BigInt(String(raw));
  if(cents < -(2n**63n)||cents>2n**63n-1n)throw Error('M5G_BANK_CENTS_RANGE');
  return cents;
}
function nextMonth(month){
  const [year,m]=month.split('-').map(Number);
  return `${m===12?year+1:year}-${String(m===12?1:m+1).padStart(2,'0')}-01`;
}
function displayBalance(account){
  if(account.balance_cents==null)return 'Nao informado';
  return money(exactCents(account.balance_cents));
}
function createMariaDbOperationalBankAccountsService({repository}={}){
  if(!repository||!['accounts','movements','deactivate'].every(x=>typeof repository[x]==='function'))
    throw Error('M5G_BANK_REPOSITORY_REQUIRED');
  return Object.freeze({
    async page(userId,{month=currentMonth(),accountItem='',accountId=''}={}){
      const uid=positiveId(userId);
      const selectedMonth=monthKey(month);
      const accounts=await repository.accounts(uid);
      if(!Array.isArray(accounts)||accounts.length>200)throw Error('M5G_BANK_ACCOUNT_LIMIT');
      const selector=accountItem || accountId ? {
        itemId:pluggyItemId(accountItem), accountId:bankAccountId(accountId)
      }:null;
      if(selector && !accounts.some(a=>a.item_id===selector.itemId&&a.account_id===selector.accountId))
        throw Error('M5G_BANK_ACCOUNT_NOT_OWNED');
      const movements=await repository.movements(uid,`${selectedMonth}-01`,nextMonth(selectedMonth),selector);
      if(!Array.isArray(movements))throw Error('M5G_BANK_MOVEMENTS_INVALID');
      const truncated=movements.length>300,shown=movements.slice(0,300);
      let incoming=0n,outgoing=0n;
      for(const movement of shown){
        const cents=exactCents(movement.amount_cents);
        if(cents>=0n)incoming+=cents;
        else outgoing+=cents;
      }
      let activeBalance=0n,knownAccounts=0;
      for(const account of accounts){
        account.balance_text=displayBalance(account);
        if(Number(account.enabled)===1&&Number(account.remote_present)===1&&account.balance_cents!=null){
          activeBalance+=exactCents(account.balance_cents);
          knownAccounts++;
        }
      }
      return {month:selectedMonth,accounts,movements:shown,truncated,
        selected:selector, activeBalance:money(activeBalance),knownAccounts,
        incoming:money(incoming),outgoing:money(outgoing),money};
    },
    deactivate(userId,itemId,accountId){
      return repository.deactivate(positiveId(userId),pluggyItemId(itemId),bankAccountId(accountId));
    }
  });
}
module.exports={createMariaDbOperationalBankAccountsService,exactCents,nextMonth};
