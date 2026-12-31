'use strict';
// Pluggy's `date` may be a forecast for a future installment, not a purchase.
// Prefer purchaseDate; transactionDateTime is the original purchase timestamp
// for the documented credit-card transactions. Do NOT fabricate purchase dates.
function chooseOriginalDate(row){
  const explicit=row.purchase_date||row.purchaseDate||null;
  const transactionTime=row.transaction_datetime||row.transactionDateTime||null;
  const installment=Number(row.installment_number||row.installmentNumber||0)>0 ||
    Number(row.total_installments||row.totalInstallments||0)>0;
  return explicit||transactionTime||(!installment ? (row.transaction_date||row.date||null) : null);
}
// Some connectors encode a calendar day as exactly 00:00:00 UTC rather
// than providing a real purchase instant. Preserve that day instead of
// shifting it to the previous day in America/Sao_Paulo.
// This applies to UTC offsets only; a real 00:00 local time is not special.
const UTC_MIDNIGHT = /^\d{4}-\d{2}-\d{2}T00:00:00(?:\.0+)?(?:Z|\+00:00)$/i;
function isUtcMidnight(iso){
  if(typeof iso!=='string'||!UTC_MIDNIGHT.test(iso))return false;
  const instant=new Date(iso);
  return Number.isFinite(instant.valueOf())&&instant.toISOString().slice(0,10)===iso.slice(0,10);
}
function formatBankDate(iso){
  if(typeof iso!=='string'||!/\d{4}-\d{2}-\d{2}/.test(iso)||!/^\d{4}-\d{2}-\d{2}(?:T.*)?$/.test(iso)) return null;
  if(/^\d{4}-\d{2}-\d{2}$/.test(iso)){
    const d=new Date(iso+'T12:00:00Z');
    return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===iso?iso:null;
  }
  if(UTC_MIDNIGHT.test(iso))return isUtcMidnight(iso)?iso.slice(0,10):null;
  const instant=new Date(iso);
  if(!Number.isFinite(instant.valueOf()))return null;
  const parts=new Intl.DateTimeFormat('en-US',{
    timeZone:'America/Sao_Paulo',year:'numeric',month:'2-digit',day:'2-digit'
  }).formatToParts(instant);
  const p=Object.fromEntries(parts.filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
  return `${p.year}-${p.month}-${p.day}`;
}
function originalDate(row){return formatBankDate(chooseOriginalDate(row));}
module.exports={chooseOriginalDate,isUtcMidnight,formatBankDate,originalDate};
