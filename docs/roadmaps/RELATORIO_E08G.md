# E08-G - Controle Financeiro em contrato MariaDB assincrono (Laboratorio)

**Versao:** AcerttaPay 8.4.15 | **Branch:** `mariadb_implementar` | **Baseline consolidada:** 8.4.14.

**Estado:** implementada e testada localmente; instalacao no Odroid, verificacao de interface e ensaio com MariaDB real ainda pendentes. Nao homologada no MariaDB real. Sem migracao de dados.

## Evidencia de entrada

O operador instalou a 8.4.14 no Odroid, commit `cc31252`, com 389/389 testes de persistencia, 13/13 de notificacoes e PM2 8.4.14 online. Nao foram recebidos comprovantes dos ensaios E08-E ou E08-F no scratch MariaDB real. Nao confundir os testes locais dos respectivos scripts com homologacao no conector real.

## Entrega tecnica

1. `src/repositories/financeControlAsync.repository.js`: SQL MariaDB parametrizado, dominio inteiro de recebimentos, despesas variaveis, planos fixos, versoes, sobrescritas de valor, pausas e pagamentos. DML dependente de plano so e emitida mediante comprovacao de propriedade diretamente no `INSERT ... SELECT`. Consultas agregadas usam `CAST(SUM(amount_cents) AS CHAR)` para nao converter precocemente valores inteiros.
2. `src/services/financeControlAsync.service.js`: contrato assincrono independente, reutilizando primitivas puras ja homologadas (datas e valores), com regras para competencia fechada, dias 29/30/31, duracao fixa continua durante pausas, mudanca de valor somente atual ou futuros, pagamentos efetivos e historico. `BigInt` verifica os centavos; inteiros fora da representacao segura da UI falham fechados, sem arredondar.
3. Escritas financeiras: `withTransaction` em uma unica conexao, lock por usuario `SELECT ... FOR UPDATE`, verificacoes de competencia e propriedade dentro da transacao, rollback obrigatorio em falha. Leitura de mes e fluxo usa snapshot transacional. Este lock **NAO** protege outras instancias SQLite nem todos os jobs existentes.
4. `src/controllers/financeControl.controller.js`: espera Promises antes de responder, trata rejeicoes no Express 4 sem confirmar sucesso ou enviar uma segunda resposta. O servico SQLite preexistente continua o utilizado no runtime e conserva suas rotas atuais.
5. `scripts/mariadb-e08g-finance-control-parity.js`: ensaio opt-in apenas no schema descartavel fixo `acerttapay_e04c_scratch`. `--check` e somente leitura (TLS, estrutura completa e 93 tabelas permanentes vazias). `--exercise-temp`, somente apos PASS, exercita 10 tabelas `TEMPORARY` de sessao com 2 usuarios ficticios, datas efetivas, competencia fechada, vencimento 31 em fevereiro, fluxo, isolamento, rollback, limpeza e segunda conexao independente. Nao acessa SQLite real nem copia dados reais.

**Importante:** a API do contrato MariaDB foi desenvolvida para utilizacao futura, mas nao e importada pelo `server.runtime.js` nem acionada por configuracao. O SQLite continua o unico motor operacional e nao ha corte, DDL permanente, migrations ou alteracao de `.env` nesta entrega.

## Evidencias de testes

- 20/20 regressos novos E08-G passaram (16 paridade e integridade financeira, 4 protecao do ensaio scratch simulado).
- Testes historicos selecionados do Controle Financeiro: 14/14 aprovados.
- Persistencia: 409 testes; 404 aprovados, 5 ignorados, 0 falhas.
- Notificacoes: 13/13 aprovadas.
- Suite geral com concorrencia de quatro arquivos: 1.519 testes, 1.324 aprovados, 189 falhas, 6 ignorados. Na baseline 8.4.14: 1.499 testes, 1.304 aprovados, 189 falhas, 6 ignorados. **Comparacao nominal: as mesmas 189 falhas, nenhuma nova identificada.** A suite geral nao esta aprovada.
- `verify:summary` e `verify:summary-ui` passaram. `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand` falharam em controles legados preexistentes na baseline; nao afirmar verificadores globais aprovados.
- O exercicio de MariaDB foi testado **somente com conector simulado** neste ambiente; ainda nao existe prova de PASS no MariaDB real para E08-G.

## Limites e riscos

- Concorrencia real entre instancias e jobs nao foi validada. Lock por usuario cobre apenas o contrato MariaDB exercitado, nao as rotas SQLite legadas.
- Dados de compras e rateios de cartao, Pluggy, compartilhamentos, fechamento financeiro de outras telas, sessao e webhooks ainda dependem de SQLite. Nenhum cutover e autorizado.
- Em `--exercise-temp`, as tabelas temporarias sao exclusivas da conexao MariaDB; devem ser removidas mesmo apos falha. A falha no cleanup e fatal. Executar somente no scratch descartavel com TLS e 93 tabelas permanentes vazias.
- A ausencia de ensaio real E08-E e E08-F nao foi resolvida por E08-G. Validar separadamente.
- Instalar 8.4.15 nao ativa o caminho de persistencia MariaDB; a navegacao de Controle Financeiro deve permanecer funcional pelo SQLite, sem alteracoes das regras de negocios existentes.

## Validacao do operador e rollback

Instalar via patch incremental na branch `mariadb_implementar`, revisar diff, publicar commit, `git pull --ff-only`, testes, reiniciar PM2. Validar Recebimentos, Despesas Fixas/Variaveis, mes fechado, `/detalhamento`, `/month`, `/analytics`, `/geral` e cache do PWA, sem dados de producao. Em etapas separadas, executar `--check` E08-E, E08-F e E08-G e, **somente se cada PASS e o scratch estiver descartavel**, `--exercise-temp` por script, sem agrupar comandos destrutivos. No menor sinal de divergencia, parar e investigar sem ajustes manuais ao banco.

**Rollback de codigo:** reverter o commit da 8.4.15 e reiniciar PM2. Nenhum banco e alterado por instalar o pacote. Nao reverter lancamentos financeiros normais criados pelos usuarios no SQLite.

**Proxima frente:** compartilhamentos, rateios e compras com isolamento multiusuario e contratos financeiros; depois orquestracao global de manutencao e backup WAL, migracao integral com conciliacao, wizard de tres modos/pareamento, e operacao multi-instancia.
