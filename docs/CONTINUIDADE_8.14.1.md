# Continuidade AcerttaPay 8.14.1

- Baseline reconstruida: 8.14.0, sobre 8.11.1 completa e todos os patches entre 8.12.0 e 8.14.0.
- Usuario aprovou correcao em 30/12/2026 depois do 502 durante troca Pluggy. No banco real a operacao da 8.14.0 nao foi gravada (`remote_item_id` antigo; historico sem registros); PM2 continuou vivo, SWAG registrou reset de conexao. Nao afirmar causa exata de rede.
- 8.14.1: migration aditiva em `src/pluggy/schema-v8141.js`, operacoes duraveis em `item-replacement-operations-v8141.js` e Worker Thread `item-replacement-worker-v8141.js`, rotas de status e commit rapido em `src/pluggy/routes.js`, guarda de snapshot em `repository.js`, UI de confirmacao no modal do lapis e CSS isolado.
- Nao alterar regra financeira da 8.14.0, nem resolver automaticamente registros ambiguos. Troca real continua exigindo validacao, checkbox, SUBSTITUIR, backup SQLite e auditoria; auto-sync fica pausado apos concluida.
- Se PM2 reiniciar durante execucao, job persistente passa a `interrupted`, exceto se ponteiro remoto + historico auditavel confirmarem conclusao. Nao repetir sozinho. Query de status exclusiva do proprio usuario e Item.
- Instalacao e homologacao pendentes; `scripts/install-preprod-8.14.1.sh` faz dry-run padrao. Documentacao completa `docs/releases/8.14.1.md`.
