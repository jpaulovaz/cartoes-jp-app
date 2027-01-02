'use strict';
const { last4 } = require('./repository');
const { normalizePluggyDisplayText } = require('./display');
const {holderLabel, additionalEndings, endingRole} = require('./card-identity');
const ISO = () => new Date().toISOString();
const VALID_END = /^\d{4}$/;
const CLASSIFICATIONS = new Set(['review', 'card', 'administrative', 'ignored']);
function dayFromIso(value) {
  const match = String(value || '').match(/^\d{4}-\d{2}-(\d{2})/);
  const day = match ? Number(match[1]) : 0;
  return day >= 1 && day <= 31 ? day : null;
}

function namedError(code) { const err = new Error(code); err.code = code; return err; }
function numericId(raw, { optional = true } = {}) {
  if (optional && (raw === null || raw === undefined || String(raw).trim() === '')) return null;
  if (!/^[1-9]\d*$/.test(String(raw))) throw namedError('INVALID_REFERENCE');
  const n = Number(raw);
  if (!Number.isSafeInteger(n)) throw namedError('INVALID_REFERENCE');
  return n;
}
function validDay(raw) {
  if (raw === null || raw === undefined || String(raw).trim() === '') return null;
  const n = Number(raw);
  if (!/^\d{1,2}$/.test(String(raw)) || !Number.isInteger(n) || n < 1 || n > 31) throw namedError('INVALID_DAY');
  return n;
}
function displayBrand(raw) {
  const brand = String(raw || '').trim().toLowerCase();
  const known = new Set(['', 'visa','mastercard','elo','amex','hipercard','diners','discover','aura']);
  if (!known.has(brand)) throw namedError('INVALID_BRAND');
  return brand || null;
}
function nameValue(raw, code = 'INVALID_NAME') {
  const s = String(raw ?? '').trim();
  if (!s || s.length > 90 || /[\u0000-\u001f\u007f]/.test(s)) throw namedError(code);
  return s;
}

function createLinkService(db) {
  const tableExists = name => !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
  const peopleColumns = tableExists('people') ? new Set(db.prepare("PRAGMA table_info('people')").all().map(row => row.name)) : new Set();
  const localPersonPhotoExpr = peopleColumns.has('photo_url') ? "NULLIF(TRIM(COALESCE(p.photo_url,'')),'')" : 'NULL';
  const decorateAccount = row => row ? {
    ...row,
    display_name: normalizePluggyDisplayText(row.name || ''),
    display_level: normalizePluggyDisplayText(row.level || ''),
    bank_holder_label: holderLabel(row.holder_type),
    additional_card_endings: additionalEndings(row.additional_cards_json)
  } : row;
  const getAccount = (userId,itemId,accountId) => decorateAccount(db.prepare(`
    SELECT a.*, l.card_id, c.name AS linked_card_name, c.active AS linked_card_active
      FROM pluggy_accounts a
      LEFT JOIN pluggy_account_links l ON l.user_id=a.user_id AND l.item_id=a.item_id AND l.account_id=a.account_id
      LEFT JOIN cards c ON c.user_id=a.user_id AND c.id=l.card_id
      WHERE a.user_id=? AND a.item_id=? AND a.account_id=?
  `).get(userId,itemId,accountId));
  function assertAccount(userId,itemId,accountId) {
    const a = getAccount(userId,itemId,accountId);
    if (!a) throw namedError('ACCOUNT_NOT_FOUND');
    return a;
  }
  const listAccounts = (userId,itemId) => db.prepare(`
    SELECT a.*, l.card_id, c.name AS linked_card_name, c.active AS linked_card_active,
      (SELECT COUNT(*) FROM pluggy_card_endings e WHERE e.user_id=a.user_id AND e.item_id=a.item_id AND e.account_id=a.account_id AND e.classification='card') AS mapped_endings
      FROM pluggy_accounts a
      LEFT JOIN pluggy_account_links l ON l.user_id=a.user_id AND l.item_id=a.item_id AND l.account_id=a.account_id
      LEFT JOIN cards c ON c.user_id=a.user_id AND c.id=l.card_id
      WHERE a.user_id=? AND a.item_id=? ORDER BY a.name, a.account_id
  `).all(userId,itemId).map(decorateAccount);
  const hasSyntheticCards = tableExists('purchase_share_synthetic_cards');
  const listCards = userId => db.prepare(hasSyntheticCards
    ? `SELECT c.id,c.name,c.brand,c.close_day,c.due_day,c.active FROM cards c
       LEFT JOIN purchase_share_synthetic_cards s ON s.card_id=c.id AND s.recipient_user_id=c.user_id
       WHERE c.user_id=? AND COALESCE(c.active,1)=1 AND s.card_id IS NULL ORDER BY c.name`
    : `SELECT c.id,c.name,c.brand,c.close_day,c.due_day,c.active FROM cards c
       WHERE c.user_id=? AND COALESCE(c.active,1)=1 ORDER BY c.name`).all(userId);
  const listPeople = userId => db.prepare(`
    SELECT
      p.id,
      p.name,
      CASE WHEN f.rowid IS NOT NULL THEN 1 ELSE 0 END AS friendship_active,
      pal.linked_user_id,
      CASE
        WHEN ${localPersonPhotoExpr} IS NOT NULL THEN ${localPersonPhotoExpr}
        WHEN COALESCE(p.profile_kind, CASE WHEN COALESCE(p.is_owner,0)=1 THEN 'self' ELSE 'contact' END)='self' THEN
          CASE
            WHEN COALESCE(self_u.profile_photo_mode,'default')='none' THEN NULL
            WHEN NULLIF(TRIM(COALESCE(self_u.profile_photo_url,'')),'') IS NOT NULL THEN self_u.profile_photo_url
            WHEN COALESCE(self_u.profile_photo_mode,'default')='manual' THEN NULL
            ELSE NULLIF(TRIM(COALESCE(self_u.google_photo_url,'')),'')
          END
        WHEN f.rowid IS NOT NULL THEN
          CASE
            WHEN COALESCE(linked_u.profile_photo_mode,'default')='none' THEN NULL
            WHEN NULLIF(TRIM(COALESCE(linked_u.profile_photo_url,'')),'') IS NOT NULL THEN linked_u.profile_photo_url
            WHEN COALESCE(linked_u.profile_photo_mode,'default')='manual' THEN NULL
            ELSE NULLIF(TRIM(COALESCE(linked_u.google_photo_url,'')),'')
          END
        ELSE NULL
      END AS photo_url
    FROM people p
    LEFT JOIN users self_u ON self_u.id=p.user_id
    LEFT JOIN person_app_links pal ON pal.owner_user_id=p.user_id AND pal.person_id=p.id
    LEFT JOIN users linked_u ON linked_u.id=pal.linked_user_id AND COALESCE(linked_u.status,'active')<>'deleted'
    LEFT JOIN friendships f ON f.status='active' AND pal.linked_user_id IS NOT NULL
      AND f.user_low_id=CASE WHEN p.user_id<pal.linked_user_id THEN p.user_id ELSE pal.linked_user_id END
      AND f.user_high_id=CASE WHEN p.user_id<pal.linked_user_id THEN pal.linked_user_id ELSE p.user_id END
    WHERE p.user_id=? AND COALESCE(p.active,1)=1 AND COALESCE(p.status,'active')<>'deleted'
    ORDER BY COALESCE(p.profile_kind, CASE WHEN COALESCE(p.is_owner,0)=1 THEN 'self' ELSE 'contact' END)='self' DESC,
             lower(p.name),p.id
  `).all(userId);
  const listLinks = (userId,itemId,accountId) => db.prepare(`SELECT e.*, p.name AS person_name
    FROM pluggy_card_endings e LEFT JOIN people p ON p.user_id=e.user_id AND p.id=e.person_id
    WHERE e.user_id=? AND e.item_id=? AND e.account_id=?`).all(userId,itemId,accountId);

  function detectEndings(userId,itemId,accountId) {
    const account = assertAccount(userId,itemId,accountId);
    const found = new Map();
    function touch(end,source) {
      if (!VALID_END.test(end || '')) return;
      if (!found.has(end)) found.set(end,{last4:end,sources:new Set(),count:0,credits:0,debits:0,lastSeen:null});
      found.get(end).sources.add(source);
    }
    touch(account.last4,'Conta');
    let extras=[];
    try { extras = JSON.parse(account.additional_cards_json||'[]'); } catch (_) { /* L1 snapshot remains authoritative */ }
    if (Array.isArray(extras)) extras.forEach(x=>touch(last4(x),'Adicional'));
    const stats = db.prepare(`SELECT card_last4 AS last4, COUNT(*) AS count,
      SUM(CASE WHEN type='CREDIT' THEN 1 ELSE 0 END) AS credits,
      SUM(CASE WHEN type='DEBIT' THEN 1 ELSE 0 END) AS debits,
      MAX(transaction_date) AS lastSeen FROM pluggy_transactions
      WHERE user_id=? AND item_id=? AND account_id=? AND length(card_last4)=4
      GROUP BY card_last4`).all(userId,itemId,accountId);
    for (const t of stats) {
      if (!VALID_END.test(t.last4)) continue;
      touch(t.last4,'Transações');
      Object.assign(found.get(t.last4),{count:t.count,credits:t.credits,debits:t.debits,lastSeen:t.lastSeen});
    }
    const links = listLinks(userId,itemId,accountId);
    for (const l of links) if (l.manually_added) touch(l.last4,'Manual');
    for (const l of links) {
      // An association survives changes in remote snapshots, even if a card no longer appears.
      touch(l.last4,'Vínculo salvo');
    }
    const byEnd = new Map(links.map(l=>[l.last4,l]));
    return [...found.values()].map(x=>{
      const link=byEnd.get(x.last4);
      return {...x,sources:[...x.sources],
        bank_role: endingRole({cardLast4:x.last4,accountLast4:account.last4,
          bankHolderType:account.holder_type,additionalCards:account.additional_cards_json}),
        classification:link?.classification||'review',
        person_id:link?.person_id??null,person_name:link?.person_name||null,
        manually_added:!!link?.manually_added,
        possibleAdministrative:x.credits>0 && x.credits>x.debits};
    }).sort((a,b)=>{
      const pa=a.sources.includes('Adicional')?0:a.sources.includes('Conta')?1:2;
      const pb=b.sources.includes('Adicional')?0:b.sources.includes('Conta')?1:2;
      return pa-pb || b.count-a.count || a.last4.localeCompare(b.last4);
    });
  }
  function pluggyCardName(account) {
    const normalized=normalizePluggyDisplayText(account?.display_name || account?.name || '');
    return normalized ? nameValue(normalized) : '';
  }
  function persistAccountCardLink(userId,itemId,accountId,cardId,account) {
    db.prepare(`INSERT INTO pluggy_account_links(user_id,item_id,account_id,card_id,updated_at)
      VALUES(?,?,?,?,?) ON CONFLICT(user_id,item_id,account_id)
      DO UPDATE SET card_id=excluded.card_id,updated_at=excluded.updated_at`)
      .run(userId,itemId,accountId,cardId,ISO());
    if (!cardId) return cardId;

    const remoteName=pluggyCardName(account);
    if (remoteName) {
      const conflict=db.prepare(`SELECT id FROM cards
        WHERE user_id=? AND id<>? AND lower(name)=lower(?) LIMIT 1`).get(userId,cardId,remoteName);
      if (conflict) throw namedError('CARD_ALREADY_EXISTS');
    }
    const bill=tableExists('pluggy_bills') ? db.prepare(`SELECT due_date,closing_date FROM pluggy_bills
      WHERE user_id=? AND item_id=? AND account_id=?
      ORDER BY CASE WHEN due_date>=date('now') THEN 0 ELSE 1 END, CASE WHEN due_date>=date('now') THEN due_date END ASC, due_date DESC
      LIMIT 1`).get(userId,itemId,accountId) : null;
    const dueDay=dayFromIso(bill?.due_date), closeDay=dayFromIso(bill?.closing_date);
    db.prepare(`UPDATE cards
      SET name=CASE WHEN ?<>'' THEN ? ELSE name END,
          due_day=COALESCE(due_day,?),
          close_day=COALESCE(close_day,?)
      WHERE id=? AND user_id=?`)
      .run(remoteName,remoteName,dueDay,closeDay,cardId,userId);
    return cardId;
  }
  function accountCardLink(userId,itemId,accountId,rawCardId) {
    const account=assertAccount(userId,itemId,accountId);
    const cardId=numericId(rawCardId);
    const linkedCard = cardId ? db.prepare(hasSyntheticCards
      ? `SELECT c.id FROM cards c LEFT JOIN purchase_share_synthetic_cards s ON s.card_id=c.id WHERE c.id=? AND c.user_id=? AND COALESCE(c.active,1)=1 AND s.card_id IS NULL`
      : `SELECT c.id FROM cards c WHERE c.id=? AND c.user_id=? AND COALESCE(c.active,1)=1`).get(cardId,userId) : null;
    if (cardId && !linkedCard) {
      throw namedError('CARD_NOT_FOUND');
    }
    const apply=()=>persistAccountCardLink(userId,itemId,accountId,cardId,account);
    return typeof db.transaction==='function' ? db.transaction(apply)() : apply();
  }
  function createCardAndLink(userId,itemId,accountId,fields={}) {
    assertAccount(userId,itemId,accountId);
    const name=nameValue(fields.name);
    const dueDay=validDay(fields.due_day), closeDay=validDay(fields.close_day);
    const brand=displayBrand(fields.brand);
    return db.transaction(()=>{
      if (db.prepare('SELECT id FROM cards WHERE user_id=? AND lower(name)=lower(?)').get(userId,name)) throw namedError('CARD_ALREADY_EXISTS');
      const created=db.prepare(`INSERT INTO cards(user_id,name,due_day,close_day,holiday_scope,brand,active,created_at)
        VALUES(?,?,?,?,?,?,1,?)`).run(userId,name,dueDay,closeDay,'BR',brand,ISO());
      persistAccountCardLink(userId,itemId,accountId,Number(created.lastInsertRowid),assertAccount(userId,itemId,accountId));
      return Number(created.lastInsertRowid);
    })();
  }
  function createCardFromAccountAndLink(userId,itemId,accountId) {
    const account=assertAccount(userId,itemId,accountId);
    const name=nameValue(account.display_name || normalizePluggyDisplayText(account.name || ''));
    const brand=displayBrand(account.brand);
    const bills=tableExists('pluggy_bills') ? db.prepare(`SELECT due_date,closing_date FROM pluggy_bills
      WHERE user_id=? AND item_id=? AND account_id=?
      ORDER BY CASE WHEN due_date>=date('now') THEN 0 ELSE 1 END, CASE WHEN due_date>=date('now') THEN due_date END ASC, due_date DESC
      LIMIT 1`).get(userId,itemId,accountId) : null;
    return createCardAndLink(userId,itemId,accountId,{
      name,brand,
      due_day:dayFromIso(bills?.due_date),
      close_day:dayFromIso(bills?.closing_date)
    });
  }
  function createLocalPerson(userId,rawName) {
    const name=nameValue(rawName);
    return db.transaction(()=>{
      const previous=db.prepare(`SELECT id FROM people WHERE user_id=? AND lower(name)=lower(?)
        AND COALESCE(status,'active')<>'deleted'`).get(userId,name);
      if (previous) throw namedError('PERSON_ALREADY_EXISTS');
      const created=db.prepare(`INSERT INTO people(user_id,name,active,is_owner,profile_kind,status,created_at)
        VALUES(?,?,1,0,'contact','active',?)`).run(userId,name,ISO());
      return Number(created.lastInsertRowid);
    })();
  }
  function addManualEnding(userId,itemId,accountId,rawLast4) {
    assertAccount(userId,itemId,accountId);
    const end=String(rawLast4??'').trim();
    if (!VALID_END.test(end)) throw namedError('INVALID_ENDING');
    if (detectEndings(userId,itemId,accountId).some(e=>e.last4===end)) throw namedError('ENDING_ALREADY_EXISTS');
    db.prepare(`INSERT INTO pluggy_card_endings(user_id,item_id,account_id,last4,classification,person_id,manually_added,updated_at)
      VALUES(?,?,?,?,'review',NULL,1,?)`).run(userId,itemId,accountId,end,ISO());
  }
  function saveEnding(userId,itemId,accountId,rawEnd,classification,rawPersonId) {
    assertAccount(userId,itemId,accountId);
    const end=String(rawEnd ?? '').trim();
    if (!VALID_END.test(end)) throw namedError('INVALID_ENDING');
    if (!detectEndings(userId,itemId,accountId).some(e=>e.last4===end)) throw namedError('ENDING_NOT_FOUND');
    if (!CLASSIFICATIONS.has(classification)) throw namedError('INVALID_CLASSIFICATION');
    // A person chosen for an unclassified/admin final must not be silently discarded.
    // The UI disables that choice unless the final is marked as a purchase card.
    const requestedPerson=String(rawPersonId ?? '').trim();
    if (classification!=='card' && requestedPerson) throw namedError('PERSON_REQUIRES_CARD_CLASSIFICATION');
    const personId=classification==='card' ? numericId(rawPersonId) : null;
    if (personId && !db.prepare(`SELECT id FROM people WHERE id=? AND user_id=?
      AND COALESCE(active,1)=1 AND COALESCE(status,'active')<>'deleted'`).get(personId,userId)) {
      throw namedError('PERSON_NOT_FOUND');
    }
    db.prepare(`INSERT INTO pluggy_card_endings(user_id,item_id,account_id,last4,classification,person_id,manually_added,updated_at)
      VALUES(?,?,?,?,?,?,0,?) ON CONFLICT(user_id,item_id,account_id,last4)
      DO UPDATE SET classification=excluded.classification, person_id=excluded.person_id, updated_at=excluded.updated_at`)
      .run(userId,itemId,accountId,end,classification,personId,ISO());
    return {last4:end,classification,personId};
  }
  function saveEndingsBatch(userId,itemId,accountId,rows=[]) {
    assertAccount(userId,itemId,accountId);
    const available=new Map(detectEndings(userId,itemId,accountId).map(e=>[e.last4,e]));
    const seen=new Set();
    const prepared=[];
    for(const row of rows){
      const end=String(row?.last4??'').trim();
      if(!VALID_END.test(end) || !available.has(end)) throw namedError('ENDING_NOT_FOUND');
      if(seen.has(end)) throw namedError('INVALID_ENDING');
      seen.add(end);
      const classification=String(row?.classification||'').trim();
      if(!CLASSIFICATIONS.has(classification)) throw namedError('INVALID_CLASSIFICATION');
      const requestedPerson=String(row?.person_id??'').trim();
      if(classification!=='card' && requestedPerson) throw namedError('PERSON_REQUIRES_CARD_CLASSIFICATION');
      const personId=classification==='card'?numericId(row?.person_id):null;
      if(personId && !db.prepare(`SELECT id FROM people WHERE id=? AND user_id=?
        AND COALESCE(active,1)=1 AND COALESCE(status,'active')<>'deleted'`).get(personId,userId)){
        throw namedError('PERSON_NOT_FOUND');
      }
      prepared.push({last4:end,classification,personId});
    }
    if(prepared.length!==available.size) throw namedError('ENDING_BATCH_INCOMPLETE');
    const stamp=ISO();
    db.transaction(()=>{
      const stmt=db.prepare(`INSERT INTO pluggy_card_endings(user_id,item_id,account_id,last4,classification,person_id,manually_added,updated_at)
        VALUES(?,?,?,?,?,?,0,?) ON CONFLICT(user_id,item_id,account_id,last4)
        DO UPDATE SET classification=excluded.classification,person_id=excluded.person_id,updated_at=excluded.updated_at`);
      for(const row of prepared) stmt.run(userId,itemId,accountId,row.last4,row.classification,row.personId,stamp);
    })();
    return prepared;
  }

  function itemOverview(userId,itemId) {
    const accounts=listAccounts(userId,itemId);
    let endings=0, pending=0, linked=0;
    for (const a of accounts) {
      if (a.card_id && a.linked_card_name && a.linked_card_active) linked++;
      const found=detectEndings(userId,itemId,a.account_id);
      endings+=found.length;
      pending+=found.filter(x=>x.classification==='review').length;
    }
    return {accounts:accounts.length, linkedAccounts:linked, endings, pending};
  }
  return {getAccount, listAccounts, listCards, listPeople, detectEndings, accountCardLink,
    createCardAndLink, createCardFromAccountAndLink, createLocalPerson, addManualEnding, saveEnding, saveEndingsBatch, itemOverview};
}
module.exports = {createLinkService,numericId,validDay,displayBrand,namedError};
