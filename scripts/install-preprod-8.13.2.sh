#!/bin/sh
# AcerttaPay 8.13.2: layout compacto e estimativa pessoal, somente leitura. Sem migracao.
set -eu
cd "$(dirname "$0")/.."
case "${1:-}" in
  --dry-run)
    echo 'DRY-RUN: revisar versao, branch, sintaxe, testes de Analytics, verificadores e PM2; sem modificacoes.'
    node -p "'AcerttaPay ' + require('./package.json').version"
    exit 0 ;;
  '') ;;
  *) echo 'Uso: sh scripts/install-preprod-8.13.2.sh [--dry-run]' >&2; exit 2 ;;
esac
version=$(node -p "require('./package.json').version")
[ "$version" = '8.13.2' ] || { echo "BLOQUEADO: esperado 8.13.2, encontrado $version" >&2; exit 1; }
node -e "const p=require('./package.json'),l=require('./package-lock.json');if(p.version!==l.version||p.version!==l.packages[''].version)process.exit(1)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2; exit 1; }
fi
for source in server.runtime.js public/app.js public/sw.js src/services/analyticsSelection.service.js src/services/analyticsFlow.service.js src/services/financeControl.service.js src/services/summary.service.js src/repositories/summary.repository.js src/controllers/summary.controller.js; do
  node --check "$source"
done
node --test tests/ui/v8-13-analytics-chart.test.js tests/ui/v8-13-2-flow-layout.test.js tests/ui/v8-12-1-month-live-actions.test.js
node_major=$(node -p 'Number(process.versions.node.split(".")[0])')
if [ "$node_major" -ge 22 ]; then
  node --test tests/finance/v8-13-analytics-participants-flow.test.js tests/finance/v8-13-2-flow-forecast.test.js tests/finance/v8-2-1-flow.test.js
else
  echo 'Node inferior a 22: testes que exigem node:sqlite nao rodam neste servidor (executados na validacao do pacote com Node 22).'
fi
npm run verify:summary
npm run verify:summary-ui
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 ausente.' >&2; exit 1; }
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_13_2_INSTALADO_PENDENTE_HOMOLOGACAO'
printf '%s\n' 'Feche e reabra o aplicativo no celular para atualizar o cache.'
