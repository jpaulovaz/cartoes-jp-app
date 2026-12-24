'use strict';
// M2-D: verified inbox only. Does not contact Pluggy, execute a sync, dispatch
// a job, activate an Item or expose an external HTTP endpoint. Never store
// signature/header secrets or the original (possibly sensitive) raw payload.
const crypto=require('node:crypto');
const {assertPersistenceContract}=require('../persistence/contracts');
const {requireAsyncTransactionSupport}=require('../persistence/transactionPolicy');
const {positiveId}=require('../repositories/mariadbOperationalAuth.repository');
const {pluggyItemId}=require('../repositories/mariadbOperationalPluggy.repository');
const {verifyPluggySignature}=require('./pluggyWebhook.service');

function safeEqual(a,b) {
  const left=Buffer.from(String(a||'')),right=Buffer.from(String(b||''));
  return left.length>0 && left.length===right.length && crypto.timingSafeEqual(left,right);
}
function safeEventMeta(raw) {
  if(!Buffer.isBuffer(raw)||raw.length<2||raw.length>16384)throw Error('M2D_WEBHOOK_BODY_INVALID');
  let payload;
  try{payload=JSON.parse(raw.toString('utf8'));}catch{throw Error('M2D_WEBHOOK_JSON_INVALID');}
  if(!payload||typeof payload!=='object'||Array.isArray(payload))throw Error('M2D_WEBHOOK_PAYLOAD_INVALID');
  const pick=(key,max)=>{
    const val=payload[key];
    if(val==null)return '';
    if(typeof val!=='string'||val.length>max)return '';
    return val.trim();
  };
  const meta={eventName:pick('event',120),eventId:pick('eventId',120),
    clientId:pick('clientId',120),itemId:pick('itemId',120),
    accountId:pick('accountId',120)||null,triggeredBy:pick('triggeredBy',60)||null};
  if(!/^[a-z0-9_/-]+$/i.test(meta.eventName))throw Error('M2D_WEBHOOK_EVENT_INVALID');
  if(!meta.itemId)throw Error('M2D_WEBHOOK_ITEM_REQUIRED');
  if(!/^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/.test(meta.eventId)||
    !/^[A-Za-z0-9][A-Za-z0-9_.-]{0,119}$/.test(meta.clientId))
    throw Error('M2D_WEBHOOK_ID_INVALID');
  return {meta,payload};
}
function createMariaDbPluggyWebhookInboxService({persistence,resolveOwners,clock=()=>new Date()}={}) {
  const db=assertPersistenceContract(persistence);
  if(db.engine!=='mariadb')throw Error('M2D_WEBHOOK_MARIADB_REQUIRED');
  requireAsyncTransactionSupport(db);
  if(typeof resolveOwners!=='function')throw Error('M2D_WEBHOOK_TRUSTED_RESOLVER_REQUIRED');
  return Object.freeze({
    async accept({rawBodyBuffer,headerSecret,signatureHeader}={}) {
      const {meta}=safeEventMeta(rawBodyBuffer),iid=pluggyItemId(meta.itemId);
      const now=clock();
      if(!(now instanceof Date)||!Number.isFinite(now.getTime()))throw Error('M2D_WEBHOOK_CLOCK_INVALID');
      const stamp=now.toISOString();
      const candidates=await resolveOwners(meta.clientId);
      if(!Array.isArray(candidates)||candidates.length>8)throw Error('M2D_WEBHOOK_CONFIG_INVALID');
      const matched=[];
      for(const candidate of candidates) {
        if(candidate?.enabled!==true||!(safeEqual(headerSecret,candidate.headerSecret)||
          safeEqual(headerSecret,candidate.previousHeaderSecret)))continue;
        const signature=verifyPluggySignature({headerValue:signatureHeader,
          rawBodyBuffer,secrets:[candidate.signingSecret,candidate.previousSigningSecret],nowMs:now.getTime()});
        if(signature.ok)matched.push(positiveId(candidate.userId));
      }
      if(matched.length!==1)throw Error('M2D_WEBHOOK_AUTH_REJECTED');
      const uid=matched[0];
      return db.withTransaction(async tx=>{
        const item=await tx.queryOne(`SELECT item_id FROM pluggy_items
          WHERE user_id=? AND item_id=? FOR UPDATE`,[uid,iid]);
        if(!item)throw Error('M2D_WEBHOOK_ITEM_OWNER_INVALID');
        // The global event_id unique index serializes simultaneous deliveries.
        // Collision with another owner is rolled back before returning.
        const sanitized=JSON.stringify({event:meta.eventName,eventId:meta.eventId,
          clientId:meta.clientId,itemId:iid,accountId:meta.accountId,triggeredBy:meta.triggeredBy});
        const inserted=await tx.execute(`INSERT INTO pluggy_webhook_events
          (event_id,event_name,client_id,user_id,item_id,account_id,triggered_by,
            payload_json,header_secret_verified,signature_verified,
            received_at,last_received_at,delivery_count,processing_status)
          VALUES (?,?,?,?,?,?,?,?,1,1,?,?,1,'pending')
          ON DUPLICATE KEY UPDATE delivery_count=delivery_count+1,
            last_received_at=VALUES(last_received_at)`,
          [meta.eventId,meta.eventName,meta.clientId,uid,iid,meta.accountId,
            meta.triggeredBy,sanitized,stamp,stamp]);
        if(![1,2].includes(Number(inserted.changes)))throw Error('M2D_WEBHOOK_INSERT_UNCONFIRMED');
        const stored=await tx.queryOne(`SELECT id,user_id,client_id,item_id,event_name,
          delivery_count,processing_status FROM pluggy_webhook_events
          WHERE event_id=? FOR UPDATE`,[meta.eventId]);
        if(!stored||positiveId(stored.user_id)!==uid||stored.client_id!==meta.clientId||
          stored.item_id!==iid||stored.event_name!==meta.eventName)
          throw Error('M2D_WEBHOOK_EVENT_COLLISION');
        const fresh=Number(stored.delivery_count)===1;
        return {accepted:true,duplicate:!fresh,processing:'queued',eventId:meta.eventId};
      });
    }
  });
}
module.exports={createMariaDbPluggyWebhookInboxService,safeEventMeta};
