# E04-P — Preparação do esquema MariaDB (sem DDL)

**Estado:** preparação implementada na 8.3.5, nenhum SQL MariaDB executado. A E04 real ainda não começou.

## Objetivo

Usar a matriz E01-C como referência para converter as **93 tabelas e 1.016 colunas** preservando integridade financeira, FKs, constraints, semântica de collation, índices únicos condicionais e proteção Pluggy.

## Como executar somente leitura

O script não se conecta a qualquer banco e não exporta dados financeiros:

```bash
node scripts/mariadb-schema-preflight.js \
  --matrix /caminho/AcerttaPay_MariaDB_E01C_Matriz_Estrutural.json \
  --output /tmp/acerttapay-e04-preflight
```

Sem `--output`, apenas imprime o resumo; com `--output`, cria `E04_Preflight_Agregado.json` e `E04_Preflight_Resumo.md` no diretório indicado. O arquivo estrutural é externo ao repositório por decisão de privacidade. Não apontar o comando para SQLite nem para MariaDB: a entrada é **JSON de metadados**, não banco.

## Regras obrigatórias para E04 real

1. **Tipos:** centavos `_cents` e IDs inteiros exatos, `BIGINT`/tipos escolhidos por faixa; nada financeiro em `DOUBLE`. `MEDIUMBLOB` no cache de logos (E01-B: até 572.441 bytes). `MEDIUMTEXT` candidato para JSONs futuros, sem reduzir coluna apenas pelo tamanho atual.
2. **Índices únicos condicionais:** `idx_people_user_self_unique`, `idx_purchase_categories_seed_key`, `idx_monthly_finances_user_period_carry_key`. Preservar predicados do SQLite, possivelmente usando colunas geradas, com testes de `NULL` e string vazia.
3. **Texto e collation:** a conexão MariaDB possui `utf8mb4_uca1400_ai_ci`; SQLite `BINARY` distingue caracteres em índices. Definir collations por coluna/índice onde necessário, com testes sintéticos de acentos/case; não aplicar só a collation global.
4. **Triggers e Pluggy:** validar três triggers efetivas (proteções de compartilhamentos e compras). A trigger L4 revista na 7.1 preserva edição manual de categoria. Guardas de escrita transacional não podem ficar vulneráveis a mudança de conexão.
5. **Integridade:** FKs InnoDB, restrições CHECK, identidade/auto incremento e ordem de carga, sem substituir constraints do SQLite por regras mais fracas.
6. **Migrations:** criar trilha MariaDB nova e idempotente. Não executar `scripts/migrate.js` SQLite nem rotinas legadas destrutivas no MariaDB.
7. **Segurança:** migrador e DDL exigirão permissões extras verificadas no momento da execução; usuário único configurado na interface é a decisão de produto. Nunca usar credenciais root na aplicação.
8. **Testes de E04:** primeiro criar esquema em instância MariaDB *descartável de teste*, comparar introspecção, testar unicidade condicional, tipos, chaves compostas, constraints, rollback e triggers; somente depois autorizar usar o banco vazio real do Laboratório.

**Gate:** nenhum esquema, migration ou conexão MariaDB será habilitado com base apenas nesse relatório; exige pacote E04-A específico, revisão dos scripts e autorização de uso do banco de teste.
