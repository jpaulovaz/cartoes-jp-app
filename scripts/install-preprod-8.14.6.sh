#!/bin/sh
# AcerttaPay 8.14.6: remove o painel paralelo da reconexao Pluggy.
# dry-run por padrao; nenhuma importacao, migration ou alteracao de banco.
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
  *) echo 'Uso: sh scripts/install-preprod-8.14.6.sh [--dry-run|--execute]' >&2; exit 2 ;;
esac
node - <<'JS'
const p=require('./package.json'),l=require('./package-lock.json');
if(p.version!=='8.14.6'||p.version!==l.version||p.version!==l.packages[''].version){
 throw new Error('VERSION_MISMATCH_8_14_6');
}
JS
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2; exit 1; }
fi
for old in public/pluggy-reconnection-import-v8145.js tests/ui/v8-14-5-reconnection-import-ui.test.js; do
  [ ! -f "$old" ] || { echo "BLOQUEADO: arquivo legado permanece: $old. Remova-o do Git antes de instalar." >&2; exit 1; }
done
node --check public/sw.js
node --check public/pluggy-institution-edit.js
node --test tests/ui/v8-14-6-pluggy-native-import-ui.test.js \
  tests/ui/v8-14-4-pluggy-review-ui.test.js \
  tests/ui/v8-14-3-pluggy-item-modal.test.js
if [ "$mode" = '--dry-run' ]; then
  echo 'DRY_RUN_OK: painel removido; nenhuma gravacao ou reinicio executado.'
  echo 'Para instalar: sh scripts/install-preprod-8.14.6.sh --execute'
  exit 0
fi
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 ausente.' >&2; exit 1; }
# Confere que nao interromperemos uma operacao de substituicao/importacao.
node - <<'JS'
const db=require('./src/db');
function exists(name){return !!db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name=?").get(name);}
for(const [table,status] of [
  ['pluggy_item_replacement_operations',"'queued','validating','backing_up','committing'"],
  ['pluggy_reconnection_import_jobs',"'queued','collecting','importing'"],
  ['pluggy_sync_runs',"'RUNNING'"]]){
 if(!exists(table))continue;
 const n=db.prepare(`SELECT COUNT(*) n FROM ${table} WHERE status IN (${status})`).get().n;
 if(n)throw Error('BLOQUEADO: operacao financeira/Pluggy em andamento em '+table);
}
if(db.pragma('quick_check(1)',{simple:true})!=='ok')throw Error('SQLITE_CHECK_FAILED');
JS
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_14_6_INSTALADO_PENDENTE_HOMOLOGACAO'
printf '%s\n' 'Feche e reabra o PWA: caches e assets da versao 8.14.5 foram substituidos.'
