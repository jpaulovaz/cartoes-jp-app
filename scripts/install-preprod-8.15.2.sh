#!/bin/sh
# AcerttaPay 8.15.2 - higiene estrutural sem mudanca financeira ou migration.
# Dry-run por padrao; a limpeza de arquivos e explicita e separada do restart.
set -eu
cd "$(dirname "$0")/.."
mode="${1:---dry-run}"
case "$mode" in
  --dry-run|--execute) ;;
  *) echo 'Uso: sh scripts/install-preprod-8.15.2.sh [--dry-run|--execute]' >&2; exit 2 ;;
esac
node - <<'JS'
const p=require('./package.json'),l=require('./package-lock.json');
if(p.name !== 'acerttapay-app' || p.version !== '8.15.2' || l.version !== p.version || l.packages?.['']?.version !== p.version)throw Error('VERSION_MISMATCH_8152');
if(JSON.stringify(p.dependencies)!==JSON.stringify(l.packages[''].dependencies))throw Error('LOCK_DEPENDENCIES_MISMATCH');
JS
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2; exit 1; }
fi
for file in server.js server.runtime.js src/pluggy/routes.js scripts/migrate.js scripts/verify-refactor.js scripts/verify-deployment.js; do
  node --check "$file"
done
python3 -c 'import ast,pathlib; ast.parse(pathlib.Path("scripts/cleanup-repository-8.15.2.py").read_text())'
node --test tests/deployment/v8-15-2-repo-cleanup.test.js
python3 scripts/cleanup-repository-8.15.2.py --dry-run
if [ "$mode" = '--dry-run' ]; then
  echo 'DRY_RUN_OK: 8.15.2; nenhum arquivo de negocio ou dado alterado.'
  echo 'Se ha arquivos retiraveis, execute a limpeza separada no Git, commite as exclusoes e faca novo pull.'
  exit 0
fi
python3 scripts/cleanup-repository-8.15.2.py --assert-clean
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 indisponivel.' >&2; exit 1; }
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_15_2_INSTALADO_PENDENTE_HOMOLOGACAO'
printf '%s\n' 'Sem migration, sem npm ci, sem alteracao de .env, SQLite ou cache PWA.'
