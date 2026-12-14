'use strict';

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=? LIMIT 1").get(name);
}

function cleanupLegacyConversationalAutomation(db) {
  if (!db) return { droppedTables: 0, removedSettings: 0 };

  const legacyTables = db.prepare(
    "SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'automation_%' ORDER BY name"
  ).all();

  const foreignKeysWereEnabled = Number(db.pragma('foreign_keys', { simple: true }) || 0) === 1;
  if (foreignKeysWereEnabled) db.pragma('foreign_keys = OFF');
  let droppedTables = 0;
  try {
    for (const row of legacyTables) {
      const tableName = String(row?.name || '');
      if (!/^automation_[a-z0-9_]+$/i.test(tableName)) continue;
      db.exec(`DROP TABLE IF EXISTS ${tableName}`);
      droppedTables += 1;
    }
  } finally {
    if (foreignKeysWereEnabled) db.pragma('foreign_keys = ON');
  }

  let removedSettings = 0;
  if (tableExists(db, 'app_settings')) {
    removedSettings = Number(db.prepare("DELETE FROM app_settings WHERE key LIKE 'AUTOMATION_%'").run().changes || 0);
  }

  return { droppedTables, removedSettings };
}

module.exports = { cleanupLegacyConversationalAutomation };
