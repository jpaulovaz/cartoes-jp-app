# E08-D - Modo de manutencao anterior ao bootstrap SQLite (Laboratorio)

**Versao:** 8.4.12. **Baseline:** pacote completo consolidado 8.4.11. **Branch de destino:** `mariadb_implementar`.
**Estado:** implementada e validada em testes locais; aguardando instalacao, testes e homologacao pelo operador no Odroid.

## Justificativa e alcance

O `server.js` original executava `bootstrapDatabase()` antes de carregar `server.runtime.js`. Isso podia disparar migrations SQLite antes de existir a oportunidade de apresentar uma pagina de manutencao. O runtime tambem carrega sessao SQLite e inicia schedulers apos escutar a porta. Um middleware adicionado depois desse processo nao impediria essas operacoes.

A E08-D introduz uma bifurcacao anterior a configuracao e abertura do SQLite. A bifurcacao **nao** executa migracao, nao toca em dados reais, nao faz DDL/DML, nao cria backup, nao ativa MariaDB e nao altera a fonte de verdade. E apenas um bloco de construcao da futura E08 completa.

## Arquitetura implementada

- `server.js`: consulta `getMaintenanceStartup()` antes de `configureRuntimeConfig`, `bootstrapDatabase` e `require('./server.runtime')`. No modo desativado, o fluxo existente continua intacto.
- `src/bootstrap/maintenanceMode.js`: exige ativacao explicita por duas configuracoes independentes; le um arquivo privado fora do projeto, confirma tipo, propriedade, permissoes, ausencia de symlink/hardlink, integridade do caminho e conteudo JSON exato. Falha fechada, sem fallback para SQLite quando a configuracao for invalida. A escolha de startup fica fixa ate reiniciar o processo.
- `src/bootstrap/databaseBootstrap.js`: recusa explicitamente o bootstrap em manutencao, inclusive se chamado diretamente por codigo que reutilize esse modulo.
- `src/app/maintenanceServer.js`: servidor HTTP isolado com apenas modulos nativos Node.js, sem Express, sessao, plugins, banco ou schedulers. Responde 503 para GET/POST/HEAD/OPTIONS e demais rotas comuns, `Retry-After: 120`, `Cache-Control: no-store`, protecoes de cabecalho e pagina responsiva. Tambem recusa `Expect: 100-continue`, CONNECT e upgrade HTTP.
- `startSchedulers()` recusa a tentativa durante manutencao. `stopSchedulers()` nao faz nada, pois nenhum scheduler e iniciado nesse modo.
- `public/sw.js`: revisao dos nomes de cache PWA para `acerttapay-static-v8.4.12-e08d1` e `acerttapay-runtime-v8.4.12-e08d1`, mantendo o conjunto de assets e a estrategia existente.

## Contrato de ativacao futura (nao executar nesta instalacao)

O recurso e **desativado por padrao**. Somente um procedimento posterior, revisado, autorizado e com controle dos demais processos devera definir:

- `ACERTTAPAY_MAINTENANCE_MODE=prebootstrap`
- `ACERTTAPAY_MAINTENANCE_CONTROL_FILE=/caminho/absoluto/privado/maintenance.json`

O arquivo de controle, fora da arvore do aplicativo, deve pertencer ao usuario que inicia o Node, ter permissao `0600` e residir em diretorio nao gravavel por terceiros. O payload exato e `{"enabled":true,"mode":"prebootstrap","version":1}`. Caminhos simbolicos, arquivos compartilhados por hardlink e JSON inesperado bloqueiam o inicio. A configuracao somente entra em vigor apos restart. As variaveis **nao** devem ser adicionadas ao `.env` ou ao PM2 nesta entrega.

Como este modo nao consulta a configuracao de porta salva no SQLite, usa `PORT` do ambiente (padrao 3000). O PM2 atual fornece `PORT=3000`, mas configuracoes futuras devem preservar explicitamente a porta publica correspondente.

## Limites conhecidos e bloqueios restantes

1. **Nao e uma barreira global.** Outros processos PM2, scripts CLI diretos, instancias, backups externos e webhooks de outros servicos ainda podem escrever no SQLite. Antes de migrar dados reais, implementar e demonstrar bloqueio coordenado, drenagem de requests, isolamento de workers, consistencia WAL e protecao da persistencia.
2. `503` nao confirma durabilidade dos webhooks; e necessario confirmar as politicas do provedor e garantir retentativas/filas antes de manter a aplicacao indisponivel.
3. Nao existe canal administrativo de progresso neste modo inicial. Esse canal autenticado e a gestao de bloqueios fazem parte da futura orquestracao E08.
4. Nao ha troca de engine, migracao, escritura de estado de cutover, MariaDB operacional ou multi-instancia.
5. A homologacao das rotas, PM2 e PWA no Odroid depende da instalacao pelo usuario. Nao declarar esses testes como realizados no Laboratorio real.

## Validacao e rollback

- Testes dedicados: `node --test tests/persistence/e08d-prebootstrap-maintenance.test.js`.
- Persistencia e notificacoes: executar comandos habituais no Odroid apos aplicar o pacote.
- Modos invalidos, permissoes incorretas, symlink, hardlink, arquivo ausente, payload invalido, bootstrap direto, ausencia de imports do runtime, scheduler bloqueado e HTTP 503 sao exercitados em processos-filhos independentes.
- Validar navegador `/detalhamento` e `/month` com a manutencao **desligada**, e observar PM2/SQLite normais.
- Rollback: reverter apenas o commit da 8.4.12 e reiniciar o PM2. Nenhuma migration, `npm ci`, reconfiguracao MariaDB ou restore SQLite e necessario. Nao ativar manutencao para essa instalacao.

## Evidencia de testes locais da entrega

- `node --test tests/persistence/e08d-prebootstrap-maintenance.test.js`: **23 aprovados, 0 falhas, 0 ignorados**.
- `node --test tests/persistence/*.test.js`: **353 casos, 348 aprovados, 0 falhas, 5 ignorados**.
- `node --test tests/notifications/v8-0-66-contextual-navigation.test.js tests/notifications/v8-0-75-notification-delete.test.js`: **13 aprovados, 0 falhas**.
- Somando as suites direcionadas: **366 casos, 361 aprovados, 5 ignorados, 0 falhas**.
- `npm test`: **1.463 casos, 1.268 aprovados, 189 falhas, 6 ignorados**. Suite geral **nao aprovada**. Comparacao nominal com a suite geral executada sobre a baseline 8.4.11: **189/189 falhas com os mesmos nomes, nenhuma falha nova e nenhuma falha resolvida**. Isso nao homologa a suite geral e nao substitui testes no Odroid.
- `verify:summary` e `verify:summary-ui` passaram; `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand` reprovaram tanto na baseline 8.4.11 quanto na nova versao. A comparacao nominal da suite geral foi realizada separadamente e confirmou exatamente as mesmas 189 falhas.
- `npm ci` foi tentado apenas na area de teste local, mas nao terminou por falha de acesso a `registry.npmjs.org` (`EAI_AGAIN`). `node_modules` fica excluido do incremento e nao existe dependencia nova.

## Predecessora E08-C: evidencia posterior recebida

O usuario informou no chat anterior que a 8.4.11 resolveu `E08C_SCRATCH_TABLE_DRIFT` no MariaDB real descartavel: 330 testes de persistencia + 13 de notificacoes = **343/343**, `E08C_READONLY_PASS`, `E08C_FULL_SCHEMA_TEMP_PASS` e `TEMP_ONLY_CLEANUP_COMPLETE`. O relato registra 93 tabelas, 1.018 colunas, 605 entradas de indice, 196 linhas sinteticas em 16 lotes e **zero linhas reais copiadas**. Isso constitui homologacao tecnica da E08-C no escopo testado; nao comprova a E08-D ou a operacao MariaDB no aplicativo.
