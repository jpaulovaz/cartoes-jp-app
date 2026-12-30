# Continuidade — AcerttaPay 8.14.5

- Baseline: 8.14.4 completa reconstruída; nova versão 8.14.5 PATCH, sem qualquer alteração direta no SQLite da Pré-Produção.
- Caso observado em Pré-Produção: 94 decisões de reconexão, 21 transações de crédito e 1 bancária `independent`, 72 `ignored`, política `auto/next`, última sincronização `SUCCESS` e zero compras importadas.
- A 8.14.5 preserva as decisões e introduz importação **somente sob demanda**, usando o serviço financeiro existente. Não habilitar importação em massa das transações ignoradas e não mudar a política global sem nova aprovação.
- Passos da homologação: confirmar 8.14.5 no servidor; executar a migration; abrir a instituição com Item ID remoto substituído; selecionar compras autorizadas disponíveis; verificar o resultado por lote (importadas, duplicadas, bloqueadas, ausentes), regras de meses fechados, cartão vinculado, centavos e parcelas. Não assumir 21 importações garantidas.
- A única movimentação bancária aprovada **não é compra de cartão** e fica para o fluxo bancário; não duplicar nem importar como despesa de cartão.
- Operações interrompidas preservam estado e não devem ser repetidas sem conferir as compras já vinculadas. A tabela `pluggy_reconnection_import_jobs` é aditiva, auditável e isolada por usuário.
- Rollback após importação exige cautela com novas compras e vínculos: não restaurar cegamente banco antigo nem apagar as decisões de reconexão.
