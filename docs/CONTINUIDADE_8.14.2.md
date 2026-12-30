# Continuidade AcerttaPay 8.14.2

- Baseline conferida: pacote completo consolidado 8.11.1 mais patches 8.12.0, 8.12.1, 8.13.0, 8.13.1, 8.13.2, 8.14.0, 8.14.1. `package.json` e lockfile devem indicar 8.14.2 depois do patch.
- O usuario tentou substituir Item ID na 8.14.1 e recebeu `failed / SQLITE_BUSY_SNAPSHOT` depois de `validating`, `backing_up` e `committing`; backup `SIM`; ponteiro remoto e historico inalterados. A operacao de falha tem status encerrado; nao repetir antes de instalar o patch.
- Confirmado no codigo: `commit()` da 8.14.1 usava BEGIN DEFERRED e fazia leituras antes da primeira escrita. Corrigido com `tx.immediate()` + busy_timeout 15 s somente no worker, sem migracao ou reescrita de regras financeiras.
- Teste WAL regressivo (duas conexoes): falha na 8.14.1 e passa na 8.14.2. Revalidar em Node20+better-sqlite3 no servidor antes de instalacao.
- Atualizacao conservadora: ZIP incremental 8.14.2, instalador dry-run padrao e backup SQLite WAL consistente, reiniciar PM2. Nao ha migration, dependencia npm nova, .env, ativos frontend ou cache PWA para atualizar.
- Depois de instalar, usuario deve confirmar manualmente a substituicao, verificar historico, novos aliases, compras/quarentena e auto_sync pausado. Item local permanece original.
- Se a operacao persistir com erro `SQLITE_BUSY`, investigar escrita SQLite concorrente. Nao mascarar erros, nao executar SQL destrutivo, nao liberar importacao sem revisao.
- Pre-Producao ainda precisa homologacao real; nao afirmar que Item foi substituido.
