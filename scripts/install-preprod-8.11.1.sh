#!/bin/sh
# AcerttaPay 8.11.1 - ampliar consultas Gemini (somente leitura) e rotulo Acertta IA.
# Nao altera banco, modelos, instalacao Ollama ou credenciais.
set -eu
cd "$(dirname "$0")/.."
version=$(node -p "require('./package.json').version")
[ "$version" = '8.11.1' ] || { echo "BLOQUEADO: esperado 8.11.1, encontrado $version" >&2; exit 1; }
case "${1:-}" in
  --plan-ollama-removal) exec sh scripts/remove-ollama-8.10.1.sh --dry-run ;;
  --remove-ollama) exec sh scripts/remove-ollama-8.10.1.sh --execute ;;
  '') ;;
  *) echo 'Uso: sh scripts/install-preprod-8.11.1.sh [--plan-ollama-removal|--remove-ollama]' >&2; exit 2 ;;
esac
node -e "const p=require('./package.json'),l=require('./package-lock.json');if(p.version!==l.version||p.version!==l.packages[''].version)process.exit(1)"
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = 'desenvolvimento' ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento" >&2; exit 1; }
fi
for source in src/acertta/*.js public/acertta.js public/finance-quick-add-v820.js public/sw.js server.runtime.js; do
  node --check "$source"
done
[ -s docs/acertta/conhecimento/trechos_conhecimento_8.11.1.jsonl ] || { echo 'BLOQUEADO: indice do manual Gemini ausente' >&2; exit 1; }
node --test tests/acertta/*.test.js tests/ui/v8-6-1-acertta-pwa.test.js tests/ui/v8-10-1-admin-ai.test.js tests/ui/v8-10-2-acertta-character.test.js tests/ui/v8-11-0-acertta-nav.test.js tests/ui/v8-11-1-acertta-scroll.test.js
npm run verify:summary
npm run verify:summary-ui
command -v pm2 >/dev/null 2>&1 || { echo 'BLOQUEADO: PM2 indisponivel' >&2; exit 1; }
pm2 restart acerttapay --update-env
printf '%s\n' 'ACERTTAPAY_8_11_1_INSTALADO_PENDENTE_HOMOLOGACAO'
printf '%s\n' 'Abertura de ferramentas ampliada. Validar o Gemini real e comparar valores com Resumo/Compras.'
printf '%s\n' 'Fechar e reabrir o PWA para atualizar menu Acertta IA e cache.'
printf '%s\n' 'Remocao Ollama do host permanece opcional, com dry-run/confirmacao.'
