'use strict';
const { randomUUID } = require('node:crypto');

function validId(id) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(id || ''));
}

function createAcerttaRepository(db) {
  function listConversations(userId) {
    return db.prepare(`SELECT id, title, created_at, updated_at FROM acertta_conversations
      WHERE user_id = ? ORDER BY updated_at DESC LIMIT 40`).all(userId);
  }
  function findConversation(userId, id) {
    if (!validId(id)) return null;
    return db.prepare(`SELECT id, title, updated_at FROM acertta_conversations
      WHERE id = ? AND user_id = ?`).get(id, userId) || null;
  }
  function createConversation(userId, firstMessage) {
    const id = randomUUID();
    const now = new Date().toISOString();
    const title = String(firstMessage || 'Nova conversa').trim().slice(0, 65) || 'Nova conversa';
    db.prepare(`INSERT INTO acertta_conversations(id,user_id,title,created_at,updated_at)
      VALUES(?,?,?,?,?)`).run(id, userId, title, now, now);
    return id;
  }
  function listMessages(userId, id, limit = 60) {
    if (!findConversation(userId, id)) return null;
    const rows = db.prepare(`SELECT id, role, content, created_at FROM acertta_messages
      WHERE user_id = ? AND conversation_id = ? ORDER BY id DESC LIMIT ?`)
      .all(userId, id, Math.max(1, Math.min(60, limit)));
    return rows.reverse();
  }
  const appendExchange = db.transaction((userId, id, question, answer) => {
    const belongs = findConversation(userId, id);
    if (!belongs) return false;
    const now = new Date().toISOString();
    const insert = db.prepare(`INSERT INTO acertta_messages (conversation_id,user_id,role,content,created_at)
      VALUES (?,?,?,?,?)`);
    insert.run(id, userId, 'user', question, now);
    insert.run(id, userId, 'assistant', answer, now);
    db.prepare(`UPDATE acertta_conversations SET updated_at=? WHERE id=? AND user_id=?`).run(now, id, userId);
    return true;
  });
  const deleteConversation = db.transaction((userId, id) => {
    if (!findConversation(userId, id)) return false;
    db.prepare(`DELETE FROM acertta_messages WHERE user_id=? AND conversation_id=?`).run(userId, id);
    db.prepare(`DELETE FROM acertta_conversations WHERE user_id=? AND id=?`).run(userId, id);
    return true;
  });
  const deleteAll = db.transaction((userId) => {
    const removed = db.prepare(`DELETE FROM acertta_messages WHERE user_id = ?`).run(userId).changes;
    db.prepare(`DELETE FROM acertta_conversations WHERE user_id = ?`).run(userId);
    return removed;
  });
  return { listConversations, findConversation, createConversation, listMessages, appendExchange, deleteConversation, deleteAll };
}

module.exports = { createAcerttaRepository };
