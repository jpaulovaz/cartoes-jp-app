#!/usr/bin/env node
'use strict';
// E04-B: only generates files for the existing disposable E04 scratch schema.
// Does NOT connect to MariaDB, issue DDL, handle credentials or modify SQLite.
const fs = require('node:fs');
const path = require('node:path');
const SCHEMA = 'acerttapay_e04_scratch';
const Q = (name) => '`' + name + '`';
const T = (name) => Q(SCHEMA) + '.' + Q(name);
const IMMUTABLE_FIELDS = Object.freeze([
  ['id', 'INTEGER'], ['created_at','TEXT'], ['user_id','INTEGER'],
  ['import_id','INTEGER'], ['card_id','INTEGER'], ['txn_date','TEXT'],
  ['description','TEXT'], ['amount_cents','INTEGER'], ['card_number','TEXT'],
  ['due_month','INTEGER'], ['due_year','INTEGER'], ['parent_txn_id','INTEGER'],
  ['recurring_rule_id','INTEGER'], ['raw_json','TEXT']
]);
function differentField(name, type) {
  const n = 'NEW.' + Q(name), o = 'OLD.' + Q(name);
  if (type === 'TEXT') {
    // SQLite IS NOT is byte-exact and NULL-safe. MariaDB utf8mb4_bin is PAD SPACE.
    return `NOT (CAST(${n} AS BINARY) <=> CAST(${o} AS BINARY))`;
  }
  return `NOT (${n} <=> ${o})`;
}
function buildTriggersSQL() {
  const fields = IMMUTABLE_FIELDS.map(([n,t]) => differentField(n,t));
  return `-- E04-B TRIGGER CANDIDATES: only ${SCHEMA}; one-time installation.
-- WARNING: requires 93-table E04-A scratch schema; not production migrations.
-- Never use against acerttapay_lab, SQLite or any other environment.
-- Intentionally no DROP/REPLACE/IF NOT EXISTS: fail if triggers already installed.
DELIMITER $$
CREATE TRIGGER ${T('trg_local_card_share_protect_card')}
BEFORE DELETE ON ${T('cards')} FOR EACH ROW
BEGIN
  IF EXISTS (
    SELECT 1 FROM ${T('local_card_shares')} AS s
    WHERE s.status IN ('pending', 'accepted')
      AND ((s.owner_user_id = OLD.user_id AND s.local_card_id = OLD.id)
        OR (s.recipient_user_id = OLD.user_id AND s.recipient_card_id = OLD.id))
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'LOCAL_CARD_SHARE_CARD_IN_USE';
  END IF;
END$$
CREATE TRIGGER ${T('trg_pluggy_l4_no_bulk_delete')}
BEFORE DELETE ON ${T('transactions')} FOR EACH ROW
BEGIN
  IF EXISTS (
    SELECT 1 FROM ${T('pluggy_financial_links')} AS p
    WHERE p.user_id = OLD.user_id AND p.local_txn_id = OLD.id AND p.state = 'active'
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PLUGGY_INDIVIDUAL_DELETE_ONLY';
  END IF;
END$$
CREATE TRIGGER ${T('trg_pluggy_l4_no_finance_edit')}
BEFORE UPDATE ON ${T('transactions')} FOR EACH ROW
BEGIN
  IF EXISTS (
    SELECT 1 FROM ${T('pluggy_financial_links')} AS p
    WHERE p.user_id = OLD.user_id AND p.local_txn_id = OLD.id AND p.state = 'active'
  ) AND NOT EXISTS (
    SELECT 1 FROM ${T('pluggy_financial_write_guards')} AS g
    WHERE g.user_id = OLD.user_id AND g.local_txn_id = OLD.id
  ) AND (
    ${fields.join('\n    OR ')}
  ) THEN
    SIGNAL SQLSTATE '45000' SET MESSAGE_TEXT = 'PLUGGY_FINANCIAL_IMMUTABLE';
  END IF;
END$$
DELIMITER ;
`;
}
function buildTestSQL() {
  const A = (sql) => sql.trim().replace(/;?$/, ';');
  const checks=[];
  const addAllowed=(name,sql,condition='1=1')=>{
    checks.push(`  -- ${name}\n  ${A(sql)}\n  IF NOT (${condition}) THEN\n    SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT = 'E04B: ${name}';\n  END IF;\n  SET v_pass = v_pass + 1;`);
  };
  const addBlocked=(name,sql,message,sqlstate='45000')=>{
    const expectation=message ? ` OR NOT (v_message <=> '${message}')` : '';
    checks.push(`  -- ${name}\n  SET v_caught = 0; SET v_message = NULL;\n  BEGIN\n    DECLARE CONTINUE HANDLER FOR SQLSTATE '${sqlstate}'\n    BEGIN\n      SET v_caught = 1;\n      GET DIAGNOSTICS CONDITION 1 v_message = MESSAGE_TEXT;\n    END;\n    ${A(sql)}\n  END;\n  IF v_caught <> 1${expectation} THEN\n    SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT = 'E04B: ${name}';\n  END IF;\n  SET v_pass = v_pass + 1;`);
  };
  const ids = { user:-941001, other:-941002, ownerCard:-941011, recipientCard:-941012, txnCard:-941013,
    revokedOwnerCard:-941014, revokedRecipientCard:-941015, share:-941021, revokedShare:-941022,
    txn:-941031, otherTxn:-941032, category:-941041, people:-941051 };
  const whereCard=(cardId)=>`WHERE id = ${cardId} AND user_id = ${ids.user}`;
  const shareFields='(id, owner_user_id, recipient_user_id, owner_person_id, local_card_id, recipient_card_id, status, created_at, updated_at)';
  addBlocked('card owner pending',`DELETE FROM ${T('cards')} ${whereCard(ids.ownerCard)}`,'LOCAL_CARD_SHARE_CARD_IN_USE');
  addBlocked('card recipient pending',`DELETE FROM ${T('cards')} WHERE id = ${ids.recipientCard} AND user_id = ${ids.other}`,'LOCAL_CARD_SHARE_CARD_IN_USE');
  addAllowed('mark share accepted',`UPDATE ${T('local_card_shares')} SET status = 'accepted' WHERE id = ${ids.share}`,
    `(SELECT status FROM ${T('local_card_shares')} WHERE id = ${ids.share}) = 'accepted'`);
  addBlocked('card owner accepted',`DELETE FROM ${T('cards')} ${whereCard(ids.ownerCard)}`,'LOCAL_CARD_SHARE_CARD_IN_USE');
  addBlocked('card recipient accepted',`DELETE FROM ${T('cards')} WHERE id = ${ids.recipientCard} AND user_id = ${ids.other}`,'LOCAL_CARD_SHARE_CARD_IN_USE');
  addBlocked('share status check',`UPDATE ${T('local_card_shares')} SET status = 'not-valid' WHERE id = ${ids.share}`,null,'23000');
  addAllowed('allow rejected card delete',`UPDATE ${T('local_card_shares')} SET status='rejected' WHERE id = ${ids.share};\n  DELETE FROM ${T('cards')} ${whereCard(ids.ownerCard)};\n  DELETE FROM ${T('cards')} WHERE id = ${ids.recipientCard} AND user_id = ${ids.other}`,
    `(SELECT COUNT(*) FROM ${T('cards')} WHERE id IN (${ids.ownerCard},${ids.recipientCard})) = 0`);
  addAllowed('allow revoked card delete',`DELETE FROM ${T('cards')} WHERE id IN (${ids.revokedOwnerCard},${ids.revokedRecipientCard})`,
    `(SELECT COUNT(*) FROM ${T('cards')} WHERE id IN (${ids.revokedOwnerCard},${ids.revokedRecipientCard})) = 0`);
  addBlocked('Pluggy linked delete',`DELETE FROM ${T('transactions')} WHERE id=${ids.txn} AND user_id=${ids.user}`,'PLUGGY_INDIVIDUAL_DELETE_ONLY');
  addBlocked('Pluggy amount protected',`UPDATE ${T('transactions')} SET amount_cents=12346 WHERE id=${ids.txn}`,'PLUGGY_FINANCIAL_IMMUTABLE');
  addBlocked('Pluggy case protected',`UPDATE ${T('transactions')} SET description='original' WHERE id=${ids.txn}`,'PLUGGY_FINANCIAL_IMMUTABLE');
  addBlocked('Pluggy trailing spaces protected',`UPDATE ${T('transactions')} SET description='Original ' WHERE id=${ids.txn}`,'PLUGGY_FINANCIAL_IMMUTABLE');
  addBlocked('Pluggy nullable field protected',`UPDATE ${T('transactions')} SET card_number='9999' WHERE id=${ids.txn}`,'PLUGGY_FINANCIAL_IMMUTABLE');
  addAllowed('Pluggy category editable',`UPDATE ${T('transactions')} SET purchase_category_id=${ids.category} WHERE id=${ids.txn}`,
    `(SELECT purchase_category_id FROM ${T('transactions')} WHERE id=${ids.txn})=${ids.category}`);
  addAllowed('Pluggy no-op editable',`UPDATE ${T('transactions')} SET amount_cents=amount_cents WHERE id=${ids.txn}`,
    `(SELECT amount_cents FROM ${T('transactions')} WHERE id=${ids.txn})=12345`);
  addAllowed('guard permits atomic sync',`INSERT INTO ${T('pluggy_financial_write_guards')} (user_id,local_txn_id,token,created_at) VALUES (${ids.user},${ids.txn},'synthetic-e04b','2026-12-23T00:00:00');\n  UPDATE ${T('transactions')} SET amount_cents=12346 WHERE id=${ids.txn}`,
    `(SELECT amount_cents FROM ${T('transactions')} WHERE id=${ids.txn})=12346`);
  addBlocked('guard never permits linked deletion',`DELETE FROM ${T('transactions')} WHERE id=${ids.txn}`,'PLUGGY_INDIVIDUAL_DELETE_ONLY');
  addAllowed('remove guard',`DELETE FROM ${T('pluggy_financial_write_guards')} WHERE user_id=${ids.user} AND local_txn_id=${ids.txn}`,
    `(SELECT COUNT(*) FROM ${T('pluggy_financial_write_guards')} WHERE user_id=${ids.user} AND local_txn_id=${ids.txn})=0`);
  addBlocked('guard removed restores immutability',`UPDATE ${T('transactions')} SET amount_cents=12347 WHERE id=${ids.txn}`,'PLUGGY_FINANCIAL_IMMUTABLE');
  addAllowed('unlinked transaction editable',`UPDATE ${T('transactions')} SET amount_cents=5050 WHERE id=${ids.otherTxn}`,
    `(SELECT amount_cents FROM ${T('transactions')} WHERE id=${ids.otherTxn})=5050`);
  addAllowed('inactive link permits deletion',`UPDATE ${T('pluggy_financial_links')} SET state='bank_deleted', local_txn_id=NULL WHERE user_id=${ids.user} AND local_txn_id=${ids.txn};\n  DELETE FROM ${T('transactions')} WHERE id=${ids.txn}`,
    `(SELECT COUNT(*) FROM ${T('transactions')} WHERE id=${ids.txn})=0`);
  addBlocked('self profile conditional unique',`INSERT INTO ${T('people')} (id,user_id,name,profile_kind) VALUES (-941052,${ids.user},'Synthetic Self Two','self')`,null,'23000');
  addAllowed('self profile other user',`INSERT INTO ${T('people')} (id,user_id,name,profile_kind) VALUES (-941053,${ids.other},'Synthetic Self Other','self')`,
    `(SELECT COUNT(*) FROM ${T('people')} WHERE profile_kind='self')=2`);
  addBlocked('seed key conditional unique',`INSERT INTO ${T('purchase_categories')} (id,user_id,name,normalized_name,seed_key,created_at,updated_at) VALUES (-941042,${ids.user},'S2','s2','synthetic-seed','2026-12-23','2026-12-23')`,null,'23000');
  addAllowed('blank seed keys permitted',`INSERT INTO ${T('purchase_categories')} (id,user_id,name,normalized_name,seed_key,created_at,updated_at) VALUES (-941043,${ids.user},'S3','s3','','2026-12-23','2026-12-23'),(-941044,${ids.user},'S4','s4','','2026-12-23','2026-12-23')`,
    `(SELECT COUNT(*) FROM ${T('purchase_categories')} WHERE user_id=${ids.user} AND seed_key='')=2`);
  addAllowed('monthly carry first',`INSERT INTO ${T('monthly_finances')} (id,user_id,month,year,type,carry_key) VALUES (-941061,${ids.user},12,2026,'expense','carry-e04b')`,
    `(SELECT COUNT(*) FROM ${T('monthly_finances')} WHERE id=-941061)=1`);
  addBlocked('monthly carry conditional unique',`INSERT INTO ${T('monthly_finances')} (id,user_id,month,year,type,carry_key) VALUES (-941062,${ids.user},12,2026,'expense','carry-e04b')`,null,'23000');
  addAllowed('monthly NULL carry duplicates',`INSERT INTO ${T('monthly_finances')} (id,user_id,month,year,type,carry_key) VALUES (-941063,${ids.user},12,2026,'expense',NULL),(-941064,${ids.user},12,2026,'expense',NULL)`,
    `(SELECT COUNT(*) FROM ${T('monthly_finances')} WHERE user_id=${ids.user} AND carry_key IS NULL)=2`);
  addBlocked('foreign key user required',`INSERT INTO ${T('transactions')} (id,user_id,card_id,description,amount_cents,created_at) VALUES (-941099,-999999999,${ids.txnCard},'FK negative',1,'2026-12-23')`,null,'23000');

  return `-- E04-B synthetic behavior suite. Explicit transaction ROLLBACK; scratch ONLY.
-- No permanent inserts, no DROP, no MariaDB app runtime, no real data.
-- Run only AFTER applying E04B trigger DDL successfully. Do NOT use --force.
DELIMITER $$
BEGIN NOT ATOMIC
  DECLARE v_pass INT DEFAULT 0;
  DECLARE v_caught INT DEFAULT 0;
  DECLARE v_message VARCHAR(255) DEFAULT NULL;
  DECLARE EXIT HANDLER FOR SQLEXCEPTION
  BEGIN
    ROLLBACK;
    RESIGNAL;
  END;
  IF NOT (DATABASE() <=> '${SCHEMA}') THEN
    SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT='E04B: wrong database selected';
  END IF;
  IF (SELECT COUNT(*) FROM information_schema.TABLES
      WHERE TABLE_SCHEMA='${SCHEMA}' AND TABLE_TYPE='BASE TABLE') <> 93
      OR (SELECT COUNT(*) FROM information_schema.TRIGGERS
      WHERE TRIGGER_SCHEMA='${SCHEMA}') <> 3 THEN
    SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT='E04B: scratch preflight mismatch';
  END IF;
  IF (SELECT COUNT(*) FROM ${T('users')}) <> 0
     OR (SELECT COUNT(*) FROM ${T('cards')}) <> 0
     OR (SELECT COUNT(*) FROM ${T('transactions')}) <> 0
     OR (SELECT COUNT(*) FROM ${T('local_card_shares')}) <> 0
     OR (SELECT COUNT(*) FROM ${T('pluggy_financial_links')}) <> 0
     OR (SELECT COUNT(*) FROM ${T('pluggy_financial_write_guards')}) <> 0
     OR (SELECT COUNT(*) FROM ${T('people')}) <> 0
     OR (SELECT COUNT(*) FROM ${T('purchase_categories')}) <> 0
     OR (SELECT COUNT(*) FROM ${T('monthly_finances')}) <> 0 THEN
    SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT='E04B: scratch test tables not empty';
  END IF;
  START TRANSACTION;
  INSERT INTO ${T('users')} (id,email,created_at)
    VALUES (${ids.user},'e04b-owner@example.invalid','2026-12-23'),
           (${ids.other},'e04b-recipient@example.invalid','2026-12-23');
  INSERT INTO ${T('cards')} (id,user_id,name)
    VALUES (${ids.ownerCard},${ids.user},'E04B Owner Card'),
           (${ids.recipientCard},${ids.other},'E04B Recipient Card'),
           (${ids.txnCard},${ids.user},'E04B Transaction Card'),
           (${ids.revokedOwnerCard},${ids.user},'E04B Revoked Owner Card'),
           (${ids.revokedRecipientCard},${ids.other},'E04B Revoked Recipient Card');
  INSERT INTO ${T('local_card_shares')} ${shareFields}
    VALUES (${ids.share},${ids.user},${ids.other},-941090,${ids.ownerCard},${ids.recipientCard},'pending','2026-12-23','2026-12-23'),
           (${ids.revokedShare},${ids.user},${ids.other},-941090,${ids.revokedOwnerCard},${ids.revokedRecipientCard},'revoked','2026-12-23','2026-12-23');
  INSERT INTO ${T('transactions')} (id,user_id,card_id,description,amount_cents,created_at)
    VALUES (${ids.txn},${ids.user},${ids.txnCard},'Original',12345,'2026-12-23'),
           (${ids.otherTxn},${ids.user},${ids.txnCard},'Unlinked',5000,'2026-12-23');
  INSERT INTO ${T('pluggy_financial_links')}
    (user_id,item_id,account_id,transaction_id,local_txn_id,state,bank_status,kind,source_digest,imported_at,updated_at)
    VALUES (${ids.user},'item-e04b','account-e04b','transaction-e04b',${ids.txn},'active','POSTED','card','digest','2026-12-23','2026-12-23');
  INSERT INTO ${T('purchase_categories')}
    (id,user_id,name,normalized_name,seed_key,created_at,updated_at)
    VALUES (${ids.category},${ids.user},'S1','s1','synthetic-seed','2026-12-23','2026-12-23');
  INSERT INTO ${T('people')} (id,user_id,name,profile_kind)
    VALUES (${ids.people},${ids.user},'Synthetic Self One','self');
${checks.join('\n\n')}
  IF v_pass <> ${checks.length} THEN
    SIGNAL SQLSTATE '45001' SET MESSAGE_TEXT='E04B: incomplete test count';
  END IF;
  ROLLBACK;
  SELECT 'E04B_SYNTHETIC_PASS' AS status, v_pass AS tests_passed,
    '${SCHEMA}' AS schema_checked, 'ROLLBACK_COMPLETE' AS cleanup;
END$$
DELIMITER ;
-- Trailing-space parity diagnostic: a value of 1 in utf8mb4_bin is a known
-- DIFFERENCE vs SQLite BINARY; fix schema in later E04 phase, do not ignore.
SELECT (_utf8mb4'E04B' COLLATE utf8mb4_bin = _utf8mb4'E04B ' COLLATE utf8mb4_bin)
  AS utf8mb4_bin_treats_trailing_space_as_equal,
       (_utf8mb4'E04B' COLLATE utf8mb4_nopad_bin = _utf8mb4'E04B ' COLLATE utf8mb4_nopad_bin)
  AS utf8mb4_nopad_bin_treats_trailing_space_as_equal;
`;
}
function main(args=process.argv.slice(2)) {
  const p=args.indexOf('--output');
  if (args.length !== 2 || p !== 0 || !args[1] || args[1].startsWith('--')) {
    throw new Error('Uso: node scripts/mariadb-e04b-candidate.js --output /tmp/acerttapay-e04b (apenas arquivos locais)');
  }
  const dest=path.resolve(args[1]);
  fs.mkdirSync(dest,{recursive:true});
  const output={
    'E04B_Triggers_Scratch_ONLY.sql':buildTriggersSQL(),
    'E04B_Behavior_Scratch_ROLLBACK.sql':buildTestSQL()
  };
  for(const [name,content] of Object.entries(output)) fs.writeFileSync(path.join(dest,name),content,'utf8');
  fs.writeFileSync(path.join(dest,'E04B_Resumo.md'),[
    '# E04-B: Triggers MariaDB e testes sinteticos', '',
    `Alvo fixo: ${SCHEMA}. 3 CREATE TRIGGER para 3 regras SQLite vigentes.`,
    'Apenas geracao de arquivos locais: nenhuma conexao ou operacao no banco.',
    'O teste executado futuramente no scratch usa START TRANSACTION + ROLLBACK para dados sinteticos.',
    'ATENCAO: DDL de trigger persiste no SCRATCH se aplicado pelo usuario; nao altera acerttapay_lab.',
    'Divergencias de collations, concorrencia e sessoes ainda impedem equivalencia final.',
    '', `Testes sinteticos esperados: ${buildTestSQL().match(/SET v_pass = v_pass \+ 1;/g)?.length || 0}.`, ''
  ].join('\n'));
  console.log('E04-B: 3 triggers + teste sintético gerados localmente. SEM conexao, DDL ou migracao.');
  return {schema:SCHEMA, triggers:3, tests:buildTestSQL().match(/SET v_pass = v_pass \+ 1;/g)?.length || 0};
}
if (require.main === module) {
  try {main();} catch(e) {console.error(e.message); process.exitCode=1;}
}
module.exports={SCHEMA,IMMUTABLE_FIELDS,differentField,buildTriggersSQL,buildTestSQL,main};
