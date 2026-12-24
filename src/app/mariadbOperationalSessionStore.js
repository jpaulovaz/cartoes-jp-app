'use strict';

// express-session adapter. Store methods callback exactly once after SQL
// settles. Importing this module does not load express-session or connect.
const { createMariaDbOperationalSessionsRepository } = require('../repositories/mariadbOperationalSessions.repository');
function createMariaDbOperationalSessionStore({ persistence, repository, sessionModule, clock } = {}) {
  const source = repository || createMariaDbOperationalSessionsRepository({ persistence, clock });
  const session = sessionModule || require('express-session');
  if (typeof session.Store !== 'function') throw new Error('MARIADB_SESSION_STORE_CONTRACT_REQUIRED');
  class Store extends session.Store {
    get(sid, cb) { source.read(sid).then(s => cb(null, s || null), cb); }
    set(sid, data, cb) { source.write(sid, data).then(() => cb(null), cb); }
    touch(sid, data, cb) { source.touch(sid, data).then(() => cb(null), cb); }
    destroy(sid, cb) { source.destroy(sid).then(() => cb(null), cb); }
  }
  return new Store();
}
module.exports = { createMariaDbOperationalSessionStore };
