## E05-A - adaptador MariaDB opt-in (Laboratorio, 8.3.9)

`createMariaDbPersistence({pool})` e exportado pelo indice e aceita somente pool explicito. A fabrica NAO cria pool, NAO importa o conector, NAO altera a inicializacao, NAO aceita MariaDB via `ACERTTAPAY_DB_ENGINE` e NAO conecta a nenhum servidor por iniciativa propria. Os testes E05-A usam um pool simulado.

Metodos `queryOne/queryAll/execute` preservam resultados e BigInt, `withTransaction` fixa uma conexao, aguarda o callback antes de `commit`, reverte em excecao e devolve a conexao. Transacoes aninhadas, consultas fora do `tx` no mesmo contexto e SQL pendente no termino do callback sao bloqueados. Sem retries automaticos. Contrato ainda nao validado no MariaDB real; nao usar em operacoes financeiras ou para ativar engine.

Proximo gate E05-B: incluir driver MariaDB no `package.json` **e lockfile coerente**, criar pool com TLS verificado e testar no scratch E04-C, inclusive rollback real, perda de conexao e BigInt. Nao adicionar dependencia manual sem lockfile confirmado.

---

# E02-A - contrato experimental de persistencia (Laboratorio)

**Estado E03-B:** o módulo Pessoas/Perfil/Pix passa a ter três novas consultas `queryOne()` e seis ações de interface usando leitura por Promise; fotos e Pix mantêm gravações síncronas. A E04-P executa somente inventário de tipos e constraints, sem DDL.

**Estado E03-A (histórico):** adaptador SQLite injetado no repository de notificacoes para
SELECTs por href/ID. Os GETs de abertura e o POST de marcar lido aguardam a
leitura via Promise e capturam rejeicoes em Express 4. Os UPDATEs e demais
operacoes continuam pelo caminho legado `src/db.js` (`better-sqlite3`) com
migrations oficiais. Nenhuma regra financeira mudou.

## Consumidores futuros

```js
const { createPersistence } = require('./src/persistence');
const connection = require('./src/db'); // legado SQLite, ja inicializado
const persistence = createPersistence({ connection });
const user = await persistence.queryOne('SELECT id FROM users WHERE id = ?', [userId]);
const rows = await persistence.queryAll('SELECT id FROM users WHERE status = ?', ['active']);
const result = await persistence.execute('UPDATE users SET name = ? WHERE id = ?', [name, userId]);
```

| Metodo | Retorno | Observacoes |
|---|---|---|
| `queryOne(sql, params)` | `Promise<Row\|null>` | `null` se nao encontrar linha. |
| `queryAll(sql, params)` | `Promise<Row[]>` | Array vazio quando nao houver linhas. |
| `execute(sql, params)` | `Promise<{changes,lastInsertRowid}>` | Mantem valores da API SQLite sem arredondar ou converter IDs. |

`params`: array para `?` ou objeto simples para placeholders nomeados. O modulo
**nao** abre conexoes, escolhe arquivos, cria tabelas, executa SQL por iniciativa
propria nem cria um pool. A instancia deve ser explicitamente injetada. Os
resultados mantem `null`, inteiros de centavos e tipos retornados pelo driver.

Os metodos possuem assinatura async para consumidores novos, **mas usam o driver
sincrono**, portanto **NAO sao I/O nao bloqueante**. Os repositories de notificacoes e Pessoas/Perfil foram integrados apenas
para SELECTs pontuais por usuario. As gravacoes ainda sao legadas e
permanecem sincrona e transacionalmente inalteradas.

**Transacoes:** sem implementacao neste modulo. E02-C introduziu `requireAsyncTransactionSupport(persistence)` para bloquear chamadas que exijam transacoes async quando o motor nao as fornece. A trava nao inicia transacoes nem substitui `db.transaction()`.  E proibido usar um callback
`async` dentro de `better-sqlite3.transaction(...)` e assumir que o contexto
sera mantido apos `await`. Antes de introduzir `withTransaction`, definir
propriedade da conexao, serializacao de operacoes, retries, nested/rollback e
correspondencia com transacoes MariaDB. Ver plano E02/E03.

**Motor:** `ACERTTAPAY_DB_ENGINE` ausente ou `sqlite` permite o comportamento
historico. Um valor diferente, inclusive `mariadb`, falha explicitamente na
configuracao de runtime **antes das migrations**. A configuracao de MariaDB
pela interface e a migracao de dados ainda NAO existem. Nao definir
`ACERTTAPAY_DB_ENGINE=mariadb` nesta etapa.

**Exclusivo do Laboratorio** na branch `mariadb_implementar` ate homologacao.
