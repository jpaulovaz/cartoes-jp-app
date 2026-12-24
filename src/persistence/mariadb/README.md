## E08-C — Hotfix de introspeccao (8.4.11)

O catalogo INFORMATION_SCHEMA pode ordenar nomes de modo diferente de Array.sort().
O gate agora compara os 93 nomes de tabela como um conjunto exato, sem ignorar
nomes ausentes, extras ou repetidos. A prova com driver MariaDB real segue
pendente de reteste no Odroid. Nao ha novo modo de gravacao.

## E08-C - carga integral sintetica no scratch real (8.4.10)

`node scripts/mariadb-e08c-full-schema-live-rehearsal.js --check --plan /caminho/privado/E07B_Planejamento_Readonly.json` verifica o MariaDB scratch via TLS e 93 tabelas vazias usando apenas SELECT.

`--exercise-temp` cria 93 clones `e08c_*` TEMPORARY, verifica colunas/indices e executa `insertAndCheckBatch()` da E08-B com 196 linhas 100% ficticias de SQLite `:memory:` em 13 tabelas; confere PK simples/composta e valores tipados, reverte e remove as temporarias. Nunca usar dados reais ou `acerttapay_lab`. Nao e migracao. FKs/triggers nao sao copiadas por `CREATE TEMPORARY TABLE LIKE`.

## E08-B — Núcleo reutilizável de transferência integral (8.4.9)

O arquivo `e08bTransfer.js` constrói descritores para 93 tabelas com PKs simples/compostas a partir da E07-B/E04. Normaliza tipos sem converter centavos `BIGINT` para `Number`, cria batches parametrizados e compara linhas relidas por chave primária e digest interno. O ensaio transacional exportado é **exclusivamente simulado e sempre ROLLBACK**, exigindo `e08bSyntheticOnly`, schema scratch e TLS. NÃO invocar o núcleo contra tabelas permanentes reais, especialmente devido a `AUTO_INCREMENT` InnoDB não inteiramente transacional. O CLI `scripts/mariadb-e08b-wire-dryrun.js` **não conecta MariaDB** e testa apenas o transporte em memória a partir da origem SQLite read-only; não há função de migração operacional ou cutover exposta.

## E07-F — Lotes sintéticos e reconciliação de conteúdo (8.4.7)

No Laboratório, `scripts/mariadb-e07f-batch-parity.js` usa a matriz reduzida e validada da E07-C, com fonte SQLite exclusivamente `:memory:` e seis tabelas `e07f_*` TEMPORARY no scratch fixo. São **730 linhas inventadas**: 240 compras, 480 rateios e dez registros auxiliares. Testa lote parametrizado, digest SHA-256 canônico por página, valores em centavos/BigInt, usuários, Unicode, BLOB, `NULL`, erro intermediário e rollback. `--check` somente leitura; `--exercise-temp` é explícito e **não escreve em tabelas permanentes**. Ainda não validado no MariaDB real do Odroid. Não é migrador real, não altera a engine SQLite. Consulte `docs/roadmaps/RELATORIO_E07F.md`.

## E05-C — Isolamento simultâneo e rollback obrigatório (8.3.12)

- `scripts/mariadb-e05c-live-isolation.js --check` verifica em **duas conexões físicas simultâneas** que TLS, identidade do banco e estrutura correspondem ao scratch; nenhuma escrita.
- `--exercise-isolation` é opt-in e cria **apenas tabelas TEMPORÁRIAS da sessão** nas duas conexões. Verifica invisibilidade entre sessões, centavos `BIGINT`, binds nomeados, commit/rollback, elimina as tabelas temporárias e encerra o pool.
- `adapter.js` agora obriga rollback se **qualquer statement SQL em `withTransaction()` falhar**, mesmo que o callback capture o erro. Assim não é possível confirmar uma transação parcialmente executada. Novo código: `ACERTTAPAY_MARIADB_TRANSACTION_QUERY_FAILED`.
- O driver `mariadb@3.5.6` continua apenas em `/tmp/acerttapay-e05b-driver`, no Odroid. Não há dependência no lockfile: o registry npm da montagem continua inacessível. Não houve conexão com MariaDB neste pacote de construção. Engine do aplicativo continua SQLite.
- Nenhuma tabela real, schema operacional, lógica financeira, migrations, frontend, sessões ou PM2 é modificado pelo script.

## E05-B — Ensaio opt-in do conector oficial (8.3.10)

`src/persistence/mariadb/scratchPool.js` cria pool apenas quando chamado com driver explícito e configuração completa; bloqueia qualquer schema diferente de `acerttapay_e04c_scratch`. TLS obrigatório, valida cadeia/identidade, BigInt exato, sem multi-statements. `scripts/mariadb-e05b-live-smoke.js --check` executa somente leitura, verifica TLS, tabelas, colunas, FKs, CHECKs, triggers e collation. `--exercise-tx` (opt-in) testa escrita exclusivamente numa tabela **TEMPORÁRIA da sessão** com rollback/commit, ao final DROP TEMPORARY e pool.end. Não existe driver carregado no servidor e o SQLite permanece ativo. **O driver real não pôde ser testado na montagem (npm EAI_AGAIN).**

## E05-A (8.3.9) - adaptador de persistencia experimental

Novo `adapter.js` implementa o contrato `queryOne/queryAll/execute` e transacao `withTransaction` com pool recebido por injecao. Nao usa `.env`, nao importa nem instala driver, nao cria pool e nao habilita MariaDB no `server.js`. O app continua com SQLite; tests E05-A simulam o pool. `bigIntAsNumber`, `insertIdAsNumber` e `decimalAsNumber` devem permanecer desabilitados ao configurar o conector real para evitar perda de centavos/IDs. A normalizacao de conversoes JSON/DATE/collation e de tipos de parametros sera validada com o conector real.

O adaptador de leitura rejeita SQL de escrita/DDL e instrucoes separadas por ponto e virgula; o adaptador `execute` aceita somente INSERT, UPDATE e DELETE. O contrato exige que todas as consultas em transacoes sejam executadas no objeto `tx` (mesma conexao). A E05-B validara comportamento real, sem ativar engine, em scratch; `acerttapay_lab` intocado. E04-C (schema NO PAD) ainda aguarda resultado de DDL e testes no banco descartavel.

---

# E04-A — Esquema candidato MariaDB (Laboratorio)

**Nao e migration aprovada, nem ativa o MariaDB no AcerttaPay.**

Origem da especificacao: 93 tabelas do E01-C, confrontadas com codigo/migrations da baseline completa 8.3.5, e tamanhos agregados de E01-D (sem valores pessoais nem dados de compras).

## Geracao segura

```sh
node scripts/mariadb-schema-candidate.js --output /tmp/acerttapay-e04a
node --test tests/persistence/e04a-schema-candidate.test.js
```

Gera **arquivos locais**, sem driver, conexao ou SQL executado:

- `E04A_Candidate_Scratch_ONLY.sql`: 93 CREATE TABLE + 85 ALTER TABLE de FKs, **qualificados com** `acerttapay_e04_scratch`.
- `E04A_Status.json`: contagens e bloqueios.
- `E04A_Resumo.md`: resumo humano.

O nome do schema e propositalmente **fixo**. A ferramenta recusa outro nome, parametros de conexao e flags de execucao. O SQL nao cria banco, nao executa `DROP`, nao importa linhas e nao altera o SQLite.

## O que a ferramenta *nao* comprova

- Os 3 triggers protetivos de compras Pluggy e de cartoes compartilhados **NAO foram convertidos**.
- CHECKs convertidos de codigo SQLite precisam ser validados de forma funcional no MariaDB 11.8; a matriz E01-C registra a presenca, nao a expressao efetiva.
- `VARCHAR(128/191/255)` para chaves textuais sao candidatos baseados no E01-D e no teto de indice InnoDB, nao prova de equivalencia para futuros dados.
- `utf8mb4_bin` nao reproduz necessariamente toda comparacao/UNICODE/trailing-spaces de SQLite `BINARY`.
- Os defaults foram recuperados do codigo e confrontados com os 167 sinalizadores do SQLite; a semantica efetiva nao foi ensaiada ainda.
- **Nao validado no MariaDB real**: gerar SQL local nao equivale a executar DDL.

## Proxima fase

Em E04-B, testar apenas num **banco novo e descartavel**, com usuario separado ou permissao DDL temporaria, sem app, sem dados reais. Rodar introspeccao e testes sinteticos de indices unicos, CHECK, FKs, datas, valores em centavos, triggers, charset, concorrencia e schema clean. Somente depois construir migrations MariaDB idempotentes e homologar equivalencia.

Nao executar SQL no `acerttapay_lab`, nao habilitar engine MariaDB, nao rodar `npm run migrate` em MariaDB.

Apos o ensaio no scratch, o script `scripts/mariadb-schema-readonly-check.sql` confere **sem escrita** contagens de tabelas, colunas (inclui 2 geradas), FKs, CHECKs e triggers. Atingir essas contagens nao prova equivalencia funcional; os testes de comportamento continuam obrigatorios.

## E04-B — equivalencia das protecoes (8.3.7, somente Laboratorio)

A baseline E04-A foi testada no MariaDB 11.8.9 pelo usuario, com 93 tabelas,
1.018 colunas incluindo duas geradas, 85 FKs e 38 CHECKs. O novo gerador
`scripts/mariadb-e04b-candidate.js` prepara, sem conexao, **tres triggers**
para o mesmo scratch `acerttapay_e04_scratch` e **29 cenarios sinteticos**
com rollback. Os nomes e mensagens originais foram preservados. A categoria
local em compras Pluggy continua editavel; os campos financeiros continuam
bloqueados sem a autorizacao transacional de guarda.

```sh
node scripts/mariadb-e04b-candidate.js --output /tmp/acerttapay-e04b
node --test tests/persistence/e04b-mariadb-triggers.test.js
```

Os dois SQL gerados NAO sao executados pelo aplicativo. A instalacao das
triggers no banco scratch exige execucao MANUAL e inspeccao previa. Executar
os testes sinteticos somente depois da confirmacao das tres triggers. Usar
`mariadb` sem `--force` e a conta com permissao de CREATE TRIGGER no scratch.
O roteiro de comandos e cuidado com falhas esta em `docs/releases/8.3.7.md`.

**Nao usar em `acerttapay_lab`**, nem editar `ACERTTAPAY_DB_ENGINE`, nem migrar
registros reais. Ainda nao sao migrations MariaDB homologadas. Em especial,
`utf8mb4_bin` tem semantica PAD SPACE: o proximo projeto de schema precisa
avaliar `utf8mb4_nopad_bin` para indices textuais, com testes de dados futuros.
Truncamento de VARCHAR, validacao de certificação TLS, concorrencia entre
instancias e rollback de jobs/guards ainda precisam de provas separadas.

## E04-C — Experimento NO PAD (8.3.8)

`node scripts/mariadb-e04c-candidate.js --output /tmp/acerttapay-e04c` gera DDL exclusivo para **novo scratch** `acerttapay_e04c_scratch` (`utf8mb4_nopad_bin`), 3 triggers, 29 + 16 ensaios em `ROLLBACK` e introspecção. Não executa SQL, não altera o banco E04-A/B e não habilita a engine MariaDB. Os SQLs são candidatos, não migrations. Seguir `docs/releases/8.3.8.md`.

### E05-B — correção de normalização TLS (8.3.11)

A fábrica fornece um novo objeto `ssl` modificável a cada `createScratchPool()` porque o conector oficial MariaDB 3.5.6 normaliza opções TLS e falha com `Object.freeze()`. A correção **não** define `rejectUnauthorized:false`: mantém `rejectUnauthorized:true`, `sslCa` opcional e escopo exclusivamente `acerttapay_e04c_scratch`. O teste no servidor continua obrigatório para comprovar a autenticação TLS e identidade do servidor; nunca ignorar falhas de certificados.

## E05-D (8.3.13) — SQL real dos repositories, sem trocar de engine

`node scripts/mariadb-e05d-repository-parity.js --check` executa **cinco SELECTs reais** de Notificações/Pessoas/Perfil no scratch E04-C, com TLS e duas conexões; a opção `--exercise-temp` é **opt-in** e exercita os mesmos SQLs com dados sintéticos em tabelas temporárias de sessão (`notifications`, `people`, `users`). Testa `user_id`, IDs BigInt, status `deleted`, perfil `self`/Pix, ordenação de notificações e isolamento entre conexões; não escreve em nenhuma tabela permanente.

O driver `mariadb@3.5.6` continua **externo** ao projeto, disponível no Odroid pelo `NODE_PATH` temporário. O gerador de lockfile legítimo não pôde ser executado aqui devido ao DNS do registro npm (`EAI_AGAIN`). A aplicação continua iniciando **somente em SQLite**. E06 está apenas em desenho, ver `docs/roadmaps/E06_PREPARACAO_CONFIGURACAO_MARIADB.md`.
