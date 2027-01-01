'use strict';
const { createBackgroundJobRepository } = require('./repository');
const { createJobCipher } = require('./crypto');
const performanceMonitor = require('../observability/performance');
const MAX_PAYLOAD_BYTES = 25 * 1024 * 1024;
const ALLOWED = new Set(['whatsapp_summary','monthly_email','manual_backup','pluggy_check']);

function createBackgroundQueue(db, { cipher, logger = console, onCompleted = null, intervalMs = 1500 } = {}) {
  const repository = createBackgroundJobRepository(db);
  const payloadCipher = cipher || createJobCipher(db.name);
  const handlers = new Map();
  let timer = null;
  let working = false;
  let started = false;

  function enqueue({ userId, kind, scopeKey, payload }) {
    const idUser = Number(userId);
    if (!Number.isSafeInteger(idUser) || idUser < 1 || !ALLOWED.has(kind) || !String(scopeKey || '').trim()) {
      throw new Error('BACKGROUND_JOB_INVALID');
    }
    const plain = JSON.stringify(payload || {});
    if (Buffer.byteLength(plain, 'utf8') > MAX_PAYLOAD_BYTES) {
      const error = new Error('O arquivo é muito grande para enviar.');
      error.statusCode = 413;
      throw error;
    }
    const key = String(scopeKey);
    return repository.enqueue({userId:idUser,kind,scopeKey:key,
      encryptPayload:() => payloadCipher.encrypt(JSON.parse(plain),`${idUser}:${kind}:${key}`)});
  }
  function register(kind, handler) {
    if (!ALLOWED.has(kind) || typeof handler !== 'function') throw new Error('BACKGROUND_JOB_HANDLER_INVALID');
    handlers.set(kind,handler);
  }
  function lookupForUser(id,userId) {
    const job = repository.lookupForUser(id,userId);
    if (!job) return null;
    return {id:job.id,kind:job.kind,status:job.status,message:job.public_message || '',
      createdAt:job.created_at,startedAt:job.started_at,finishedAt:job.finished_at};
  }
  function recentForUser(userId,limit=12) {return repository.recentForUser(userId,limit);}
  async function notify(event) {
    if (typeof onCompleted !== 'function') return;
    try { await onCompleted(event); }
    catch (error) { logger.error?.('[background-job] notification failed',error?.message||error); }
  }
  async function tick() {
    if (working) return;
    working = true;
    try {
      const row = performanceMonitor.measureSync('background.claim', () => repository.claimOne());
      if (!row) return;
      const claimedAt = Date.now();
      const waitMs = Math.max(0, claimedAt - new Date(row.created_at).getTime()) || 0;
      const handlerStart = process.hrtime.bigint();
      let status = 'done', result = null, message = '';
      try {
        const handler = handlers.get(row.kind);
        if (!handler) throw new Error('BACKGROUND_JOB_HANDLER_MISSING');
        const payload = payloadCipher.decrypt(row.payload_json,`${row.user_id}:${row.kind}:${row.scope_key}`);
        const outcome = await performanceMonitor.measureAsync('background.handler', () =>
          handler({userId:row.user_id,payload,jobId:row.id}));
        result = outcome?.result || null;
        message = String(outcome?.message || 'Operação concluída.').slice(0,280);
      } catch (error) {
        status = 'error';
        message = String(error?.publicMessage || 'Não foi possível concluir a operação.').slice(0,280);
        logger.error?.('[background-job] failed',row.kind,row.id,error?.code||error?.message||'UNKNOWN');
      }
      const handlerMs = Number(process.hrtime.bigint() - handlerStart) / 1e6;
      try {
        if (performanceMonitor.measureSync('background.complete', () =>
          repository.complete(row.id,status,message,result)) === 1) {
          await notify({id:row.id,userId:row.user_id,kind:row.kind,status,message,result});
        }
      } finally {
        performanceMonitor.jobFinished({kind:row.kind,status,waitMs,handlerMs});
      }
    } finally {working = false;}
  }
  function start() {
    if (started) return;
    started = true;
    // A remote send may have succeeded just before PM2 stopped.
    // Never replay interrupted work without a user's review.
    const interrupted = repository.interruptRunning();
    for (const row of interrupted) {
      void notify({id:row.id,userId:row.user_id,kind:row.kind,status:'interrupted',
        message:'A operação foi interrompida. Confira o resultado antes de tentar novamente.',result:null});
    }
    repository.pruneFinished(30);
    timer = setInterval(() => { tick().catch(e=>logger.error?.('[background-job] worker failed',e?.message||e)); },Math.max(300,intervalMs));
    timer.unref?.();
  }
  function stop() {
    started = false;
    if (timer) clearInterval(timer);
    timer = null;
  }
  return {enqueue,register,lookupForUser,recentForUser,tick,start,stop,isWorking:()=>working};
}
module.exports = {createBackgroundQueue,MAX_PAYLOAD_BYTES};
