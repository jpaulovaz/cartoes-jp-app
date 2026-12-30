#!/bin/sh
# AcerttaPay 8.15.0 - reconexao Pluggy no fluxo nativo.
# --dry-run por padrao. Nenhuma compra e importada durante a instalacao.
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
  *) echo 'Uso: sh scripts/install-preprod-8.15.0.sh [--dry-run|--execute]' >&2; exit 2 ;;
esac
node - <<'JS'
const p=require('./package.json'),l=require('./package-lock.json');
if(p.version!=='8.15.0'||p.version!==l.version||p.version!==l.packages[''].version)throw Error('VERSION_MISMATCH_8_15_0');
if(JSON.stringify(p.dependencies)!==JSON.stringify(l.packages[''].dependencies))throw Error('LOCKFILE_DEPENDENCIES_MISMATCH');
JS
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2; exit 1; }
fi
# A antiga interface paralela foi removida por mudanca arquitetural aprovada.
for old in tests/ui/v8-14-4-pluggy-review-ui.test.js public/pluggy-reconnection-import-v8145.js tests/ui/v8-14-5-reconnection-import-ui.test.js; do
  [ ! -e "$old" ] || { echo "BLOQUEADO: arquivo de interface ou teste obsoleto: $old" >&2; exit 1; }
done
for file in src/pluggy/collector.js src/pluggy/duplicates-fin07b1.js src/pluggy/item-id-replacement.js \
  src/pluggy/preview-l3.js src/pluggy/remote-id-bridge.js src/pluggy/repository.js \
  src/pluggy/routes.js src/pluggy/sync-l5.js public/pluggy-institution-edit.js public/sw.js \
  scripts/backup-sqlite-before-pluggy8150.js; do
  node --check "$file"
done
node --test tests/ui/v8-15-native-reconnection-ui.test.js tests/ui/v8-14-6-pluggy-native-import-ui.test.js \
  tests/ui/v8-14-3-pluggy-item-modal.test.js
node_major=$(node -p 'Number(process.versions.node.split(".")[0])')
if [ "$node_major" -ge 22 ]; then
  node --test tests/pluggy/v8-15-native-reconnection.test.js tests/pluggy/v8-15-native-duplicates.test.js
else
  echo 'Node 20: testes node:sqlite (Node >=22) devem rodar em CI/estacao de testes.'
fi
node scripts/backup-sqlite-before-pluggy8150.js --dry-run
if [ "$mode" = '--dry-run' ]; then
  echo 'DRY_RUN_OK: sem importacao, migration, backup ou restart.'
  echo 'Para instalar: sh scripts/install-preprod-8.15.0.sh --execute'
  exit 0
fi
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 ausente.' >&2; exit 1; }
node - <<'JS'
const db=require('./src/db');
const has=n=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(n);
for(const name of ['pluggy_item_account_aliases','pluggy_item_replacement_holds','pluggy_item_replacement_legacy']){
 if(!has(name))throw Error('BLOQUEADO: migration existente incompleta: '+name);
}
for(const [table,statuses] of [
 ['pluggy_item_replacement_operations',["queued","validating","backing_up","committing"]],
 ['pluggy_reconnection_import_jobs',["queued","collecting","importing"]],
 ['pluggy_sync_runs',["RUNNING"]]
]){
 if(!has(table))continue;
 const params=statuses.map(()=>'?').join(',');
 const row=db.prepare(`SELECT COUNT(*) n FROM ${table} WHERE status IN (${params})`).get(...statuses);
 if(Number(row?.n||0))throw Error('BLOQUEADO: operacao em andamento: '+table);
}
if(db.pragma('quick_check(1)',{simple:true})!=='ok')throw Error('BLOQUEADO: SQL integrity check failed');
JS
node scripts/backup-sqlite-before-pluggy8150.js --execute
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_15_0_INSTALADO_PENDENTE_HOMOLOGACAO'
printf '%s\n' 'Nao importou compras. Reabra o PWA para atualizar os assets.'
