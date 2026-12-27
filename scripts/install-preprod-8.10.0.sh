#!/bin/sh
# Pre-Producao 8.10.0: migra a Acertta para Gemini, sem operacoes financeiras.
# Ollama NAO e removido sem solicitar --remove-ollama e confirmacao especifica.
set -eu
cd "$(dirname "$0")/.."
version=$(node -p "require('./package.json').version")
[ "$version" = '8.10.0' ] || { echo "BLOQUEADO: versao inesperada $version" >&2;exit 1; }
case "${1:-}" in
  --plan-ollama-removal) exec sh scripts/remove-ollama-8.10.0.sh --dry-run ;;
  --remove-ollama) exec sh scripts/remove-ollama-8.10.0.sh --execute ;;
  '') ;;
  *) echo 'Uso: sh scripts/install-preprod-8.10.0.sh [--plan-ollama-removal|--remove-ollama]' >&2;exit 2;;
esac
node -e "const p=require('./package.json'),l=require('./package-lock.json');if(p.version!==l.version||p.version!==l.packages[''].version)process.exit(1)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2;exit 1; }
fi
for source in src/acertta/*.js public/acertta.js public/sw.js src/appConfig.js; do node --check "$source"; done
[ -s docs/acertta/conhecimento/trechos_conhecimento_8.8.1.jsonl ] || { echo 'BLOQUEADO: indice do manual ausente';exit 1; }
node --test tests/acertta/*.test.js tests/ui/v8-6-1-acertta-pwa.test.js
npm run verify:summary
npm run verify:summary-ui
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 indisponivel';exit 1; }
# Nenhuma chamada ao Ollama nem ao Gemini: o Admin habilita o provedor apos a revisao da privacidade.
pm_cwd=$(pwd)
pm2_restart=acerttapay
pm2 restart "$pm2_restart" --update-env
printf '%s\n' 'ACERTTAPAY_8_10_0_INSTALADO_GEMINI_DESATIVADO_ATE_CONFIGURAR_ADMIN'
printf '%s\n' 'No Admin, habilite Acertta Gemini apos conferir projeto pago, chave e privacidade.'
printf '%s\n' 'Apos homologacao real: sh scripts/install-preprod-8.10.0.sh --plan-ollama-removal'
printf '%s\n' 'Limpeza explicita: sh scripts/install-preprod-8.10.0.sh --remove-ollama'
