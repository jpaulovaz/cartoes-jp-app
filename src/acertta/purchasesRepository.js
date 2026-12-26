'use strict';

// Consulta de compras somente leitura. Competência efetiva usa as mesmas colunas que a lista /month.
function createPurchasesRepository(db) {
  const query=db.prepare(`
    SELECT t.description, t.amount_cents, t.txn_date, c.name AS card_name
    FROM transactions t
    JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    WHERE t.user_id=?
      AND COALESCE(t.due_month,i.month)=?
      AND COALESCE(t.due_year,i.year)=?
      AND (? = '' OR LOWER(t.description) LIKE ? ESCAPE '\\')
    ORDER BY t.txn_date DESC, t.id DESC
    LIMIT 12
  `);
  return {
    list(userId,month,year,description='') {
      const text=String(description||'').trim().slice(0,70).toLocaleLowerCase('pt-BR');
      const escaped=text.replace(/[\\%_]/g,'\\$&');
      return query.all(userId,month,year,text,`%${escaped}%`);
    }
  };
}
module.exports={createPurchasesRepository};
