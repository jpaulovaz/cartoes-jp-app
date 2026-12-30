# Pré-Produção — atualização segura do AcerttaPay

Última revisão: 8.15.2. Este roteiro não homologa o software automaticamente.

1. Confirmar a baseline pelo `package.json` e `package-lock.json`, executar os testes
   relevantes e revisar o diff antes de publicar a branch `desenvolvimento`.
2. O `git pull --ff-only` aplica inclusões, modificações e **exclusões que tenham sido
   commitadas com `git rm`**; sobrepor um ZIP incremental sozinho não exclui arquivos.
3. Para a higiene 8.15.2, rodar na cópia de trabalho:
   `python3 scripts/cleanup-repository-8.15.2.py` (dry-run por padrão).
   Após conferir os alvos e confirmar, usar
   `python3 scripts/cleanup-repository-8.15.2.py --execute --confirm LIMPAR_8_15_2`.
   Nenhum arquivo fora da lista de hashes será removido; arquivos modificados bloqueiam.
4. No servidor, executar:

   ```bash
   cd /opt/cartoes-jp-app
   git pull --ff-only
   node -p "require('./package.json').version"
   sh scripts/install-preprod-8.15.2.sh --dry-run
   sh scripts/install-preprod-8.15.2.sh --execute
   ```

5. Conferir PM2, endpoints, logs e interface; declarar homologação somente após testes reais.

Este PATCH não contém migration, dependências ou mudanças dos assets do PWA. Nenhum
backup de banco é necessário **por causa da limpeza de arquivos**, mas a política de
backup habitual do ambiente permanece. Rollback: reverter o commit de higiene ou
restaurar a revisão 8.15.1 do código e reiniciar PM2; banco e `.env` permanecem intactos.
