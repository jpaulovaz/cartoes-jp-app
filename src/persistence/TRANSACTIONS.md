## Atualizacao E05-A (8.3.9; somente Laboratorio)

O adaptador experimental de MariaDB adiciona `withTransaction(work)` para **pool injetado**. Os testes com doubles verificam begin/commit/rollback/release, conexao fixa, rejeicao de nested, raiz fora do tx e callback encerrado com query ainda pendente. Nenhum driver ou conexao MariaDB real foi usado nesses testes. O SQLite nao recebe withTransaction e continua protegido pelo contrato anterior. Antes de usar MariaDB em operacoes reais, validar com o driver Node oficial, InnoDB, isolamento, conflitos, erros de commit, desconexoes, locks e comparacao financeira no scratch, com CA e verificacao de identidade TLS.

---

# E02-C — Limites e contrato de transacoes (sem execucao async)

**Status:** contrato documentado e trava de capacidade implementada em `src/persistence/transactionPolicy.js`. **Nao existe `withTransaction()` no adaptador SQLite, nem transacoes async operacionais.** Nenhum fluxo financeiro mudou sua estrategia. SQLite continua ativo; MariaDB ainda nao participa do runtime.

A funcao `requireAsyncTransactionSupport(persistence)` falha explicitamente com codigo `ACERTTAPAY_ASYNC_TRANSACTION_UNAVAILABLE` para o adaptador SQLite. Isso impede que novos consumidores confundam o retorno `Promise` das consultas com garantia de transacao assíncrona. O teste deve continuar falhando fechado ate ser implementado um adaptador verdadeiramente transacional.

## Problema identificado

`better-sqlite3.transaction(callback)` e **sincrono**. Se o callback for `async`,
retorna uma Promise e a transacao pode ser confirmada antes do primeiro `await`
terminar. O adaptador atual oferece metodos que retornam Promises mas executam
SQLite sincrono dentro deles. **E proibido** utilizar esta combinacao para
migrar transacoes de compras, pagamentos, parcelas, rateios ou Pluggy.

## Contrato futuro (a validar nas fases seguintes, antes de escritas)

1. Um `withTransaction(work, options)` devera fornecer um `tx` com `queryOne`,
   `queryAll` e `execute` usando **a mesma conexao reservada** durante todo o
   callback, inclusive apos qualquer `await`.
2. O `commit` so ocorrera apos o termino efetivo de `work(tx)`, e toda excecao
   rejeicao ou timeout implicara `rollback` antes de devolver a conexao ao pool.
3. MariaDB exigira uma conexao adquirida exclusivamente do pool para a duracao
   da transacao, nunca operacoes soltas em conexoes distintas. A execucao de
   queries fora do `tx` durante a transacao devera ser impedida por contrato.
4. SQLite precisara de estrategia especifica que NAO deixe uma transacao
   sincrona aberta entre esperas assincronas. Avaliar porta sincrona controlada
   ou fila/worker dedicado. Nao introduzir `await` em callback `db.transaction`.
5. Transacoes aninhadas devem ser explicitamente rejeitadas ate existir
   politica de SAVEPOINT testada. Isolamento e lock precisam ser definidos por
   operacao; para as operacoes sensiveis, sempre conferir linha atual e escopo
   do usuario **dentro da mesma transacao**.
6. Retries para busy/deadlock devem ter limite e apenas ocorrer em unidades
   comprovadamente idempotentes, sem e-mail, webhook, push ou outra acao
   externa entre o inicio e o commit. Eventos externos requerem outbox ou
   mecanismo equivalente validado, nao retries cegos.
7. Os testes obrigatorios deverao cobrir: rollback em erro, corrida de duas
   gravacoes, transacao interrompida, conexao perdida, nested, timeout,
   protecoes Pluggy, meses fechados e centavos/IDs exatos.

## Nao aprovado / nao entregue nesta etapa

- API publica de transacoes async, pool ou driver MariaDB.
- Qualquer migracao de schemas, backups, sessoes, filas ou dados reais.
- Concessoes de privilegios adicionais ao usuario MariaDB.

**Gate:** implementar a primeira transacao somente depois de aprovar o contrato
especifico e comprovar sua atomicidade em SQLite sintético; a equivalencia em
MariaDB devera ser validada separadamente antes de habilitar qualquer escrita.

## E05-C (8.3.12) — Transação MariaDB falhou: não confirmar

No adaptador experimental MariaDB, `withTransaction()` marca a unidade transacional como comprometida se qualquer SQL falhar, inclusive quando o callback tratar a rejeição e tentar prosseguir. Nesses casos há rollback obrigatório e erro `ACERTTAPAY_MARIADB_TRANSACTION_QUERY_FAILED`; o erro original fica em `statementCause`. O contrato evita commits parciais silenciosos. Ainda não afeta o SQLite nem autoriza operações financeiras MariaDB. A política de concorrência e falhas está sendo validada somente com tabelas temporárias no scratch.
