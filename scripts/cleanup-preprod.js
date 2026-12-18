'use strict';

const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const pkgPath = path.join(root, 'package.json');
if (!fs.existsSync(pkgPath)) throw new Error('package.json ausente; limpeza abortada.');
const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
if (pkg.name !== 'acerttapay-app' || pkg.version !== '7.15.0') {
  throw new Error(`Base inesperada (${pkg.name || '?'} ${pkg.version || '?'}); limpeza abortada.`);
}

const releaseDeleteManifest = path.join(root, 'DELETE_FILES_7.0.0.txt');
const releaseDeleteFiles = fs.existsSync(releaseDeleteManifest)
  ? fs.readFileSync(releaseDeleteManifest, 'utf8').split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  : [];

const legacyFiles = [
  ...releaseDeleteFiles,
  'ARQUIVOS_ALTERADOS.txt',
  'ARQUIVOS_DO_HOTFIX.txt',
  'CHANGELOG_GITHUB.md',
  'INSTALACAO.md',
  'MANIFESTO_ALTERACOES.txt',
  'REMOVER_ARQUIVOS.txt',
  'REMOVER_OBSOLETOS_V5.sh',
  'first_login_create.txt',
  'import.ejs',
  'pluggy_exportar_cartoes.sh',
  'scripts/run-tests-or-verify.js',
  'scripts/migrate-pluggy-fin07b1.js',
  'scripts/migrate-pluggy-fin07c1.js',
  'scripts/migrate-pluggy-l1.js',
  'scripts/migrate-pluggy-l2.js',
  'scripts/migrate-pluggy-l3.js',
  'scripts/migrate-pluggy-l4.js',
  'scripts/migrate-pluggy-l4a.js',
  'scripts/migrate-pluggy-l5.js',
  'scripts/migrate-pluggy-l5-1.js',
  'scripts/migrate-pluggy-l5-2.js',
  'scripts/migrate-pluggy-l6-1.js',
  'scripts/reset-pluggy-lab-fin07b1.js',
  'scripts/reset-pluggy-lab-fin07b2.js',
  'scripts/reset-pluggy-lab-l4a.js',
  'docs/shared-purchase-projections-rollout.md',
  'public/docs/guia-pix-cartao-fase2.html',
  'scripts/verify-shared-purchase-projections.js',
  'src/controllers/sharedDebts.controller.js',
  'src/privateDebtReminders.js',
  'src/repositories/sharedDebts.repository.js',
  'src/repositories/sharedPurchaseProjection.repository.js',
  'src/routes/sharedDebts.routes.js',
  'src/services/sharedDebts.service.js',
  'src/services/sharedPurchaseProjection.service.js',
  'views/people-compras-comigo.ejs',
  'views/shared-debts.ejs'
];

let removedFiles = 0;
for (const rel of legacyFiles) {
  const full = path.join(root, rel);
  if (!full.startsWith(root + path.sep)) throw new Error(`Caminho inseguro: ${rel}`);
  if (!fs.existsSync(full)) continue;
  const stat = fs.lstatSync(full);
  if (stat.isDirectory()) fs.rmSync(full, { recursive: true, force: true });
  else fs.unlinkSync(full);
  removedFiles += 1;
  console.log(`Removido: ${rel}`);
}

const excludedRoots = new Set(['.git', 'node_modules', 'data', 'storage']);
function cleanJunk(dir, relBase = '') {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const rel = relBase ? `${relBase}/${entry.name}` : entry.name;
    if (!relBase && excludedRoots.has(entry.name)) continue;
    if (rel === 'public/uploads' || rel.startsWith('public/uploads/')) continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      cleanJunk(full, rel);
      continue;
    }
    if (entry.name === '.DS_Store' || entry.name === 'Thumbs.db' || entry.name.endsWith('.orig') || entry.name.endsWith('.rej') || entry.name.endsWith('~')) {
      fs.unlinkSync(full);
      removedFiles += 1;
      console.log(`Removido: ${rel}`);
    }
  }
}
cleanJunk(root);

const dbPath = process.env.ORGANIZAPAY_DB_PATH || path.join(root, 'data', 'app.db');
let dbSummary = 'Banco inexistente; nenhuma limpeza de schema executada.';
if (fs.existsSync(dbPath)) {
  const Database = require('better-sqlite3');
  const db = new Database(dbPath);
  try {
    require('./migrate-v5-remove-sharing')(db);
    const obsoleteTables = require('./migrate-v5-remove-sharing').REMOVED_TABLES || [];
    const survivors = obsoleteTables.filter((name) => db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name));
    if (survivors.length) throw new Error(`Tabelas obsoletas persistiram: ${survivors.join(', ')}`);
    const integrity = db.pragma('integrity_check', { simple: true });
    if (integrity !== 'ok') throw new Error(`SQLite integrity_check: ${integrity}`);
    const fk = db.pragma('foreign_key_check');
    if (fk.length) throw new Error(`SQLite foreign_key_check: ${fk.length} violacao(oes)`);
    dbSummary = `Schema legado removido/confirmado; integrity_check=ok; foreign_key_check=ok.`;
  } finally {
    db.close();
  }
}

console.log(`Limpeza concluida: ${removedFiles} arquivo(s) legado(s)/temporario(s) removido(s).`);
console.log(dbSummary);
console.log('Preservados por desenho: .git, .env, node_modules, data de runtime, storage, uploads e sessions.sqlite.');
console.log('As tabelas pluggy_card_shares/pluggy_share_baseline permanecem como compatibilidade historica da migracao L6.1.');
