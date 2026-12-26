'use strict';

// Migration aditiva. Conversas são privadas por usuário e não contêm payloads de ferramentas.
function migrateAcertta(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS acertta_conversations (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      title TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_acertta_conversations_user_updated
      ON acertta_conversations(user_id, updated_at DESC);
    CREATE TABLE IF NOT EXISTS acertta_messages (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      conversation_id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      role TEXT NOT NULL CHECK(role IN ('user','assistant')),
      content TEXT NOT NULL,
      created_at TEXT NOT NULL,
      FOREIGN KEY (conversation_id) REFERENCES acertta_conversations(id) ON DELETE CASCADE,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    CREATE INDEX IF NOT EXISTS idx_acertta_messages_scope
      ON acertta_messages(user_id, conversation_id, id);
  `);
}

module.exports = { migrateAcertta };
