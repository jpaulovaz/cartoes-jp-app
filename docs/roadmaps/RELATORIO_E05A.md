# RELATORIO E05-A - Adaptador MariaDB opt-in (8.3.9, Lab)

## Objetivo e isolamento

Introduzir contrato MariaDB de consultas e transacoes com pool injetado, SEM habilitar o engine, instalar dependencia, conectar banco, migrar dados ou modificar rotas e services. A aplicacao continua usando SQLite e o servidor rejeita `ACERTTAPAY_DB_ENGINE=mariadb` antes das migrations. Branch `mariadb_implementar` exclusivamente Laboratorio.

## Implementacao

- `src/persistence/mariadb/adapter.js`: cria objeto somente com pool explicito. `queryOne/queryAll/execute` sao async, liberam a conexao em `finally` e preservam BigInt. Bindings posicionais ou objetos com `namedPlaceholders:true`; nenhuma traducao automatica de dialect SQL.
- `withTransaction(work)`: mesma conexao por toda operacao, await do callback antes do commit, rollback em falha, finally release. Bloqueio de nested e de chamadas root dentro do contexto transacional via AsyncLocalStorage, bloqueio de operacoes apos encerramento e de operacoes ainda pendentes. Sem retry automatico.
- `src/persistence/index.js`: exporta a fabrica opt-in, nao altera `createPersistence()` nem o `resolveEngine()` legado.
- `tests/persistence/e05a-mariadb-adapter.test.js`: regressao de API, parametros, erro, BigInt e fluxo transacional **com pool simulado**.

## Limites criticos

Nao existe aqui dependencia `mariadb` no package.json, pois o registry npm nao esta acessivel na montagem. Assim o pacote e coerente sem adicionar um lockfile incompleto. A implementacao NAO foi testada contra o conector oficial ou MariaDB de verdade. E05-B devera instalar o conector com lockfile, configurar conexao/TLS validada e executar ensaios reais com scratch. O primeiro uso financeiro ou migracao continua proibido. E04-C ainda aguarda a execucao real dos SQLs no `acerttapay_e04c_scratch` ja criado.

## Riscos a validar E05-B

Retorno de BIGINT sem Number, `insertId`, metadados de query, DATE/TIME, tipos numericos, deadlocks/retries, timeout, commit falho, conexao derrubada, queries fora do tx, FKs e constraints. Configuracao TLS deve validar cadeia e identidade do servidor; senha deve ficar no servidor e nunca no log. Pool e transacoes nao podem misturar conexoes.

## Testes e entrega

Testes E05-A com doubles: 25/25 aprovados. Direcionados finais: `tests/persistence/*.test.js` 111 testes, 106 aprovados, 0 falhas, 5 ignorados por falta do `better-sqlite3` nativo; duas suites de notificacoes 13/13 aprovados. Total 124, 119 aprovados, 0 falhas e 5 ignorados. Verificadores `verify:summary` e `verify:summary-ui` passaram; `verify:refactor`, `verify:deployment`, `verify:ui-theme`, `verify:rebrand` continuaram com falhas historicas presentes na baseline. Suíte geral: ver documento externo de instalacao para resultado conclusivo ou limite de execucao. Nao atribuir equivalencia real apenas por testes simulados. Nenhuma migration, alteracao em esquema ou app ativo.

## Suíte geral final (ambiente de montagem)

Executada no estado final: **1.221 testes, 1.026 aprovados, 189 falhas e 6 ignorados**; duracao aproximada de 101 segundos. A suite nao esta verde; sao 189 falhas, mesma contagem reportada na 8.3.7, mas a identidade nominal de todas as falhas nao foi comparada nesta rodada. Os 25 testes novos E05-A passaram e a reaplicacao do ZIP preservou o codigo. Nenhuma conexao MariaDB real foi usada.
