#!/bin/sh
# AcerttaPay 8.14.1: item replacement operation status, no automatic replacement.
# Defaults to dry-run. No data deletion. Target: development/pre-production only.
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
  *) echo 'Uso: sh scripts/install-preprod-8.14.1.sh [--dry-run|--execute]' >&2; exit 2 ;;
esac
version=$(node -p "require('./package.json').version")
[ "$version" = '8.14.1' ] || { echo "BLOQUEADO: esperado 8.14.1; encontrado $version" >&2; exit 1; }
node -e "const p=require('./package.json'),l=require('./package-lock.json');if(p.version!==l.version||p.version!==l.packages[''].version)process.exit(1)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2; exit 1; }
fi
for file in src/pluggy/schema-v8141.js src/pluggy/item-replacement-operations-v8141.js src/pluggy/item-replacement-worker-v8141.js src/pluggy/item-id-replacement.js src/pluggy/routes.js src/pluggy/repository.js src/pluggy/migrations.js public/pluggy-institution-edit.js public/sw.js scripts/backup-sqlite-before-pluggy8141.js; do
  node --check "$file"
done
node --test tests/pluggy/v8-14-1-item-operation.test.js tests/pluggy/v8-12-item-id-replacement.test.js
node_major=$(node -p 'Number(process.versions.node.split(".")[0])')
if [ "$node_major" -ge 22 ]; then
  node --test tests/pluggy/v8-14-item-reconciliation.test.js tests/pluggy/consolidated-migrations.test.js
else
  echo 'Node 20: testes node:sqlite adicionais requerem Node 22. Os testes 8.14.1 e 8.12 sao executados com better-sqlite3.'
fi
node scripts/backup-sqlite-before-pluggy8141.js --dry-run
if [ "$mode" = '--dry-run' ]; then
  echo 'DRY_RUN_OK: sem gravacao. Para executar: sh scripts/install-preprod-8.14.1.sh --execute'
  exit 0
fi
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 ausente.' >&2; exit 1; }
node - <<'JS'
const db=require('./src/db');
const table=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_item_replacement_operations'").get();
if(table){
 const n=db.prepare("SELECT COUNT(*) n FROM pluggy_item_replacement_operations WHERE status IN ('queued','validating','backing_up','committing')").get().n;
 if(n)throw Error('BLOQUEADO: substituicao de Item ID em andamento. Nao reiniciar.');
}
JS
node scripts/backup-sqlite-before-pluggy8141.js --execute
pm2 stop acerttapay
if ! npm run migrate; then
  echo 'BLOQUEADO: migration falhou; PM2 permanece parado. Investigue e restaure backup WAL-consistente se necessario.' >&2
  exit 1
fi
node - <<'JS'
const db=require('./src/db');
for(const name of ['pluggy_item_account_aliases','pluggy_item_transaction_aliases','pluggy_item_bill_aliases','pluggy_item_replacement_operations']){
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name))throw Error('MIGRATION_INCOMPLETE: '+name);
}
if(db.pragma('quick_check(1)',{simple:true})!=='ok')throw Error('SQLITE_CHECK_FAILED');
console.log('PLUGGY_8_14_1_SCHEMA_INTEGRITY_OK');
JS
npm run verify:summary
npm run verify:summary-ui
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_14_1_INSTALADO_PENDENTE_HOMOLOGACAO'
printf '%s\n' 'Nenhum Item ID foi substituido automaticamente. Reabrir PWA para atualizar cache.'
