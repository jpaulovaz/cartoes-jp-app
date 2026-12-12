#!/usr/bin/env bash
set -euo pipefail
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$ROOT"

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo 'ERRO: Node.js e npm sao obrigatorios.' >&2
  exit 1
fi
NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "ERRO: Node.js 20+ esperado; encontrado $(node -v)." >&2
  exit 1
fi

mkdir -p data storage public/uploads
if [ ! -f .env ]; then
  cp .env.example .env
  chmod 600 .env || true
  echo 'AVISO: .env criado a partir de .env.example. Preencha os segredos antes de iniciar o app.'
fi

npm ci
npm run migrate
npm test
npm run verify:refactor
npm run verify:ui-theme
npm run verify:import-edit
npm run verify:edit-modal
npm run verify:deployment

echo 'Instalacao base concluida. Configure .env e, se usar PM2: pm2 start ecosystem.config.js --update-env'
