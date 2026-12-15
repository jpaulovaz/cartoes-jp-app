'use strict';

function tableExists(db, name) {
  return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
}

function columns(db, table) {
  if (!tableExists(db, table)) return new Set();
  const safe = String(table).replaceAll('"', '""');
  return new Set(db.prepare(`PRAGMA table_info("${safe}")`).all().map((row) => row.name));
}

function normalizeCategoryName(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

function sanitizeCategoryName(value) {
  return String(value || '').replace(/\s+/g, ' ').trim().slice(0, 60);
}

function collectCandidates(db) {
  const commonWhere = `t.purchase_category_id IS NULL AND trim(COALESCE(pt.category_name,''))<>''`;
  const rows = [];

  if (tableExists(db, 'pluggy_financial_links')) {
    rows.push(...db.prepare(`
      SELECT t.id AS local_txn_id, t.user_id AS local_user_id,
             pt.category_name, pt.category_id, 'direct' AS source_kind
      FROM transactions t
      JOIN pluggy_financial_links pfl
        ON pfl.user_id=t.user_id AND pfl.local_txn_id=t.id AND pfl.state='active'
      JOIN pluggy_transactions pt
        ON pt.user_id=pfl.user_id AND pt.item_id=pfl.item_id
       AND pt.account_id=pfl.account_id AND pt.transaction_id=pfl.transaction_id
      WHERE ${commonWhere}
    `).all());
  }

  if (tableExists(db, 'pluggy_shared_financial_links')) {
    rows.push(...db.prepare(`
      SELECT t.id AS local_txn_id, t.user_id AS local_user_id,
             pt.category_name, pt.category_id, 'shared' AS source_kind
      FROM transactions t
      JOIN pluggy_shared_financial_links psfl
        ON psfl.recipient_user_id=t.user_id AND psfl.recipient_local_txn_id=t.id AND psfl.state='active'
      JOIN pluggy_transactions pt
        ON pt.user_id=psfl.owner_user_id AND pt.item_id=psfl.item_id
       AND pt.account_id=psfl.account_id AND pt.transaction_id=psfl.transaction_id
      WHERE ${commonWhere}
    `).all());
  }

  const unique = new Map();
  for (const row of rows) unique.set(`${row.local_user_id}:${row.local_txn_id}`, row);
  return [...unique.values()];
}

function runBackfill(db, { apply = false } = {}) {
  const txnCols = columns(db, 'transactions');
  const pluggyCols = columns(db, 'pluggy_transactions');
  for (const required of ['purchase_category_id']) {
    if (!txnCols.has(required)) throw new Error(`transactions.${required} não existe. Execute npm run migrate primeiro.`);
  }
  for (const required of ['category_name', 'category_id']) {
    if (!pluggyCols.has(required)) throw new Error(`pluggy_transactions.${required} não existe. Execute npm run migrate e sincronize a Pluggy primeiro.`);
  }
  if (!tableExists(db, 'purchase_categories')) throw new Error('A tabela purchase_categories não existe. Execute npm run migrate primeiro.');

  const candidates = collectCandidates(db);
  const existingStmt = db.prepare(`
    SELECT id, name, normalized_name, active
    FROM purchase_categories
    WHERE user_id=? AND normalized_name=?
    LIMIT 1
  `);
  const maxSortStmt = db.prepare('SELECT COALESCE(MAX(sort_order),0) AS total FROM purchase_categories WHERE user_id=?');
  const insertStmt = db.prepare(`
    INSERT INTO purchase_categories(user_id,name,normalized_name,kind,active,sort_order,created_at,updated_at)
    VALUES(?,?,?,'custom',1,?,?,?)
  `);
  const reactivateStmt = db.prepare('UPDATE purchase_categories SET active=1,updated_at=? WHERE id=? AND user_id=?');
  const updateTxnStmt = db.prepare(`
    UPDATE transactions SET purchase_category_id=?
    WHERE id=? AND user_id=? AND purchase_category_id IS NULL
  `);

  const report = {
    mode: apply ? 'apply' : 'dry-run',
    candidates: candidates.length,
    direct: candidates.filter((row) => row.source_kind === 'direct').length,
    shared: candidates.filter((row) => row.source_kind === 'shared').length,
    updated: 0,
    existingCategories: 0,
    categoriesToCreate: 0,
    categoriesCreated: 0,
    categoriesToReactivate: 0,
    categoriesReactivated: 0,
    skipped: 0,
    plannedCategories: []
  };

  const simulated = new Map();
  const created = new Map();

  const work = () => {
    for (const row of candidates) {
      const userId = Number(row.local_user_id || 0);
      const localTxnId = Number(row.local_txn_id || 0);
      const label = sanitizeCategoryName(row.category_name);
      const normalized = normalizeCategoryName(label);
      if (!userId || !localTxnId || !label || !normalized) {
        report.skipped += 1;
        continue;
      }

      const key = `${userId}:${normalized}`;
      let category = created.get(key) || existingStmt.get(userId, normalized) || null;
      if (!category && simulated.has(key)) category = simulated.get(key);

      if (!category) {
        report.categoriesToCreate += 1;
        report.plannedCategories.push({ userId, name: label, pluggyCategoryId: row.category_id || null });
        if (apply) {
          const nextSort = Number(maxSortStmt.get(userId)?.total || 0) + 1;
          const stamp = new Date().toISOString();
          const info = insertStmt.run(userId, label, normalized, nextSort, stamp, stamp);
          category = { id: Number(info.lastInsertRowid), name: label, normalized_name: normalized, active: 1 };
          created.set(key, category);
          report.categoriesCreated += 1;
        } else {
          category = { id: null, name: label, normalized_name: normalized, active: 1, simulated: true };
          simulated.set(key, category);
        }
      } else {
        report.existingCategories += 1;
        if (Number(category.active || 0) === 0) {
          report.categoriesToReactivate += 1;
          if (apply && category.id) {
            reactivateStmt.run(new Date().toISOString(), category.id, userId);
            category = { ...category, active: 1 };
            created.set(key, category);
            report.categoriesReactivated += 1;
          }
        }
      }

      if (!apply) {
        report.updated += 1;
        continue;
      }
      if (!category?.id) {
        report.skipped += 1;
        continue;
      }
      report.updated += updateTxnStmt.run(category.id, localTxnId, userId).changes;
    }
    return report;
  };

  return apply && typeof db.transaction === 'function' ? db.transaction(work)() : work();
}

function printReport(report) {
  console.log(`Modo: ${report.mode}`);
  console.log(`Compras Pluggy sem categoria com categoria remota disponível: ${report.candidates}`);
  console.log(`  Diretas: ${report.direct}`);
  console.log(`  Compartilhadas: ${report.shared}`);
  console.log(`Categorias existentes reutilizadas: ${report.existingCategories}`);
  console.log(`Categorias novas ${report.mode === 'apply' ? 'criadas' : 'a criar'}: ${report.mode === 'apply' ? report.categoriesCreated : report.categoriesToCreate}`);
  console.log(`Categorias arquivadas ${report.mode === 'apply' ? 'reativadas' : 'a reativar'}: ${report.mode === 'apply' ? report.categoriesReactivated : report.categoriesToReactivate}`);
  console.log(`Compras ${report.mode === 'apply' ? 'atualizadas' : 'a atualizar'}: ${report.updated}`);
  if (report.skipped) console.log(`Ignoradas por dados inválidos/concorrência: ${report.skipped}`);
  if (report.mode === 'dry-run' && report.plannedCategories?.length) {
    const unique = new Map(report.plannedCategories.map((item) => [`${item.userId}:${normalizeCategoryName(item.name)}`, item]));
    console.log('Categorias previstas:');
    for (const item of unique.values()) console.log(`  usuário ${item.userId}: ${item.name}${item.pluggyCategoryId ? ` (Pluggy ${item.pluggyCategoryId})` : ''}`);
  }
}

if (require.main === module) {
  const apply = process.argv.includes('--apply');
  const db = require('../src/db');
  try {
    const report = runBackfill(db, { apply });
    printReport(report);
    if (!apply) console.log('\nNenhuma alteração foi gravada. Revise o resultado e execute novamente com --apply para confirmar.');
  } finally {
    if (typeof db.close === 'function') db.close();
  }
}

module.exports = { runBackfill, collectCandidates, normalizeCategoryName, sanitizeCategoryName };
