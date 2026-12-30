#!/bin/sh
# AcerttaPay 8.14.0: non-destructive Pluggy Item-ID reconciliation migration.
# Does NOT perform any Item substitution. DRY-RUN is the default.
set -eu
cd "$(dirname "$0")/.."
# Use the same environment configuration as the live server for backup AND
# migration. Never print .env values; already-exported variables take precedence.
if [ -f .env ]; then
  [ -d node_modules/dotenv ] || { echo 'BLOQUEADO: dotenv nao instalado; nao executar migration em outro banco.' >&2; exit 1; }
  NODE_OPTIONS="${NODE_OPTIONS:+$NODE_OPTIONS }--require=dotenv/config"
  export NODE_OPTIONS
fi
mode="${1:---dry-run}"
case "$mode" in
  --dry-run|--execute) ;;
  *) echo 'Uso: sh scripts/install-preprod-8.14.0.sh [--dry-run|--execute]' >&2; exit 2 ;;
esac
version=$(node -p "require('./package.json').version")
[ "$version" = '8.14.0' ] || { echo "BLOQUEADO: esperado 8.14.0; encontrado $version" >&2; exit 1; }
node -e "const p=require('./package.json'),l=require('./package-lock.json');if(p.version!==l.version||p.version!==l.packages[''].version)process.exit(1)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2; exit 1; }
fi
for file in src/pluggy/schema-v814.js src/pluggy/item-reconciliation-v814.js src/pluggy/remote-id-bridge.js src/pluggy/item-id-review-v814.js src/pluggy/item-id-replacement.js src/pluggy/collector.js src/pluggy/repository.js src/pluggy/migrations.js src/pluggy/routes.js src/pluggy/sync-l5.js src/pluggy/finance-l4.js src/services/pluggyItemLifecycle.service.js src/services/bankAccounts.service.js src/repositories/bankAccounts.repository.js public/pluggy-institution-edit.js public/sw.js scripts/backup-sqlite-before-pluggy814.js; do
  node --check "$file"
done
node_major=$(node -p 'Number(process.versions.node.split(".")[0])')
if [ "$node_major" -ge 22 ]; then
  node --test tests/pluggy/v8-12-item-id-replacement.test.js tests/pluggy/v8-14-item-reconciliation.test.js tests/pluggy/consolidated-migrations.test.js
else
  echo 'Node inferior a 22: os testes baseados em node:sqlite exigem Node 22. Valide-os no ambiente de CI.'
fi
node scripts/backup-sqlite-before-pluggy814.js --dry-run
if [ "$mode" = '--dry-run' ]; then
  echo 'DRY_RUN_OK: revisar os testes, backup, PM2 e a migration; nenhuma gravacao realizada.'
  echo 'Para aplicar conscientemente: sh scripts/install-preprod-8.14.0.sh --execute'
  exit 0
fi
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 ausente.' >&2; exit 1; }
node scripts/backup-sqlite-before-pluggy814.js --execute
pm2 stop acerttapay
if ! npm run migrate; then
  echo 'BLOQUEADO: migration falhou. PM2 permanece parado. Restaure o backup WAL-consistente apos investigar.' >&2
  exit 1
fi
node - <<'JS'
const db=require('./src/db');
const required=['pluggy_item_account_aliases','pluggy_item_transaction_aliases','pluggy_item_bill_aliases','pluggy_item_replacement_holds','pluggy_item_replacement_legacy'];
for(const table of required){if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))throw new Error('MIGRATION_INCOMPLETE:'+table);}
if(db.pragma('quick_check(1)',{simple:true})!=='ok')throw new Error('SQLITE_CHECK_FAILED');
console.log('PLUGGY_8_14_SCHEMA_AND_INTEGRITY_OK');
JS
npm run verify:summary
npm run verify:summary-ui
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_14_0_INSTALADO_PENDENTE_HOMOLOGACAO'
printf '%s\n' 'A troca real do Item ID NAO foi executada. Valide na Pre-Producao; feche e reabra o PWA.'
