'use strict';
// M2-F: opt-in, per-user bridge to the existing fixed-origin Pluggy API client.
// Never starts a request during module import, construction or app bootstrap.
// Encryption remains the existing AES-256-GCM format and the master key stays
// in the server process. No credentials are returned to HTTP or log handlers.
const {assertPersistenceContract}=require('../persistence/contracts');
const {positiveId}=require('../repositories/mariadbOperationalAuth.repository');
const {decryptSecret}=require('../pluggy/crypto');
const {makeClient}=require('../pluggy/client');
function createMariaDbPluggyTrustedClientFactory({persistence,env=process.env,
  fetchImpl,clientFactory=makeClient,decrypt=decryptSecret}={}) {
  const db=assertPersistenceContract(persistence);
  if(db.engine!=='mariadb')throw Error('M2F_MARIADB_REQUIRED');
  if(typeof clientFactory!=='function'||typeof decrypt!=='function')throw Error('M2F_CLIENT_FACTORY_INVALID');
  if(fetchImpl!==undefined&&typeof fetchImpl!=='function')throw Error('M2F_FETCH_INVALID');
  return Object.freeze({
    async getClient({userId}={}) {
      const uid=positiveId(userId);
      const row=await db.queryOne(`SELECT client_id,encrypted_secret,enabled FROM pluggy_credentials
        WHERE user_id=? AND enabled=1`,[uid]);
      if(!row||Number(row.enabled)!==1||typeof row.client_id!=='string'||
        !row.client_id.trim()||typeof row.encrypted_secret!=='string'||
        !row.encrypted_secret.startsWith('v1:'))throw Error('M2F_CREDENTIALS_NOT_AVAILABLE');
      let client;
      try {
        const secret=decrypt(row.encrypted_secret,uid,env);
        if(typeof secret!=='string'||!secret)throw Error('M2F_SECRET_INVALID');
        client=clientFactory(row.client_id,secret,fetchImpl===undefined?{}:{fetchImpl});
        if(!client||typeof client.auth!=='function')throw Error('M2F_CLIENT_INVALID');
        await client.auth();
      }catch {throw Error('M2F_REMOTE_AUTH_UNAVAILABLE');}
      if(!['item','allAccounts','bills','transactions'].every(n=>typeof client[n]==='function'))
        throw Error('M2F_REMOTE_CLIENT_INCOMPLETE');
      return client;
    }
  });
}
module.exports={createMariaDbPluggyTrustedClientFactory};
