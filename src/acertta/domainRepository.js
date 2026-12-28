'use strict';

// Adaptadores de leitura para os dominios ja persistidos pelo AcerttaPay.
// Nenhum identificador de usuario, SQL, tabela ou coluna vem do Gemini.
const {selectByName}=require('./finance');
const text=value=>String(value||'').trim().slice(0,80);
const like=value=>text(value).toLowerCase().replace(/[\\%_]/g,'\\$&');
const monthKey=(month,year)=>year*12+month;
function createDomainRepository(db){
  if(!db||typeof db.prepare!=='function')throw new TypeError('ACERTTA_DB_REQUIRED');
  const rows=(sql,...args)=>db.prepare(sql).all(...args);
  const one=(sql,...args)=>db.prepare(sql).get(...args);
  const hasTable=name=>Boolean(one("SELECT 1 AS found FROM sqlite_master WHERE type='table' AND name=?",name));
  function listPeople(userId){
    return rows(`SELECT id,name,profile_kind,is_owner,status FROM people
      WHERE user_id=? AND COALESCE(status,'active')<>'deleted' ORDER BY name LIMIT 500`,userId);
  }
  function person(userId,name){
    const found=selectByName(listPeople(userId).filter(p=>p.profile_kind!=='self'&&!Number(p.is_owner)),text(name),'name');
    if(found.match)return {id:Number(found.match.id),name:found.match.name};
    return {id:0,name:'',candidates:found.candidates};
  }
  function cards(userId){
    return rows('SELECT name,close_day,due_day,active,brand FROM cards WHERE user_id=? ORDER BY active DESC,name LIMIT 100',userId);
  }
  function searchPurchases(userId,options={}){
    const scope=options.scope;
    const params=[];
    const predicates=['t.user_id=?'];
    const whereParams=[userId];
    if(scope==='mes'||scope==='intervalo'){
      const start=options.start,end=options.end;
      if(!start||!end||monthKey(end.mes,end.ano)<monthKey(start.mes,start.ano)||monthKey(end.mes,end.ano)-monthKey(start.mes,start.ano)>23)
        throw new Error('ACERTTA_PURCHASE_PERIOD_INVALID');
      predicates.push('(COALESCE(t.due_year,i.year)*12+COALESCE(t.due_month,i.month)) BETWEEN ? AND ?');
      whereParams.push(monthKey(start.mes,start.ano),monthKey(end.mes,end.ano));
    }
    for(const [column,value] of [['t.description',options.descricao],['c.name',options.cartao],['COALESCE(pc.normalized_name,pc.name,\'\')',options.categoria]]){
      if(value){predicates.push(`LOWER(${column}) LIKE ? ESCAPE '\\'`);whereParams.push(`%${like(value)}%`);}
    }
    if(options.personId){
      predicates.push(`EXISTS(SELECT 1 FROM allocations pa
        JOIN people pp ON pp.id=pa.person_id AND pp.user_id=pa.user_id
        WHERE pa.user_id=t.user_id AND pa.transaction_id=t.id AND pa.person_id=?
          AND COALESCE(pp.status,'active')<>'deleted')`);
      whereParams.push(options.personId);
    }
    if(options.atribuicao==='com_rateio'){
      predicates.push('EXISTS(SELECT 1 FROM allocations aa WHERE aa.user_id=t.user_id AND aa.transaction_id=t.id)');
    }else if(options.atribuicao==='sem_rateio'){
      predicates.push('NOT EXISTS(SELECT 1 FROM allocations aa WHERE aa.user_id=t.user_id AND aa.transaction_id=t.id)');
    }
    const self=one(`SELECT id FROM people WHERE user_id=? AND COALESCE(status,'active')<>'deleted'
      AND (profile_kind='self' OR (COALESCE(profile_kind,'')<>'contact' AND COALESCE(is_owner,0)=1)) ORDER BY id LIMIT 1`,userId);
    const ownId=Number(self?.id||0);
    const source=`SELECT t.id,t.description,t.amount_cents,t.txn_date,c.name AS card_name,
      COALESCE(t.due_month,i.month) AS month,COALESCE(t.due_year,i.year) AS year,
      COALESCE(pc.name,'Sem categoria') AS category_name,
      COALESCE(SUM(CASE WHEN a.person_id=? THEN a.share_cents ELSE 0 END),0) AS self_cents,
      COALESCE(SUM(CASE WHEN a.person_id=? THEN a.share_cents ELSE 0 END),0) AS participant_cents,
      COUNT(a.id) AS allocations_count,
      CASE WHEN t.parent_txn_id IS NOT NULL OR EXISTS(
        SELECT 1 FROM transactions child WHERE child.user_id=t.user_id AND child.parent_txn_id=t.id)
        THEN 1 ELSE 0 END AS has_installments
      FROM transactions t
      JOIN cards c ON c.id=t.card_id AND c.user_id=t.user_id
      LEFT JOIN imports i ON i.id=t.import_id AND i.user_id=t.user_id
      LEFT JOIN purchase_categories pc ON pc.id=t.purchase_category_id AND pc.user_id=t.user_id
      LEFT JOIN allocations a ON a.transaction_id=t.id AND a.user_id=t.user_id
      WHERE ${predicates.join(' AND ')} GROUP BY t.id`;
    params.push(ownId,Number(options.personId||0),...whereParams);
    const order=options.ordenacao==='maior_valor'?'amount_cents DESC,id DESC':
      options.ordenacao==='menor_valor'?'amount_cents ASC,id DESC':'txn_date DESC,id DESC';
    const count=one(`SELECT COUNT(*) AS count,COALESCE(SUM(amount_cents),0) AS integral,
      COALESCE(SUM(self_cents),0) AS personal, COALESCE(SUM(participant_cents),0) AS attributed
      FROM (${source})`,...params);
    // A ordenacao e o limite ANTECEDEM o filtro referencial "dessas dez, quais parceladas".
    const limit=options.limite;
    const selected=rows(`SELECT * FROM (${source}) ORDER BY ${order} LIMIT ?`,...params,limit);
    const samples=options.somente_parceladas?selected.filter(r=>Number(r.has_installments)===1):selected;
    return {summary:count,rows:samples,selectedCount:selected.length,selectedTotal:selected.reduce((s,r)=>s+Number(r.amount_cents||0),0)};
  }
  function bankAccounts(userId){
    if(!hasTable('pluggy_bank_accounts'))return null;
    return rows(`SELECT item_id,account_id,institution_name,name,marketing_name,number_last4,
      balance_cents,currency_code,last_success_at,last_error FROM pluggy_bank_accounts
      WHERE user_id=? AND enabled=1 AND remote_present=1
      ORDER BY institution_name,name LIMIT 100`,userId);
  }
  function bankTransactions(userId,account,start,end,limite){
    if(!hasTable('pluggy_bank_transactions'))return null;
    return rows(`SELECT transaction_date,description,amount_cents,type,status,category_name,
      is_self_transfer,is_credit_card_payment,currency_code
      FROM pluggy_bank_transactions WHERE user_id=? AND item_id=? AND account_id=?
        AND transaction_date>=? AND transaction_date<? AND remote_present=1
      ORDER BY transaction_date DESC,transaction_id DESC LIMIT ?`,userId,account.item_id,account.account_id,start,end,limite);
  }
  function pluggyItems(userId){
    if(!hasTable('pluggy_items'))return null;
    return rows(`SELECT item_id,label,connector_name,institution_name,remote_status,execution_status,
      last_checked_at,last_success_at,last_error,consent_expires_at FROM pluggy_items
      WHERE user_id=? ORDER BY institution_name,label LIMIT 100`,userId);
  }
  function pluggyRuns(userId,itemId,limite){
    if(!hasTable('pluggy_sync_runs'))return null;
    return rows(`SELECT status,started_at,finished_at,accounts_count,bills_count,transactions_count,error_code
      FROM pluggy_sync_runs WHERE user_id=? AND item_id=? ORDER BY id DESC LIMIT ?`,userId,itemId,limite);
  }
  function notifications(userId,unreadOnly,limite){
    if(!hasTable('notifications'))return null;
    return rows(`SELECT type,title,is_read,created_at FROM notifications
      WHERE user_id=? ${unreadOnly?'AND is_read=0':''} ORDER BY id DESC LIMIT ?`,userId,limite);
  }
  function imports(userId,limite){
    if(!hasTable('imports'))return null;
    return rows(`SELECT i.month,i.year,i.created_at,c.name AS card_name,
      (SELECT COUNT(*) FROM transactions t WHERE t.user_id=i.user_id AND t.import_id=i.id) AS purchase_count
      FROM imports i JOIN cards c ON c.id=i.card_id AND c.user_id=i.user_id
      WHERE i.user_id=? ORDER BY i.id DESC LIMIT ?`,userId,limite);
  }
  return {listPeople,person,cards,searchPurchases,bankAccounts,bankTransactions,pluggyItems,pluggyRuns,notifications,imports};
}
module.exports={createDomainRepository};
