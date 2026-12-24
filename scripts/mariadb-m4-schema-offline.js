#!/usr/bin/env node
'use strict';
/** M4: generate reviewed, ONE-TIME DDL for an independently provisioned empty stage.
 * No MariaDB driver, connection, credentials, CREATE DATABASE/USER or GRANT.
 * Operator executes SQL using a database administration client, never the app.
 */
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const snapshot = require('../src/persistence/mariadb/schema-snapshot.json');
const {buildCandidate} = require('./mariadb-schema-candidate');
const {buildTriggersSQL} = require('./mariadb-e04b-candidate');
const {TARGET} = require('../src/persistence/mariadb/m4StageMigration');
const OLD='acerttapay_e04_scratch';
const OUTPUT='M4_Estrutura_Somente_Banco_Novo.sql';
function renderSchemaSQL(){
  const base=buildCandidate(snapshot).sql;
  const rawTriggers=buildTriggersSQL();
  const schema=base.split('\n').filter(line=>!/^--/.test(line)).join('\n')
    .replaceAll(OLD,TARGET).replaceAll('utf8mb4_bin','utf8mb4_nopad_bin');
  const triggers=rawTriggers.slice(rawTriggers.indexOf('DELIMITER $$'))
    .replaceAll(OLD,TARGET);
  if((schema.match(/^CREATE TABLE /gm)||[]).length!==93 ||
     (schema.match(/^ALTER TABLE /gm)||[]).length!==85 ||
     (triggers.match(/^CREATE TRIGGER /gm)||[]).length!==3 ||
     schema.includes(OLD)||triggers.includes(OLD))throw new Error('M4_DDL_REFERENCE_DRIFT');
  const guard=`DELIMITER $$
BEGIN NOT ATOMIC
 IF NOT (DATABASE() <=> '${TARGET}') THEN
  SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT='M4_WRONG_SELECTED_SCHEMA';
 END IF;
 IF EXISTS (SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA='${TARGET}')
    OR EXISTS (SELECT 1 FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA='${TARGET}')
    OR EXISTS (SELECT 1 FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA='${TARGET}')
    OR EXISTS (SELECT 1 FROM information_schema.EVENTS WHERE EVENT_SCHEMA='${TARGET}') THEN
  SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT='M4_TARGET_NOT_EMPTY';
 END IF;
END$$
DELIMITER ;`;
  return `-- ACERTTAPAY M4 - EXCLUSIVAMENTE ${TARGET}; SQL OFFLINE, EXECUCAO MANUAL.
-- Requer CREATE DATABASE ja efetuado no console MariaDB pelo operador.
-- Requer banco totalmente vazio, charset utf8mb4 e collation utf8mb4_nopad_bin.
-- Nunca executar no scratch existente, no banco operacional ou em Producao.
-- SQL nao possui CREATE DATABASE, CREATE USER, GRANT, DROP ou migracao de registros.
-- Nao executar com --force. DDL nao e transacional: se falhar, inspecionar manualmente.
${guard}
${schema}
${triggers}`;
}
function writeOffline(args=process.argv.slice(2)){
  if(args.length!==2||args[0]!=='--output-dir'||!path.isAbsolute(args[1]))
    throw new Error('M4_DDL_USAGE');
  const out=path.resolve(args[1]);
  if(out.startsWith(path.resolve(__dirname,'..')+path.sep)||out.startsWith('/opt/cartoes-jp-app'))
    throw new Error('M4_DDL_OUTSIDE_APP_REQUIRED');
  const p=fs.lstatSync(out);
  if(!p.isDirectory()||p.isSymbolicLink()||(p.mode&0o077)!==0||p.uid!==process.getuid())
    throw new Error('M4_DDL_PRIVATE_DIRECTORY_REQUIRED');
  const file=path.join(out,OUTPUT);
  if(fs.existsSync(file))throw new Error('M4_DDL_NO_OVERWRITE');
  const sql=renderSchemaSQL();
  fs.writeFileSync(file,sql,{flag:'wx',mode:0o600});
  return {file,sha256:crypto.createHash('sha256').update(sql).digest('hex'),tables:93,fks:85,triggers:3};
}
if(require.main===module){
  try{const result=writeOffline();console.log('M4_OFFLINE_DDL_READY '+JSON.stringify(result));}
  catch(e){console.error('M4_DDL_BLOQUEADO '+(/^M4_[A-Z0-9_]+$/.test(e.message)?e.message:'M4_UNEXPECTED'));process.exitCode=1;}
}
module.exports={OUTPUT,renderSchemaSQL,writeOffline};
