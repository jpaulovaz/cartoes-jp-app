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
