#!/bin/sh
# AcerttaPay 8.12.1: somente interface /month, sem DDL nem alteracoes no banco.
set -eu
cd "$(dirname "$0")/.."
case "${1:-}" in
  --dry-run)
    echo 'DRY-RUN: verificar versao/branch, sintaxe, testes, summary e reiniciar PM2; sem migrations/backup/alteracoes financeiras.'
    node -p "'AcerttaPay ' + require('./package.json').version"
    exit 0 ;;
  '') ;;
  *) echo 'Uso: sh scripts/install-preprod-8.12.1.sh [--dry-run]' >&2; exit 2 ;;
esac
version=$(node -p "require('./package.json').version")
[ "$version" = '8.12.1' ] || { echo "BLOQUEADO: esperado 8.12.1, encontrado $version" >&2; exit 1; }
node -e "const p=require('./package.json'),l=require('./package-lock.json');if(p.version!==l.version||p.version!==l.packages[''].version)process.exit(1)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2; exit 1; }
fi
for source in server.runtime.js public/app.js public/sw.js src/services/monthLiveRefresh.service.js src/controllers/purchaseSharing.controller.js; do
  node --check "$source"
done
node --test \
  tests/ui/v8-12-1-month-live-actions.test.js \
  tests/performance/v8-4-4-month-live-refresh.test.js \
  tests/performance/v8-4-2-month-progressive.test.js \
  tests/ui/v8-4-3-month-loading-behavior.test.js \
  tests/ui/v8-4-4-month-participants-scroll.test.js \
  tests/pluggy/v8-12-item-id-replacement.test.js
npm run verify:summary
npm run verify:summary-ui
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 ausente.' >&2; exit 1; }
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_12_1_INSTALADO_PENDENTE_HOMOLOGACAO'
printf '%s\n' 'Feche e reabra o PWA para atualizar o cache da lista de compras.'
