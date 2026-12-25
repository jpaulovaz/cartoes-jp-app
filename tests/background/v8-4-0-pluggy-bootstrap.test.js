'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
let DatabaseSync;
try {({DatabaseSync} = require('node:sqlite'));}catch (_) {DatabaseSync=null;}

test('Pluggy L5 migration never schedules a paused institution', {skip:!DatabaseSync}, () => {
  const code = fs.readFileSync(path.join(__dirname,'../../src/pluggy/schema-l5.js'),'utf8');
  const sql = code.match(/const schedule=db\.prepare\('([^']+)'\)/)?.[1];
  assert.ok(sql,'schedule SQL must remain visible for migration regression');
  const db = new DatabaseSync(':memory:');
  try {
    db.exec(`CREATE TABLE pluggy_items (user_id INTEGER, item_id TEXT, auto_sync_enabled INTEGER, next_sync_at TEXT);
      INSERT INTO pluggy_items VALUES(1,'paused',0,NULL),(1,'enabled',1,NULL);`);
    const statement = db.prepare(sql);
    statement.run('2026-12-26T01:00:00.000Z',1,'paused');
    statement.run('2026-12-26T01:00:00.000Z',1,'enabled');
    assert.equal(db.prepare("SELECT next_sync_at FROM pluggy_items WHERE item_id='paused'").get().next_sync_at,null);
    assert.equal(db.prepare("SELECT next_sync_at FROM pluggy_items WHERE item_id='enabled'").get().next_sync_at,'2026-12-26T01:00:00.000Z');
  } finally {db.close();}
});
