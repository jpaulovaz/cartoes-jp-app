# E08-C - Integracao da carga integral no MariaDB de teste

**Versao:** 8.4.10 (Laboratorio); **baseline:** 8.4.9; **branch:** `mariadb_implementar`.

## Escopo

1. O operador configura variaveis `ACERTTAPAY_E05B_*` exclusivamente do banco `acerttapay_e04c_scratch` e passa o plano E07-B privado.
2. `--check` valida TLS do conector, estrutura e ausencia de qualquer linha nas 93 tabelas permanentes (sem DDL, DML nem lock).
3. `--exercise-temp` obtem `GET_LOCK`, repete o preflight, cria 93 tabelas `e08c_*` TEMPORARY pelo schema original e confere colunas/indices.
4. Cria uma origem SQLite so na memoria do processo (`:memory:`), com 196 registros ficticios distribuidos em 13 tabelas, incluindo PKs simples/compostas, usuarios, compras, rateios, configuracoes ficticias, passkey sem valor real, BLOB e DOUBLE.
5. Usa o mesmo `insertAndCheckBatch` da E08-B contra as temporarias, relendo e comparando as linhas por PK e hash tipado interno. Cada transacao de ensaio e sempre revertida com `ROLLBACK`; verifica temporarias vazias, elimina clones e libera lock/pool.
6. Falhas do plano, conexao, TLS, criacao parcial, INSERT, conteudo diferente, rollback ou DROP TEMPORARY impedem PASS. O banco `acerttapay_lab` nao e aceito como destino.

## Limites

- O ensaio usa **dados artificiais** e nao percorre o arquivo `data/app.db` real.
- As 93 tabelas testadas sao clones, que nao reproduzem FKs/triggers reais; E07-E validou essas regras separadamente.
- Nenhum dado e exportado ou copiado ao banco definitivo. Nenhuma migration, ativacao MariaDB, configuracao do wizard ou homologacao multi-instancia foi realizada.
- O `acerttapay_lab` continua vazio; o SQLite operacional permanece ativo.
- A validacao no servidor MariaDB real ainda esta pendente: os testes locais usam driver simulado. Nunca declarar homologacao antecipada.

## Evidencias

Os novos testes `tests/persistence/e08c-full-schema-live-rehearsal.test.js` abrangem os modos de leitura, staging, reconciliação, bloqueios, rollback, alteracoes induzidas e limpeza. O comando real de exercicio sera executado somente pelo operador no Laboratorio. Status total dos testes: ver resumo da entrega.

## Retorno do Odroid e correcao posterior — 8.4.11

No teste inicial da versao 8.4.10, o comando `--check` retornou `E08C_FAIL E08C_SCRATCH_TABLE_DRIFT` sem iniciar staging. A analise identificou comparacao posicional insegura de nomes entre ordenacao MariaDB e `.sort()` do JavaScript. O PATCH 8.4.11 troca por comparacao de conjunto exato, com testes de inversao da ordem e recusa de ausentes/extra/duplicados. O teste real da E08-C no Odroid permanece pendente; nao houve carga de dados reais.

## Homologacao tecnica posterior no Odroid (recebida ao preparar a E08-D)

O usuario confirmou que o PATCH 8.4.11 eliminou `E08C_SCRATCH_TABLE_DRIFT` no MariaDB real descartavel: 330 testes de persistencia + 13 de notificacoes (**343/343**); `E08C_READONLY_PASS` e `E08C_FULL_SCHEMA_TEMP_PASS`, seguidos de `TEMP_ONLY_CLEANUP_COMPLETE`. Foram conferidas 93 tabelas, 1.018 colunas, 605 entradas de indice e 196 registros sinteticos em 16 lotes. Zero registros reais copiados; SQLite continua operacional. A secao anterior relata a pendencia historica, agora resolvida.
