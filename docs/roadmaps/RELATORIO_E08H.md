# E08-H - Compras locais, parcelas, competencias e rateios em MariaDB assincrono

**Candidato:** AcerttaPay 8.4.16 | **Branch:** `mariadb_implementar` | **Baseline:** AcerttaPay 8.4.15, confirmada por `package.json` e lockfile.

**Estado:** implementado e ensaiado localmente, ainda nao instalado no Odroid nem homologado em MariaDB real. SQLite segue unico motor ativo. **Nenhum dado real foi transferido.**

## Evidencia de entrada

O operador instalou a 8.4.15 no Odroid (`a1c32ad`), com **409/409 testes de persistencia + 13/13 de notificacoes = 422/422**, PM2 8.4.15 online. O log nao contem ensaios `--exercise-temp` E08-E/F/G no scratch; permanecem pendentes. A navegacao funcional da 8.4.15 nao foi declarada homologada nesse log.

## Escopo implementado

- `src/repositories/purchaseLedgerAsync.repository.js`: SQL parametrizado MariaDB, usuario serializado com `SELECT ... FOR UPDATE` dentro de `withTransaction`; restricoes de conta no `INSERT ... SELECT` de compra e rateio. Consulta local, card, contato, categoria, competencia e detector de projetos externos. Nao recebe configuracoes de conexao nem importa runtime.
- `src/services/purchaseLedgerAsync.service.js`: nova trilha independente, nao injetada em `server.runtime.js`. Criacao de compra manual (unica, parcelada ou regra recorrente inicial), competencia pelo dia de fechamento e vencimento do cartao, parcela final com centavos restantes, rateios iguais ou exatos, escopo atual/seguintes, movimento de competencias futuras e categoria existente. IDs e centavos fora do intervalo exato de JavaScript sao recusados; nenhum arredondamento silencioso. Transferencia e repeticao futura de recorrencia nao sao habilitadas.
- Escritas no mesmo `withTransaction` com lock por usuario, validacao de meses de origem/destino ainda dentro da transacao, rollback ao primeiro erro e verificacao do numero de linhas alteradas. Regras de integridade de rateio verificam soma exata.
- Fail closed (conservador): o caminho novo recusa compras com vinculos de importacao/Pluggy, projeções de compartilhamento, compartilhamentos de cartao local, contatos vinculados a outra conta, rateios de contatos historicos removidos ou inativos, contatos identificados por e-mail com outra conta (inclusive quando o vinculo surgiu APOS o rateio) e qualquer categoria de outro usuario. O bloqueio vale tambem para mover e categorizar compras que ja tenham rateios locais anteriores. Isso preserva historico e impede que a nova trilha pule notificacoes/decisoes individuais. **Nao equivale a suporte MariaDB completo para rateios compartilhados.**
- `scripts/mariadb-e08h-purchase-ledger-parity.js`: ferramenta opt-in `--check` (somente leitura) ou `--exercise-temp` (apenas apos PASS e autorizacao do operador) no schema **exatamente** `acerttapay_e04c_scratch`, com TLS verificado, 93 tabelas permanentes vazias, duas conexoes, lock, 15 clones `TEMPORARY`, registros sintéticos, preservacao de centavos, meses fechados, rollback e limpeza. Nao abre SQLite real, nao cria DDL permanente nem seleciona MariaDB no app.

## Limitacoes fundamentais

A implementacao de compras e distribuicoes entre pessoas **não substitui** `purchaseSharingService`, decisoes de titular/destinatario, Pluggy Installments, sincronizacao com destinatarios, notificacoes, historico de grupos, conflitos ou controle de concorrencia dos jobs legados. Criar uma regra recorrente inicial nao porta automaticamente o scheduler para MariaDB. Novos metodos permanecem isolados, desativados por padrao e sem endpoints administrativos ou publicos.

O lock de usuario protege apenas a trilha MariaDB numa mesma base. Nao coordena duas instancias SQLite, jobs, webhooks, arquivos ou sessoes. `close_day` e `due_day` permanecem DIAS DO MES, nunca datas absolutas do Pluggy. Uma futura ativacao exigira validacao integrada e autorizacao especifica.

## Validacoes e criterios

- O contrato MariaDB eh exercitado por uma persistencia simulada sobre SQLite em memoria, com transacoes e rollback explicitos; isto **nao constitui ensaio MariaDB real**.
- Testes de domínio de compras, rateios e guardas: 21.
- Testes do ensaio temporario/seguranca: 4.
- Persistencia direcionada: 434 casos (429 aprovados, 5 ignorados, 0 falhas); notificacoes direcionadas: 13/13. Suite geral: 1.544 casos (1.349 aprovados, 189 falhas historicas nominais, 6 ignorados), nao aprovada. Comparacao nominal com a baseline 8.4.15: zero falhas novas identificadas.
- `verify:summary` e `verify:summary-ui`: aprovados. `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand`: falhas legadas registradas, nao aprovados.
- MariaDB real: **pendente**. Nao executar `--exercise-temp` sem PASS de `--check`, destino descartavel vazio e responsabilidade do operador.

## Proximas frentes

1. Compatibilidade bidirecional de compras compartilhadas/recebidas, duplicidades independentes e notificacoes com transacao atômica e autorizações por conta.
2. Categorias Pluggy e importados, regras de recorrencia e agendamento, edicao e exclusao financeiras completas e integracao de Fluxo/Analytics.
3. Consolidacao do migrador integral, manutencao global/backup WAL, wizard de 3 modos, pareamento de 30 minutos, coordenacao multi-instancia, teste de corte e rollback.

**Nao habilitar** `ACERTTAPAY_DB_ENGINE=mariadb`, modo de manutencao, migrations, cargas reais nem qualquer operacao fora do scratch.
