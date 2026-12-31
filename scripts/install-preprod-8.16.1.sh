#!/bin/sh
# AcerttaPay 8.16.1: correcao de datas Pluggy. Dry-run e verificacoes antes de restart.
set -eu
cd "$(dirname "$0")/.."
mode="${1:---dry-run}"
case "$mode" in
  --dry-run|--execute) ;;
  *) echo 'Uso: sh scripts/install-preprod-8.16.1.sh [--dry-run|--execute]' >&2; exit 2 ;;
esac
node - <<'JS'
const p=require('./package.json'),l=require('./package-lock.json');
if(p.name!=='acerttapay-app'||p.version!=='8.16.1'||l.version!==p.version||l.packages?.['']?.version!==p.version)throw Error('VERSION_MISMATCH_8161');
if(JSON.stringify(p.dependencies)!==JSON.stringify(l.packages[''].dependencies))throw Error('LOCK_DEPENDENCIES_MISMATCH');
if(p.pwaAssetVersion!=='8.16.0')throw Error('PWA_CACHE_VERSION_MISMATCH');
JS
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2; exit 1; }
fi
for file in src/pluggy/dates-l4a.js src/pluggy/sync-l5.js server.js server.runtime.js src/messageCatalog.js src/messageAdminService.js src/messageResolver.js src/messageCsvService.js src/messagePreviewFixtures.js src/pluggy/notificationMessageContext.js src/sharing/service.js src/services/pluggyWebhook.service.js public/sw.js; do
  node --check "$file"
done
python3 -c 'import ast,pathlib;ast.parse(pathlib.Path("scripts/cleanup-repository-8.15.2.py").read_text())'
node --test tests/pluggy/v8-16-1-date-normalization.test.js
node --test tests/messages/v8-16-0-message-variables.test.js
if [ "$mode" = '--dry-run' ]; then
  echo 'DRY_RUN_OK: 8.16.1 verificada; nenhum banco, arquivo ou processo alterado.'
  exit 0
fi
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 indisponivel.' >&2; exit 1; }
# Read-only inspection: do not interrupt Pluggy runs/reconnections or a pending commit.
node - <<'JS'
const db=require('./src/db');
const has=name=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
for(const [table,statuses] of [
 ['pluggy_item_replacement_operations',['queued','validating','backing_up','committing']],
 ['pluggy_reconnection_import_jobs',['queued','collecting','importing']],
 ['pluggy_sync_runs',['RUNNING']]
]){
 if(!has(table))continue;
 const row=db.prepare(`SELECT COUNT(*) n FROM ${table} WHERE status IN (${statuses.map(()=>'?').join(',')})`).get(...statuses);
 if(Number(row?.n||0))throw Error('BLOQUEADO: operacao Pluggy em andamento: '+table);
}
if(db.pragma('quick_check(1)',{simple:true})!=='ok')throw Error('BLOQUEADO: integridade SQLite');
JS
# Reuses WAL-consistent verified SQLite backup code. No schema or SQL change.
node scripts/backup-sqlite-before-pluggy8151.js --execute
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_16_1_INSTALADO_PENDENTE_HOMOLOGACAO'
printf '%s\n' 'Sem migration ou npm install; assets/PWA inalterados.'
