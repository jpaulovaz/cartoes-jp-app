#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

version=$(node -p "require('./package.json').version")
[ "$version" = '8.7.0' ] || { echo "BLOQUEADO: versao inesperada: $version"; exit 1; }
node -e "const p=require('./package.json'),l=require('./package-lock.json');if(p.version!==l.version||p.version!==l.packages[''].version)process.exit(1)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento"; exit 1; }
fi

node --check src/acertta/periods.js
node --check src/acertta/insightsRepository.js
node --check src/acertta/advancedFinance.js
node --check src/acertta/service.js
node --check src/acertta/controller.js
node --check src/acertta/routes.js
node --check public/acertta.js
node --check public/sw.js
node --test tests/acertta/*.test.js tests/ui/v8-6-1-acertta-pwa.test.js

# Nao ha migration, novas dependencias ou alteracao no .env nesta versao.
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 indisponivel'; exit 1; }
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_7_0_INSTALADO_PENDENTE_HOMOLOGACAO'
