#!/bin/sh
# Remocao EXPLICITA e controlada do Ollama instalado por systemd (Linux).
# DRY-RUN por padrao. Bloqueia versoes nao avaliadas do AcerttaPay.
# Nao remove drivers NVIDIA, outros programas, dados financeiros ou pastas do benchmark.
# Compatibilidade somente com as versoes de Gemini 8.10.1 a 8.11.0.
set -eu
cd "$(dirname "$0")/.."
mode=${1:---dry-run}
case "$mode" in --dry-run|--execute) ;; *) echo 'Uso: sh scripts/remove-ollama-8.10.1.sh [--dry-run|--execute]' >&2;exit 2;; esac
version=$(node -p "require('./package.json').version")
case "$version" in 8.10.1|8.10.2|8.11.0) ;; *) echo "BLOQUEADO: AcerttaPay $version, esperado 8.10.1, 8.10.2 ou 8.11.0"; exit 1 ;; esac
for source in src/acertta/service.js src/acertta/geminiClient.js; do
  if grep -Eiq '127\.0\.0\.1:11434|/api/chat|ollama\.com' "$source"; then
    echo "BLOQUEADO: referencia ao servico local ainda presente em $source" >&2;exit 1
  fi
done
cat <<'TEXT'
=== Plano de limpeza EXCLUSIVO do Ollama ===
Servico systemd e override: ollama.service
Executavel: /usr/local/bin/ollama; /usr/bin/ollama; /bin/ollama
Bibliotecas: /usr/local/lib/ollama; /usr/lib/ollama; /lib/ollama
Modelos do servico: /usr/share/ollama
Cache da conta que executa: ~/.ollama
Usuario/grupo dedicados: ollama (quando sem outras dependencias)
NAO SERÃO REMOVIDOS: drivers NVIDIA, outros programas, banco SQLite,
  arquivos da aplicacao, ~/.local, ~/acertta-model-bench, outras contas.
ATENCAO: apagar os pesos dos modelos e caches e irreversivel sem novo download.
TEXT
printf 'Servico: '; systemctl is-active ollama 2>/dev/null || true
if command -v ollama >/dev/null 2>&1; then command -v ollama; fi
for path in /etc/systemd/system/ollama.service /etc/systemd/system/ollama.service.d \
  /usr/local/bin/ollama /usr/bin/ollama /bin/ollama \
  /usr/local/lib/ollama /usr/lib/ollama /lib/ollama \
  /usr/share/ollama "$HOME/.ollama"; do
  if [ -e "$path" ] || [ -L "$path" ]; then
    printf '[ENCONTRADO] %s\n' "$path"
    if [ -d "$path" ] && [ ! -L "$path" ] && command -v du >/dev/null 2>&1; then
      du -sh "$path" 2>/dev/null || true
    fi
  fi
done
if [ "$mode" = '--dry-run' ]; then
  echo 'DRY-RUN CONCLUIDO: nenhum arquivo, usuario ou servico alterado.'
  exit 0
fi
[ "$(id -u)" -ne 0 ] || { echo 'BLOQUEADO: execute como seu usuario normal, com sudo disponivel.';exit 1; }
# Exige confirmacao especifica alem da aprovacao para preparar o pacote.
echo 'Antes de prosseguir, valide o Gemini REAL em /acertta com a mesma conta e confirme que nao ha outros sistemas utilizando Ollama.'
printf 'Digite exatamente REMOVER OLLAMA E MODELOS para executar: '
IFS= read -r confirm
[ "$confirm" = 'REMOVER OLLAMA E MODELOS' ] || { echo 'Operacao cancelada.';exit 1; }
# Comprovar configuracao ativa COM LEITURA SOMENTE. Nunca abrir SQLite no
# modulo normal do app (que pode alterar journal_mode/arquivos WAL).
command -v sqlite3 >/dev/null 2>&1 || { echo 'BLOQUEADO: sqlite3 necessario para checar o Admin sem alterar o banco.';exit 1; }
DB_PATH=$(node -p "require('./src/bootstrap/runtimeConfig').getRuntimeConfig().dbPath")
[ -f "$DB_PATH" ] || { echo 'BLOQUEADO: banco configurado nao localizado; nao supor o caminho.';exit 1; }
state=$(sqlite3 -readonly "$DB_PATH" "PRAGMA query_only=ON; SELECT CASE WHEN (SELECT value FROM app_settings WHERE key='ACERTTA_GEMINI_ENABLED')='1' AND LENGTH(TRIM(COALESCE((SELECT value FROM app_settings WHERE key='STATEMENT_PDF_GEMINI_API_KEY'),'')))>=8 AND (SELECT value FROM app_settings WHERE key='ACERTTA_GEMINI_MODEL') IN ('gemini-3.1-flash-lite','gemini-3.5-flash-lite') THEN 'READY' ELSE 'BLOCKED' END;" 2>/dev/null || true)
[ "$state" = 'READY' ] || { echo 'BLOQUEADO: Acertta Gemini nao habilitado com chave e modelo validos no Admin.'; exit 1; }
echo 'Gemini configurado no Admin; credito, conectividade e respostas reais devem ter sido homologados pelo operador.'
sudo -v
# Rejeitar symlinks em pastas compartilhadas inesperadas antes da primeira exclusao.
for path in /usr/share/ollama /usr/local/lib/ollama /usr/lib/ollama /lib/ollama "$HOME/.ollama"; do
  [ ! -L "$path" ] || { echo "BLOQUEADO: symlink inesperado em $path" >&2;exit 1; }
done
if systemctl is-active --quiet ollama 2>/dev/null; then
  sudo systemctl stop ollama
fi
sudo systemctl disable ollama >/dev/null 2>&1 || true
if systemctl is-active --quiet ollama 2>/dev/null; then
  echo 'BLOQUEADO: ollama.service ainda ativo; nada sera apagado.' >&2;exit 1
fi
if command -v pgrep >/dev/null 2>&1 && pgrep -x ollama >/dev/null 2>&1; then
  echo 'BLOQUEADO: outro processo ollama permanece ativo. Nao apagar binaries/modelos.' >&2;exit 1
fi
# Paths explicitos, nao usar rm no resultado de `which` (evita caminhos inesperados).
for file in /etc/systemd/system/ollama.service /usr/local/bin/ollama /usr/bin/ollama /bin/ollama; do
  if [ -e "$file" ] || [ -L "$file" ]; then sudo rm -f -- "$file"; fi
done
[ ! -d /etc/systemd/system/ollama.service.d ] || sudo rm -r -- /etc/systemd/system/ollama.service.d
for path in /usr/local/lib/ollama /usr/lib/ollama /lib/ollama /usr/share/ollama; do
  if [ -d "$path" ]; then sudo rm -r -- "$path"; fi
done
# Somente cache da conta atual, nunca outras HOME.
[ ! -d "$HOME/.ollama" ] || rm -r -- "$HOME/.ollama"
sudo systemctl daemon-reload
if getent passwd ollama >/dev/null 2>&1; then sudo userdel ollama; fi
if getent group ollama >/dev/null 2>&1; then
  if getent group ollama | grep -q ':.*:.*:'; then
    # groupdel pode falhar se houver membros: reportar, nao interromper outras contas.
    sudo groupdel ollama 2>/dev/null || echo 'Grupo ollama ainda em uso por outra conta: revisar manualmente.'
  fi
fi
printf '\nLimpeza executada. Verifique com: command -v ollama; systemctl status ollama; ls /usr/share/ollama\n'
echo 'Nao removi arquivos originais do benchmark em ~/acertta-model-bench.'
