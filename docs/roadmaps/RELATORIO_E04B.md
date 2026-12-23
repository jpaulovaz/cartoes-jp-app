# E04-B — Proteções e comportamento do esquema MariaDB (Laboratório)

**Base:** AcerttaPay 8.3.6, branch `mariadb_implementar`.
**E04-A:** esquema candidato criado e auditado pelo usuário em `acerttapay_e04_scratch`: 93 tabelas, 1.018 colunas incluindo 2 geradas, 85 FKs e 38 CHECKs; triggers ainda inexistentes naquele teste. `acerttapay_lab` e o SQLite operacional não foram modificados.

## Comparação das três triggers vigentes

| Nome SQLite | MariaDB candidata | Regra preservada |
|---|---|---|
| `trg_local_card_share_protect_card` | BEFORE DELETE `cards` | Bloqueia exclusão dos cartões local do titular e do destinatário em compartilhamentos `pending`/`accepted`, com erro `LOCAL_CARD_SHARE_CARD_IN_USE`. |
| `trg_pluggy_l4_no_bulk_delete` | BEFORE DELETE `transactions` | Bloqueia exclusão de compra com vínculo financeiro Pluggy ativo, com erro `PLUGGY_INDIVIDUAL_DELETE_ONLY`, inclusive se existe guard. |
| `trg_pluggy_l4_no_finance_edit` | BEFORE UPDATE `transactions` | Protege exatamente os 14 campos da trigger SQLite vigente, exceto `purchase_category_id` (edição local permitida), usando `NULL`-safe e comparação de bytes para os campos textuais. `PLUGGY_FINANCIAL_IMMUTABLE` sem guard. |

Fontes: `src/pluggy/schema-v74.js` para compartilhamento, `src/pluggy/schema-l4.js` para exclusão Pluggy e `src/pluggy/schema-v71.js` para edição financeira. O resultado de `sqlite_master` trazido pelo usuário confirmou essas versões.

## Arquivos e proteção

- `scripts/mariadb-e04b-candidate.js` só gera SQL, não utiliza driver, não lê segredos e recusa parâmetros de conexão/execução.
- `/tmp/acerttapay-e04b/E04B_Triggers_Scratch_ONLY.sql`: três `CREATE TRIGGER` qualificados para `acerttapay_e04_scratch`, sem DROP e sem `OR REPLACE`. DDL permanece no scratch **se executado manualmente**. Não executar duas vezes.
- `/tmp/acerttapay-e04b/E04B_Behavior_Scratch_ROLLBACK.sql`: 29 cenários sintéticos, validação de database e schema/trigger count, exige tabelas de teste vazias, usa `START TRANSACTION` + `ROLLBACK` e handler que também faz rollback em erro; nenhuma criação/remoção estrutural.
- `scripts/mariadb-e04b-readonly-check.sql`: confere quantitativos e identifica as triggers sem escrever dados.
- Testes automatizados Node confrontam nomes, erros e campos com fontes SQLite, geram SQL determinístico e executam oráculos SQLite em memória.

## Riscos e critérios abertos

1. A execução das triggers no servidor MariaDB 11.8.9 do usuário ainda está **PENDENTE**. Os testes do Node não comprovam validade sintática ou paridade funcional MariaDB.
2. O `utf8mb4_bin` do esquema E04-A difere do SQLite `BINARY` para espaços finais em comparações de índices. `utf8mb4_nopad_bin` existe no MariaDB, mas migrar collations deverá usar um novo esquema descartável e testes dedicados. Não alterar as 93 tabelas já criadas silenciosamente.
3. Triggers não substituem transações de aplicação. A presença de `pluggy_financial_write_guards` deverá ser atômica, com `INSERT/UPDATE/DELETE` na mesma conexão e rollback em falhas; testar concorrência antes de permitir escrita MariaDB.
4. `TRUNCATE` no MariaDB não dispara `DELETE` triggers: as futuras permissões do usuário de execução normal não podem permitir operações destrutivas de estrutura ou truncate.
5. Restrições de comprimento de VARCHAR e diferenças de datas/JSON permanecem candidatos E04. A auditoria dos valores existentes não prova compatibilidade para dados futuros.
6. Não configurar o AcerttaPay para MariaDB ainda. Usuário segue com SQLite e MariaDB `acerttapay_lab` sem migração.

**Aceite E04-B:** Node e testes anteriores aprovados; 3 triggers visíveis no scratch; 29 casos de comportamento com `E04B_SYNTHETIC_PASS`, `ROLLBACK_COMPLETE` e zero resíduos; divergências anotadas para E04-C. Não considerar toda a E04 finalizada apenas pelos números estruturais.

## Evidências desta montagem (23/12/2026)

- Baseline local 8.3.6 confirmada por `package.json` e lockfile; ZIP 8.3.6 disponibilizado e reaplicado antes desta entrega.
- `node --test tests/persistence/*.test.js` e os dois testes históricos de notificações: **91 totais, 86 aprovados, 0 falhas, 5 ignorados** (driver nativo `better-sqlite3` não disponível neste ambiente de montagem). **Esperados no Odroid: 91/91**.
- `npm test`: **1.188 testes, 993 aprovados, 189 falhas, 6 ignorados**. A versão anterior 8.3.6 registrou 189 falhas; não foi feita comparação nominal nesta etapa, portanto não se declara a suíte geral aprovada.
- `verify:summary` e `verify:summary-ui`: aprovados. `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand`: continuam falhando por expectativas históricas.
- Os nove testes específicos E04-B passaram. O oráculo SQLite foi executado com `node:sqlite` em memória; nenhum acesso externo.
- **Não foi executado DDL nem ensaio MariaDB no servidor do usuário neste ambiente.** As 29 verificações MariaDB dependem de execução manual futura no scratch descartável.
