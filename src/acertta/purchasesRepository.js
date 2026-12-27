'use strict';

// Consultas parametrizadas, somente leitura, restritas ao usuario autenticado.
// Mes financeiro: mesmas colunas de /month (due_month/year ou imports.month/year).
const escapeLike = value => String(value || '').trim().slice(0, 70).toLocaleLowerCase('pt-BR').replace(/[\\%_]/g, '\\$&');
function searchTerm(value) {
  const s = String(value || '').trim().slice(0, 70).toLocaleLowerCase('pt-BR');
  // Singular simples permite "cigarros" encontrar "Cigarro"; nao remove letras internas.
  return s.length >= 5 && s.endsWith('s') ? s.slice(0, -1) : s;
}
function createPurchasesRepository(db) {
  if (!db || typeof db.prepare !== 'function') throw new TypeError('SQLite required');
  const query = db.prepare(`
    SELECT t.description, t.amount_cents, t.txn_date, c.name AS card_name
    FROM transactions t
    JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    WHERE t.user_id=?
      AND COALESCE(t.due_month,i.month)=?
      AND COALESCE(t.due_year,i.year)=?
      AND (? = '' OR LOWER(t.description) LIKE ? ESCAPE '\\')
    ORDER BY t.txn_date DESC,t.id DESC
    LIMIT 12
  `);
  const recent = db.prepare(`
    SELECT t.description,t.amount_cents,t.txn_date,c.name AS card_name,
      COALESCE(t.due_month,i.month) AS month,COALESCE(t.due_year,i.year) AS year
    FROM transactions t
    JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    WHERE t.user_id=?
    ORDER BY t.txn_date DESC,t.id DESC
    LIMIT 12
  `);
  // Parte pessoal segue os rateios registrados para o perfil proprio, sem presumir
  // que a compra inteira pertence ao usuario. Compras sem rateio nunca sao somadas
  // artificialmente como gasto pessoal (mesma regra financeira de /summary).
  const findSelf=db.prepare(`
    SELECT id FROM people WHERE user_id=?
      AND COALESCE(profile_kind, CASE WHEN COALESCE(is_owner,0)=1 THEN 'self' ELSE 'contact' END)='self'
      AND COALESCE(status,'active')<>'deleted'
    ORDER BY id ASC LIMIT 1
  `);
  const matching = `
    FROM transactions t
    JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
    LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
    LEFT JOIN purchase_categories pc ON pc.id=t.purchase_category_id AND pc.user_id=t.user_id
    LEFT JOIN allocations a ON a.transaction_id=t.id AND a.user_id=t.user_id
    WHERE t.user_id=?
      AND (COALESCE(t.due_year,i.year)*12+COALESCE(t.due_month,i.month)) BETWEEN ? AND ?
      AND (?='' OR LOWER(t.description) LIKE ? ESCAPE '\\')
      AND (?='' OR LOWER(COALESCE(pc.normalized_name,pc.name,'')) LIKE ? ESCAPE '\\')
      AND (?='' OR LOWER(c.name) LIKE ? ESCAPE '\\')
  `;
  const matches = `
    SELECT t.id,t.description,t.amount_cents,t.txn_date,c.name AS card_name,
      COALESCE(pc.name,'Sem categoria') AS category_name,
      COALESCE(t.due_month,i.month) AS month,COALESCE(t.due_year,i.year) AS year,
      COALESCE(SUM(CASE WHEN a.person_id=? THEN a.share_cents ELSE 0 END),0) AS self_cents
    ${matching}
    GROUP BY t.id
  `;
  const total = db.prepare(`SELECT COUNT(*) AS matched_count,
    COALESCE(SUM(amount_cents),0) AS integral_cents,
    COALESCE(SUM(self_cents),0) AS personal_cents
    FROM (${matches})`);
  const samples = db.prepare(`SELECT description,card_name,category_name,txn_date,
    month,year,amount_cents,self_cents FROM (${matches})
    ORDER BY txn_date DESC,id DESC LIMIT 10`);
  return {
    list(userId,month,year,description='') {
      const text=escapeLike(description);
      return query.all(userId,month,year,text,`%${text}%`);
    },
    listRecent(userId) {return recent.all(userId);},
    searchPersonal(userId,start,end,filters={}) {
      const min=start.ano*12+start.mes,max=end.ano*12+end.mes;
      if(!Number.isSafeInteger(userId)||userId<1||min>max||max-min>23) throw new Error('ACERTTA_PERIOD_SCOPE');
      const description=escapeLike(searchTerm(filters.descricao));
      const category=escapeLike(searchTerm(filters.categoria));
      const card=escapeLike(filters.cartao);
      if(!description&&!category&&!card)throw new Error('ACERTTA_FILTER_REQUIRED');
      const selfId=Number(findSelf.get(userId)?.id||0);
      const args=[selfId,userId,min,max,description,`%${description}%`,category,`%${category}%`,card,`%${card}%`];
      return {summary:total.get(...args),rows:samples.all(...args)};
    }
  };
}
module.exports={createPurchasesRepository,searchTerm};
