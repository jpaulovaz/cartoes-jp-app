# E08-E - Operações de notificações assíncronas e paridade MariaDB (Laboratório)

**Versão:** AcerttaPay 8.4.13. **Baseline:** 8.4.12 consolidada localmente a partir de 8.4.11 completo + incremento E08-D. **Branch:** `mariadb_implementar`.
**Estado:** IMPLEMENTADA e TESTADA localmente; instalação/homologação no Odroid e ensaio no MariaDB real pendentes. **SQLite continua operacional**, e a seleção MariaDB no startup permanece bloqueada.

## Evidência da predecessora E08-D

O operador instalou a 8.4.12 no Odroid com `git pull --ff-only origin mariadb_implementar` até o commit `60b580a`, reportou PM2 8.4.12 `online`, 353/353 testes de persistência e 13/13 notificações aprovados (366/366, sem falhas/ignorados). Confirmou navegação normal em `/detalhamento` e `/month`. Isso comprova E08-D no escopo observado, **não** ativação da manutenção nem migração.

## Por que este bloco

Ainda há extensa dependência de `db.prepare`/`db.transaction` síncronos nos módulos e no `server.runtime.js`. Um simples `ACERTTAPAY_DB_ENGINE=mariadb` não resolveria os serviços financeiros, a transação única, sessões, jobs, SQL dialects ou fontes de dados externas. A adaptação deve ocorrer por contratos reais e com equivalência testada, sem shims síncronos de Promise.

Notificações são um caminho real com ações de leitura e escrita, isolamento por `user_id` e navegação. E08-E conclui seu recorte de leitura/mutações no repository/service/controller em Promises, mas **não** afirma que a aplicação inteira suporta MariaDB.

## Implementação

1. `src/repositories/notifications.repository.js`: consultas por ID/href, marcação individual e em lote, limpeza de lidas e exclusão individual com SQL parametrizado, identidade por `user_id`, `read_at` preservado e capacidade assíncrona **opt-in**. As funções antigas continuam expostas para injeções/consumidores existentes.
2. `src/services/notifications.service.js`: `markAllAsReadAsync`, `clearReadAsync`, `deleteNotificationAsync`, `readNotificationAsync` aguardando escrita; rota de push legado por href deixa de chamar leitura síncrona após o `SELECT` assíncrono. Não há associação por final bancário nem mudança no motor de resolução de destinos.
3. `src/controllers/notifications.controller.js`: os endpoints de leitura em lote, limpeza e exclusão aguardam o resultado do service. Em erro de SQL não confirmam sucesso; Express 4 responde uma única vez (HTTP 500 JSON seguro na exclusão). A rota POST de exclusão mantém autenticação e CSRF.
4. `server.runtime.js`: `enableAsyncNotificationWrites: true` com `createPersistence({connection: db})` (adaptador SQLite existente) e `nowIso` atual. Assim há uso real da interface no Laboratório ainda em SQLite, sem seleção de MariaDB nem mudança de tabelas.
5. `scripts/mariadb-e08e-notification-parity.js`: opção `--check` somente leitura no scratch **fixo**, exige TLS, 93 tabelas permanentes vazias e schema atual. `--exercise-temp` requer ação distinta, duas conexões, lock, única tabela `notifications` **TEMPORARY** sombreando a permanente numa conexão, três registros totalmente inventados, IDs BIGINT, isolamento por usuário, consultas + UPDATE/DELETE reais parametrizados, rollback **obrigatório**, cleanup e verificação final. A segunda conexão não enxerga a temporária. Não usa `data/app.db`, `acerttapay_lab`, `DROP` permanente ou conta administrativa.
6. Testes E08-E novos: comportamento SQLite de verdade, adaptador MariaDB com um conector simulado sobre SQLite `:memory:`, erro entre DML e rollback, segurança da CLI, continuidade após await e proteção da engine. **Conector simulado não substitui MariaDB real**.

## Segurança e contratos preservados

- Nenhum campo financeiro foi alterado. Sem migração de centavos, meses, cartões, rateios, compartilhamentos ou Pluggy.
- Todas as mutações de notificações usam `WHERE user_id = ?`; notificação alheia não é marcada nem excluída. Repetir marcação ou exclusão não duplica efeitos.
- Migrations, `.env`, credenciais, backups, schema MariaDB permanente e escolha da engine não mudam; modo de manutenção E08-D permanece desativado por padrão.
- O ensaio de scratch não autoriza a transferência de qualquer registro real. Não executar `--exercise-temp` caso o `--check` falhe.
- Os demais paths legados, inclusive geração de notificações, push subscriptions, rotas financeiras e suas dependências diretas de SQLite, continuam exigindo adaptação. MariaDB não está ativo e não deve ser habilitado.

## Evidência de testes da 8.4.13

- Testes dedicados novos: **17/17 aprovados** (12 de operações assíncronas e 5 de ensaio sintético/segurança).
- Persistência: **370 casos, 365 aprovados, 5 ignorados, 0 falhas**.
- Notificações direcionadas E08-C/E08-D legadas: **13/13 aprovadas**.
- Notificações ampliadas (`tests/notifications/*.test.js`): **26 casos, 24 aprovados, 2 falhas**. As falhas são as mesmas duas do teste legado `v8-0-76-notification-pwa-fullscreen.test.js` quando executado na baseline 8.4.12; não foram introduzidas pela E08-E.
- `verify:summary`, `verify:summary-ui`: aprovados. `verify:refactor`, `verify:deployment`, `verify:ui-theme`, `verify:rebrand`: reprovados por verificações legadas que também falham na baseline 8.4.12 (artefatos históricos/versão antiga/cabeçalho/tema).
- A suíte geral `npm test` executa 229 arquivos com `--test-concurrency=1` e **não terminou dentro do limite de execução do ambiente**, após registrar os primeiros 577 casos; não foi considerada aprovada.
- Execução alternativa de todos os arquivos com `node --test --test-concurrency=4 $(find tests -type f -name '*.test.js' | sort)`: **1.480 casos, 1.285 aprovados, 189 falhas e 6 ignorados**. Comparação nominal com execução da mesma forma sobre a baseline 8.4.12: **1.463 casos, 1.268 aprovados, 189 falhas e 6 ignorados**. As 189 falhas têm os mesmos nomes nas duas versões; **zero falhas novas identificadas**. A suíte geral continua reprovada e a execução concorrente não substitui o comando sequencial.

## Instalação, validação em MariaDB e rollback

1. Aplicar o ZIP incremental exclusivamente sobre a 8.4.12 da branch `mariadb_implementar`, publicar commit e executar testes direcionados no Odroid. Nenhum `npm ci`, `npm install`, `npm run migrate`, `.env` ou DDL necessário. Reiniciar PM2 e reabrir PWA.
2. Validar navegação `/detalhamento` e `/month`, sino de notificações, marcar uma/todas, excluir uma e limpar lidas, verificando ausência de erro e isolamento entre usuários.
3. **Ensaio scratch separado e opcional:** exportar variáveis `ACERTTAPAY_E05B_*` existentes apenas para `acerttapay_e04c_scratch`. Primeiro `node scripts/mariadb-e08e-notification-parity.js --check`; exigir `E08E_READONLY_PASS`. Depois, apenas se passar e sob acompanhamento, `--exercise-temp`; exigir `E08E_NOTIFICATION_ASYNC_PARITY_PASS` + `TEMP_ONLY_CLEANUP_COMPLETE`. Em falha, interromper e não alterar o schema manualmente.
4. Rollback de **código**: reverter commit 8.4.13 e reiniciar PM2. Sem migrations nem escrituras de dados por processo de instalação. O aplicativo está em SQLite; não executar restore de banco por causa deste patch.

## Próximos blocos funcionais (estimativa, não compromisso de versões)

Resta concluir compatibilidade operacional de todos os módulos (incluindo transações financeiras e SQL não portável); preparar transferência real com reconciliação completa; orquestração global do corte, backups WAL e aprovações humanas; wizard/pareamento; sessões/arquivos/jobs multi-instância; recuperação/desempenho; homologação final. Isso corresponde a aproximadamente **6-8 blocos**, potencialmente **10-16 entregas** adicionais dependendo dos achados e das validações. Não prometer apenas alguns PATCHes ou executar corte sem autorização separada.
