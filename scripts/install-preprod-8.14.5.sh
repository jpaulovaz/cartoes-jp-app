#!/bin/sh
# AcerttaPay 8.14.5: importacao sob demanda de compras aprovadas da reconexao.
# DRY-RUN por padrao. Nunca executa importacao de compras durante instalacao.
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
  *) echo 'Uso: sh scripts/install-preprod-8.14.5.sh [--dry-run|--execute]' >&2; exit 2 ;;
esac
version=$(node -p "require('./package.json').version")
[ "$version" = '8.14.5' ] || { echo "BLOQUEADO: esperado 8.14.5; encontrado $version" >&2; exit 1; }
node -e "const p=require('./package.json'),l=require('./package-lock.json');if(p.version!==l.version||p.version!==l.packages[''].version)process.exit(1)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2; exit 1; }
fi
for file in src/pluggy/remote-id-bridge.js src/pluggy/reconnection-import-v8145.js \
  src/pluggy/schema-v8145.js src/pluggy/migrations.js src/pluggy/routes.js \
  public/pluggy-reconnection-import-v8145.js public/sw.js \
  scripts/backup-sqlite-before-pluggy8145.js \
  tests/ui/v8-14-5-reconnection-import-ui.test.js tests/pluggy/v8-14-5-reconnection-import.test.js; do
  node --check "$file"
done
node --test tests/ui/v8-14-3-pluggy-item-modal.test.js \
  tests/ui/v8-14-4-pluggy-review-ui.test.js \
  tests/ui/v8-14-5-reconnection-import-ui.test.js
node_major=$(node -p 'Number(process.versions.node.split(".")[0])')
if [ "$node_major" -ge 22 ]; then
  node --test tests/pluggy/v8-14-5-reconnection-import.test.js \
    tests/pluggy/v8-14-4-item-reconnect-bulk.test.js \
    tests/pluggy/consolidated-migrations.test.js
else
  echo 'Node 20: testes de SQLite em node:sqlite requerem Node >=22; executar em CI Node >=22.'
fi
node scripts/backup-sqlite-before-pluggy8145.js --dry-run
if [ "$mode" = '--dry-run' ]; then
  echo 'DRY_RUN_OK: nenhuma migration, importacao ou reinicio executado.'
  echo 'Para instalar apos revisar: sh scripts/install-preprod-8.14.5.sh --execute'
  exit 0
fi
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 ausente.' >&2; exit 1; }
node - <<'JS'
const db=require('./src/db');
function has(name){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}
if(!has('pluggy_item_replacement_holds')||!has('pluggy_item_account_aliases'))throw Error('MIGRATION_8140_INCOMPLETE');
if(has('pluggy_item_replacement_operations')){
 const n=db.prepare("SELECT COUNT(*) n FROM pluggy_item_replacement_operations WHERE status IN ('queued','validating','backing_up','committing')").get().n;
 if(n)throw Error('BLOQUEADO: substituicao de Item ID em andamento.');
}
if(has('pluggy_reconnection_import_jobs')){
 const n=db.prepare("SELECT COUNT(*) n FROM pluggy_reconnection_import_jobs WHERE status IN ('queued','collecting','importing')").get().n;
 if(n)throw Error('BLOQUEADO: importacao de reconexao em andamento.');
}
if(has('pluggy_sync_runs')){
 const n=db.prepare("SELECT COUNT(*) n FROM pluggy_sync_runs WHERE status='RUNNING'").get().n;
 if(n)throw Error('BLOQUEADO: sincronizacao Pluggy em andamento.');
}
if(db.pragma('quick_check(1)',{simple:true})!=='ok')throw Error('SQLITE_CHECK_FAILED');
JS
# SQLite backup with WAL semantics before schema writes; no financial decisions.
node scripts/backup-sqlite-before-pluggy8145.js --execute
pm2 stop acerttapay
if ! npm run migrate; then
  echo 'BLOQUEADO: migration falhou. PM2 permanece parado; investigar antes de restaurar o backup.' >&2
  exit 1
fi
node - <<'JS'
const db=require('./src/db');
for(const name of ['pluggy_reconnection_import_jobs','pluggy_item_replacement_holds','pluggy_item_account_aliases']){
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name))throw Error('MIGRATION_INCOMPLETE: '+name);
}
if(db.pragma('quick_check(1)',{simple:true})!=='ok')throw Error('SQLITE_CHECK_FAILED');
console.log('PLUGGY_8_14_5_SCHEMA_INTEGRITY_OK');
JS
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_14_5_INSTALADO_PENDENTE_HOMOLOGACAO'
printf '%s\n' 'Nenhuma compra importada pela instalacao. Reabra o PWA para carregar a nova interface.'
