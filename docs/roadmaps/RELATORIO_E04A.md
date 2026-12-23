# E04-A — Gerador de esquema estrutural MariaDB

**Base homologada no Lab:** 8.3.5 (`e082da0`), testes no Odroid 60/60 persistencia e 13/13 notificacoes, telas confirmadas pelo usuario. **Implementacao proposta:** 8.3.6 apenas `mariadb_implementar`.

## Objetivo e resultados

- Gerador deterministico `scripts/mariadb-schema-candidate.js` SEM banco/driver e SEM SQL automatico.
- Snapshot sanitizado `src/persistence/mariadb/schema-snapshot.json` de E01-C + codigo/migrations + E01-D; sem linhas de negocio e sem senhas.
- 93 tabelas e 1.016 colunas modeladas; 167 valores DEFAULT de origem encontrados; 85 FKs; 191 indices SQLite de referencia (incluindo 67 automaticos); 23 tabelas com CHECK (38 expressoes candidatas).
- Converte centavos e IDs inteiros em BIGINT, valores fracionarios de confianca em DOUBLE, logos em MEDIUMBLOB e JSON potencialmente longo em MEDIUMTEXT.
- Mantem indices unicos condicionais do `people.profile_kind = 'self'`, `purchase_categories.seed_key` preenchido e `monthly_finances.carry_key IS NOT NULL` com estrategias MariaDB candidatas.
- Qualificacao obrigatoria de todas as tabelas e FKs no banco descartavel `acerttapay_e04_scratch`.

## Estado e bloqueios reais

**NAO e migration aprovada para producao ou para o banco `acerttapay_lab`**. Os 3 triggers SQLite de protecao de compras Pluggy/cartoes compartilhados ainda nao foram convertidos. O mapeamento de CHECK obtido do codigo precisa conferir a definicao vigente por teste. Colunas textuais indexadas usam larguras candidatas `VARCHAR(128/191/255)`, nao garantia para dados futuros. A collation `utf8mb4_bin` pode diferir da `BINARY` do SQLite, por exemplo em espacos finais. O gerador nao foi testado contra um servidor MariaDB real neste ambiente.

**Protecoes:** sem `CREATE DATABASE`, sem `DROP`, sem acesso a configuracao MariaDB/SQLite, sem migrations antigas, sem alteracao do runtime, sem transacao financeira. Schema de ensaio deve ser criado/inspecionado separadamente com permissoes limitadas ao Laboratorio.

## Testes e aceite

O teste `tests/persistence/e04a-schema-candidate.test.js` cobre completude, seguranca, tipos, tres UNIQUE condicionais, conversao GLOB -> REGEXP, FKs, limites e falha fechada. Rodar com `node --test ...`; testes gerais e verificadores do projeto devem ser registrados separadamente (nao afirmar que passaram sem executar).

**Gate E04-B:** banco descartavel MariaDB 11.8 criado, DDL executado/testado somente ali, reconciliacao de introspeccao, triggers recriados, testes reais de unicidade/colisao/conversao/rollback. Nao copiar dados reais nem ligar a aplicacao ate passar.

## Evidencias desta montagem (23/12/2026)

- `node --test tests/persistence/*.test.js` e dois testes historicos de notificacao: **82 totais, 77 aprovados, 0 falhas, 5 ignorados** (`better-sqlite3` nativo indisponivel neste ambiente de montagem).
- A E04-A adicionou **9 testes**, todos aprovados. No Odroid, com o driver nativo presente, a expectativa total passa a **82/82 sem ignorados**, ainda pendente de execucao pelo usuario.
- Suíte geral: **1.179 testes, 984 aprovados, 189 falhas e 6 ignorados**. As **189 falhas nominais** sao as mesmas do resultado salvo da 8.3.5 (normalizados caminhos do ambiente). Nao classificar a suite geral como aprovada.
- `verify:summary` e `verify:summary-ui`: aprovados. `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand`: falhas historicas presentes na baseline; nao houve alteracao desses testes para ficar verde.
- O script foi executado apenas para **gerar arquivo SQL local**. Nao foi realizado teste de sintaxe/execucao DDL no servidor MariaDB, nem teste integrado com usuario autenticado do app no 8.3.6.
