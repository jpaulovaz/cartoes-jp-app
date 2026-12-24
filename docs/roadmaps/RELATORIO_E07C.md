# AcerttaPay 8.4.4 — E07-C: primeira transferência sintética SQLite → MariaDB

**Ambiente:** Laboratório, branch `mariadb_implementar`. **Baseline:** 8.4.3 consolidada, package/lockfile conferidos, incremental anterior verificado 12/12. **Estado:** IMPLEMENTADO E TESTADO LOCALMENTE; ensaio com o MariaDB real no Odroid ainda pendente. O banco `acerttapay_lab` permanece vazio, e o aplicativo opera em SQLite.

## E07-B homologada pelo usuário

Após falta de energia que limpou o `/tmp`, o usuário regenerou os metadados em diretório persistente, privado, `$HOME/.local/state/acerttapay-lab`. Resultado real E07A_PASS e E07B_PLAN_PASS: 93 tabelas, 1.016 colunas, 47.788 linhas, 85 FKs, 0 ciclos, 0 violações de FK, 0 drift, 0 conexões MariaDB e 0 SQL writes. No Odroid, 208/208 testes de persistência e 13/13 de notificações (221/221), PM2 8.4.3 online. E07-B validada no escopo do inventário/planejamento, **não como migração**.

## Novo protótipo E07-C

- `src/persistence/mariadb/e07cSynthetic.js` constrói **apenas em memória** um SQLite sintético `:memory:`. Não aceita caminho de origem nem lê o SQLite real; a API experimental `node:sqlite` do Node 22 é utilizada para construir um conjunto determinístico de 12 linhas de teste em seis formas reduzidas: `users`, `cards`, `people`, `transactions`, `allocations`, BLOB. Essas formas **NÃO** replicam as 93 tabelas inteiras.
- O protótipo verifica integridade FK da origem e isolamento por `user_id` para os vínculos representados, exige números inteiros exatos, preserva `BigInt` além de 2^53, `NULL`, UTF-8, espaços finais, descrição, JSON textual, dias do mês (close/due), valores positivos e negativos em centavos e objeto binário de 70.000 bytes.
- `scripts/mariadb-e07c-synthetic-parity.js --check`: somente leitura do scratch `acerttapay_e04c_scratch`, TLS e estrutura esperada (93 tabelas, 1.018 colunas, 85 FKs, 38 CHECKs, 3 triggers, NO PAD), além de confirmar a ausência de tabelas permanentes com os nomes de teste.
- `--exercise-temp`: após verificação, cria **seis tabelas TEMPORARY** de nomes exclusivos `e07c_*` na mesma sessão; somente depois da criação de todas, carrega as 12 linhas pela API transacional E05-A em lotes pequenos. Compara contagens, IDs, tipos e SHA-256 canônico de **cada linha/campo**, não só totais. Exercita rollback de UPDATE e rollback obrigatório quando erro SQL é capturado. `DROP TEMPORARY TABLE` ocorre no `finally`, seguido de fechamento do pool. A desconexão também encerra a vida das temporárias.
- As tabelas temporárias MariaDB não são usadas para homologar a aplicação real de FKs, índices parciais e triggers. Essas proteções foram ensaiadas separadamente na E04, mas a migração completa precisa de testes adicionais. **Nenhum comando da E07-C insere dados em tabelas permanentes, nem contém DDL/DML destinado a `acerttapay_lab`.**
- CLI não tem opção de `--source`, `--target`, `--force`, de desligar TLS ou de alterar o banco. Somente `--check` e `--exercise-temp` são válidos. Destino rigidamente restrito pelo módulo `scratchPool` a `acerttapay_e04c_scratch`; nenhuma conexão ocorre no import do módulo.

## Prova local e limitações

- Foram executados **14/14 testes específicos aprovados** com fonte SQLite genuína em memória e driver MariaDB simulado, incluindo falhas de criação, falhas de inserção, rollback/limpeza, alteração de valor/ID, violação de referência, duplicidade, tolerância zero a conversão de centavos em `Number` não seguro e rejeição de destino que não seja scratch.
- Regressão de montagem: 222 testes de persistência (217 aprovados, 0 falhas, 5 ignorados por falta de driver SQLite nativo neste container) e 13/13 testes de notificações. `verify:summary` e `verify:summary-ui` passaram; refactor/deployment/ui-theme/rebrand continuam com pendências legadas. Suíte geral final: **1.332 testes, 1.137 aprovados, 189 falhas, 6 ignorados**. As 189 falhas têm os mesmos nomes da última suíte integral disponível para comparação, após normalizar os caminhos. A suíte geral segue **não aprovada**.
- Ensaios de leitura e transações **com o conector oficial e MariaDB 11.8.9 reais aguardam o Odroid**. O ambiente de empacotamento não possui servidor/conector MariaDB local.
- O script `--exercise-temp` efetua gravações **apenas em tabelas temporárias no scratch**, nunca em banco real; requer consentimento do operador e execução explícita. Não constitui autorização para transferir registros reais do SQLite.
- As cópias sintéticas não testam todo o código financeiro, sessões, arquivos externos, passkeys, credenciais Pluggy, integrações, divergências de datas reais, restrições completas e locks concorrentes. E07-D/E08 precisam de definição e validação adicional antes de qualquer cutover.
- `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md` e README atualizados, sem novas dependências, sem migrations e sem modificar controllers/repositories operacionais.

## Próximas validações

1. Instalar 8.4.4 no Odroid e executar regressão de persistência + notificações (esperado **235/235**, incluindo 14 testes novos).
2. Confirmar se o scratch E04-C ainda está íntegro e executar `--check`; só depois, com aprovação local, `--exercise-temp`; resultados esperados: `E07C_READONLY_PASS`, `E07C_SYNTHETIC_PARITY_PASS` e `TEMP_ONLY_CLEANUP_COMPLETE`.
3. Somente depois, avançar para E07-D: ampliar estratégia para 93 tabelas e schemas reais, sequências e credenciais, e testar reconciliação em ambiente 100% descartável, com matriz de cobertura; **não carregar o SQLite real nem executar DDL em `acerttapay_lab`**.
4. Manter relatórios de inventário e plano no diretório persistente privado `$HOME/.local/state/acerttapay-lab/` em vez de depender de `/tmp`.
