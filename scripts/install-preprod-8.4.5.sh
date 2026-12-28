#!/bin/sh
set -eu

# AcerttaPay 8.4.5: execute somente apos publicar o PATCH na branch apropriada
# e realizar git pull --ff-only na Pre-Producao.
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"

if ! command -v node >/dev/null 2>&1 || ! command -v pm2 >/dev/null 2>&1; then
  echo 'BLOQUEADO: node e pm2 sao obrigatorios.' >&2
  exit 1
fi
VERSION=$(node -p 'require("./package.json").version')
LOCK_VERSION=$(node -p 'require("./package-lock.json").version')
if [ "$VERSION" != '8.4.5' ] || [ "$LOCK_VERSION" != "$VERSION" ]; then
  echo "BLOQUEADO: versao incorreta (package=$VERSION lock=$LOCK_VERSION)." >&2
  exit 1
fi
node --check server.runtime.js
node --check src/controllers/notifications.controller.js
node --check src/routes/notifications.routes.js
node --check public/app.js
node --check public/sw.js
pm2 restart acerttapay
pm2 show acerttapay
printf '\n8.4.5 iniciada. Feche e reabra o PWA para atualizar o cache.\n'
