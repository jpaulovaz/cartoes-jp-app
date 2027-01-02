'use strict';

// Explicit, narrowly scoped repair for a replaced Item which was ALREADY
// re-enabled by the owner, then incorrectly re-paused by a bank-history hold.
// This module never changes transaction-level holds, import decisions, links
// or the user's automatic-sync opt-in. No implicit repair during sync.

const SIX_HOURS_MS = 6 * 60 * 60 * 1000;

function inspect(db, itemPrefix, userId = null) {
  const prefix = String(itemPrefix || '').trim().toLowerCase();
  if (!/^[0-9a-f]{8}(?:[0-9a-f-]{0,28})?$/.test(prefix)) throw new Error('INVALID_ITEM_ID_OR_PREFIX');
  if (userId != null && (!Number.isSafeInteger(Number(userId)) || Number(userId) <= 0)) throw new Error('INVALID_USER_ID');
  const params = [`${prefix}%`];
  const userFilter = userId == null ? '' : ' AND i.user_id=?';
  if (userId != null) params.push(Number(userId));
  const items = db.prepare(`SELECT i.user_id,i.item_id,i.remote_item_id,i.auto_sync_enabled,
    i.replacement_review_required,i.next_sync_at,i.last_success_at,i.last_error,
    p.mode AS policy_mode,p.activated_at AS policy_activated_at,
    c.enabled AS credentials_enabled
    FROM pluggy_items i
    LEFT JOIN pluggy_import_policies p ON p.user_id=i.user_id AND p.item_id=i.item_id
    LEFT JOIN pluggy_credentials c ON c.user_id=i.user_id
    WHERE LOWER(i.item_id) LIKE ?${userFilter}`).all(...params);
  if (items.length !== 1) throw new Error(items.length ? 'AMBIGUOUS_ITEM_PREFIX' : 'ITEM_NOT_FOUND');
  const item = items[0];
  const uid = item.user_id, localId = item.item_id;
  const scalar = (sql, ...args) => Number(db.prepare(sql).get(...args)?.n || 0);
  const history = scalar(`SELECT COUNT(*) AS n FROM pluggy_item_id_change_history
    WHERE user_id=? AND local_item_id=? AND LOWER(new_remote_item_id)=LOWER(?)`, uid,localId,item.remote_item_id);
  const aliases = scalar(`SELECT COUNT(*) AS n FROM pluggy_item_account_aliases
    WHERE user_id=? AND local_item_id=?`,uid,localId);
  const pendingRuns = scalar(`SELECT COUNT(*) AS n FROM pluggy_sync_runs
    WHERE user_id=? AND item_id=? AND status='RUNNING'`,uid,localId);
  const activeReplacements = scalar(`SELECT COUNT(*) AS n FROM pluggy_item_replacement_operations
    WHERE user_id=? AND local_item_id=? AND status IN ('queued','validating','backing_up','committing')`,uid,localId);
  const holds = db.prepare(`SELECT kind,COUNT(*) AS total,
    SUM(CASE WHEN reviewed_at IS NULL THEN 1 ELSE 0 END) AS without_technical_review
    FROM pluggy_item_replacement_holds WHERE user_id=? AND local_item_id=? GROUP BY kind ORDER BY kind`).all(uid,localId);
  const reasons = [];
  if (!item.remote_item_id || String(item.remote_item_id).toLowerCase()===String(localId).toLowerCase()) reasons.push('NOT_A_REPLACED_ITEM');
  if (Number(item.auto_sync_enabled)!==1) reasons.push('OWNER_HAS_NOT_ENABLED_SYNC');
  if (Number(item.replacement_review_required)!==1) reasons.push('NO_LEGACY_GLOBAL_PAUSE');
  // After installing the code fix, the first paused collection itself may
  // have scheduled the next six-hour window. That must not prevent the
  // explicitly authorized repair of the obsolete global flag.
  if (item.next_sync_at != null && !Number.isFinite(Date.parse(item.next_sync_at))) reasons.push('INVALID_EXISTING_SCHEDULE');
  if (!item.policy_activated_at || !['auto','review'].includes(item.policy_mode)) reasons.push('POLICY_NOT_ACTIVE');
  if (Number(item.credentials_enabled)!==1) reasons.push('CREDENTIALS_NOT_ENABLED');
  if (!item.last_success_at) reasons.push('NO_SUCCESSFUL_SNAPSHOT');
  if (!history || !aliases) reasons.push('REPLACEMENT_BRIDGE_NOT_VERIFIED');
  if (pendingRuns || activeReplacements) reasons.push('SYNCHRONIZATION_OR_REPLACEMENT_IN_PROGRESS');
  return {item,history,aliases,pendingRuns,activeReplacements,holds,canRepair:reasons.length===0,reasons};
}

function apply(db,itemPrefix,userId=null,{at=new Date()}={}){
  const when = new Date(at);
  if (!Number.isFinite(when.getTime())) throw new Error('INVALID_TIME');
  const nextAt = new Date(when.getTime()+SIX_HOURS_MS).toISOString();
  const stamp = when.toISOString();
  db.exec('BEGIN IMMEDIATE');
  try {
    // Revalidate *after* obtaining the write lock. A scheduled sync may have
    // changed the Item between the operator's dry-run and this transaction.
    const state = inspect(db,itemPrefix,userId);
    if (!state.canRepair) throw new Error('REPAIR_GUARD_BLOCKED: '+state.reasons.join(','));
    const result = db.prepare(`UPDATE pluggy_items SET replacement_review_required=0,
      next_sync_at=?,updated_at=?
      WHERE user_id=? AND item_id=? AND auto_sync_enabled=1
        AND replacement_review_required=1`).run(
        nextAt,stamp,state.item.user_id,state.item.item_id);
    if (result.changes!==1) throw new Error('REPAIR_CONCURRENT_CHANGE');
    const confirmed = db.prepare(`SELECT auto_sync_enabled,replacement_review_required,next_sync_at
      FROM pluggy_items WHERE user_id=? AND item_id=?`).get(state.item.user_id,state.item.item_id);
    if (Number(confirmed?.auto_sync_enabled)!==1 || Number(confirmed?.replacement_review_required)!==0 || confirmed?.next_sync_at!==nextAt)
      throw new Error('REPAIR_VERIFICATION_FAILED');
    db.exec('COMMIT');
    return {userId:state.item.user_id,itemId:state.item.item_id,changed:result.changes,nextSyncAt:nextAt,
      holdsPreserved:state.holds.reduce((sum,r)=>sum+Number(r.total||0),0)};
  } catch(error) {
    db.exec('ROLLBACK');
    throw error;
  }
}

module.exports={inspect,apply,SIX_HOURS_MS};
