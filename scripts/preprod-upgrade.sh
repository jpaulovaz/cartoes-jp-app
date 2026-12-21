#!/usr/bin/env bash
set -euo pipefail
ROOT="$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)"
cd "$ROOT"

# Este roteiro foi criado para uma migracao historica e remove arquivos legados.
# Impedir sua execucao sobre versões modernas antes de tocar no codigo ou banco.
if command -v node >/dev/null 2>&1; then
  CURRENT_VERSION="$(node -p 'require("./package.json").version')"
  if [ "$CURRENT_VERSION" != '8.0.0' ]; then
    echo "ERRO: preprod-upgrade.sh e exclusivo da migracao 8.0.0; versao atual: $CURRENT_VERSION." >&2
    echo 'Utilize docs/deployment/FULL_INSTALL.md e o fluxo de upgrade incremental atual.' >&2
    exit 1
  fi
fi

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
  echo 'ERRO: Node.js e npm sao obrigatorios.' >&2
  exit 1
fi
NODE_MAJOR="$(node -p 'Number(process.versions.node.split(".")[0])')"
if [ "$NODE_MAJOR" -lt 20 ]; then
  echo "ERRO: Node.js 20+ esperado; encontrado $(node -v)." >&2
  exit 1
fi

if command -v pm2 >/dev/null 2>&1; then
  PID="$(pm2 pid acerttapay 2>/dev/null | tail -1 | tr -d '[:space:]' || true)"
  if [ -n "$PID" ] && [ "$PID" != "0" ]; then
    echo 'ERRO: pare primeiro o processo: pm2 stop acerttapay' >&2
    exit 1
  fi
fi

if [ ! -f .env ]; then
  echo 'AVISO: .env nao encontrado no alvo. O upgrade pode migrar o banco, mas o app precisara da configuracao antes de iniciar.' >&2
fi

node scripts/remove-v7-legacy-automation.js
npm ci
npm run migrate
node scripts/cleanup-preprod.js
npm test
npm run verify:refactor
npm run verify:ui-theme
npm run verify:import-edit
npm run verify:edit-modal
npm run verify:deployment

echo 'Upgrade Pre-Prod concluido. Reinicie com: pm2 restart acerttapay --update-env'
