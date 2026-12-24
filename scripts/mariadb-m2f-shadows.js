'use strict';
// Exactly two *additional* schema clones, always TEMPORARY. M1 and M2-C
// already shadow the other domains. A duplicate name is a hard failure.
const {SCRATCH}=require('../src/persistence/mariadb/scratchPool');
const {TABLES:M1}=require('./mariadb-m1-integrated-http');
const {TABLES:M2C}=require('./mariadb-m2c-pluggy-shadows');
const EXTRA=Object.freeze(['pluggy_import_policies','pluggy_card_endings']);
if(M1.length!==34||M2C.length!==8||EXTRA.some(n=>M1.includes(n)||M2C.includes(n))||new Set(EXTRA).size!==2)
  throw Error('M2F_SHADOW_OVERLAP');
const quote=name=>{if(!EXTRA.includes(name))throw Error('M2F_SHADOW_NAME_INVALID');return '`'+name+'`';};
const template=name=>'`m2f_template_'+name+'`';
async function createM2FShadows(lease,{created,templates}={}){
  if(!Array.isArray(created)||!Array.isArray(templates)||created.length||templates.length)
    throw Error('M2F_SHADOW_JOURNAL_INVALID');
  for(const name of EXTRA){
    await lease.query(`CREATE TEMPORARY TABLE ${template(name)} LIKE \`${SCRATCH}\`.${quote(name)}`);
    templates.push(name);
    await lease.query(`CREATE TEMPORARY TABLE ${quote(name)} LIKE ${template(name)}`);
    created.push(name);
    await lease.query(`DROP TEMPORARY TABLE ${template(name)}`);
    templates.pop();
  }
}
async function dropM2FShadows(lease,{created=[],templates=[]}={}){
  if([...created,...templates].some(name=>!EXTRA.includes(name)))throw Error('M2F_SHADOW_CLEANUP_INVALID');
  let error;
  for(const name of [...created].reverse())try{await lease.query(`DROP TEMPORARY TABLE IF EXISTS ${quote(name)}`);}catch(e){error ||=e;}
  for(const name of [...templates].reverse())try{await lease.query(`DROP TEMPORARY TABLE IF EXISTS ${template(name)}`);}catch(e){error ||=e;}
  if(error)throw Error('M2F_SHADOW_CLEANUP_FAILED',{cause:error});
}
module.exports={EXTRA,createM2FShadows,dropM2FShadows};
