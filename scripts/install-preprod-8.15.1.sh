#!/bin/sh
# AcerttaPay 8.15.1 - feedback de consultas Pluggy; sem migracao ou importacao.
# Execucao em dry-run por padrao.
set -eu
cd "$(dirname "$0")/.."
if [ -f .env ]; then
  [ -d node_modules/dotenv ] || { echo 'BLOQUEADO: dotenv ausente.' >&2; exit 1; }
  NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--require=dotenv/config"
  export NODE_OPTIONS
fi
mode="${1:---dry-run}"
case "$mode" in
  --dry-run|--execute) ;;
  *) echo 'Uso: sh scripts/install-preprod-8.15.1.sh [--dry-run|--execute]' >&2; exit 2 ;;
esac
node - <<'JS'
const p=require('./package.json'),l=require('./package-lock.json');
if(p.version!=='8.15.1'||l.version!==p.version||l.packages[''].version!==p.version)throw Error('VERSION_MISMATCH_8_15_1');
if(JSON.stringify(p.dependencies)!==JSON.stringify(l.packages[''].dependencies))throw Error('LOCKFILE_DEPENDENCIES_MISMATCH');
JS
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2; exit 1; }
fi
for file in src/pluggy/routes.js public/app.js public/sw.js scripts/backup-sqlite-before-pluggy8151.js; do
  node --check "$file"
done
node --test tests/ui/v8-15-1-pluggy-feedback.test.js tests/ui/v8-15-native-reconnection-ui.test.js
node scripts/backup-sqlite-before-pluggy8151.js --dry-run
if [ "$mode" = '--dry-run' ]; then
  echo 'DRY_RUN_OK: 8.15.1 sem mudanca no banco, importacao, migration, backup ou restart.'
  echo 'Para instalar: sh scripts/install-preprod-8.15.1.sh --execute'
  exit 0
fi
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 ausente.' >&2; exit 1; }
# Protecao contra operacoes em andamento. Nenhuma gravacao neste passo.
node - <<'JS'
const db=require('./src/db');
const has=name=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);
for(const [table,statuses] of [
 ['pluggy_item_replacement_operations',['queued','validating','backing_up','committing']],
 ['pluggy_reconnection_import_jobs',['queued','collecting','importing']],
 ['pluggy_sync_runs',['RUNNING']]
]){
 if(!has(table))continue;
 const params=statuses.map(()=>'?').join(',');
 const row=db.prepare(`SELECT COUNT(*) n FROM ${table} WHERE status IN (${params})`).get(...statuses);
 if(Number(row?.n||0))throw Error('BLOQUEADO: operacao em andamento: '+table);
}
if(db.pragma('quick_check(1)',{simple:true})!=='ok')throw Error('BLOQUEADO: integridade SQLite');
JS
node scripts/backup-sqlite-before-pluggy8151.js --execute
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_15_1_INSTALADO_PENDENTE_HOMOLOGACAO'
printf '%s\n' 'Nenhuma compra foi importada. Reabra o PWA para atualizar os assets.'
