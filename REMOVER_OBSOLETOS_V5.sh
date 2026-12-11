#!/bin/sh
# Execute SOMENTE depois de gerar backup completo e aplicar os novos arquivos.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
if ! grep -q '"version": "5.0.0"' "$ROOT/package.json"; then
  echo 'Erro: atualize os arquivos para v5.0.0 antes de remover os legados.' >&2
  exit 1
fi
if [ ! -f "$ROOT/REMOVER_ARQUIVOS.txt" ]; then
  echo 'Manifesto de exclusões ausente.' >&2
  exit 1
fi
while IFS= read -r item || [ -n "$item" ]; do
  [ -n "$item" ] || continue
  case "$item" in
    /*|..|../*|*/../*|*/..) echo "Caminho inseguro: $item" >&2; exit 1;;
  esac
  if [ -f "$ROOT/$item" ] || [ -L "$ROOT/$item" ]; then
    rm -- "$ROOT/$item"
    printf 'Removido: %s\n' "$item"
  fi
done < "$ROOT/REMOVER_ARQUIVOS.txt"
echo 'Limpeza concluída. Execute npm test e depois npm run migrate.'
