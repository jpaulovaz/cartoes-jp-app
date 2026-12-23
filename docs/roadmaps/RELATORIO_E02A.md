# AcerttaPay + MariaDB — Relatorio E02-A (8.3.1)

**Data:** 23/12/2026  
**Ambiente:** exclusivamente Laboratorio (`mariadb_implementar`)  
**Baseline completa:** `cartoes-jp-app-new-baseline.zip`, `package.json`/lockfile 8.3.0  
**Nova versao:** 8.3.1 (PATCH interno)  
**Estado:** implementado e empacotado; instalacao e homologacao ainda nao confirmadas.

## Objetivo e decisoes preservadas

Criar a primeira fronteira tecnica da persistencia sem alterar o funcionamento
SQLite atual. MariaDB continuara opcional apenas em etapas futuras, e a futura
migracao sera unidirecional, com bloqueio de escritas e aprovacao separada.
Nenhum dado foi copiado, nenhum DDL MariaDB executado, nenhuma integracao
externa habilitada.

## Implementado

1. `src/persistence/contracts.js`: contrato `queryOne`, `queryAll`, `execute`,
   validacao basica de SQL/parametros (array ou objeto nomeado), e contrato
   checavel por consumidores futuros.
2. `src/persistence/sqlite.js`: adaptador isolado com conexao SQLite **injetada**,
   sem criar arquivo/conexao sozinho. Preserva `NULL`, cents inteiros, erros,
   `changes` e `lastInsertRowid` sem coagir tipos.
3. `src/persistence/index.js`/`engine.js`: unico engine habilitado `sqlite`.
   `ACERTTAPAY_DB_ENGINE=mariadb` e outros valores nao suportados falham
   explicitamente, sem fallback para SQLite.
4. `src/bootstrap/runtimeConfig.js`: verificacao minima do engine antes da
   inicializacao/migrations; APIs atuais permanecem iguais.
5. `.gitignore`: ignora `/app.db` na raiz, arquivo SQLite local nao versionado
   identificado no Laboratorio. Nao remove nem altera o arquivo.
6. Testes em `tests/persistence/` com Node SQLite sintetico e teste opcional
   do driver `better-sqlite3`, a executar no Odroid com dependencias instaladas.
7. `package.json` e lockfile alinhados na versao 8.3.1; README e plano
   mestre atualizados para o estado real do Laboratorio.

## Contratos e limites

- `queryOne` retorna `Promise<Row|null>`; `queryAll`, `Promise<Row[]>`;
  `execute`, `Promise<{ changes, lastInsertRowid }>`.
- O driver SQLite continua **SINCRONO** dentro de metodos `async`: a Promise
  nao transforma as chamadas em I/O nao bloqueante.
- `withTransaction` **nao foi implementado**. Um `async` dentro de
  `better-sqlite3.transaction()` nao garante atomicidade apos `await`. O
  contrato de transacao e conexao fixa deve ser definido antes de migrar
  qualquer servico que possua escrita transacional (E02-B/E03).
- Nenhuma rota, service ou repository de negocio utiliza o novo modulo. O
  exemplo read-only existe apenas nos testes sinteticos; nao foi alterada
  a cadeia `routes -> controllers -> services -> repositories`.
- Nenhuma consulta SQL foi convertida para MariaDB; nenhuma configuracao
  administrativa MariaDB existe na interface.
- `src/db.js`, `scripts/migrate.js`, pagamentos, compartilhamentos, Pluggy,
  sessoes, schedulers, webhooks, app PWA e schema SQLite permanecem iguais.

## Verificacao e limitacoes

- Testes direcionados E02-A: **10 casos / 9 aprovados / 0 falhas / 1 ignorado** (driver `better-sqlite3` nativo nao instalado neste container).
- Selecionados E02-A + regressao financeira de alertas e categorias: **16 casos / 15 aprovados / 0 falhas / 1 ignorado**.
- Verificadores `verify:summary` e `verify:summary-ui`: **aprovados**.
- Verificadores `verify:refactor`, `verify:deployment`, `verify:ui-theme`: **falhas** tambem presentes na 8.3.0 limpa (comparacao executada no mesmo ambiente). Nao foram modificados.
- Suite geral `node scripts/run-all-tests.js`: **nao concluida**. Interrompida por limite de 150 segundos quando havia processado aproximadamente 234 subtestes; o relatorio parcial ja incluia falhas historicas de versao. Nao apresentar o resultado parcial como total da suite.
- Teste real com `better-sqlite3` exige driver instalado no host; um teste
  que pula por ausencia de dependencia nao conta como aprovacao.
- A suite geral pode conter falhas historicas/versoes antigas; nunca
  modifica-las so para exibir resultado verde.
- Nao foi usado banco ou credencial do usuario em testes locais.
- Ainda faltam, conforme E00: identidade TLS do MariaDB, confirmacao de
  senha exclusiva do usuario Lab, variaveis efetivas do PM2 e verificacao
  de aplicacao do `.gitignore` na branch.

## Gate antes de E02-B

1. Aplicar o pacote 8.3.1 somente sobre a 8.3.0 consolidada no Laboratorio.
2. `npm ci` somente se faltar dependencias; `npm run migrate` **nao e exigido
   por esta versao** (a rotina de startup historica permanece intacta).
3. Executar `node --test tests/persistence/*.test.js` no Odroid e confirmar
   que o caso nativo `better-sqlite3` **nao** ficou ignorado.
4. Testar startup, login e CRUD de baixo risco no Lab; confirmar que SQLite
   continua ativo e nenhuma tentativa de conexao MariaDB ocorre.
5. Homologar no Lab antes de aprovar novo escopo E02-B. A continuidade deve
   usar o ZIP consolidado atual, atualizar o plano mestre e comparar testes.
