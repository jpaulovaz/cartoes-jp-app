#!/bin/sh
# Offline build; requires a locally verified Tailwind CLI 3.4.19 executable.
set -eu
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
BIN=${TAILWIND_BIN:-}
if [ -z "$BIN" ] || [ ! -f "$BIN" ]; then
  echo 'Configure TAILWIND_BIN with the full path to tailwindcss v3.4.19 (build-time only).' >&2
  exit 2
fi
if ! "$BIN" --help 2>&1 | grep -F 'tailwindcss v3.4.19' >/dev/null; then
  echo 'Incorrect Tailwind compiler. Required v3.4.19.' >&2
  exit 2
fi
cd "$ROOT"
"$BIN" -c tailwind.config.cjs -i assets/tailwind.input.css -o public/tailwind-utilities-v3.css --minify
