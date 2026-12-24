'use strict';
// Additional fixed schema shadow, session-local only. Existing M1/M2-C
// tables MUST be ready before this table is created; no permanent SQL writes.
const {SCRATCH}=require('../src/persistence/mariadb/scratchPool');
const TABLE='pluggy_webhook_events';
const TEMPLATE='m2d_template_pluggy_webhook_events';
const {TABLES:M1}=require('./mariadb-m1-integrated-http');
const {TABLES:M2C}=require('./mariadb-m2c-pluggy-shadows');
if(M1.includes(TABLE)||M2C.includes(TABLE)||new Set([...M1,...M2C]).size!==38)
  throw Error('M2D_WEBHOOK_SHADOW_COLLISION');
async function createWebhookShadow(lease,journal,{baseCreated,pluggyCreated}={}) {
  if(journal.template||journal.table||!Array.isArray(baseCreated)||baseCreated.length!==34||
    !Array.isArray(pluggyCreated)||pluggyCreated.length!==4)
    throw Error('M2D_PREVIOUS_SHADOWS_REQUIRED');
  await lease.query(`CREATE TEMPORARY TABLE \`${TEMPLATE}\` LIKE \`${SCRATCH}\`.\`${TABLE}\``);
  journal.template=true;
  await lease.query(`CREATE TEMPORARY TABLE \`${TABLE}\` LIKE \`${TEMPLATE}\``);
  journal.table=true;
  await lease.query(`DROP TEMPORARY TABLE \`${TEMPLATE}\``);
  journal.template=false;
}
async function dropWebhookShadow(lease,journal) {
  let failure;
  if(journal.table)try{await lease.query(`DROP TEMPORARY TABLE IF EXISTS \`${TABLE}\``);}catch(e){failure||=e;}
  if(journal.template)try{await lease.query(`DROP TEMPORARY TABLE IF EXISTS \`${TEMPLATE}\``);}catch(e){failure||=e;}
  if(failure)throw Error('M2D_WEBHOOK_TEMP_CLEANUP_FAILED',{cause:failure});
}
module.exports={TABLE,TEMPLATE,createWebhookShadow,dropWebhookShadow};
