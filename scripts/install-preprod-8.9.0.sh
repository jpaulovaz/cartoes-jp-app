#!/bin/sh
# Instalador seguro para Pre-Producao: nenhuma migration nem alteracao de dados.
set -eu
cd "$(dirname "$0")/.."

version=$(node -p "require('./package.json').version")
[ "$version" = '8.9.0' ] || { echo "BLOQUEADO: versao inesperada: $version"; exit 1; }
node -e "const p=require('./package.json'),l=require('./package-lock.json');if(p.version!==l.version||p.version!==l.packages[''].version)process.exit(1)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento"; exit 1; }
fi

for source in src/acertta/*.js public/acertta.js public/sw.js; do
  node --check "$source"
done
[ -s docs/acertta/conhecimento/trechos_conhecimento_8.8.1.jsonl ] || { echo 'BLOQUEADO: indice do manual ausente'; exit 1; }
node --test tests/acertta/*.test.js tests/ui/v8-6-1-acertta-pwa.test.js
npm run verify:summary
npm run verify:summary-ui

command -v curl >/dev/null 2>&1 || { echo 'BLOQUEADO: curl indisponivel'; exit 1; }
curl --fail --silent --show-error --max-time 5 http://127.0.0.1:11434/api/version >/dev/null || {
  echo 'BLOQUEADO: Ollama local indisponivel em 127.0.0.1:11434'; exit 1;
}
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 indisponivel'; exit 1; }
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_9_0_INSTALADO_PENDENTE_HOMOLOGACAO'
