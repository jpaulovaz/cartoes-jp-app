#!/bin/sh
# AcerttaPay 8.14.2 -- SQLITE_BUSY_SNAPSHOT fix (Pre-Producao).
# Dry-run default; no migrations, remote Item ID change, or financial writes.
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
  *) echo 'Uso: sh scripts/install-preprod-8.14.2.sh [--dry-run|--execute]' >&2; exit 2 ;;
esac
version=$(node -p "require('./package.json').version")
[ "$version" = '8.14.2' ] || { echo "BLOQUEADO: esperado 8.14.2; encontrado $version" >&2; exit 1; }
node -e "const p=require('./package.json'),l=require('./package-lock.json');if(p.version!==l.version||p.version!==l.packages[''].version)process.exit(1)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2; exit 1; }
fi
for file in src/pluggy/item-id-replacement.js src/pluggy/item-replacement-worker-v8141.js scripts/backup-sqlite-before-pluggy8142.js tests/pluggy/v8-12-item-id-replacement.test.js tests/pluggy/v8-14-item-reconciliation.test.js; do
  node --check "$file"
done
node --test tests/pluggy/v8-12-item-id-replacement.test.js tests/pluggy/v8-14-1-item-operation.test.js
node_major=$(node -p 'Number(process.versions.node.split(".")[0])')
if [ "$node_major" -ge 22 ]; then
  node --test tests/pluggy/v8-14-item-reconciliation.test.js
fi
node scripts/backup-sqlite-before-pluggy8142.js --dry-run
if [ "$mode" = '--dry-run' ]; then
  echo 'DRY_RUN_OK: nenhuma escrita. Para aplicar: sh scripts/install-preprod-8.14.2.sh --execute'
  exit 0
fi
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 ausente.' >&2; exit 1; }
# No in-flight replacement may be interrupted by the deployment.
node - <<'JS'
const db=require('./src/db');
const found=db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='pluggy_item_replacement_operations'").get();
if(!found)throw Error('BLOQUEADO: migration 8.14.1 ausente.');
const n=db.prepare("SELECT COUNT(*) n FROM pluggy_item_replacement_operations WHERE status IN ('queued','validating','backing_up','committing')").get().n;
if(n)throw Error('BLOQUEADO: substituicao Item ID em andamento.');
if(db.pragma('quick_check(1)',{simple:true})!=='ok')throw Error('SQLITE_CHECK_FAILED');
JS
node scripts/backup-sqlite-before-pluggy8142.js --execute
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_14_2_INSTALADO_PENDENTE_HOMOLOGACAO'
printf '%s\n' 'Nenhum Item ID foi substituido automaticamente. Revalidar manualmente no modal Pluggy.'
