#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

function fp(value) {
  return crypto.createHash('sha256').update(String(value || ''), 'utf8').digest('hex').slice(0, 12);
}
function last4(value) {
  const digits = String(value || '').replace(/\D/g, '');
  return digits ? digits.slice(-4) : null;
}
function rootDir() {
  const cwd = process.cwd();
  if (fs.existsSync(path.join(cwd, 'src', 'pluggy', 'client.js'))) return cwd;
  const parent = path.resolve(__dirname, '..');
  if (fs.existsSync(path.join(parent, 'src', 'pluggy', 'client.js'))) return parent;
  throw new Error('Execute na raiz do AcerttaPay ou coloque o arquivo em scripts/.');
}

(async () => {
  const root = rootDir();
  process.chdir(root);
  require('dotenv').config({ path: path.join(root, '.env') });
  const Database = require('better-sqlite3');
  const { decryptSecret } = require(path.join(root, 'src', 'pluggy', 'crypto.js'));
  const { makeClient } = require(path.join(root, 'src', 'pluggy', 'client.js'));

  const dbPath = path.resolve(process.env.ORGANIZAPAY_DB_PATH || path.join(root, 'data', 'app.db'));
  const db = new Database(dbPath, { readonly: true, fileMustExist: true });
  db.pragma('query_only = ON');

  try {
    const creds = db.prepare(`
      SELECT user_id, client_id, encrypted_secret
      FROM pluggy_credentials
      WHERE enabled=1
      ORDER BY user_id
    `).all();
    if (creds.length !== 1) throw new Error(`Esperava 1 usuario Pluggy ativo; encontrados: ${creds.length}`);

    const userId = Number(creds[0].user_id);
    const localItems = db.prepare(`
      SELECT item_id, label, institution_name, connector_name, remote_status, execution_status,
             last_checked_at, last_success_at
      FROM pluggy_items
      WHERE user_id=?
      ORDER BY label, item_id
    `).all(userId);

    const unmatched = db.prepare(`
      SELECT DISTINCT item_id
      FROM pluggy_webhook_events
      WHERE user_id=?
        AND item_id IS NOT NULL
        AND result_json LIKE '%ITEM_NOT_REGISTERED%'
      ORDER BY item_id
    `).all(userId).map(r => String(r.item_id));

    const allIds = [...new Set([...localItems.map(r => String(r.item_id)), ...unmatched])];
    const localById = new Map(localItems.map(r => [String(r.item_id), r]));

    const secret = decryptSecret(creds[0].encrypted_secret, userId, process.env);
    const api = makeClient(creds[0].client_id, secret);
    await api.auth();

    const rows = [];
    for (const itemId of allIds) {
      const out = {
        itemId,
        registeredLocally: localById.has(itemId),
        local: localById.get(itemId) || null,
        remote: null,
        accounts: [],
        error: null
      };
      try {
        const item = await api.item(itemId);
        out.remote = {
          id: item.id || null,
          status: item.status || null,
          executionStatus: item.executionStatus || null,
          createdAt: item.createdAt || null,
          updatedAt: item.updatedAt || null,
          lastUpdatedAt: item.lastUpdatedAt || null,
          clientUserId: item.clientUserId ?? null,
          connector: item.connector ? {
            id: item.connector.id ?? null,
            name: item.connector.name ?? null,
            type: item.connector.type ?? null,
            healthStatus: item.connector.health?.status ?? null
          } : null
        };
        const accounts = await api.allAccounts(itemId);
        out.accounts = accounts.results.map(a => ({
          fingerprint: fp(a.id),
          type: a.type ?? null,
          subtype: a.subtype ?? null,
          name: a.name ?? null,
          marketingName: a.marketingName ?? null,
          numberLast4: last4(a.number),
          currencyCode: a.currencyCode ?? null,
          balance: typeof a.balance === 'number' ? a.balance : null,
          createdAt: a.createdAt ?? null,
          updatedAt: a.updatedAt ?? null
        }));
      } catch (e) {
        out.error = { message: e.message || String(e), status: e.status || null, safeCode: e.safeCode || null };
      }
      rows.push(out);
    }

    const report = {
      generatedAt: new Date().toISOString(),
      readOnly: true,
      userId,
      clientIdSuffix: String(creds[0].client_id || '').slice(-6),
      unmatchedWebhookItemIds: unmatched,
      items: rows
    };

    const outDir = path.join(root, 'data', 'diagnostics');
    fs.mkdirSync(outDir, { recursive: true });
    const outFile = path.join(outDir, `pluggy-webhook-item-map-${new Date().toISOString().replace(/[-:.]/g, '').replace('Z','Z')}.json`);
    fs.writeFileSync(outFile, JSON.stringify(report, null, 2), { mode: 0o600 });
    console.log(`OK: ${outFile}`);
    console.log(`Items locais: ${localItems.length}; Items de webhook nao registrados: ${unmatched.length}`);
  } finally {
    db.close();
  }
})().catch(err => {
  console.error('ERRO:', err && (err.stack || err.message) || err);
  process.exitCode = 1;
});
