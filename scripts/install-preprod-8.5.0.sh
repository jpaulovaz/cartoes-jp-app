#!/bin/sh
# AcerttaPay 8.5.0 — deploy conservador da camada PWA.
set -eu
cd "$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
APP_VERSION="$(node -p "require('./package.json').version")"
LOCK_VERSION="$(node -p "require('./package-lock.json').version")"
if [ "$APP_VERSION" != '8.5.0' ] || [ "$LOCK_VERSION" != '8.5.0' ]; then
  echo "BLOQUEADO: package.json/package-lock.json precisam ser 8.5.0" >&2
  exit 1
fi
node --check public/pwa-sheet-gestures-v850.js
node --check public/form-sheet-v823.js
node --check public/app.js
node --check public/sw.js
if ! command -v pm2 >/dev/null 2>&1; then
  echo "BLOQUEADO: PM2 nao encontrado" >&2
  exit 1
fi
pm2 restart acerttapay
pm2 status acerttapay
printf '\nAcerttaPay 8.5.0 reiniciada. Feche e reabra o PWA para atualizar o cache.\n'
