#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

version=$(node -p "require('./package.json').version")
[ "$version" = '8.8.0' ] || { echo "BLOQUEADO: versão inesperada: $version"; exit 1; }
node -e "const p=require('./package.json'),l=require('./package-lock.json');if(p.version!==l.version||p.version!==l.packages[''].version)process.exit(1)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento"; exit 1; }
fi

for source in src/acertta/*.js public/acertta.js public/sw.js; do
  node --check "$source"
done
node --test tests/acertta/*.test.js tests/ui/v8-6-1-acertta-pwa.test.js

[ -s docs/acertta/conhecimento/trechos_conhecimento_8.7.0.jsonl ] || { echo 'BLOQUEADO: índice do manual ausente'; exit 1; }
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 indisponível'; exit 1; }
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_8_0_INSTALADO_PENDENTE_HOMOLOGACAO'
