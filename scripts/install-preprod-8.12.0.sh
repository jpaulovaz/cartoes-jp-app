#!/bin/sh
# AcerttaPay 8.12.0 - migration and guarded Pluggy remote Item replacement.
# Never executes an actual replacement or deletes any connection/financial row.
set -eu
cd "$(dirname "$0")/.."
case "${1:-}" in
  --dry-run)
    node scripts/backup-sqlite-before-pluggy812.js --dry-run
    echo 'PLANO: validate branch/version, run tests, backup SQLite, stop PM2, migrate, verify, start PM2.'
    exit 0 ;;
  '') ;;
  *) echo 'Uso: sh scripts/install-preprod-8.12.0.sh [--dry-run]' >&2; exit 2 ;;
esac
version=$(node -p "require('./package.json').version")
[ "$version" = '8.12.0' ] || { echo "BLOQUEADO: esperado 8.12.0, encontrado $version" >&2; exit 1; }
node -e "const p=require('./package.json'),l=require('./package-lock.json');if(p.version!==l.version||p.version!==l.packages[''].version)process.exit(1)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2; exit 1; }
fi
for source in src/pluggy/item-id-replacement.js src/pluggy/schema-v812.js src/pluggy/collector.js src/pluggy/repository.js src/pluggy/routes.js src/repositories/pluggyWebhook.repository.js src/services/pluggyWebhook.service.js src/services/pluggyItemLifecycle.service.js src/services/bankAccounts.service.js public/pluggy-institution-edit.js public/sw.js scripts/backup-sqlite-before-pluggy812.js; do
  node --check "$source"
done
node --test tests/pluggy/v8-12-item-id-replacement.test.js
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 ausente.' >&2; exit 1; }
node scripts/backup-sqlite-before-pluggy812.js --execute
# Stop the application before DDL. A failed migration leaves the service stopped
# so the administrator can inspect and restore the verified backup if necessary.
pm2 stop acerttapay
if ! npm run migrate; then
  echo 'BLOQUEADO: migration falhou. Servico permanece parado. Verifique o backup antes de restaurar ou tentar novamente.' >&2
  exit 1
fi
npm run verify:summary
npm run verify:summary-ui
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_12_0_INSTALADO_PENDENTE_HOMOLOGACAO'
printf '%s\n' 'Verifique o modal do lapis, a previa Pluggy e a integridade antes de confirmar qualquer substituicao.'
printf '%s\n' 'Feche e reabra o PWA para atualizar o script do modal.'
