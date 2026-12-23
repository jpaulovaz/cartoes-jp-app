# E05-C — Transações seguras e isolamento de duas conexões (8.3.12)

**Ambiente:** Laboratório, branch `mariadb_implementar`, banco MariaDB descartável `acerttapay_e04c_scratch`; aplicativo operacional permanece SQLite.

## Entrada comprovada

- E05-B 8.3.11: 128/128 testes de persistência + 13/13 notificações no Odroid, PM2 8.3.11 inicializado.
- Driver oficial `mariadb@3.5.6` instalado isoladamente em `/tmp/acerttapay-e05b-driver/node_modules`.
- `E05B_READONLY_PASS`: TLS e esquema 93 tabelas/1.018 colunas/85 FKs/38 CHECKs/três triggers.
- `E05B_TEMPORARY_TX_PASS`: leitura, `BIGINT`, `insertId`, rollback, commit e `TEMP_ONLY_CLEANUP_COMPLETE`.

## Implementação E05-C

1. `src/persistence/mariadb/adapter.js`: rejeição de qualquer statement dentro de `withTransaction`, ainda que capturada pelo callback, força rollback. Antes da correção, o callback poderia retornar sucesso e o adaptador seguir para commit após uma query falha já consumida. Novo código de erro: `ACERTTAPAY_MARIADB_TRANSACTION_QUERY_FAILED`. Nada muda no adaptador SQLite.
2. `scripts/mariadb-e05c-live-isolation.js`: `--check` obtém duas conexões reais distintas, verifica TLS e estrutura estrita do scratch (somente leitura); `--exercise-isolation` cria duas tabelas TEMPORÁRIAS homônimas independentes de sessão, testa isolamento, `BIGINT` maior que `Number.MAX_SAFE_INTEGER`, parâmetros nomeados, rollback e commit. Ao fim, `DROP TEMPORARY TABLE` em ambas e encerramento do pool.
3. `tests/persistence/e05c-transaction-isolation.test.js`: simula as sessões e confirma os cenários de isolamento e falha, além da política de rollback obrigatória.

## Limites

- Não instala o driver no projeto por falta de acesso ao registro npm durante a montagem; **não altera dependências**. O teste live usa o driver já instalado no Odroid com `NODE_PATH`.
- Não toca no `acerttapay_lab`, não converte repository financeiro, não cria tabelas permanentes, não executa migration e não altera engine, rotas, Pluggy, sessões ou UI.
- Testes simulados não equivalem à validação em duas conexões reais. A E05-C permanece **não homologada** até os dois modos do smoke test passarem no Odroid.

## Critério de validação

- `node --test tests/persistence/*.test.js` e notificações sem falhas no Odroid.
- `E05C_READONLY_TWO_CONNECTIONS_PASS`, seguido de `E05C_TEMP_ISOLATION_PASS ... TEMP_ONLY_CLEANUP_COMPLETE` no scratch.
- `git status --short` limpo e PM2 normal; conferência funcional mínima.
- Sem flags de TLS inseguro, sem `DROP DATABASE`, sem migração, sem mudança de banco ativo.

## Testes efetivamente executados na montagem

- 10/10 testes específicos E05-C aprovados; no conjunto dirigido de persistência: **138 casos, 133 aprovados, 0 falhas, 5 ignorados** (falta `better-sqlite3` nativo neste ambiente); notificações: **13/13 aprovados**.
- Suíte geral final: **1.248 casos, 1.053 aprovados, 189 falhas, 6 ignorados**. A suíte completa **não está aprovada**. Comparação nominal com `/mnt/data/e05b-general-suite.log` da baseline anterior: **as mesmas 189 falhas**, após normalização dos caminhos; não foram criadas regressões detectáveis nessa comparação.
- `verify:summary` e `verify:summary-ui` aprovados. `verify:refactor`, `verify:deployment`, `verify:ui-theme`, `verify:rebrand` falharam em expectativas históricas, sem alterar os verificadores.
- O laboratório do Odroid deverá repetir os testes com `better-sqlite3` real (esperados **151/151** no total) e comprovar o comportamento no MariaDB 11.8.9 scratch.

