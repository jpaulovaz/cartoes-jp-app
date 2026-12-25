# Continuidade - AcerttaPay 8.4.0

- Baseline: ZIP completo 8.3.8, package e lock verificados. Escopo aprovado: converter progressivamente operacoes que aguardam redes/servicos externos, sem relaxar as regras financeiras.
- Implementado neste MINOR: fila SQLite cifrada (`background_jobs`), consulta de estado por usuario, executor serial, notificacao e protecao de repeticoes; WhatsApp, resumo mensal por e-mail, backup manual e verificacao manual/inicial Pluggy. Sem mudancas de regras financeiras.
- Na proxima fase: importacoes e compartilhamentos em lote, boas-vindas e manutencao SQLite exigem protocolo de idempotencia, isolamento e integridade especifico antes de serem movidos para segundo plano. Nao afirmar implementacao destes pontos.
- A fila e persistente, mas resultados de envios externos interrompidos sao incertos. Nao fazer repeticao automatica apos restart. A chave de cargas cifradas fica em `data/.background-jobs.key`, precisa de permissao 0600 e nao pode ser versionada.
- Migrar SQLite de forma aditiva via `npm run migrate` e reiniciar PM2 da Pre-Producao. O novo codigo executa migration no bootstrap, mas nao substitui a validacao administrativa.
- No rollback, manter tabela `background_jobs` e chave, evitando apagar evidencias. A 8.3.8 nao executa tarefas novas que estejam pendentes.
- Contexto independente: incidente Pluggy da projecao 168 foi encerrado no SQLite real pelo usuario em 25/12/2026, com estado `detached_legacy`, sem restaurar a compra 3351, preservando 3349/3779 e rateio original. O ZIP baseline 8.3.8 pode conter docs anteriores a essa execucao; nunca inferir dados atuais do banco pela documentacao.
- O bootstrap L5 agora evita novas datas `next_sync_at` para conexoes pausadas. Datas residuais antigas podem existir e nao autorizam sincronizacoes; a validacao automatica em ambiente real segue pendente.
- Revisar tests/diff, PWA Desktop/Mobile e escopos financeiros na Pre-Producao. Nao publicar em Producao sem homologacao.
