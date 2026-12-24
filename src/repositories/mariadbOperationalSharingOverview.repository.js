'use strict';
// Operational MariaDB Lab: user-scoped, read-only presentation queries.
// The transaction and business rules live in purchaseSharingAsync.service.
const { assertPersistenceContract } = require('../persistence/contracts');
const { positiveId } = require('./mariadbOperationalAuth.repository');

const SAFE_MAX = BigInt(Number.MAX_SAFE_INTEGER);
function safeCandidates(raw) {
  if (typeof raw !== 'string' || raw.length > 32000) return [];
  let parsed;
  try { parsed = JSON.parse(raw); } catch { return []; }
  if (!Array.isArray(parsed) || parsed.length > 100) return [];
  return parsed.filter(c => c && c.safeReplace === true &&
    /^[1-9]\d*$/.test(String(c.id ?? '')) && BigInt(String(c.id)) <= SAFE_MAX)
    .map(c => ({ id: Number(c.id) }));
}
function createMariaDbOperationalSharingOverviewRepository({ persistence } = {}) {
  const db = assertPersistenceContract(persistence);
  if (db.engine !== 'mariadb') throw Error('MARIADB_SHARING_VIEW_ENGINE_REQUIRED');
  return Object.freeze({
    async eligible(userId) {
      const uid = positiveId(userId);
      return db.queryAll(`SELECT t.id,t.description,t.parent_txn_id,t.due_month,t.due_year,
          CAST(t.amount_cents AS CHAR) AS amount_cents,
          EXISTS(SELECT 1 FROM transactions child WHERE child.user_id=t.user_id
            AND child.parent_txn_id=t.id) AS has_children,
          CAST(a.share_cents AS CHAR) AS share_cents,
          l.linked_user_id, u.name AS recipient_name
        FROM transactions t
        JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id AND COALESCE(c.active,1)=1
        JOIN allocations a ON a.transaction_id=t.id AND a.user_id=t.user_id AND a.share_cents<>0
        JOIN people pe ON pe.id=a.person_id AND pe.user_id=t.user_id
          AND COALESCE(pe.active,1)=1 AND COALESCE(pe.status,'active')='active'
        JOIN person_app_links l ON l.owner_user_id=t.user_id AND l.person_id=a.person_id
        JOIN users u ON u.id=l.linked_user_id AND COALESCE(u.status,'active')='active'
        JOIN friendships f ON f.user_low_id=LEAST(t.user_id,l.linked_user_id)
          AND f.user_high_id=GREATEST(t.user_id,l.linked_user_id) AND f.status='active'
        LEFT JOIN purchase_share_projections sp ON sp.owner_user_id=t.user_id
          AND sp.owner_txn_id=t.id AND sp.recipient_user_id=l.linked_user_id
        WHERE t.user_id=? AND t.import_id IS NULL AND t.recurring_rule_id IS NULL
          AND sp.id IS NULL
          AND NOT EXISTS(SELECT 1 FROM closed_months m
            WHERE m.user_id=t.user_id AND m.month=t.due_month AND m.year=t.due_year)
        ORDER BY t.due_year DESC,t.due_month DESC,t.id DESC LIMIT 80`, [uid]);
    },
    async outgoing(userId) {
      return db.queryAll(`SELECT sp.id,sp.owner_txn_id,sp.recipient_user_id,sp.state,
          CAST(sp.shared_amount_cents AS CHAR) AS share_cents,sp.duplicate_decision,
          t.description,t.due_month,t.due_year,u.name AS counterpart_name
        FROM purchase_share_projections sp
        JOIN transactions t ON t.id=sp.owner_txn_id AND t.user_id=sp.owner_user_id
        JOIN users u ON u.id=sp.recipient_user_id
        WHERE sp.owner_user_id=? ORDER BY sp.id DESC LIMIT 80`, [positiveId(userId)]);
    },
    async incoming(userId) {
      const rows = await db.queryAll(`SELECT sp.id,sp.owner_txn_id,sp.owner_user_id,sp.state,
          CAST(sp.shared_amount_cents AS CHAR) AS share_cents,sp.duplicate_decision,
          sp.duplicate_candidates_json,t.description,t.due_month,t.due_year,
          u.name AS counterpart_name
        FROM purchase_share_projections sp
        JOIN transactions t ON t.id=sp.owner_txn_id AND t.user_id=sp.owner_user_id
        JOIN users u ON u.id=sp.owner_user_id
        WHERE sp.recipient_user_id=? ORDER BY sp.id DESC LIMIT 80`, [positiveId(userId)]);
      return rows.map(row => ({...row,candidates: safeCandidates(row.duplicate_candidates_json),
        duplicate_candidates_json:undefined}));
    },
    async events(userId) {
      const uid=positiveId(userId);
      return db.queryAll(`SELECT e.event_type,e.created_at,e.projection_id
        FROM purchase_share_events e
        JOIN purchase_share_projections sp ON sp.id=e.projection_id
        WHERE sp.owner_user_id=? OR sp.recipient_user_id=?
        ORDER BY e.id DESC LIMIT 30`, [uid,uid]);
    }
  });
}
module.exports={createMariaDbOperationalSharingOverviewRepository,safeCandidates};
