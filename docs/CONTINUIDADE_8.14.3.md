# Continuidade — AcerttaPay 8.14.3

- Baseline reconstruída até 8.14.2 a partir de pacote completo e incrementais oficiais; `package.json` e `package-lock.json` confirmados.
- PATCH 8.14.3 aprovado: corrigir estado misturado da confirmação de substituição de Item ID da Pluggy, principalmente após operação antiga `failed`.
- Mudanças: modal JS da instituição, histórico recolhido e acessível, CSS exclusivo, versionamento de assets/Service Worker, testes de corridas e prazo do token. Sem migration, sem mudança financeira.
- Não excluir tabela `pluggy_item_replacement_operations`: tentativas anteriores continuam auditáveis.
- A última operação do usuário no servidor, antes deste PATCH, tinha `error_code=SQLITE_BUSY_SNAPSHOT` e não alterou `remote_item_id`; a 8.14.2 corrigiu esse conflito no worker, não homologado na conexão real.
- Homologar após instalar: abrir modal, observar histórico recolhido da operação anterior, validar novo Item ID, marcar checkbox e digitar SUBSTITUIR; confirmar botão habilitado. Enviar confirmação uma única vez, acompanhar status e consultar SQLite antes de retentar caso falhe.
- Instalação não efetua troca, sync ou importação por conta própria.

- Testes dirigidos novos 11/11; suíte geral 1419/1221 aprovados, 197 falhas legadas e 1 ignorado; comparativo por nome confirma nenhuma falha nova. Chromium de QA visual indisponível nesta execução.
