'use strict';
const { migrateBackgroundJobs } = require('./schema');
const stamp = () => new Date().toISOString();

function createBackgroundJobRepository(db) {
  migrateBackgroundJobs(db);
  const selectByOwner = db.prepare('SELECT * FROM background_jobs WHERE id=? AND user_id=?');
  const activeByScope = db.prepare("SELECT id,status FROM background_jobs WHERE scope_key=? AND status IN ('queued','running') ORDER BY id DESC LIMIT 1");
  const successfulByScope = db.prepare("SELECT id FROM background_jobs WHERE scope_key=? AND status='done' AND finished_at>=? ORDER BY id DESC LIMIT 1");
  const pendingCount = db.prepare("SELECT COUNT(*) AS n FROM background_jobs WHERE user_id=? AND status IN ('queued','running')");
  const insert = db.prepare(`INSERT INTO background_jobs
    (user_id,kind,scope_key,status,payload_json,created_at,updated_at)
    VALUES (?,?,?,'queued',?,?,?)`);
  const next = db.prepare("SELECT * FROM background_jobs WHERE status='queued' ORDER BY id LIMIT 1");
  const claimStmt = db.prepare("UPDATE background_jobs SET status='running', attempts=attempts+1, started_at=?, updated_at=? WHERE id=? AND status='queued'");
  const completeStmt = db.prepare("UPDATE background_jobs SET status=?,payload_json=NULL,result_json=?,public_message=?,finished_at=?,updated_at=? WHERE id=? AND status='running'");
  const interrupted = db.prepare("SELECT id,user_id,kind FROM background_jobs WHERE status='running'");
  const interruptStmt = db.prepare("UPDATE background_jobs SET status='interrupted',payload_json=NULL,public_message=?,finished_at=?,updated_at=? WHERE status='running'");
  const expired = db.prepare("DELETE FROM background_jobs WHERE status IN ('done','error','interrupted') AND finished_at < ?");
  const listByUser = db.prepare('SELECT id,kind,status,public_message,created_at,finished_at FROM background_jobs WHERE user_id=? ORDER BY id DESC LIMIT ?');

  function enqueue({ userId,kind,scopeKey,encryptPayload,maxPending = 10 }) {
    return db.transaction(() => {
      const existing = activeByScope.get(scopeKey);
      if (existing) return { id:existing.id, reused:true, status:existing.status };
      const recent = successfulByScope.get(scopeKey, new Date(Date.now()-60000).toISOString());
      if (recent) return { id:recent.id, reused:true, status:'done' };
      if (pendingCount.get(userId).n >= maxPending) {
        const error = new Error('Ha muitas operacoes em andamento. Tente novamente mais tarde.');
        error.statusCode = 429;
        throw error;
      }
      const now = stamp();
      const record = insert.run(userId,kind,scopeKey,encryptPayload(),now,now);
      return {id:Number(record.lastInsertRowid),reused:false,status:'queued'};
    })();
  }
  function claimOne() {
    return db.transaction(() => {
      const row = next.get();
      if (!row) return null;
      const now = stamp();
      return claimStmt.run(now,now,row.id).changes === 1 ? row : null;
    })();
  }
  function complete(id,status,message,result) {
    const now = stamp();
    return completeStmt.run(status,JSON.stringify(result || null),message,now,now,id).changes;
  }
  function interruptRunning() {
    return db.transaction(() => {
      const rows = interrupted.all();
      if (!rows.length) return [];
      const now = stamp();
      interruptStmt.run('A operação foi interrompida. Confira o resultado antes de tentar novamente.',now,now);
      return rows;
    })();
  }
  function pruneFinished(days=30) {
    return expired.run(new Date(Date.now()-days*24*60*60*1000).toISOString()).changes;
  }
  function lookupForUser(jobId,userId) {return selectByOwner.get(Number(jobId),Number(userId));}
  function recentForUser(userId,limit=12) {
    return listByUser.all(Number(userId),Math.max(1,Math.min(30,Number(limit)||12)));
  }
  return {enqueue,claimOne,complete,interruptRunning,pruneFinished,lookupForUser,recentForUser};
}
module.exports = {createBackgroundJobRepository};
