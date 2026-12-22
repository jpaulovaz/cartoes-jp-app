function createMonthToolsRepository({ db, isMonthClosed } = {}) {
  function saveNotes(userId, year, month, type, content) {
    const field = type === 'math' ? 'content_math' : 'content_text';
    const result = db.prepare(`UPDATE scratchpad SET ${field} = ? WHERE user_id = ? AND month = ? AND year = ?`).run(content, userId, month, year);
    if (result.changes) return result;
    return db.prepare('INSERT INTO scratchpad (user_id, month, year, content_math, content_text) VALUES (?, ?, ?, ?, ?)')
      .run(userId, month, year, type === 'math' ? content : '', type === 'text' ? content : '');
  }
  function toggleMonthClose(userId, month, year, status) {
    if (status === 'close') {
      return db.prepare('INSERT OR IGNORE INTO closed_months (user_id, month, year) VALUES (?, ?, ?)').run(userId, month, year);
    }
    return db.prepare('DELETE FROM closed_months WHERE user_id = ? AND month = ? AND year = ?').run(userId, month, year);
  }
  return { isMonthClosed, saveNotes, toggleMonthClose };
}
module.exports = { createMonthToolsRepository };
