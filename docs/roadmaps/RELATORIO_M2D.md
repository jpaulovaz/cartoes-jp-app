# Relatorio M2-D — MariaDB/Pluggy snapshot e inbox

**Baseline:** AcerttaPay 8.8.0, commit `b7c3fd3` comprovado pelo operador em 24/12/2026. **Nova candidata:** 8.9.0. **Status:** implementado e testado localmente (583 persistencia: 578 pass, 5 skip; 13 notificacoes pass; suite geral 1.693: 1.498 pass, 189 falhas basais, 6 skip; nenhuma falha nominal nova). Ainda nao comprovado no MariaDB real.

## Contratos implementados

- `commit(userId,itemId,runId,snapshot)`: o `snapshot.complete` e `pagesCount` sao obrigatorios; IDs e centavos validados antes da transacao. Lock em `pluggy_items` e `pluggy_sync_runs` por `user_id,item_id`, run deve estar `RUNNING`; no `SUCCESS` repete sem gravacao. O `COMMIT` ocorre apenas depois de gravar todos os dominios e atualizar o run. Qualquer falha exige rollback. Nao ha DELETE de contas ou transacoes de origem.
- `accept({rawBodyBuffer,headerSecret,signatureHeader})`: HMAC SHA256 Pluggy com timestamp valido + header secreto confere com a configuracao obtida por `resolveOwners` confiavel e injetado. Unico proprietario valido; Item deve pertencer a conta. Registra metadata reduzida, `processing_status=pending`, `delivery_count` idempotente. Este contrato NAO abre rota publica nem ativa job/webhook real.
- `--exercise-temp`: todas as gravacoes isoladas por conexao em 40 sombras SESSION TEMPORARY (inclui webhook). A tela `/pluggy/items/item-demo-41` mostra novo snapshot ficticio e o inbox; usuario 42 nao pode ver. Nao ha nenhuma chamada de rede externa.

## Condicoes de conclusao no Odroid

1. Verificar branch `mariadb_implementar`, baseline HEAD 8.8.0, diretorio Git limpo, SHA256 do ZIP e scripts.
2. Montagem isolada por `git archive HEAD` + incremental no HOME (nao em `/opt/cartoes-jp-app`) e link de `node_modules` do repositório somente para dependencias.
3. `umask 022` apenas nos processos de testes, `umask 077` para logs/variaveis secretas. Executar persistencia e notificacoes; zero falhas.
4. `--check` (READONLY_PASS, 93 tabelas permanentes vazias, `temporaryTablesPlanned:40`) e `--exercise-temp` (marcador `M2D_OPERATIONAL_SNAPSHOT_INBOX_PASS`, sem escrita permanente e `TEMP_ONLY_CLEANUP_COMPLETE`).
5. `--serve-temp` via SSH loopback e verificacao visual 41/42; limpar ao sair.
6. Publicacao e PM2 somente apos aprovacao e confirmacao explicita de status da candidata; normal SQLite preservado. Nao executar migration ou habilitar MariaDB na producao.

## Riscos e proximos macroblocos

- A persistencia de snapshot **nao e importacao financeira**; meses fechados, recorrencia e duplicidade de compras locais exigem gates separados.
- Ingestor Webhook ainda nao esta ligado ao segredo/configuracao do usuario no runtime MariaDB; sem `processPending` ou API gateway HTTP nesta candidata.
- O proximo macrobloco deve abranger API/scheduler + reconciliacao financeira/segredos, ou avancar em migracao de dados e runtime MariaDB, conforme evidencias do real. Nao criar novo PATCH para erros de teste, corrigir a mesma candidata.
