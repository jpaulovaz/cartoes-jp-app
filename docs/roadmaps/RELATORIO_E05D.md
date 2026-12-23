# E05-D — Equivalência de consultas reais no MariaDB (8.3.13)

**Status:** implementada e testada localmente; ensaio no MariaDB real do Laboratório pendente. Branch exclusiva `mariadb_implementar`.

## Entrada confirmada no Odroid

- E05-C na 8.3.12: `151/151` testes Node aprovados; `E05C_READONLY_TWO_CONNECTIONS_PASS`; `E05C_TEMP_ISOLATION_PASS` com isolamento, `BIGINT`, commit, rollback e parâmetros nomeados; `TEMP_ONLY_CLEANUP_COMPLETE`. Conexões TLS no MariaDB 11.8.9, apenas `acerttapay_e04c_scratch`.
- E04-C validada previamente no scratch (93 tabelas, 1.018 colunas, 85 FKs, 38 CHECKs, 3 triggers, NO PAD, 45 testes SQL sintéticos).
- `acerttapay_lab` não recebeu migração; SQLite permanece o engine do AcerttaPay.

## Implementação

- Novo script `scripts/mariadb-e05d-repository-parity.js`, opt-in. **Sem driver no bootstrap**, usa conector oficial 3.5.6 existente somente em `/tmp/acerttapay-e05b-driver` no Odroid via `NODE_PATH`.
- `--check`: conecta em duas sessões TLS no scratch, valida schema e executa **5 consultas reais** já usadas pelos repositories `notifications.repository` e `people.repository` para IDs sintéticos inexistentes. Nenhuma escrita.
- `--exercise-temp`: após o check, cria exclusivamente três tabelas `TEMPORARY` de sessão chamadas `notifications`, `people` e `users` que sombreiam as tabelas persistentes **apenas naquela conexão**. Insere registros sintéticos com IDs `BIGINT` >2^53. Exercita autorização por `user_id`, exclusão lógica, perfil self Pix, foto, ordenação por ID e isolamento de sessão; a segunda sessão confere ausência dos registros. `DROP TEMPORARY TABLE` em `finally`, seguido do encerramento de conexões.
- Nenhum repository financeiro, escrita operacional, migrations, sessões, jobs, Pluggy, driver em dependências ou interface de banco foi alterado.
- Preparação E06 registrada **como proposta** em `docs/roadmaps/E06_PREPARACAO_CONFIGURACAO_MARIADB.md` (sem UI, credenciais persistidas ou banco novo).

## Riscos e limites

- A equivalência foi demonstrada localmente com SQLite sintético e testes de contrato; ainda é necessário validar o SQL das consultas com MariaDB real no Odroid. Cinco consultas não garantem equivalência para outros >1000 SQLs do aplicativo.
- `npm view mariadb@3.5.6` retornou `EAI_AGAIN` neste ambiente; **não** adicionar dependência sem gerar lockfile npm legítimo. Instalação futura do driver no projeto fica pendente, sem bloqueio do teste `NODE_PATH`.
- A criação de tabelas temporárias usa nomes já existentes no scratch de propósito; se uma `CREATE TEMPORARY` falhar, nenhum INSERT para aquele nome deve ocorrer. As tabelas são específicas da conexão e removidas ao final; não há `DROP TABLE` simples nem DML permanente.
- Testes dirigidos e gerais estão descritos na nota de release; sucesso local não implica homologação MariaDB nem habilita migração.

## Critério de aceite no Laboratório

- Aplicar somente incremental 8.3.13 na branch `mariadb_implementar`, confirmar npm package/lock, `node --test tests/persistence/*.test.js` e notificações sem falhas.
- Reconfigurar credenciais E05-B **somente em memória no terminal**, sem imprimir a senha e sem alterar `.env`.
- `NODE_PATH=/tmp/acerttapay-e05b-driver/node_modules node scripts/mariadb-e05d-repository-parity.js --check` deve retornar `E05D_READONLY_REPOSITORIES_PASS`.
- Somente após o anterior: `--exercise-temp` deve retornar `E05D_TEMP_REPOSITORY_PARITY_PASS ... TEMP_ONLY_CLEANUP_COMPLETE`.
- Se erro, parar sem `--force`, sem repetir DDL ou alterar o scratch do aplicativo. Nunca usar `acerttapay_lab`.
- PM2 deve continuar SQLite, sem surpresa; voltar à 8.3.12 se houver falha funcional atribuível ao PATCH.

## Testes efetivamente executados na montagem (8.3.13)

- **Novos testes E05-D:** 6/6 aprovados (Node `node:sqlite`, dados sintéticos, driver real ainda não utilizado nesta montagem).
- **Direcionados:** persistência 144 casos, **139 aprovados, 0 falhas, 5 ignorados** por falta de `better-sqlite3` nativo; notificações 13/13 aprovadas, 0 ignorados. Total direcionado 157 (152 aprovados, cinco ignorados). Esperado no Odroid, com driver nativo: **157/157** aprovados.
- **Suíte geral:** **1.254 testes, 1.059 aprovados, 189 falhas, 6 ignorados**. A suíte completa não está aprovada. Comparação nominal com a suíte 8.3.12 (1.248/1.053/189/6) após normalização de caminhos: **os mesmos 189 casos com falha**, nenhuma falha nova identificada na comparação.
- **Verificadores:** `verify:summary` e `verify:summary-ui` aprovados. `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand` falharam em verificações históricas. Não foram alterados para forçar sucesso.
- **Sintaxe:** script e testes E05-D validados com `node --check`. A montagem não teve conexão a MariaDB real, DDL, migrations nem registros financeiros.
