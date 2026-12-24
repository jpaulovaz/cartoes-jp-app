# Relatório E07-F — Carga sintética em lotes, reconciliação e rollback

## Estado

**Baseline verificada:** 8.4.6 consolidada (package/lock coerentes, 10/10 arquivos do ZIP anterior conferidos). **Nova entrega:** 8.4.7, somente Laboratório e branch `mariadb_implementar`.

**E07-E homologada pelo usuário:** 255/255 testes persistência, 13/13 notificações, PM2 8.4.6 online após restart; `E07E_READONLY_PASS` e `E07E_REAL_CONSTRAINTS_ROLLBACK_PASS` em MariaDB 11.8.9 real com TLS, 18 registros inventados em dez tabelas permanentes do scratch, ROLLBACK, 93/93 tabelas vazias e sequências sem alteração.

## E07-F — Contrato

1. Somente `acerttapay_e04c_scratch`, TLS rigoroso, driver oficial `mariadb@3.5.6`. Qualquer destino diferente é recusado antes de conectar. `--check` faz somente consultas à estrutura do scratch (93 tabelas e suas constraints), SSL ativo e zero colisões com os seis nomes reservados `e07f_*`.
2. `--exercise-temp` (ação explícita) cria **seis tabelas TEMPORARY fixas** na sessão MariaDB, uma de cada modelo reduzido já validado na E07-C: `users`, `cards`, `people`, `transactions`, `allocations`, `blobs`. Os dados são gerados exclusivamente em SQLite `:memory:`; não existe opção de fornecer caminho para SQLite real.
3. Fonte de **730 linhas sintéticas**: 2 usuários, 2 cartões, 4 pessoas, 240 compras, 480 rateios (duas cotas por compra) e 2 BLOBs (um de 70 KB). Centavos em inteiros 64-bit, valores acima de `Number.MAX_SAFE_INTEGER`, texto Unicode, espaços finais, `NULL` e datas textuais são preservados. Conferência de rateios por compra detecta diferença de um centavo.
4. INSERTs parametrizados por lote de 48 linhas por padrão (19 lotes). O batch size pode variar de 1 a 128 apenas no modo temporário. A transação confirma somente dados temporários, **após** comparar todas as páginas por contagem, ID e SHA-256 canônico de conteúdo. Repete a comparação depois e testa outra transação com UPDATE e ROLLBACK; nenhuma escrita permanente ou schema operacional é autorizada.
5. Falha na criação de clone, lote, contagem afetada, conteúdo alterado, rollback ou DROP temporário impede sucesso. Os clones são limpos no `finally`, e a conexão física/pool encerrados. O ensaio não utiliza o SQLite operacional, `acerttapay_lab`, .env ou qualquer tabela permanente do aplicativo.

## Evidências e limitações

**23 testes novos aprovados** na montagem. Suíte direcionada final: **278 testes de persistência (273 aprovados, 5 ignorados por ausência do driver SQLite nativo, 0 falhas) e 13/13 testes de notificações**, total 286 aprovados e 5 ignorados (291 casos). `verify:summary` e `verify:summary-ui` aprovados; `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand` continuam apresentando falhas legadas., cobrindo origens sintéticas, FK lógica e usuários, `BIGINT`, limites de lote, somas de centavos, idempotência, alterações sem mudar contagem, BLOB, `NULL`, schema/TLS incorretos, falhas de DDL/INSERT, rollback e limpeza. Ainda falta o teste no MariaDB real do Odroid; não inferir homologação por simulação.

**Não é migrador completo.** Os seis modelos são simplificados, as tabelas temporárias não copiam FKs/triggers reais, as 93 tabelas existentes não recebem dados, e os 47.788 registros reais não são exportados nem acessados. E07-E valida um subconjunto das proteções reais num ensaio separado. Nenhuma atualização financeira ou conversão de engine nesta versão.

**Suíte geral:** `npm test` foi iniciado com limite de 100 segundos e interrompido sem resumo global. Até o ponto observado havia 1.204 casos (1.058 aprovados, 146 falhas), que incluem falhas de versão/caches legados; **não é uma execução completa nem uma suíte aprovada**, e não houve comparação nominal final. A seleção direcionada passou depois das mudanças de código.

**Próximos passos:** instalar e testar no Odroid, depois aprimorar o carregador integral e a reconciliação com dados sintéticos; revisão da rotina de restore e implementação de modo manutenção/backup consistente antes de qualquer migração real autorizada. Conferir `PLANO_MARIADB_LABORATORIO.md`.
