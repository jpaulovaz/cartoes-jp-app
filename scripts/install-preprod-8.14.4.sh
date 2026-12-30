#!/bin/sh
# AcerttaPay 8.14.4: revisao em lote de transacoes apos reconexao Pluggy.
# Dry-run por padrao; este instalador NAO decide revisoes nem importa compras.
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
  *) echo 'Uso: sh scripts/install-preprod-8.14.4.sh [--dry-run|--execute]' >&2; exit 2 ;;
esac
version=$(node -p "require('./package.json').version")
[ "$version" = '8.14.4' ] || { echo "BLOQUEADO: esperado 8.14.4; encontrado $version" >&2; exit 1; }
node -e "const p=require('./package.json'),l=require('./package-lock.json');if(p.version!==l.version||p.version!==l.packages[''].version)process.exit(1)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2; exit 1; }
fi
for file in src/pluggy/item-id-review-v814.js src/pluggy/routes.js public/pluggy-institution-edit.js public/sw.js tests/pluggy/v8-14-4-item-reconnect-bulk.test.js tests/ui/v8-14-4-pluggy-review-ui.test.js; do
  node --check "$file"
done
node_major=$(node -p 'Number(process.versions.node.split(".")[0])')
# UI interaction checks also run in the production Node 20 runtime.
node --test tests/ui/v8-14-3-pluggy-item-modal.test.js tests/ui/v8-14-4-pluggy-review-ui.test.js
if [ "$node_major" -ge 22 ]; then
  node --test tests/pluggy/v8-14-4-item-reconnect-bulk.test.js tests/pluggy/v8-14-item-reconciliation.test.js
else
  echo 'Node 20: testes SQLite do lote requerem Node 22; UI e sintaxe verificadas. Rodar suite SQLite em CI Node 22.'
fi
if [ "$mode" = '--dry-run' ]; then
  echo 'DRY_RUN_OK: nenhum dado foi escrito. Para aplicar: sh scripts/install-preprod-8.14.4.sh --execute'
  exit 0
fi
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 ausente.' >&2; exit 1; }
node - <<'JS'
const db=require('./src/db');
const required=['pluggy_item_replacement_operations','pluggy_item_replacement_holds','pluggy_item_account_aliases'];
for(const table of required){
 if(!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(table))throw Error('MIGRATION_INCOMPLETE: '+table);
}
const running=db.prepare("SELECT COUNT(*) n FROM pluggy_item_replacement_operations WHERE status IN ('queued','validating','backing_up','committing')").get().n;
if(running)throw Error('BLOQUEADO: substituicao de Item ID em andamento.');
if(db.pragma('quick_check(1)',{simple:true})!=='ok')throw Error('SQLITE_CHECK_FAILED');
JS
# Consistent WAL-aware SQLite snapshot before a deployment affecting review actions.
node scripts/backup-sqlite-before-pluggy8142.js --execute
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_14_4_INSTALADO_PENDENTE_HOMOLOGACAO'
printf '%s\n' 'Nenhum Item ID ou registro em revisao foi alterado. Reabra PWA para atualizar o cache.'
