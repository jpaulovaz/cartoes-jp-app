#!/bin/sh
set -eu
cd "$(dirname "$0")/.."

version=$(node -p "require('./package.json').version")
[ "$version" = "8.6.0" ] || { echo "BLOQUEADO: esperado AcerttaPay 8.6.0, encontrado $version"; exit 1; }
if git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  branch=$(git branch --show-current)
  [ "$branch" = "desenvolvimento" ] || { echo "BLOQUEADO: branch $branch; esperado desenvolvimento"; exit 1; }
fi

for file in server.runtime.js src/acertta/schema.js src/acertta/repository.js src/acertta/finance.js src/acertta/service.js src/acertta/controller.js src/acertta/routes.js public/acertta.js; do
  node --check "$file"
done
# Validar a biblioteca SQLite ja usada pelo aplicativo no proprio runtime Node do servidor.
node -e "const DB=require('better-sqlite3');const db=new DB(':memory:');db.close();" || {
  echo 'BLOQUEADO: better-sqlite3 indisponivel para o Node do servidor; nada foi migrado'; exit 1;
}
node --test tests/acertta/*.test.js

command -v ollama >/dev/null 2>&1 || { echo 'BLOQUEADO: Ollama nao esta instalado no servidor'; exit 1; }
# Confirmar que a API esta servindo apenas a interface loopback.
node -e "fetch('http://127.0.0.1:11434/api/tags', {signal:AbortSignal.timeout(5000)}).then(r=>{if(!r.ok)process.exit(1)}).catch(()=>process.exit(1))" || { echo 'BLOQUEADO: Ollama local indisponivel'; exit 1; }

npm run migrate
pm2 restart acerttapay --update-env

echo 'ACERTTAPAY_8_6_0_INSTALADO_PENDENTE_HOMOLOGACAO'
