> **Continuidade M5-G — 24/12/2026:** baseline 8.19.0 publicada no Laboratório pelo operador, commit `13584a9`, com 698/698 persistência e 13/13 notificações, PM2 SQLite. A **8.20.0 é candidata**, implementando no runtime MariaDB isolado consulta histórica de contas bancárias, filtro por competência, valores exatos em centavos e pausa explícita sem apagar transações; inclui ensaio HTTP contra MariaDB TEMPORARY. Nenhuma funcionalidade do `server.runtime.js` foi substituída ou ativada no PM2. Pareamento real, atualização remota de contas, importação bancária e cutover permanecem bloqueados. Leia `docs/roadmaps/RELATORIO_M5G.md` e `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md`.

> **Estado atual para continuidade — 24/12/2026:** **AcerttaPay 8.18.0 publicada no Laboratório** (commit `ac7b6b8`, 691/691 persistência, 13/13 notificações, HTTPS M5-E sintético aprovado, PM2 SQLite). **8.19.0 é candidata M5-F**, adicionando prova do estado Google OAuth entre dois nós simulados e indicador discreto de instância no Desktop. Não ativa MariaDB operacional, não compartilha automaticamente configurações, não transfere credenciais reais e não liga um segundo servidor. O wizard novo `/setup` e o migrador SQLite `/admin` permanecem distintos; refinamento visual adiado. Ver `docs/releases/8.19.0.md`, `docs/roadmaps/RELATORIO_M5F.md`, `CONTRATO_WIZARDS_E_PAREAMENTO.md` e `PLANO_MARIADB_LABORATORIO.md`.

> **Estado vigente em 24/12/2026 — baseline 8.15.0 publicada; candidata 8.16.0 M5-C:** `8f97cb9` na branch `mariadb_implementar`, PM2 SQLite no HDD `/downloads/acerttapay-recuperado`; 652/652 persistência e 13/13 notificações aprovados pelo operador. A candidata 8.16.0 prepara autorização de pareamento MariaDB (janela de 30 minutos pelo relógio do DB, prova Ed25519 e consentimento administrativo), transporte OAuth HTTPS com cookies seguros e testes de sessões compartilhadas. **Pareamento efetivo, transferência de credenciais, runtime MariaDB integral e cutover não estão implementados**. SQLite continua operacional. A interface dos dois wizards precisa de refinamento visual posteriormente, sem reabrir o contrato. Ver `docs/roadmaps/RELATORIO_M5C.md` e `CONTRATO_WIZARDS_E_PAREAMENTO.md`.

> **Estado 24/12/2026 — candidata 8.15.0 M5-B:** a versão **8.14.0** está publicada no Laboratório (commit `deb1c95`, PM2 SQLite no HDD `/downloads/acerttapay-recuperado`, 645/645 testes de persistência e 13/13 notificações aprovados no Odroid). O stage MariaDB permanente de 93 tabelas/48.562 registros permanece isolado; a auditoria M5-A acusou **diferença de conteúdo com contagens iguais**, então nenhum corte é autorizado. **Esta candidata corrige a arquitetura dos dois wizards:** `/setup` oferece SQLite, MariaDB novo ou conectar a instância existente (somente SQLite é concluível até o runtime estar pronto), enquanto `/admin` contém exclusivamente a migração SQLite → MariaDB, com campos de conexão dentro do assistente e status externo só leitura. O auditor passa a indicar a primeira tabela divergente sem imprimir dados. **8.15.0 não está instalada, não muda o motor e não altera o banco.** Ver `docs/roadmaps/RELATORIO_M5B.md` e `docs/releases/8.15.0.md`.

> **Atualização 24/12/2026 — candidata 8.14.0 M5-A (auditoria de pré-corte e wizard):** **Baseline confirmada: AcerttaPay 8.13.0**, commit `f6f9e79` publicado no Laboratório (`mariadb_implementar`), 635/635 persistência e 13/13 notificações no Odroid; migração permanente das 93 tabelas e 48.562 registros em `acerttapay_m4_stage`, comprovada com pós-COMMIT por conexão independente. PM2 8.13.0 no SQLite, usando `/downloads/acerttapay-recuperado`. **Ainda não houve cutover.** Esta candidata verifica se o staging histórico continua idêntico a um novo snapshot WAL-consistente, exclusivamente com `SELECT` e TLS, e incorpora ao painel administrativo um wizard instrucional com três fluxos (nova instalação, vínculo multi-instância, migração). O wizard não executa SQL, GRANT, CREATE USER ou engine switch. O resultado `M5_STAGE_STALE` é esperado caso o SQLite tenha recebido alterações após o snapshot original e bloqueia qualquer corte até reconciliação apropriada; **não repetir carga permanente em stage não vazio.** Ver `docs/roadmaps/RELATORIO_M5A.md`. A candidata não está publicada nem validada no MariaDB real do Odroid.

> **Atualizacao 24/12/2026 — candidata 8.13.0 / M4 (staging persistente):** **Baseline confirmada: AcerttaPay 8.12.0**, commit `8bd327b`, publicado no Laboratorio apos **621/621 persistencia, 13/13 notificacoes**, M3 completo de **93 tabelas, 48.562 linhas e 600.735 valores**, 1.556 lotes, `M3_FULL_93_TABLE_PARITY_PASS` e limpeza, PM2 SQLite online em `/downloads/acerttapay-recuperado`. A nova candidata M4 oferece geracao SQL offline (93 tabelas, 85 FKs, 3 triggers), validação de stage novo `acerttapay_m4_stage` e copia permanente com COMMIT unico/rollback para erro, comparacao integral pos-COMMIT, duas conexoes TLS e consentimento especifico. **Nao executado no Odroid; nao publicado.** Banco, usuario e GRANTs configurados manualmente no MariaDB externo; wizard guiado futuro sera apenas instrutivo e formulario de parametros, nunca executara DDL/GRANT. SQLite permanece ativo; nao ha cutover. Plano e criterios: `docs/roadmaps/RELATORIO_M4.md`, `docs/releases/8.13.0.md`.

> **Marco 3 / candidata 8.12.0 corrigida (24/12/2026):** primeiro ensaio real com snapshot de 48.562 linhas, 93 tabelas e 600.735 valores passou em `--check` (TLS e 93 permanentes vazias), clonou as 93 sombras e iniciou a reconciliação, mas foi **BLOQUEADO** antes da confirmação de rollback e limpeza: `M3_FAIL M3_UNEXPECTED_FAILURE`. A contagem anterior de `93/93` marcava início da última tabela, **não** conclusão. Revisão da **mesma 8.12.0**: desativa o timeout de inatividade de socket apenas no ensaio longo `--exercise-temp` (queries limitadas a 180 s), adiciona diagnóstico sanitizado por fase/código e marcador de tabelas realmente concluídas, sem alterar runtime SQLite nem migrar dados permanentes. **Ensaio MariaDB real após correção permanece PENDENTE.** Diretório operacional do Laboratório: `/downloads/acerttapay-recuperado`; o Git da branch `mariadb_implementar` é publicado a partir dessa pasta. O `/opt/cartoes-jp-app` antigo permanece corrompido e fora de uso.

> **Marco 3 / candidata 8.12.0 (24/12/2026):** baseline completa 8.11.0 (`package.json`/lock coerentes), instalada e publicada no Laboratório no commit `6ef5c2d`, 611/611 testes de persistência + 13/13 notificações no Odroid, 47 etapas HTTP no scratch com 42 tabelas TEMPORARY, navegação aprovada e PM2 online. SQLite é o motor operacional, em `/downloads/acerttapay-recuperado`, após recuperação da mídia MMC. **8.12.0 não está publicada.** Esta candidata implementa a **prova de cópia integral das 93 tabelas** de um snapshot WAL-consistente para 93 sombras `m3_shadow_*` TEMPORARY de uma sessão MariaDB scratch, comparando PK e todas as colunas em lotes, com rollback obrigatório e verificação independente das 93 permanentes vazias. `--check` é somente leitura e não transmite registros ao MariaDB; `--exercise-temp` transfere dados reais privados para o scratch APENAS após consentimento explícito no ensaio. **Nenhum dado permanente é migrado, nenhum motor é trocado, nenhuma automação é ativada.** Relatório: `docs/roadmaps/RELATORIO_M3.md`.

> **Revisão 8.11.0 M2-F (24/12/2026):** após recuperar a 8.10.0 do GitHub em `/downloads/acerttapay-recuperado`, o ensaio inicial passou persistência/notificações/scratch, mas parou no HTTP 39 de `/pluggy` por esperar a data de agendamento consumida pelo tick sintético. Corrigida a verificação para considerar a data atualizada no MariaDB e adicionar regressão. A **candidata corrigida** ainda depende de novo ensaio MariaDB/inspeção; 8.10.0 continua operacional no SQLite.

## Estado vigente da migração — candidata 8.11.0 / M2-F (24/12/2026)

**Baseline confirmada: AcerttaPay 8.10.0**, branch de Laboratório `mariadb_implementar`, commit `93d0ce9`, testes reais Odroid 596/596 persistência e 13/13 notificações, ensaio MariaDB HTTP com 40 tabelas TEMPORARY e limpeza, PM2 8.10.0 online, navegação aprovada. **8.11.0 é somente candidata, ainda não publicada nem instalada.** Adiciona autenticação Pluggy criptografada por usuário sob demanda, tick de sincronização com isolamento e importação explicitamente confirmada de uma única compra protegida no MariaDB, sem ativação automática; ensaio com 42 tabelas TEMPORARY e cliente remoto sintético. Não inclui importação em lote, cron real, webhooks públicos ou migração de dados. SQLite permanece operacional. Consulte [`RELATORIO_M2F`](docs/roadmaps/RELATORIO_M2F.md) e [`8.11.0`](docs/releases/8.11.0.md). Seções abaixo são histórico.

## Estado vigente da migração — candidata 8.10.0 / M2-E (24/12/2026)

**Baseline confirmada: AcerttaPay 8.9.0**, commit `08fd19e` na branch `mariadb_implementar`, 583/583 testes de persistência e 13/13 notificações no Odroid, 45 etapas HTTP MariaDB reais, navegação de candidata aprovada e PM2 8.9.0 online com SQLite. **8.10.0 é candidata ainda não instalada:** adiciona consumidor controlado da inbox Pluggy, coordenação de job `webhook`, coleta com cliente injetado e validação monetária exata; ensaio usa somente 40 tabelas TEMPORARY e API fictícia. Nenhuma API externa, importação real, scheduler automático, transferência de dados ou ativação MariaDB operacional foi executada. Ver [M2-E](docs/roadmaps/RELATORIO_M2E.md) e [8.10.0](docs/releases/8.10.0.md). O histórico abaixo é contextual.

## Estado vigente da migracao — candidata 8.9.0 / M2-D (24/12/2026)

**Baseline confirmada no Odroid:** 8.8.0, commit `b7c3fd3`, 576/576 persistencia, 13/13 notificacoes, 45 etapas HTTP MariaDB real, navegacao da candidata aprovada e PM2 8.8.0 online. **8.9.0 ainda nao instalada/homologada:** snapshots Pluggy transacionais com deduplicacao e fila de eventos assinados, em runtime MariaDB EJS isolado. O `--exercise-temp` usa 40 sombras MariaDB temporarias no scratch e dados inventados. Nenhuma API Pluggy, importacao financeira, migracao real ou troca do SQLite operacional e iniciada. Local: 583 persistencia (578 pass, 5 skip), 13 notificacoes pass; suite geral com as mesmas 189 falhas anteriores. Consulte [`RELATORIO_M2D`](docs/roadmaps/RELATORIO_M2D.md) e [`8.9.0`](docs/releases/8.9.0.md). Notas abaixo sao historicas.

## Estado vigente da migracao — candidata 8.8.0 / M2-C (24/12/2026)

**Baseline instalada e navegacao confirmada pelo operador: 8.7.0**, commit `7a4b19c` em `mariadb_implementar`. **8.8.0 e candidata, nao instalada:** integra consulta autenticada Pluggy MariaDB para Items, contas, transacoes, faturas, bancos e runs, mais primitiva transacional de bloqueio de jobs, somente no runtime EJS isolado de Laboratorio. O runner usa exclusivamente 39 tabelas TEMPORARY distintas no scratch; sem dados reais, API externa, jobs ativos, webhook ou mudanca de engine. Persistencia local 571/576 aprovada + 5 skip, avisos 13/13; MariaDB real pendente. Escopo, limitacoes e continuidade: [`RELATORIO_M2C`](docs/roadmaps/RELATORIO_M2C.md) e [`8.8.0`](docs/releases/8.8.0.md).

# AcerttaPay

## Estado vigente da migracao — candidata 8.7.0 / M2-B (24/12/2026)

**Baseline confirmada:** AcerttaPay 8.6.0 consolidada (package/lock e 30 arquivos do ultimo incremental conferidos). O log do Odroid confirma 8.6.0 nos metadados e PM2, 551/551 testes de persistencia e 13/13 notificacoes. O commit e o push nao foram comprovados: o primeiro commit falhou por falta de identidade Git, e foram dadas instrucoes para corrigir. Nao afirmar publicacao/homologacao sem novo log.

**Candidata 8.7.0 (nao instalada):** M2-B integra a area de compartilhamentos autorizados na interface real Express/EJS do Laboratorio. Reusa `purchaseSharingAsync.service.js` para envio individual, familia com escopo explicito, decisao de duplicidade, contestacao, resposta e historico. A identidade autenticada e CSRF sao obrigatorios; `mariadbOperationalSharingOverview.repository.js` executa apenas consultas com escopo de conta. Nao altera o runtime SQLite nem o banco real.

**Prova real a executar no Odroid:** `mariadb-m2-operational-web.js --check` e, somente apos confirmar TLS, scratch e 93 tabelas permanentes vazias, `--exercise-temp`. Exigir `M2B_OPERATIONAL_EJS_SHARING_PASS` e `TEMP_ONLY_CLEANUP_COMPLETE`. Este ciclo exercita tambem as 26 etapas anteriores do M2; as novas etapas de compartilhamento nao estao homologadas no MariaDB real. Candidato para validação em pasta isolada, sem Git/PM2.

**Limites:** nao cria automaticamente vinculo de compartilhamento no rateio local; nao importa Pluggy nem sincroniza webhooks; nao converte sessoes permanentes, jobs nem PWA integral; nao transfere SQLite. Descricao detalhada e estimativa em `docs/roadmaps/RELATORIO_M2B.md` e `docs/releases/8.7.0.md`. Todas as notas anteriores deste README documentam historico e nao substituem este estado.

## Historico — 8.6.0 CANDIDATA (M2: interface EJS com MariaDB isolado)

**Base confirmada:** AcerttaPay 8.5.4, instalada no Odroid e sem mudanca do motor operacional SQLite. O operador comprovou `M1_HTTP_INTEGRATED_PARITY_PASS` e `TEMP_ONLY_CLEANUP_COMPLETE` com 33 etapas HTTP reais, 34 tabelas temporarias, duas contas sinteticas, 523/523 testes de persistencia e 13/13 notificacoes na 8.5.4. Isso validou o gateway M1, nao o aplicativo EJS completo.

**Comprovação M2 no Odroid (24/12/2026):** `M2_READONLY_PASS` com TLS e 93 tabelas permanentes vazias, seguido por `M2_OPERATIONAL_EJS_PARITY_PASS` em **26 requisições HTTP reais**, duas contas fictícias, 35 tabelas TEMPORARY e `TEMP_ONLY_CLEANUP_COMPLETE`. Após corrigir somente o ponto de entrada do ensaiador na pasta isolada, 21/21 testes direcionados passaram no Odroid e o retorno foi 0. **O operador confirmou login e navegação sem erros nas partes da página de teste M2 após corrigir o timeout; o app SQLite 8.5.4 segue no PM2.** A versão 8.6.0 não foi publicada nem instalada no ambiente operacional.

A **candidata 8.6.0** inclui um compositional root **separado de `server.js`** (`src/app/mariadbOperationalApp.js`) com a interface real de carteira `views/cards.ejs`, uma tela operacional EJS de financas/compras, login Google com conta preexistente, sessoes em MariaDB, CSRF e isolamento por usuario. `scripts/mariadb-m2-operational-web.js --check` usa apenas SELECT no schema fixo `acerttapay_e04c_scratch`. `--exercise-temp` roda o Express/EJS real no loopback contra 35 tabelas TEMPORARY com duas identidades inventadas e encerra verificando cleanup. `--serve-temp` permite revisao visual somente por loopback, encerrada com Ctrl+C. O ensaio Express/EJS com MariaDB real foi executado e aprovado pelo operador **no Odroid**, nao no ambiente de montagem; a navegacao no navegador pelas partes disponibilizadas passou apos o reparo de timeout; a aplicacao operacional completa nao foi validada. A candidata nao deve ser promovida a motor operacional MariaDB sem novo plano de migracao e aceite especifico.

Nao foi copiado nenhum registro do SQLite nem houve DDL permanente, cutover, mudanca de `.env` ou contato com `acerttapay_lab`. Modulos Pluggy, jobs, WhatsApp, login integrado PWA e rateio automatico entre contas permanecem indisponiveis na interface M2. O app SQLite, PWA existente e seu modelo de autenticacao nao foram alterados. O caminho M2 para operacao em dados migrados requer etapas posteriores com schema/sessoes persistentes e autorizacao especifica. Detalhes em `docs/roadmaps/RELATORIO_M2.md` e `docs/releases/8.6.0.md`.

## Confirmacao da interface de Laboratorio — 24/12/2026

O operador confirmou que **o login e a navegacao por todas as partes disponibilizadas na pagina de teste M2 passaram sem problemas** apos o ajuste de inatividade da conexao em `--serve-temp`. Os ensaios tecnicos previos no Odroid tinham aprovado 26 passos HTTP reais, sessoes MariaDB, CSRF, cartoes, financas, compras, isolamento e limpeza das tabelas TEMPORARY. A evidencia de navegacao **nao implica aprovacao de todas as telas Desktop/Mobile/PWA do AcerttaPay completo** e nao inclui confirmacao explicita, nesta ultima mensagem, do Ctrl+C e `M2_TEMP_ONLY_CLEANUP_COMPLETE` para a ultima sessao interativa.

Os dois defeitos identificados no modo de pre-visualizacao foram corrigidos na **mesma candidata 8.6.0, sem PATCH oficial separado**: vinculacao explicita de `waitForStop:waitForSignal` na entrada da CLI e diferenca entre inatividade humana no browser e `socketTimeout` de 20s. Apenas `--serve-temp` usa `socketTimeout: 0` com `queryTimeout: 20000`; os outros modos mantem os limites originais e o banco permanece exclusivamente `acerttapay_e04c_scratch`. O diagnostico HTTP temporario exibe somente campos filtrados. **8.5.4 permanece instalada no PM2 e usando SQLite; 8.6.0 nao foi publicada.**

### Histórico técnico — estado antes da correção 8.5.4 (M1)

A execução da **8.5.3 no Odroid** aprovou 520/520 testes de persistência, 13/13 notificações, PM2 online e a verificação somente leitura `M1_READONLY_PASS`. O exercício real falhou no passo HTTP 28 de contestação com `runtimeErrorKind:type`. **Naquele momento, o Marco 1 ainda não estava homologado.** A prova posterior da 8.5.4 no MariaDB real foi aprovada, conforme a seção de estado atual acima. O SQLite permanece o único motor operacional.

A investigação da 8.5.4 reproduziu esse erro no mesmo passo com todas as colunas SQLite `INTEGER` devolvidas como `BigInt` (sem estreitar centavos). O repositório de amizades usava `Math.min(u,v)` e `Math.max(u,v)` com um ID `BigInt`; agora valida e normaliza ambos os IDs para inteiros seguros antes da ordenação. A regressão completa do gateway com *todos* os resultados inteiros em BigInt falhou antes do ajuste e passou depois. O diagnóstico da CLI agora permite apenas módulo/linha revisados para erros no repositório ou serviço de compartilhamento; não divulga SQL, stack, senhas ou dados.

**Critério cumprido em 8.5.4:** ensaio MariaDB real no scratch descartável com `M1_HTTP_INTEGRATED_PARITY_PASS` e `TEMP_ONLY_CLEANUP_COMPLETE`; em seguida, avaliar a viabilidade da integração do runtime EJS/PWA, autenticação real, Pluggy, jobs e multi-instância. Até completar esse gate, nenhuma migração ou mudança de engine é permitida. A estimativa quantitativa anterior (3–5 pacotes maiores restantes) fica **em revisão**, pois os sucessivos corretivos mostraram que não possuíamos evidência suficiente para sustentá-la. O escopo continua organizado em quatro marcos, sem prometer contagem fixa. Leia `docs/releases/8.5.4.md` e `docs/roadmaps/RELATORIO_M1.md`.

## Histórico anterior — Laboratório MariaDB — M1, ajuste de SQL e metadados (8.5.2)

A **8.5.1** foi aplicada no Odroid (commit `0545c22`) com **511/511 testes de persistência**. Porém, o log recebido revela `package.json` e PM2 ainda em **8.5.0**, causando divergência com o cache PWA e falha em 1/13 notificações. O **pacote consolidado integral 8.5.1 reenviado pelo operador** foi conferido e possui `package.json`, lockfile e cache 8.5.1 coerentes. O diferencial indica publicação incompleta dos metadados no Git, e não incompatibilidade do ZIP consolidado.

O ensaio real `--check` passou com TLS, 93 tabelas permanentes vazias e 34 estruturas temporárias validadas. O `--exercise-temp` alcançou o **passo HTTP 24 (`/lab/share/one`)** e falhou. A inspeção do repositório isolado de compartilhamentos encontrou consulta `WHERE key='...'` sobre `app_settings` sem delimitador; **`KEY` é palavra reservada MariaDB**. A 8.5.2 corrige apenas o SQL MariaDB com **identificadores `key` e `value` delimitados e consulta parametrizada**, preservando o SQLite e a lógica de negócios. O ensaio local reproduziu o cenário com simulador estrito que recusa identificador reservado sem delimitador; **isso é diagnóstico provável, não homologação MariaDB real**. O ensaio acrescenta observador local somente de código/status HTTP e errno do driver, sem SQL, segredo ou corpo de requisição, caso existam falhas subsequentes. Atualiza versionamento, lockfile e cache PWA juntos.

O MariaDB operacional segue bloqueado. Não houve migração, DDL permanente, conexão ao banco `acerttapay_lab`, alteração de credenciais, nem mudança de interface. Validar novamente `--check`, e executar `--exercise-temp` **somente após confirmar o scratch descartável, credenciais TLS e autorização de ensaio**. Interromper em `M1_FAIL` e encaminhar somente a linha sanitizada. Leia `docs/releases/8.5.2.md`.


Aplicação de controle financeiro pessoal e compartilhado para **cartões, compras, faturas, rateios, pessoas, contas bancárias e Pluggy/Open Finance**, com interfaces Desktop e Mobile/PWA.

**Historico da baseline 8.5.4:** release operacional SQLite anterior a candidata M2; nesta copia de desenvolvimento, `package.json` e `package-lock.json` sao **8.6.0 CANDIDATA**. **Banco operacional suportado:** SQLite. **MariaDB:** conexão administrativa segura configurada no Laboratório, mas **a seleção como motor operacional e a migração continuam indisponíveis**. **E02-A/B/C e E03-A/B homologadas** no Laboratório; **E04-A estrutura candidata verificada no MariaDB descartável**; **E04-B triggers instaladas e 29/29 testes de integridade aprovados no MariaDB 11.8.9 descartável**. **E04-C NO PAD validada no MariaDB (29 + 16 testes e rollback)**. **E05-A:** 124/124 testes aprovados no Odroid; **E05-B/C/D:** ensaios com conector oficial MariaDB 3.5.6 homologados tecnicamente no scratch, com TLS, transações, duas conexões, isolamento e cinco consultas reais. **E05-E 8.3.14:** dependência oficial e lockfile instalados pelo npm no Odroid; **8.3.15:** verificador `--installed` homologado no Odroid (157/157 persistência, 13/13 notificações). **E06-A 8.4.0:** homologada no Laboratório (183/183 testes; salvar e testar conexão com TLS real). **E06-B 8.4.1:** homologada no Laboratório (193/193 testes, inspeção TLS com MariaDB vazio 0/93). **E07-A 8.4.2:** homologada no Odroid com 206/206 testes dirigidos, `E07A_PASS`, 93 tabelas, 1.016 colunas, 47.788 registros agregados, integridade e FKs OK, sem drift. **E07-B 8.4.3:** validada no Odroid (221/221 testes, plano E07B_PLAN_PASS) com relatórios privados persistentes. **E07-C 8.4.4:** homologada tecnicamente no scratch real (235/235 testes Node; 6 tabelas temporárias, 12 registros sintéticos reconciliados, TLS e cleanup OK). **E07-D 8.4.5:** homologada tecnicamente no Odroid (253/253 testes; 93 clones TEMPORARY/1.018 colunas/605 entradas de índices, com cleanup). **E07-E 8.4.6:** homologada tecnicamente no MariaDB real (268/268 testes dirigidos, E07E_READONLY_PASS e E07E_REAL_CONSTRAINTS_ROLLBACK_PASS, 18 registros fictícios nas 10 tabelas reais do scratch, rollback e 93 tabelas vazias após). **E07-F 8.4.7:** homologada tecnicamente no Odroid (291/291 testes, 730 registros fictícios em 19 lotes, `E07F_BATCH_PARITY_PASS`, limpeza confirmada). **E08-A 8.4.8:** homologada no Odroid (308/308 testes e `E08A_SOURCE_PAYLOAD_PASS`, 93 tabelas, 47.788 linhas, 592.920 valores, zero incompatibilidades, sem DML/DDL). **E08-B 8.4.9:** homologada no Odroid com 328/328 testes e E08B_WIRE_DRYRUN_PASS (1.038 lotes). **E08-C 8.4.11:** homologada no Odroid (343/343 testes, 93 clones, 196 registros sinteticos, rollback e limpeza, 0 dados reais). **E08-D 8.4.12:** homologada no Odroid (353/353 testes de persistência, 13/13 notificações, PM2 online e navegação em /detalhamento e /month OK). **E08-E 8.4.13:** gravações de notificações por interface async parametrizada com escopo user_id, preservando SQLite como único motor operacional; ensaio MariaDB real no scratch ainda pendente. Nenhuma migração operacional.


## M1 / 8.5.1 — Correção da execução no MariaDB real (PATCH)

- A **8.5.0 foi instalada no Odroid** (`9c78c1b`, 503/503 testes persistência + 13/13 notificações, PM2 online). O `--check` do MariaDB real passou (`M1_READONLY_PASS`, 93 tabelas vazias); o `--exercise-temp` **falhou** com `M1_UNEXPECTED_FAILURE`. Isso NÃO homologa o Marco 1.
- A **8.5.1** corrige três defeitos verificáveis: a whitelist de nomes rejeitava tabelas `fin_v2_*`; `CREATE TEMPORARY TABLE t LIKE t` podia falhar por nome duplicado; e a contagem de permanentes pela conexão com sombras temporárias seria incorreta. Agora a clonagem usa **duas etapas TEMPORARY**, a inspeção das permanentes usa **segunda sessão** e erros expõem apenas fase/código numérico permitido, **sem SQL, segredos ou parâmetros**.
- A comprovação com MariaDB real da 8.5.1 está **PENDENTE**. Executar somente no schema descartável `acerttapay_e04c_scratch`, primeiro `node scripts/mariadb-m1-integrated-http.js --check`; só depois de passar a checagem e confirmar o destino, `--exercise-temp`. Em caso de falha, coletar a linha `M1_FAIL` e parar.
- Esta versão é correção necessária do **mesmo Marco 1**, não um novo marco funcional. Estimativa de planejamento: **3–5 pacotes maiores ainda planejados**, além desta correção. SQLite operacional permanece ativo, MariaDB bloqueado no bootstrap.

## Marco 1 — HTTP integrado de Laboratório MariaDB (8.5.0)

- **8.4.18 comprovada no Odroid** (493/493 testes de persistência e 13/13 notificações, PM2 online). A 8.5.0 consolida um caminho experimental HTTP `127.0.0.1` com serviços reais de cartões, Controle Financeiro, compras, rateios e compartilhamentos, preservando o aplicativo principal SQLite.
- `node scripts/mariadb-m1-integrated-http.js --check` é somente leitura contra o schema fictício `acerttapay_e04c_scratch` com TLS e 93 tabelas vazias. `--exercise-temp` e `--serve-temp` requerem decisão explícita do operador e **usam somente 34 tabelas temporárias** da sessão, com contas imaginárias e duas conexões; não podem utilizar banco operacional. **MariaDB real ainda não testado nesta entrega.**
- Jornada local em HTTP real e serviços existentes, mas adaptador com SQL em memória: login fictício, cartões, receitas, despesas, despesa fixa com dia 31/fevereiro e pagamento, compras e rateios, compartilhamento autorizado, família de parcelas, notificações e contestação. Bloqueia criação implícita de compartilhamento ao ratear para contato vinculado.
- **Marco 1 ainda não homologado**: não substitui EJS/PWA, login real, jobs, Pluggy ou sessões. **Não habilitar `ACERTTAPAY_DB_ENGINE=mariadb`.** Ver [relatório M1](docs/roadmaps/RELATORIO_M1.md) e [release 8.5.0](docs/releases/8.5.0.md).


**Contrato vigente dos wizards (decisão 24/12/2026):** **dois wizards**. `/setup` é exclusivamente para instalar uma aplicação nova, com SQLite/MariaDB novo (configuração completa, incluindo Google OAuth e administrador) **OU** conectar uma nova instância a outra já operacional em MariaDB por **URL HTTPS, login e consentimento do administrador da instância de origem**. A origem precisa ativar previamente em `/admin` a autorização de pareamento (desligada por padrão, **expira automaticamente após 30 minutos**, desliga ao concluir/revogar). Ambas compartilham o **mesmo banco MariaDB** e só podem ser anunciadas como espelhos após validar sessões/arquivos/jobs/webhooks, segredo e failover. A nova instância NÃO recria Google OAuth nem administrador durante pareamento. O segundo wizard fica somente em `/admin` da instância EXISTENTE em SQLite e migra SQLite→MariaDB; conexão editável somente durante suas etapas, status externo informativo. SQL de criação de banco/usuário/grants executado manualmente pelo operador, fora do app. Nesta 8.15.0, os modos MariaDB inicial e pareamento continuam **bloqueados** (contrato aprovado, não implementado). Referência normativa: `docs/roadmaps/CONTRATO_WIZARDS_E_PAREAMENTO.md`.

## Laboratório MariaDB — E08-J: parcelas de compartilhamento com escopo explícito (8.4.18)

- **Baseline e instalação comprovada:** 8.4.17 no Odroid, 465/465 testes de persistência + 13/13 notificações = **478/478**, PM2 `online`, `git status --short` vazio, conforme log do operador. O log não inclui ensaios MariaDB reais E08-E a E08-I.
- E08-J amplia **somente o caminho MariaDB isolado** de compartilhamentos: `syncInstallments` exige `scope='one'`, `scope='following'` ou `scope='all'`, identificação explícita, família de 2 a 120 parcelas com raiz/descrições/competências consecutivas e autorização individual por parcela. Todos os INSERTs selecionados usam **uma única transação** e preservam centavos, meses fechados, categorias e isolamento.
- Duplicidade e contestação continuam **individuais por parcela**; o método `syncOne` anterior ainda bloqueia famílias sem escopo. Não há reenvio, sincronização de alterações futuras, parcelamento/agrupamento da compra recebida, Pluggy, recorrências, push distribuído ou motor MariaDB operacional. Os registros recebidos ainda são materializados individualmente, não como uma família relacional de parcelas no destino.
- Ensaio protegido: `node scripts/mariadb-e08j-family-sharing-parity.js --check`; somente após PASS e autorização específica `--exercise-temp`, restrito a `acerttapay_e04c_scratch`, duas conexões e 22 tabelas TEMPORARY, sem migração de dados reais. Ver [relatório E08-J](docs/roadmaps/RELATORIO_E08J.md) e [release 8.4.18](docs/releases/8.4.18.md).

## Laboratório MariaDB — E08-I: compartilhamentos entre contas com transacao atomica (8.4.17)

- **E08-H / 8.4.16 instalada no Odroid** (`bf54336`): 434/434 persistencia, 13/13 notificacoes, PM2 8.4.16 online. O log nao comprova ensaio real no scratch.
- E08-I adiciona `purchaseSharingAsync` isolado: apenas novas compras **manuais simples/ocorrencia unica**, projeções e notificações atomicas entre duas contas, cartao virtual ou mapeado, categorias por transacao, revisão independente de duplicidade e contestação individual. **Nao habilitado no runtime.**
- Bloqueios para Pluggy/importados, historico/recorrencia, sincronizacao futura, reenvio, decisao em grupo, filas/push, alteracao de origem sem trilha completa. SQLite segue operando. Ver [relatorio E08-I](docs/roadmaps/RELATORIO_E08I.md) e [release 8.4.17](docs/releases/8.4.17.md).
- Ensaio opt-in `node scripts/mariadb-e08i-sharing-parity.js --check`; **apenas depois do PASS** `--exercise-temp`, somente `acerttapay_e04c_scratch`, 22 tabelas temporarias e 2 conexoes com rollback/cleanup. Nenhuma transferencia de dados reais.

## Laboratório MariaDB — E08-H: compras locais e rateios assincronos (8.4.16)

- **E08-G 8.4.15 instalada no Odroid** (commit `a1c32ad` na branch `mariadb_implementar`): operador comprovou **409/409 persistência + 13/13 notificações = 422/422**, PM2 8.4.15 online. Ensaios scratch reais E08-E/F/G ainda sem prova.
- E08-H adiciona repository/service opt-in MariaDB para compras **locais**, parcelas e competência por dia de fechamento, rateios iguais/exatos, edição de categoria existente e movimentação de parcelas futuras, com transações fixas, lock por usuário e bloqueio de meses fechados. **Não habilitado nas rotas nem no runtime operacional.**
- Compras Pluggy/importadas, projeções de compartilhamento e contatos vinculados a outra conta permanecem bloqueados nessa trilha até existir compatibilidade de todas as decisões, notificações e integridade transacional. Sem alteração nas rotas SQLite atuais.
- Ensaio opt-in: `node scripts/mariadb-e08h-purchase-ledger-parity.js --check`; somente após PASS e em execução separada, `--exercise-temp` no `acerttapay_e04c_scratch`, com 15 tabelas temporárias e dados artificiais. Não ativa MariaDB operacional nem migra dados. Ver [relatório E08-H](docs/roadmaps/RELATORIO_E08H.md) e [release 8.4.16](docs/releases/8.4.16.md).

## Laboratório MariaDB — E08-G: Controle Financeiro assíncrono isolado (8.4.15)

- **E08-F 8.4.14 instalada no Odroid**, commit `cc31252` em `mariadb_implementar`: log com **389/389 testes de persistência** e **13/13 notificações**, PM2 8.4.14 `online`. Não foram enviados resultados de ensaio MariaDB real E08-E/E08-F, nem homologação funcional completa das páginas.
- E08-G implementa um **serviço/repository adicional, opt-in e exclusivo de MariaDB** para operações de Recebimentos, Despesas Variáveis e Fixas, competência, pagamentos, pausas, encerramentos e fluxo por data efetiva. O serviço SQLite legado continua sendo o único injetado pelo runtime: **a E08-G ainda não ativa MariaDB nas rotas operacionais**.
- Testes sintéticos verificam paridade de regras com a implementação SQLite (mês fechado, dia 29/30/31, alterações futuras, histórico, centavos exatos), transações com lock de usuário, rollback e isolamento. O controller `/finance-control` agora aguarda Promises e não confirma antes da operação terminar; a API HTTP segue compatível com o serviço síncrono.
- Ensaio adicional somente no **`acerttapay_e04c_scratch`**: `node scripts/mariadb-e08g-finance-control-parity.js --check`; após PASS e autorização do operador, `--exercise-temp`. O exercício cria 10 tabelas TEMPORARY, usa exclusivamente registros inventados, exige TLS, banco permanente vazio, 2 conexões, lock, rollback e limpeza. **Não foi executado em MariaDB real durante a montagem**.
- Compartilhamentos, transações de cartões, Pluggy, categorias legadas, sessões, jobs, manutenção global e multi-instância continuam pendentes. Nenhuma migração ou mudança de `.env`, nenhuma alteração no motor SQLite. Ver [relatório E08-G](docs/roadmaps/RELATORIO_E08G.md) e [release 8.4.15](docs/releases/8.4.15.md).

## Laboratório MariaDB — E08-F: carteira de cartões com contratos assíncronos (8.4.14)

- A E08-E/8.4.13 foi **instalada e testada no Odroid** (`62acf1e`, 370/370 persistência e 13/13 notificações, PM2 online); a validação funcional de notificações e o ensaio MariaDB real E08-E ainda precisam de evidência.
- A E08-F adapta em conjunto a carteira de cartões: listagem com dados bancários Pluggy e cartões sintéticos, cadastro, edição, cores, alternância ativo/inativo e proteção de exclusão. As rotas `/cards` aguardam Promises; regras e APIs antigas permanecem no SQLite. Centavos grandes são preservados sem arredondamento.
- MariaDB é testado **apenas por driver simulado localmente** e por um ensaio opcional no scratch real (`scripts/mariadb-e08f-cards-parity.js --check|--exercise-temp`), com 10 tabelas temporárias, dados artificiais, rollback e isolamento. **O ensaio real ainda não foi realizado.**
- **Sem mudança de engine:** operações financeiras, Pluggy, compartilhamentos, sessões e jobs ainda não estão prontos para executar sobre MariaDB como banco operacional. Nenhuma migration, alteração de `.env` ou cópia de dados reais. Ver [relatório E08-F](docs/roadmaps/RELATORIO_E08F.md) e [release 8.4.14](docs/releases/8.4.14.md).


## Laboratório MariaDB - E08-E: notificações assíncronas e paridade de escrita (8.4.13)

- O caminho de notificações usa `queryOne` e `execute` de uma persistência injetada. Leitura por ID/href, marcar uma/todas, limpar lidas e excluir uma agora aceitam `Promise` sem enviar HTTP antes do SQL concluir.
- O compositional root habilita explicitamente as gravações assíncronas **no SQLite atual**, preservando `user_id`, read_at, CSRF e APIs legadas. Erros de SQL não provocam respostas de sucesso nem redirecionamentos duplicados. Consultas SQLite diretas de outros fluxos permanecem legadas.
- Testes locais SQLite e adaptador MariaDB com simulação de conexão cobrem idempotência, cross-user, rollback, erros e exclusão. `scripts/mariadb-e08e-notification-parity.js --check|--exercise-temp` permite ensaio posterior no **scratch descartável** com TLS, 93 tabelas permanentes vazias, uma tabela TEMPORARY homônima, rollback e limpeza. Não consulta o SQLite real nem copia dados reais.
- **Não ativar MariaDB como motor operacional**: outros módulos ainda usam `better-sqlite3` síncrono, inclusive contratos financeiros, sessões e jobs. Sem mudanças de migração, `.env`, DDL persistente ou credenciais. Consulte [RELATORIO_E08E](docs/roadmaps/RELATORIO_E08E.md) e [release 8.4.13](docs/releases/8.4.13.md).

## Laboratorio MariaDB - E08-D: manutencao antes do SQLite (8.4.12)

- **Nova barreira pre-bootstrap:** `server.js` verifica ativacao de manutencao antes de configurar/abrir SQLite, executar migrations ou carregar `server.runtime.js`. Se ativada no futuro, retorna HTTP 503 com pagina responsiva, sem sessoes nem schedulers. Nao ativa MariaDB, nao transfere dados e nao bloqueia processos externos.
- **Desativada por padrao:** nao adicione `ACERTTAPAY_MAINTENANCE_MODE` nem `ACERTTAPAY_MAINTENANCE_CONTROL_FILE` no Odroid ao instalar esta versao. O modo normal permanece SQLite.
- **Seguranca:** ativacao futura exige configuracao explicita e arquivo de controle externo, privado, nao simbolico, com JSON validado. Qualquer configuracao invalida impede o startup; somente restart permite alternar o modo.
- **Estado atualizado em 24/12/2026:** instalada no Odroid e homologada no escopo da E08-D: 353/353 persistência, 13/13 notificações, PM2 8.4.12 online e `/detalhamento` e `/month` navegáveis. Ver [relatorio E08-D](docs/roadmaps/RELATORIO_E08D.md) e [release 8.4.12](docs/releases/8.4.12.md).
- **E08-C:** o usuario comprovou `E08C_READONLY_PASS`, `E08C_FULL_SCHEMA_TEMP_PASS` e limpeza no MariaDB real apos a 8.4.11: 343/343 testes, 196 registros artificiais, nenhum dado real migrado. As secoes abaixo descrevem historico de entregas anteriores.

## Laboratorio MariaDB - E08-C: correcao da consulta estrutural (8.4.11)

- A versao 8.4.10 retornou `E08C_SCRATCH_TABLE_DRIFT` no Odroid durante `--check`, antes de qualquer DML/DDL. O verificador comparava listas posicionais ordenadas com regras diferentes pelo MariaDB e pelo JavaScript; isso pode gerar bloqueio falso, mesmo com as mesmas tabelas.
- O PATCH 8.4.11 compara o **conjunto exato** de 93 nomes, recusando ausencia, nome inesperado ou duplicacao, sem afrouxar o gate de TLS, schema scratch, tabela vazia ou colisao permanente.
- A hipotese de diferenca de ordenacao foi reproduzida em teste isolado. **O motivo exato no servidor real ainda sera confirmado** repetindo `--check` no Odroid. Se o erro persistir, investigar divergencias reais, sem recriar schema.
- SQLite continua sendo o banco operacional. Nenhum registro real foi transferido, nenhuma migration foi alterada.

## Laboratorio MariaDB - E08-C: exercicio integral no conector real (8.4.10)

- **E08-B 8.4.9 homologada tecnicamente no Odroid:** 315/315 testes de persistencia e 13/13 notificacoes (**328/328**); `E08B_WIRE_DRYRUN_PASS` com 93 tabelas, 47.788 registros, 592.920 valores e 1.038 lotes, 0 conexoes MariaDB e 0 escritas.
- **E08-C implementada, ainda nao homologada no Odroid:** `scripts/mariadb-e08c-full-schema-live-rehearsal.js` conecta EXCLUSIVAMENTE ao MariaDB descartavel `acerttapay_e04c_scratch`, valida TLS, 93 tabelas vazias e schema completo, sem carregar dados reais.
- `--check --plan /caminho/privado/E07B_Planejamento_Readonly.json` usa apenas consultas `SELECT`. `--exercise-temp --plan ...` obtem lock, cria 93 clones **TEMPORARY** com prefixo `e08c_`, compara 1.018 colunas e indices, carrega **196 registros 100% ficticios em 13 tabelas** a partir de SQLite `:memory:`, compara via a mesma rotina E08-B de PK/valores/bytes, faz ROLLBACK, confere 93 temporarias vazias e limpa as 93 tabelas temporarias. Em caso de falha nao anuncia sucesso e destroi a conexao.
- `CREATE TEMPORARY TABLE ... LIKE` **nao replica chaves estrangeiras**, e as triggers reais tambem nao sao exercitadas nesta carga: as protecoes do schema foram ensaiadas separadamente na E07-E. O teste NAO valida migracao real, autoriza COMMIT, altera os 47.788 registros SQLite ou ativa o MariaDB operacional.
- Para o ensaio use as variaveis temporarias `ACERTTAPAY_E05B_*` do scratch previamente validadas. Se houver erro, nao executar comandos manuais de criacao/correcao, nem usar `acerttapay_lab`.
- **Proximo macrobloco:** preparar o destino de migracao transacional e a reconciliacao integral, com dry-run e permissao independente para dados reais; em paralelo converter o restante do runtime SQLite sincrono para MariaDB e garantir manutencao, restauracao, jobs e multi-instancia. A E08-C nao habilita migracao.

## Laboratório MariaDB — E08-B: núcleo integral e ensaio sem escrita (8.4.9)

- `src/persistence/mariadb/e08bTransfer.js` contém o **núcleo de leitura e preparação dos lotes** para 93 tabelas, preserva as PKs compostas, IDs `BIGINT`/centavos, valores `REAL`, JSON textual, `NULL`, Unicode, espaços finais e BLOBs. O INSERT e a conferência de volta por chave primária são parametrizados, sem usar `Number` inseguro para centavos.
- O ensaio com injeção de destino só aceita `e08bSyntheticOnly`, alvo scratch com TLS e **sempre `ROLLBACK`, nunca COMMIT**. Não existe CLI que conecte MariaDB, crie o esquema, copie dados reais ou ative o motor. O teste simulado **não equivale a execução em MariaDB real**.
- CLI disponível: `node scripts/mariadb-e08b-wire-dryrun.js --source /opt/cartoes-jp-app/data/app.db --plan "$HOME/.local/state/acerttapay-lab/e07b/E07B_Planejamento_Readonly.json" --output "$HOME/.local/state/acerttapay-lab/e08b"` (criar diretório privado 0700 previamente). Repassa os dados **em memória**, compara sua representação canônica e emite somente contagens; zero exportação, zero MariaDB, zero escritas. Se o plano de contagens estiver desatualizado ou um lote não puder ser representado, falha fechado.
- O resultado `E08B_WIRE_DRYRUN_PASS` verifica apenas o circuito de leitura e preparação de valores. **Não é migrador aprovado**: FKs/triggers/collation e idempotência do destino, transação única, manutenção, backup WAL, segredos e cutover precisam de validação específica. Veja `docs/roadmaps/RELATORIO_E08B.md`.

## Laboratório MariaDB — E08-A: compatibilidade dos dados da origem (8.4.8)

- Em vez de outra subetapa de dados fictícios, a E08-A percorre em modo **read-only** as 93 tabelas do SQLite selecionado do **Laboratório**, compara 1.016 colunas aos limites de tipos MariaDB candidatos (inteiros/centavos, UTF-8, `VARCHAR`, `TEXT`, BLOB, `NULL`, FKs e contagens E07-B) e produz somente alertas agregados, sem exportar valores.
- Comando: `node scripts/mariadb-e08a-source-readiness.js --source /opt/cartoes-jp-app/data/app.db --plan "$HOME/.local/state/acerttapay-lab/e07b/E07B_Planejamento_Readonly.json" --output "$HOME/.local/state/acerttapay-lab/e08a"`. Criar previamente o diretório privado 0700. O comando gera arquivos 0600 e não sobrescreve resultados anteriores.
- `E08A_SOURCE_PAYLOAD_PASS` **não aprova migração**: só confirma que os limites/tipos e integridade verificáveis nesta leitura são compatíveis. `E08A_SOURCE_PAYLOAD_BLOCKED` informa incompatibilidades ou plano de contagens antigo. MariaDB não é conectado, o SQLite permanece operacional e nenhuma tabela é modificada. Consulte `docs/roadmaps/RELATORIO_E08A.md`.
- **Estratégia acelerada revisada:** concentrar as próximas entregas na carga integral, manutenção/corte e compatibilidade de runtime, depois wizard/pareamento/múltiplas instâncias; não continuar criando subtestes sintéticos equivalentes.

## Laboratório MariaDB — E07-F: lotes sintéticos com reconciliação por página (8.4.7)

- `node scripts/mariadb-e07f-batch-parity.js --check` usa somente `SELECT` e confirma TLS, esquema scratch de 93 tabelas e ausência de colisões com os seis nomes `e07f_*`.
- `--exercise-temp` cria **seis tabelas TEMPORARY**, gera **730 registros 100% fictícios** em SQLite `:memory:` (240 compras, 480 rateios, mais 10 registros auxiliares), carrega em lotes parametrizados de **48 registros por padrão** (19 batches) e compara contagens, IDs e hashes canônicos de cada página. `--batch-size 17` (ou 1 a 128) permite testar limites sem alterar a fonte. Valores `BIGINT` superiores a `Number.MAX_SAFE_INTEGER`, centavos, dois usuários, UTF-8, `NULL`, espaços finais e BLOBs são preservados.
- O ensaio inicial confirma lotes numa **transação exclusivamente nas tabelas temporárias** e verifica integralmente depois do `COMMIT`; uma segunda transação altera uma compra fictícia e exige **ROLLBACK**, seguido de reconciliação novamente. Erros de lote, contagens, conteúdo, rollback e cleanup falham fechados; os seis objetos temporários são eliminados. A sessão fecha ao final.
- **Limites:** NÃO carrega os 47.788 registros reais, não usa o SQLite operacional, não copia dados das 93 tabelas, não valida FK MariaDB real nas temporárias (E07-E cobriu FKs e triggers reais em dez tabelas do scratch), não habilita a engine. `acerttapay_lab` permanece intocado. Teste no MariaDB real do Odroid aprovado nos limites sintéticos informados.
- Não usa `/tmp` para planos, não precisa gerar novos arquivos nem alterar banco. Ver `docs/roadmaps/RELATORIO_E07F.md`.

## Laboratório MariaDB — E07-E: constraints reais e rollback estrito (8.4.6)

- **Novo script:** `scripts/mariadb-e07e-real-constraints-rollback.js --check --plan "$HOME/.local/state/acerttapay-lab/e07b/E07B_Planejamento_Readonly.json"` valida somente leitura: TLS, 93 tabelas, 1.018 colunas, 85 FKs, 38 CHECKs, três triggers e *todas as 93 tabelas permanentemente vazias*.
- **Modo explícito (não automático):** `--exercise-rollback --plan <caminho> --confirm E07E_SCRATCH_ROLLBACK_ONLY` insere/atualiza/tenta excluir somente **18 registros fictícios em dez tabelas reais do schema scratch** `acerttapay_e04c_scratch`, para comprovar FKs, três triggers, rateios em centavos, Pluggy, compartilhamentos, recorrência, dois usuários, IDs negativos e sequências. **Sempre ROLLBACK, nunca COMMIT**; valida após desfazer que todas as 93 tabelas permanecem vazias e os contadores AUTO_INCREMENT não mudaram. Sem DDL e sem consulta ao SQLite operacional.
- **Risco controlado:** diferentemente da E07-D, aqui ocorrem DMLs em tabelas **permanentes do banco DESCARTÁVEL**, embora a intenção seja desfazer todos. Exige aprovação/ação explícita do operador após `--check` e conta com privilégio DML somente no scratch. Se o rollback ou reconciliação falhar, interromper imediatamente, sem corrigir via SQL manual/`--force`. Não executar em `acerttapay_lab` nem em ambiente com dados existentes.
- **Limitação histórica:** cobria dez de 93 tabelas e casos sintéticos, não o loader de 47.788 registros, nem a migração completa. O ensaio E07-E foi posteriormente homologado no MariaDB real do Odroid. Ver `docs/roadmaps/RELATORIO_E07E.md`.

## Laboratório MariaDB — E07-D: matriz de 93 tabelas e staging temporário (8.4.5)

- `node scripts/mariadb-e07d-full-schema-stage.js --check --plan "$HOME/.local/state/acerttapay-lab/e07b/E07B_Planejamento_Readonly.json"`: valida via consultas somente leitura o plano E07-B, a conexão TLS ao **scratch** `acerttapay_e04c_scratch`, os nomes e os tipos das **93 tabelas/1.018 colunas**, e a ausência de colisões com `e07d_*`.
- `--exercise-temp --plan ...` (somente após `--check` aprovado): cria 93 cópias *TEMPORARY* **vazias** das definições, compara metadados de colunas/índices e reutiliza o ensaio E07-C de **12 registros sintéticos** em outras seis tabelas temporárias. Descarta todas as temporárias ao terminar; em falha, interrupção imediata. Não escreve em tabelas permanentes nem lê linhas do SQLite operacional.
- Importante: cópias `CREATE TEMPORARY TABLE ... LIKE` **não replicam chaves estrangeiras**, nem triggers; essas verificações continuam separadas. **E07-D não copia 93 tabelas de dados**, não verifica sequências finais do banco real nem autoriza migração. O banco `acerttapay_lab` continua intacto.
- O plano E07-B é um JSON privado de **agregados**, sem dados pessoais; guarde-o em `$HOME/.local/state/acerttapay-lab/` para sobreviver à reinicialização. Consulte `docs/roadmaps/RELATORIO_E07D.md`.

## Laboratório MariaDB — E07-C: cópia sintética para tabelas temporárias (8.4.4)

- O comando `node scripts/mariadb-e07c-synthetic-parity.js --check` verifica TLS e estrutura do `acerttapay_e04c_scratch` em modo somente leitura.
- O comando `--exercise-temp` cria seis tabelas TEMPORARY `e07c_*`, transfere **12 linhas inventadas** de SQLite `:memory:`, compara valores/IDs/centavos/BLOB/Unicode e prova rollback, depois elimina todas as temporárias.
- **Jamais** usar `acerttapay_lab`, o SQLite real, produção ou pré-produção nesse teste. Não configura o aplicativo para MariaDB. Requer variáveis `ACERTTAPAY_E05B_*` apontando unicamente para o scratch. Confira `docs/roadmaps/RELATORIO_E07C.md`.
- Após a queda de energia, os inventários E07-A/E07-B foram reexecutados e preservados em `$HOME/.local/state/acerttapay-lab/` (permissões 0700), não mais exclusivamente em `/tmp`.

## Laboratório MariaDB — E07-B: plano e snapshot privado (8.4.3)

A E07-A foi homologada no Odroid (206/206 testes dirigidos, E07A_PASS: 93 tabelas, 1.016 colunas, 85 FKs e 47.788 registros agregados, nenhum drift/FK inválida). O gerador E07-B `scripts/mariadb-e07b-transfer-plan.py` consome somente os metadados JSON da E07-A para calcular a ordem de carga: 93 tabelas com 85 FKs, sem ciclos detectados na referência atual, sinalizando fontes de segredos e barreiras de migração. **Não lê linhas, não abre SQLite ou MariaDB e não transfere dados.**

Opcionalmente, `scripts/mariadb-e07b-snapshot.py` pode criar uma cópia íntegra do SQLite no Laboratório usando o backup online da biblioteca SQLite, incorporando registros confirmados no WAL. A ação requer autorização explícita na CLI, destino novo numa pasta privada 0700 e arquivo 0600; nunca sobrescreve origem/destino e verifica integridade/FKs. **Essa cópia contém integralmente dados pessoais e credenciais da origem: nunca anexar, publicar ou colocar no Git.** A E07-B não implementa o loader MariaDB, manutenção global ou ativação do motor. O snapshot é opcional e ainda não executado no Odroid. Ver relatório E07-B, plano mestre e guia de instalação.

## Laboratório MariaDB — E07-A: inventário da origem SQLite (8.4.2)

PATCH exclusivo da branch `mariadb_implementar`: novo utilitário `scripts/mariadb-e07a-readonly-preflight.py` abre o SQLite especificado com `mode=ro` e `query_only`, verifica integridade/estrutura/contagens e informa divergências contra o snapshot E04-C. Exporta somente **metadados e contagens** em dois arquivos privados; nunca exporta compras, nomes, senhas ou IDs de registros.

A aprovação da E06-B (193/193 no Odroid e `acerttapay_lab` vazio com TLS) não significa migração executada. E07-A também **não copia dados, cria esquema MariaDB, altera engine ou habilita manutenção**. Os próximos gates são backup SQLite consistente com WAL, planejamento de ordem/reconciliação, correção segura da restauração preexistente e ensaios sintéticos de migração. Ver `docs/roadmaps/RELATORIO_E07A.md` e o plano mestre.

## Laboratório MariaDB — E06-B: segurança dos backups e verificação de estrutura (8.4.1)

PATCH exclusivamente na branch `mariadb_implementar` e no Laboratório. O backup interno deixa de embutir `.env` (incluindo chaves e códigos MariaDB) e recusa arquivos não autorizados no pacote; a restauração de arquivos antigos mantém o `.env` **atual** e ignora qualquer `.env` embutido no ZIP legado. O backup continua contendo SQLite e sessões, que também são dados sensíveis e devem permanecer protegidos. **Backups antigos podem continuar contendo `.env`; não distribuí-los nem executá-los como se estivessem sanitizados.** A recuperação completa requer guardar separadamente as configurações e chaves de instalação.

A seção **Administração → Banco e manutenção** inclui **Verificar estrutura** para a configuração MariaDB salva: consulta metadados `information_schema` e TLS sem DDL, sem gravação de dados e sem ativação de engine. Distingue banco vazio, candidato compatível nos itens verificados e estrutura parcial/divergente; nenhuma dessas respostas autoriza migrar. O banco `acerttapay_lab` configurado pelo usuário pode estar vazio, situação esperada antes de aplicar o esquema definitivo.

Wizard aprovado para etapas futuras: **SQLite**, **MariaDB direto/migração** e **Vincular a outra instância** via URL e autorização administrativa. Na instância de origem, a opção **Permitir pareamento** será desligada por padrão, terá ativação explícita e expiração obrigatória em 30 minutos (com desativação antecipada). Não existe botão/endpoint funcional de pareamento nesta versão. Sessões, uploads, jobs, segurança de troca de credenciais e múltiplas instâncias requerem E07–E09. Ver `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md`, `docs/roadmaps/RELATORIO_E06B.md` e `docs/releases/8.4.1.md`.

## Laboratório MariaDB — E06-A: configuração administrativa (8.4.0)

Disponível somente ao administrador de instalação designado (`ACERTTAPAY_MARIADB_ADMIN_USER_ID`, com papel `admin`) em **Configurações → Banco de dados** (seção administrativa). Host, porta, banco, usuário, senha e CA TLS opcional são salvos em arquivo criptografado fora do SQLite, projeto e webroot; requer uma chave AES externa (`ACERTTAPAY_MARIADB_SETTINGS_KEY`), arquivo privado (`ACERTTAPAY_MARIADB_SETTINGS_FILE`) e confirmação adicional (`ACERTTAPAY_MARIADB_SETUP_CODE`). Teste de conexão é **somente leitura** e exige TLS/identidade. Sem esses parâmetros a interface permanece bloqueada; não há conexão MariaDB no startup. Não existe ainda ativação, migração, mudança de engine nem DDL. Guia: `docs/releases/8.4.0.md` e `docs/roadmaps/RELATORIO_E06A.md`.

## Laboratório MariaDB — Correção de verificação E05-E (8.3.15)

Na 8.3.14, `npm ci` concluiu normalmente no Odroid. O verificador posterior falhou ao usar `require()` com o caminho físico da pasta `node_modules/mariadb`, embora o conector 3.5.6 exponha a entrada CommonJS pelo campo `exports`, não por `main`. A 8.3.15 corrige o resolvedor, mantendo a verificação de que o driver instalado pertence ao próprio projeto. Nenhuma dependência nova, conexão automática, migration, dado financeiro ou regra de negócio é alterada.

Verificações de instalação no Laboratório: `node scripts/verify-mariadb-e05e-dependency.js --installed`, testes direcionados, PM2 e navegação. **Não repetir `npm ci` para corrigir essa falha do verificador.** Plano mestre e situação atual em `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md`.

## Laboratório MariaDB — E05-C (8.3.12)

A E05-B foi **validada em 23/12/2026 no Odroid com o conector oficial**: 128/128 testes de persistência + 13/13 notificações, `E05B_READONLY_PASS` com TLS e esquema completo, `E05B_TEMPORARY_TX_PASS` com leitura, `BIGINT`, insertId, rollback, commit e limpeza temporária. Isto não ativa MariaDB no AcerttaPay.

A **E05-C** adiciona ensaio isolado de **duas conexões simultâneas**, dados TEMPORÁRIOS independentes, rollback e segurança transacional; também impede commit quando o código captura uma falha SQL dentro de `withTransaction()`. Driver segue fora de `package.json` até existir lockfile gerado e verificado pelo npm. O ensaio E05-C real no Odroid continua **pendente**. Os documentos canônicos estão em `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md` e `docs/roadmaps/RELATORIO_E05C.md`.

<a id="branches-e-laboratorio-mariadb"></a>
## Branches, ambientes e Laboratório MariaDB

| Branch | Finalidade | Regra de uso |
|---|---|---|
| **`main`** | Linha estável destinada à Produção | Recebe somente conteúdo validado e autorizado. Não usar para experimentar banco. |
| **`desenvolvimento`** | Desenvolvimento habitual e integração para Pré-Produção | Base para melhorias usuais; não receber o MariaDB incompleto. |
| **`mariadb_implementar`** *(criada)* | Desenvolvimento experimental do suporte SQLite + MariaDB | Criada a partir de `desenvolvimento`, com ambiente, dados e serviços exclusivamente de Laboratório. |

**Fluxo previsto:** conferir a `desenvolvimento` atual → promovê-la à `main` por Pull Request/merge revisado → utilizar a branch criada `mariadb_implementar` a partir de `desenvolvimento` → implementar e testar **entregas por marcos funcionais no Laboratório** → integrar por Pull Request a `desenvolvimento` somente após homologação do Laboratório → avaliar separadamente a promoção posterior à `main`.

> **Importante:** uma branch Git isola **código, não dados**. O Laboratório deverá ter banco SQLite e MariaDB próprios, `.env`, sessões, uploads, porta/domínio, diretórios, chaves e jobs isolados, sem conexão com Produção ou Pré-Produção. Não habilitar integrações reais durante os ensaios. Nunca atualizar `main` por `reset --hard` ou `push --force` apenas para alinhá-la à `desenvolvimento`.

### Plano mestre e continuidade entre chats

**[Abrir o plano completo de migração SQLite → MariaDB, por etapas](docs/roadmaps/PLANO_MARIADB_LABORATORIO.md)**

O documento cobre arquitetura e contratos financeiros, inventário SQL, persistência dual, migration, manutenção, cópia e reconciliação integral, corte **definitivo** para MariaDB, multi-instância, sessões, arquivos compartilhados, Pluggy/jobs, testes, segurança, backup/restore, aprovação e estado atualizado para continuidade.

**Decisões aprovadas:** instalação nova continua usando **SQLite**; MariaDB será opcional; a migração ocorrerá apenas por comando administrativo, com manutenção global e validação; **não haverá retorno automático a SQLite após a ativação do MariaDB**. E00 (conectividade) e E01-A/B/C/D (auditorias) foram executadas no Laboratório. A E02-A introduziu a fronteira SQLite; a E02-B integra a leitura de aviso antigo; a E02-C adiciona uma segunda consulta real por ID e uma trava explícita de capacidade transacional. A E03-A integra também o POST de leitura por ID, com tratamento assíncrono no Express 4. **Nenhum dado foi migrado e nenhuma conexão MariaDB foi habilitada no aplicativo**.

**Estado das branches:** a branch `mariadb_implementar` foi confirmada no Odroid pelo usuario. A sincronizacao da `main` e eventuais merges entre branches ainda dependem de verificacao no GitHub; nenhum merge foi executado por esta entrega.

---

## Laboratório MariaDB — correção E05-B (8.3.11)

- **8.3.10 instalada no Odroid:** 126/126 testes de persistência e 13/13 de notificações aprovados; PM2 iniciou a versão 8.3.10. O driver `mariadb@3.5.6` foi instalado isoladamente em `/tmp/acerttapay-e05b-driver` e sua resolução Node foi confirmada.
- **Falha real no teste:** tanto `--check` quanto `--exercise-tx` interromperam antes de consultar o MariaDB com `Cannot assign to read only property 'rejectUnauthorized' of object '#<Object>'`. A fábrica E05-B usava `Object.freeze()` sobre as opções TLS, incompatível com a normalização do conector.
- **8.3.11:** remove somente o congelamento das opções, mantendo `ssl.rejectUnauthorized: true`, a CA opcional e as restrições de scratch. Adiciona regressões de normalização e isolamento de objetos TLS. A conexão real continua **pendente de reexecução e comprovação no Odroid**; se houver erro de certificado, não desabilitar TLS/validação.
- **Sem ativação:** SQLite operacional e `acerttapay_lab` intocados; sem DDL, migrations ou dependência do driver no `package.json` nesta etapa. O plano completo permanece em `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md`.

[Relatório de correção E05-B](docs/roadmaps/RELATORIO_E05B.md) · [Release 8.3.11](docs/releases/8.3.11.md) · [Plano mestre](docs/roadmaps/PLANO_MARIADB_LABORATORIO.md).

## Laboratório MariaDB — E05-B (8.3.10), conector oficial em scratch

- **E04-C validada no MariaDB 11.8.9:** `acerttapay_e04c_scratch` com 93 tabelas, 1.018 colunas, 85 FKs, 38 CHECKs, 3 triggers, `utf8mb4_nopad_bin`, 0 collations divergentes. Ensaios **29/29 + 16/16**, ambos `ROLLBACK_COMPLETE`.
- **E05-A instalada no Odroid:** 111/111 testes de persistência e 13/13 de notificações aprovados, PM2 8.3.9 iniciado. Não implica conexão com MariaDB pelo aplicativo.
- **E05-B:** `src/persistence/mariadb/scratchPool.js` + `scripts/mariadb-e05b-live-smoke.js` para verificar o conector oficial MariaDB **somente** em `acerttapay_e04c_scratch`, sem habilitar o engine no AcerttaPay. TLS com verificação de certificado e identidade, inteiros exatos e SQL transacional. `--check` só lê; `--exercise-tx` cria uma tabela **TEMPORÁRIA da sessão**, exercita commit/rollback e remove a tabela. Não há alterações no banco `acerttapay_lab` nem nos dados SQLite.
- **Limite de instalação:** o registro npm estava inacessível ao gerar este pacote, portanto o `mariadb@3.5.6` é instalado **separadamente e sem alterar o lockfile**, somente para executar o ensaio no Odroid. A inclusão definitiva da dependência e do lockfile ficará para quando a instalação puder ser reproduzida e validada; não existe conector no bootstrap.
- **Próximo marco após testes reais:** E05-C — declarar o driver com lockfile completo e corrigir diferenças de comportamento encontradas; não iniciar migração nem configurar MariaDB via interface antes das etapas seguintes.

[Relatório E05-B](docs/roadmaps/RELATORIO_E05B.md) · [Instruções de teste](docs/releases/8.3.10.md) · [Plano mestre](docs/roadmaps/PLANO_MARIADB_LABORATORIO.md).

## Laboratorio MariaDB - E05-A opt-in (8.3.9)

- **E04-C no Odroid:** 86/86 testes de persistencia, 13/13 de notificacoes, PM2 8.3.8 inicializado, Git limpo. Banco `acerttapay_e04c_scratch` criado; a execucao do DDL e dos 45 testes SQL ainda precisa ser confirmada. Nao presumir que criar o banco executou o esquema.
- **E05-A:** `src/persistence/mariadb/adapter.js` fornece `queryOne/queryAll/execute` e `withTransaction` para **pool injetado**, sem importar driver, sem credenciais, sem abrir conexoes no startup, sem alterar `createPersistence`/`resolveEngine`. Inclui testes simulados de rollback, conexao fixa, BigInt e isolamento de escopo. A integracao com o conector real fica para E05-B.
- **Sem ativacao:** `ACERTTAPAY_DB_ENGINE=mariadb` continua explicitamente bloqueado. Sem migrations, dados reais ou alteracao dos endpoints financeiros. SQLite permanece unico mecanismo do aplicativo.
- **E05-B:** introduzir dependencia `mariadb` com lockfile valido e testes reais de leitura/transacao no scratch apos E04-C; TLS com verificacao de identidade, escopo por IP, sem usar `acerttapay_lab` nesta fase.
- [Relatorio E05-A](docs/roadmaps/RELATORIO_E05A.md) | [Plano mestre](docs/roadmaps/PLANO_MARIADB_LABORATORIO.md) | [Release 8.3.9](docs/releases/8.3.9.md).

## Laboratório MariaDB — E04-C NO PAD e equivalência (8.3.8)

- **E04-B já validada pelo usuário:** 91/91 testes Node no Odroid e 29/29 testes sintéticos com `ROLLBACK_COMPLETE` no `acerttapay_e04_scratch` MariaDB 11.8.9; três triggers e estrutura completa foram verificadas. Essa validação não representa a homologação global do MariaDB no aplicativo.
- **E04-C:** `node scripts/mariadb-e04c-candidate.js --output /tmp/acerttapay-e04c` gera um **novo esquema exclusivo** `acerttapay_e04c_scratch`, com todas as colunas de texto e índices condicionais em `utf8mb4_nopad_bin`. Produz 93 tabelas, 85 FKs e as três triggers, **além de 29 testes originais e 16 verificações NO PAD** (unicidade de e-mail/categoria, defaults, 70.000 bytes em BLOB, centavos). Arquivos SQL locais somente; nenhuma conexão nem DDL automática.
- **Proteção:** não toca no scratch anterior `acerttapay_e04_scratch`, nem em `acerttapay_lab` ou SQLite; as instruções exigem criar e utilizar uma base nova e descartável. DDL não idempotente: se falhar parcialmente, parar e investigar; jamais repetir ou usar `--force`.
- **Estado:** E04-C gerada e testada localmente, **ainda não executada no MariaDB pelo usuário**. Não há novas migrations ou driver MariaDB no aplicativo. Checagens de tamanho máximo futuro, collation para qualquer texto, transações/guard e concorrência ainda são gates para E05.
- [Relatório E04-C](docs/roadmaps/RELATORIO_E04C.md) · [Instalação e ensaio 8.3.8](docs/releases/8.3.8.md) · [Plano mestre](docs/roadmaps/PLANO_MARIADB_LABORATORIO.md).

## Laboratório MariaDB — E04-B proteções e testes sintéticos (8.3.7)

- **E04-A verificada pelo usuário no MariaDB 11.8.9:** `acerttapay_e04_scratch` retornou 93/93 tabelas, 1.018/1.018 colunas, 85/85 FKs e 38/38 CHECKs, com nenhuma trigger nessa fase. No Odroid, 69/69 testes de persistência e 13/13 de notificações aprovados; PM2 inicializou 8.3.6.
- **E04-B gerador:** `scripts/mariadb-e04b-candidate.js --output /tmp/acerttapay-e04b` gera exatamente as três triggers vigentes e 29 cenários sintéticos com rollback. **Não conecta ao MariaDB.** Não habilita o banco no aplicativo e não substitui migrations operacionais.
- **Segurança:** DDL qualificado somente para `acerttapay_e04_scratch`, sem DROP/REPLACE; aplicação manual uma vez somente após conferência. Nunca usar no `acerttapay_lab`.
- **Equivalência pendente:** testes reais no scratch, depois validar `utf8mb4_nopad_bin` vs `utf8mb4_bin`, concorrência e integridade transacional antes de usar MariaDB.
- [Relatório E04-B](docs/roadmaps/RELATORIO_E04B.md) · [Instalação e ensaio 8.3.7](docs/releases/8.3.7.md).

## Laboratorio MariaDB — E04-A candidato de esquema (8.3.6)

- **E03-B (8.3.5) homologada no Laboratorio:** usuario confirmou telas, 60/60 testes de persistencia e 13/13 de notificacoes aprovados no Odroid; branch `mariadb_implementar`, commit `e082da0`.
- **E04-A entregue como gerador de esquema CANDIDATO, nao migration pronta:** `scripts/mariadb-schema-candidate.js --output /tmp/acerttapay-e04a` gera SQL QUALIFICADO exclusivamente para o banco descartavel `acerttapay_e04_scratch`; NUNCA conecta nem executa SQL automaticamente.
- **Cobertura estatica:** 93 tabelas, 1.016 colunas, 167 defaults mapeados ao codigo, 85 FKs, 38 CHECKs candidatos, os 3 indices UNIQUE parciais tratados de forma especial. Referencia auditavel em `src/persistence/mariadb/schema-snapshot.json`.
- **Estado E04-A:** DDL testado no scratch MariaDB 11.8.9 pelo usuario (93 tabelas, 1.018 colunas, 85 FKs, 38 CHECKs); testes de comportamento das 3 triggers são entregues somente na E04-B. Ainda pendem collation, limites de VARCHAR e demais equivalências. Apenas experimentar com DADOS SINTETICOS e banco descartavel. Nenhum DDL, dado ou acesso foi efetuado no `acerttapay_lab`.
- **SQLite operacional permanece inalterado:** nao habilitar `ACERTTAPAY_DB_ENGINE=mariadb`; sem mudancas financeiras, session, Pluggy, migrations SQLite ou runtime.
- [Relatorio E04-A](docs/roadmaps/RELATORIO_E04A.md) · [Release 8.3.6](docs/releases/8.3.6.md) · [Manual do candidato](src/persistence/mariadb/README.md).

## Laboratório MariaDB — E03-B consolidada + preparação E04 (8.3.5)

- **E03-A homologada em 23/12/2026:** 45/45 testes de persistência e 13/13 notificações aprovados no Odroid, usuário confirmou validação funcional. PM2 online no reinício; estabilidade prolongada da 8.3.4 não foi medida nessa última verificação.
- **E03-B implementação aprovada para o plano acelerado:** consultas read-only por `user_id`/ID na área de Pessoas, fotos de contato, foto de perfil e Pix. Essas ações passam a aguardar Promise na camada de persistência e a tratar exceções em Express 4. Os UPDATEs/INSERTs permanecem sincronizados pelo SQLite e não foram migrados. Métodos síncronos são mantidos para consumidores antigos.
- **E04-P pré-análise (não é E04 concluída):** `scripts/mariadb-schema-preflight.js` verifica uma matriz estrutural E01-C e lista famílias de tipos, `UNIQUE` parciais, FKs, CHECKs, TEXT/BLOB e índices `BINARY`. Não se conecta ao banco, não cria DDL nem acessa dados de linhas. O relatório técnico não substitui migrations nem testes com MariaDB.
- **Ainda indisponível:** seleção MariaDB, pool/driver, sessão compartilhada, migrations MariaDB, migração assistida, manutenção global, múltiplas instâncias. `ACERTTAPAY_DB_ENGINE` deve continuar ausente ou `sqlite`.
- **Plano acelerado:** trabalho por módulos e blocos completos, preservando as validações financeiras, testes e homologação a cada PATCH. Branch exclusiva `mariadb_implementar`; nenhuma promoção para desenvolvimento/main nesta etapa.
- **Estado histórico atualizado:** 8.3.5 homologada no Odroid (60/60 persistência, 13/13 notificações e telas confirmadas).
- [Relatório E03-B](docs/roadmaps/RELATORIO_E03B.md) · [Projeto estrutural E04-P](docs/roadmaps/E04_PRECHECK_DESENHO.md) · [Release 8.3.5](docs/releases/8.3.5.md).

## Laboratório MariaDB — E03-A (8.3.4)

- **Etapas homologadas:** E02-A, E02-B e E02-C. A E02-C passou em **43/43 testes no Odroid N2**, com confirmação funcional pelo usuário; o PM2 registrou paradas controladas (`SIGINT`, saída `0`) e `unstable restarts = 0`.
- **Terceira integração real:** o POST `/notifications/:id/read` agora utiliza `readNotificationAsync`, com SELECT por ID/`user_id` na interface de persistência. A marcação de leitura continua por `markNotificationAsRead` síncrono existente. Destinos, flash, `redirectBackOr` e isolamento entre usuários permanecem inalterados.
- **Controllers em Express 4:** POST marcar como lida, GET abrir por ID e GET abrir aviso antigo passam por um limite único que aguarda Promises, captura falhas e impede redirecionamento depois de resposta enviada.
- **Compatibilidade:** métodos síncronos antigos e fallback sem adaptador permanecem. Não criamos transações assíncronas, mudamos regras financeiras, sessões, Pluggy, schema ou banco operacional.
- **Estado histórico:** E03-A foi homologada no Laboratório em 23/12/2026 (58/58 testes no Odroid e validação funcional pelo usuário). **MariaDB continua sem uso pelo aplicativo**.
- [Relatório E03-A](docs/roadmaps/RELATORIO_E03A.md) · [Release 8.3.4](docs/releases/8.3.4.md) · [Plano mestre](docs/roadmaps/PLANO_MARIADB_LABORATORIO.md).

## Laboratório MariaDB — E02-C (8.3.3)

- **E02-B homologada em 23/12/2026:** 19/19 testes de persistência e 13/13 de notificações no Odroid; PM2 estável, Git limpo, navegação e marcação de leitura de aviso antigo confirmadas pelo usuário.
- **Segunda consulta real:** abertura de `/notifications/:id/open` usa `queryOne` com `id` e `user_id` no adaptador SQLite. Escrita de leitura permanece no caminho síncrono anterior, preservando autorização e destinos. O endpoint POST de marcar lido não muda.
- **Limite transacional explícito:** `requireAsyncTransactionSupport` recusa `withTransaction` indisponível no SQLite, sem gerar SQL ou conexão. Nunca usar `db.transaction(async () => ...)`.
- **Estado histórico:** E02-C homologada no Laboratório (43/43 testes no Odroid, navegação e notificações confirmadas). MariaDB segue vazio e desativado.
- [Relatório E02-C](docs/roadmaps/RELATORIO_E02C.md) · [Release 8.3.3](docs/releases/8.3.3.md) · [Plano mestre](docs/roadmaps/PLANO_MARIADB_LABORATORIO.md).

## Laboratório MariaDB — E02-B (8.3.2)

- **Primeira integração real:** consulta de aviso antigo em `/notifications/legacy/open` usa o adaptador SQLite assíncrono na fronteira `routes → controllers → services → repositories`. A marcação como lido e a API legada continuam com o comportamento existente.
- **Segurança:** mantém `WHERE user_id = ?`, valida destinos internos e trata rejeição de Promise no Express 4. Nenhuma operação financeira convertida.
- **Transações:** apenas contrato técnico documentado em `src/persistence/TRANSACTIONS.md`; `withTransaction` e MariaDB **não estão habilitados**.
- **Estado histórico:** E02-A e E02-B **homologadas** no Laboratório; esta seção descreve o conteúdo entregue na 8.3.2.
- [Relatório E02-B](docs/roadmaps/RELATORIO_E02B.md) · [Notas de release 8.3.2](docs/releases/8.3.2.md) · [Plano mestre](docs/roadmaps/PLANO_MARIADB_LABORATORIO.md).

## Laboratório MariaDB — E02-A (8.3.1)

- **Branch:** `mariadb_implementar`; **destino:** somente Laboratório. `main` e `desenvolvimento` não recebem este PATCH.
- **Novidade interna:** módulo `src/persistence` com `queryOne`, `queryAll` e `execute`, retornando Promises; SQLite usa o driver síncrono existente e conexão injetada. Não significa I/O não bloqueante nem implementa transações assíncronas.
- **Segurança:** a variável opcional `ACERTTAPAY_DB_ENGINE` ausente ou `sqlite` conserva o comportamento atual. Qualquer outro motor (inclusive `mariadb`) falha explicitamente antes das migrations; não há fallback silencioso.
- **Compatibilidade:** nenhum repository operacional, cálculo, migration, sessão, scheduler ou integração foi migrado. Nenhuma mudança de schema, dependência npm ou cache PWA; o novo módulo ainda não é usado pelas rotas atuais.
- **Teste e continuidade:** [relatório E02-A](docs/roadmaps/RELATORIO_E02A.md), [release 8.3.1](docs/releases/8.3.1.md) e [plano mestre](docs/roadmaps/PLANO_MARIADB_LABORATORIO.md). Testes nativos e navegação homologados no Laboratório em 23/12/2026 (10/10 aprovados).

## Histórico recente: atualização 8.3.0 — Linguagem, seleção de mês em imagens e drawers Desktop (Pré-Produção)

- **P02:** revisados os avisos temporários e textos visíveis com linguagem breve e profissional; os 239 identificadores do inventário continuam nos seus fluxos originais, sem excluir mensagens, mudar validações, modo de exibição ou contratos. Textos públicos que tratavam o período como "competência" passaram a usar "mês", "mês da fatura" etc., conforme o contexto; chaves, campos e placeholders técnicos foram preservados.
- **P09:** o seletor global de mês aparece também em `/share/:year/:month/:personId` e `/whatsapp/:year/:month/:personId`. Preserva pessoa, ordenação e contexto mensal; o logotipo continua reiniciando a seleção. A regra própria de `/bank-account` não muda.
- **P10:** padroniza a entrada/saída dos painéis laterais Desktop (360/230 ms) com transição de fundo, incluindo painéis antigos de cartões e novos do Controle Financeiro. Respeita a redução de movimento. Mobile/PWA não muda.
- **Sem alteração de dados, cálculos, permissões financeiras, migrations ou dependências.** Novo cache PWA; reinicie o Node/PM2 e reabra o PWA. O teste autenticado em Pré-Produção é obrigatório antes de homologar.
- **Instalação, regressões, limitações e rollback:** `docs/releases/8.3.0.md`. **Estado:** implementado e testado parcialmente, aguardando instalação/homologação.

## Atualização 8.2.9 - Alertas financeiros, rateios PWA e refinamentos (Pré-Produção)

- **P01:** lembretes de Despesas Fixas e Variáveis pendentes 3 dias antes e no vencimento, com dedup persistente e nova preferência de notificação. **Exige `npm run migrate`** (tabela/coluna aditivas).
- **P03-P07:** ferramentas multiline modernizadas sem mudar cálculos; Fluxo do mês sem overflow; menu Mais sem Resumo/Visão Mensal duplicados; botões de ação PWA centralizados; ícone hambúrguer.
- **P08:** contêiner do editor de rateios `/month` fixo no PWA; rolagem somente no conteúdo ao alternar Partes iguais/Valor definido. Necessária homologação no Android real.
- **P02 fica fora:** textos/toasts aguardam inventário A001-A239 preenchido pelo usuário. **Não há alteração desses avisos neste PATCH.**
- **Estado:** implementado e testado parcialmente, não instalado/homologado. Veja `docs/releases/8.2.9.md` e `docs/CONTINUIDADE_8.2.9.md`. Sem novas dependências npm; reiniciar processo e reabrir PWA após migration.

## Atualização 8.2.8 — Notificações e menu Mais no PWA

A Central de Notificações Mobile/PWA passa ao painel inferior arredondado, com tracinho, rolagem interna, título e botão fechar, preservando filtros, push, leitura e gesto de exclusão. O menu Mais agora entra de baixo e sai para baixo, sem movimento lateral; a alternância claro/escuro mostra apenas sol ou lua. Desktop, formulários inline, banco e regras financeiras permanecem inalterados. Sem migration ou mudança de dependências; reiniciar o aplicativo e reabrir o PWA após instalação. Ver `docs/releases/8.2.8.md`.

## Atualização 8.2.7 — Campo de data nativo e sobreposição financeira (Pré-Produção)

- **Baseline:** 8.2.6 consolidada. **Estado:** patch implementado/testado parcialmente; instalação e homologação dependem de validação do usuário.
- **Recebimentos e Despesas Variáveis:** restaurado o calendário nativo de data (`type=date`), no Desktop e no Mobile/PWA, substituindo o controle de texto/ícone sobreposto. O registro da data de pagamento usa a mesma aparência nativa.
- **Sobreposição:** os três formulários financeiros são montados diretamente no `body` e possuem camada acima da navegação Desktop, sem alterar o drawer Desktop nem o bottom-sheet Mobile/PWA.
- Sem alterações financeiras, migração, dados, categorias ou Pluggy. Reiniciar Node/PM2 e reabrir o PWA para atualizar cache.
- Testes, limitações e rollback: `docs/releases/8.2.7.md`.

## Atualização 8.2.6 — Formulários suaves e barra PWA com 7 atalhos (Pré-Produção)

- **Mobile/PWA:** corrige o salto dos formulários causado pelo teclado automático durante a abertura; os campos só recebem foco quando o usuário toca ou navega por teclado. A entrada vertical usa movimento curto e suave, com indicador superior visual, no padrão dos menus `+` e `Mais`.
- **Barra inferior:** `Painel · Compras · Cartões · + · Resumo · Visão Mensal · Mais`. Três atalhos de cada lado, com labels completos em 320/360/390 px, página ativa correta, safe-area e temas claro/escuro.
- **Desktop:** preserva painéis à direita e seus formulários. Sem mudança em regras financeiras, banco, Pluggy backend, migrations, dependências npm, `/import`, `/admin` ou edições inline.
- **Estado:** 8.2.6 implementada e testada parcialmente em cenário isolado; pendente instalação e homologação Mobile/PWA real. Consulte `docs/releases/8.2.6.md` e `docs/CONTINUIDADE_FORMULARIOS_8.2.6.md`.

## Atualização 8.2.5 — Formulários Mobile/PWA no padrão Nova compra (Pré-Produção)

- Corrige a diferença visual ainda presente na 8.2.4: formulários que apenas deslizavam para cima, mas continuavam como páginas Desktop de altura fixa e com barra "Voltar" redundante, passam a usar o **painel inferior do PWA** como referência: cantos superiores arredondados (24 px), altura adaptável, cabeçalho único, controles compactos, superfícies da paleta e entrada/saída suave.
- Abrange os formulários previamente aprovados em compras, contatos, Configurações, Pluggy, reconciliação, Financeiro e Cartões. Mantém handlers e validações originais; não altera a função Nova compra PWA de referência.
- Desktop mantém painéis à direita; `/import`, `/admin` e edições inline não entram na migração. Sem mudanças no banco, dependências ou serviços financeiros.
- **8.2.5 implementada e testada parcialmente; aguardando instalação/homologação.** Testes novos 13/13; suíte geral contém 158 falhas, incluindo 11 testes antigos que exigem a antiga apresentação/versão. Consulte `docs/releases/8.2.5.md` e `docs/CONTINUIDADE_FORMULARIOS_8.2.5.md`.

## Atualização 8.2.4 — Transição vertical dos formulários no Mobile/PWA (Pré-Produção)

- Corrige a falha da 8.2.3: formulários preenchíveis ainda entravam pela direita. No Mobile/PWA, agora sobem de baixo para cima como o formulário Nova compra; o botão **Voltar** encerra a transição para baixo.
- Abrange formulários aprovados de compras, contatos, Configurações, Pluggy, Controle Financeiro e Cartões, inclusive telefone em paisagem. Desktop continua com painéis laterais à direita.
- Corrige precedência CSS para Recebimentos/Despesas, cujo CSS posterior antes anulava a animação. Atualiza a versão do cache PWA.
- Mantidos `/import`, `/admin`, edições inline, fluxo bancário, rotas, regras financeiras, banco e migrations.
- **8.2.4 entregue para homologação, NÃO instalada/homologada por confirmação do usuário.** Consulte `docs/releases/8.2.4.md` e `docs/CONTINUIDADE_FORMULARIOS_8.2.4.md`.

## Atualização 8.2.3 — Formulários Mobile/PWA e correções de sobreposição (Pré-Produção)

- Corrigidos o editor de contato em `/people` e o espaçamento dos botões em `/pluggy/compartilhamentos`.
- Mobile/PWA: menus de escolha como bottom sheets animados e formulários como páginas animadas com Voltar, incluindo Controle Financeiro e Cartões.
- Preservados `/import`, `/admin`, edições inline e todas as regras de negócio. Sem migrations, dependências novas ou alterações no banco.
- Instruções completas, limites de testes e rollback em `docs/releases/8.2.3.md`; contexto para novo chat em `docs/CONTINUIDADE_FORMULARIOS_8.2.3.md`.
- **8.2.3 ainda depende de homologação em Pré-Produção**; a 8.2.1 foi a última versão com homologação explicitamente confirmada.

## Atualizacao 8.2.2 - Formularios laterais e temas claros/escuros (Pre-Producao)

Migracao dos formularios modais aprovados para painel lateral no Desktop e tela cheia animada no Mobile/PWA. Inclui Nova compra, edicao de compra/rateios, contatos e fotos, configuracoes de seguranca/Pluggy, vinculos, duplicidades/reconciliacao e resumo por e-mail. Corrige cores dos novos cards e formularios no tema claro **e** escuro, e padroniza o menu `+` do Mobile.

- Permanecem intactos os modais administrativos e de importacao, alem dos filtros e edicoes inline.
- Nao muda rotas, banco, valores, competencias, recorrencias, Pluggy e `/bank-account`.
- Nao requer migration, `npm install` ou rebuild Tailwind. Requer reinicio do processo e reabertura do PWA.
- **Estado:** preparado para homologacao em Pre-Producao, sem validacao funcional em instalacao real.
- Continuacao e instalacao: `docs/releases/8.2.2.md` e `docs/CONTINUIDADE_FORMULARIOS_8.2.2.md`.

## Atualização 8.2.0 — Novo Controle Financeiro (Pré-Produção)

**Baseline:** 8.1.5 consolidada. Implementa **Recebimentos, Despesas Fixas e Despesas Variáveis** em `/detalhamento`, com três cards de mesma altura no Desktop, formulários laterais, listagens próprias e botão `+` global no Mobile. Linguagem clean, sem textos explicativos ou termos técnicos desnecessários.

- Recebimentos e despesas eventuais individuais; despesas fixas com recorrência mensal, duração, pausas, reajustes e pagamento integral. Meses fechados permanecem protegidos.
- Categorias compartilhadas com compras; conta Pluggy nos recebimentos apenas como referência informativa.
- **Nova migration aditiva obrigatória:** `npm run migrate` (tabelas `fin_v2_*`). Nenhuma tabela antiga é apagada nem dependência npm adicionada.
- **`/bank-account` não foi modificado.** Restante de cartões, compras e compartilhamentos preservado.
- **Estado:** pacote preparado para avaliação, NÃO homologado em Pré-Produção. A execução full-stack e a suíte geral dependerão de ambiente com dependências instaladas.

**Leia:** [Regras funcionais](docs/features/novo-controle-financeiro.md) · [Instalação/testes/rollback](docs/releases/8.2.0.md) · [Continuidade para próximo chat](docs/CONTINUIDADE_NOVO_CONTROLE_FINANCEIRO_8.2.0.md).

## Atualização 8.1.5 — Descontinuação de Entradas e Saídas (Pré-Produção)

**Baseline:** 8.1.4 consolidada. Este PATCH encerra o módulo antigo de Entradas e
Saídas em `/detalhamento` e prepara a implantação do novo conceito de
**Recebimentos, Despesas Fixas e Despesas Variáveis** (ainda NÃO implementado).

- Remove os formulários, listagens, rotas de gravação e propagação do modelo antigo;
  a rotina automática de alerta financeiro mensal também é desativada.
- Mantém **todos os componentes de `/detalhamento`** necessários ao novo controle,
  mas exibe `—` quando o saldo ou total depende de lançamentos ainda inexistentes.
  O indicador **Cartões · sua parte** continua usando os valores reais dos cartões.
- As abas de gastos, cartões e categorias de `/analytics` ficam intactas.
  A aba **Fluxo** mostra um aviso de indisponibilidade em vez de totais falsos.
- O resumo mensal por e-mail conserva cartões, compras, categorias, pessoas e CSV;
  a seção antiga de fluxo e o saldo previsto deixam de ser exibidos.
- Anotações e fechamento/reabertura de competências seguem funcionando através
  de `/month-tools/notes/:year/:month` e `/month-tools/toggle-close`.
- **`/bank-account`, Pluggy e suas operações NÃO são modificados.**
- A estrutura das tabelas antigas permanece por compatibilidade. A limpeza de
  seus registros em Pré-Produção é **separada e exclusivamente por comando
  explícito**, com dry-run padrão, backup WAL consistente, transação e rollback.

Consulte [o procedimento e as limitações](docs/releases/8.1.5.md). Nenhuma limpeza
é iniciada por `git pull`, `npm run migrate` ou restart.

## Atualização 8.1.4 — Tailwind pré-compilado (sem CDN)

Substitui a execução de `cdn.tailwindcss.com` nas páginas do AcerttaPay por
`/tailwind-utilities-v3.css`, compilado antecipadamente com Tailwind 3.4.19.
A paleta é compartilhada com `views/partials/theme-palette.ejs`, preservando os
temas e os estilos das páginas homologadas. A tela `/setup` perde somente um
bloco de configuração Tailwind que nunca executava. O CSS compilado acompanha
este pacote e **não exige Tailwind instalado no servidor**; recompile apenas
se classes utilitárias ou paleta forem modificadas, seguindo
`docs/releases/8.1.4.md`.

Não altera serviços, competências, transações, banco ou regras financeiras.

## Atualização 8.1.3 — Continuidade visual das ações em Compras

Em `/month`, após a confirmação de uma gravação assíncrona, a interface apresenta
**"Alterações salvas · Atualizando compras…"** até a nova página estar pronta.
Nos formulários POST tradicionais, a mensagem permanece neutra até o servidor
responder: não declara sucesso com base somente em um redirecionamento.
Abrange mudanças individuais, em lote, rateios, categorias, movimentação,
exclusões, recorrências e decisões de compartilhamento executadas em Compras.
Mantém os filtros/competência, evita envios duplicados, permite recuperar o
indicador no retorno pelo histórico e não faz novas operações financeiras.
Sem migration ou dependências novas. [Notas de instalação](docs/releases/8.1.3.md).

## Atualização 8.1.2 — Progresso em ações sobre compras

Padroniza o estado visual de processamento em criação, edição, rateios, categorias,
movimentações, exclusões, decisões de duplicidade, compartilhamentos e importações.
Os botões mostram um indicador e rótulo contextual **somente após validação e confirmação**.
As rotas POST, valores de decisões, controles financeiros e respostas do servidor não mudam.
Sem novas dependências ou migrations; [detalhes da versão](docs/releases/8.1.2.md).

## Atualização 8.1.1 — Feedback de salvamento de cartões

Botão **Salvar alterações** em `/cards` apresenta indicador de processamento e bloqueia submissões duplicadas; utiliza o POST/redirect atual. Sem migration, novas dependências ou mudanças financeiras. Para detalhes: `docs/releases/8.1.1.md`.

## AcerttaPay 8.1.0 — Carteira de cartões

Interface de `/cards` reconstruída conforme o protótipo aprovado: cartões físicos com chip metálico, busca, filtros, ordenação e editor lateral/tela PWA. Bandeira e seletores reutilizam os listboxes nativos do design system. Cores continuam automáticas na criação e podem ser personalizadas depois, por cartão e usuário.

**Base:** 8.0.86 consolidada. [Notas e instalação 8.1.0](docs/releases/8.1.0.md). **Migration obrigatória**: `npm run migrate` cria a coluna opcional `cards.visual_color`. O valor NULL preserva a paleta automática histórica. Nenhuma compra, rateio, competência ou regra de Pluggy é modificada.

Correções adicionais: isolamento do campo de busca por categoria em `/analytics`; revisão da ordem de prévia das faturas em `/detalhamento` (abertas por vencimento, seguidas das quitadas).

# AcerttaPay 8.0.86 — Refinamento visual de Análises

**Base de instalação:** 8.0.85 consolidada. **Destino:** Pré-Produção; homologação pendente. [Notas da versão](docs/releases/8.0.86.md).

- As quatro abas de `/analytics` continuam completas; os títulos dos oito painéis agora ficam dentro dos próprios cards.
- Fundos e espaços harmonizados com Conta Bancária, sem retirar gráficos, filtros, histórico, comparações ou funcionalidades.
- Sem migrations, alterações financeiras ou novas dependências; reiniciar Node/PM2 e reabrir o PWA após aplicar.

---

# AcerttaPay 8.0.85 — Ajuste visual conservador de Conta Bancária

**Base de instalação:** 8.0.83 consolidada (a 8.0.84 deve ser revertida antes). **Destino:** Pré-Produção; homologação pendente. [Notas de instalação e validação](docs/releases/8.0.85.md). [Notas de instalação e validação](docs/releases/8.0.85.md).

- Mantida a composição original das três abas de `/bank-account`, incluindo ícones, disposição, métricas, gráficos, extrato, logos e operações.
- Títulos das seções com painéis individuais foram colocados **dentro dos próprios cards**, sem criar superfícies adicionais.
- Superfícies dos cards recebem tonalidade discreta harmonizada com as demais páginas, em tema claro/escuro.
- Espaçamentos entre cards de no mínimo 16 px no Desktop e 14 px no PWA; controles e cálculos preservados.
- Sem migration, dependência nova ou mudança financeira. Reiniciar Node/PM2 e reabrir PWA após aplicar.

---

# AcerttaPay 8.0.83 — Cartões e faturas

- Nova visão `/cards-overview` conforme o protótipo aprovado: resumo, progresso, filtros, ordenação e detalhes por cartão, com bandeira/final reais.
- Títulos atualizados em Compras (`Compras do mês`) e Visão Mensal (`Panorama mensal`); cartões do mês no radar.
- Sem migrations ou mudanças nos cálculos financeiros.



**Base:** 8.0.81 consolidada. **Estado:** implementação preparada para Pré-Produção, homologação pendente.

- `/summary`: novo bloco superior com seis indicadores, progresso de cartões, identificação da competência e alerta compacto de compras sem responsável, conforme recorte aprovado do protótipo.
- Permanecem intactas as tabelas de Faturas do período e Acertos por pessoa, lado a lado no Desktop, bem como distribuição, compartilhamentos, permissões e edições inline de pagamentos/vencimentos (Somar/Substituir/Zerar/Cancelar).
- Não foram introduzidos atalhos internos para Faturas/Acertos nem modais de edição.
- A contagem de compras sem distribuição agora utiliza `COUNT(t.id)` na mesma consulta agrupada, sem alterar valores, competência ou filtros.
- Sem migrations ou novas dependências. Reiniciar Node/PM2 e reabrir o PWA para atualizar o CSS e cache.

---

# AcerttaPay 8.0.81 — Visão Mensal atualizada

**Base:** 8.0.80 consolidada. **Estado:** implementação disponível para avaliação em Pré-Produção, homologação pendente.

- `/geral`: apresentação reconstruída conforme protótipo aprovado, com mês vigente em destaque, resumo financeiro completo, competências compactas e cartões expansíveis por competência.
- Mantidos: compras, resumo, análises, envio de resumo por e-mail, cartões, consulta filtrada por cartão, exclusão condicionada a competência aberta, confirmação destrutiva e paginação em lotes de cinco.
- Removida a informação redundante “XX competências no radar”. Os grupos ainda apresentam a própria quantidade para navegação.
- `/detalhamento`: a indicação “Mês em edição” não aparece mais; “Mês fechado” permanece quando aplicável.
- Sem migration e sem novas dependências. Reiniciar Node/PM2 e reabrir o PWA após instalar.

---

## Sobre o AcerttaPay

**Versão de código:** 8.3.0 · **Banco em uso no código-base:** SQLite · **Estado:** 8.3.0 entregue para validação; instalação e homologação ainda não verificadas aqui.

Aplicação Node.js/Express, SQLite e PWA para cartões, compras, competências, rateios, compartilhamentos e Pluggy/Open Finance. **O código e as migrations são a referência técnica; o histórico de versões fica ao final deste documento.**

**Comece aqui:** [executar localmente](#como-rodar-localmente) · [variáveis de ambiente](#variaveis-de-ambiente) · [instalação completa](docs/deployment/FULL_INSTALL.md) · [segurança](#boas-praticas-de-seguranca) · [notas da versão 8.3.0](docs/releases/8.3.0.md) · [plano MariaDB](docs/roadmaps/PLANO_MARIADB_LABORATORIO.md).

**Operação:** nunca incluir `.env`, bancos reais, sessões ou credenciais nos pacotes. Backup consistente do SQLite e testes precedem qualquer ação destrutiva. Esta atualização documental não modifica operações, banco, cálculos ou integrações do aplicativo.

A evolução funcional até 8.3.0 está registrada nas notas de release; o projeto MariaDB está documentado e será construído exclusivamente na branch de Laboratório.

---

<div align="center">
  <img src="public/logo.png" alt="Logo do AcerttaPay" width="96" />
  <h1>💳 AcerttaPay</h1>
  <p><strong>Controle de cartões, contas bancárias, faturas e gastos distribuídos por pessoa.</strong></p>
  <p>
    Um app web/PWA pensado para a vida real: importa fatura, organiza mês, divide gastos por pessoa,
    mantém o controle local de cada pessoa e funciona no bolso ou no desktop.
  </p>
  <p>
    <img alt="Node.js" src="https://img.shields.io/badge/Node.js-App-339933?logo=node.js&logoColor=white">
    <img alt="Express" src="https://img.shields.io/badge/Express-Backend-111827?logo=express&logoColor=white">
    <img alt="SQLite" src="https://img.shields.io/badge/SQLite-Banco-0f6db7?logo=sqlite&logoColor=white">
    <img alt="PWA" src="https://img.shields.io/badge/PWA-Instal%C3%A1vel-5A0FC8?logo=pwa&logoColor=white">
    <img alt="Google OAuth" src="https://img.shields.io/badge/Google-OAuth%202.0-EA4335?logo=google&logoColor=white">
    <img alt="Web Push" src="https://img.shields.io/badge/Web%20Push-Notifica%C3%A7%C3%B5es-2563eb?logo=googlechrome&logoColor=white">
    <img alt="Versão" src="https://img.shields.io/badge/Vers%C3%A3o-8.3.0-087e6c">
    <img alt="Licença MIT" src="https://img.shields.io/badge/Licen%C3%A7a-MIT-0f172a">
  </p>
</div>

---

## ✨ Visão rápida

O **AcerttaPay** é uma aplicação web com experiência de **PWA** focada em controle financeiro com ênfase em:

- **cartões de crédito** com vencimento e fechamento por dia do mês;
- **competência mensal** como regra de organização;
- **lançamentos à vista, parcelados e recorrentes**, com ações individuais e em lote;
- **rateio por pessoa** com divisão igual ou valor definido;
- **convites de amizade**, contatos locais e fotos personalizadas por contato;
- **central administrativa** por seção para Google, envio por WhatsApp, push, segurança, backup, banco e manutenção;
- **integração Pluggy/Open Finance** com importação, conciliação, duplicidades, transações auditáveis, compartilhamento unificado por compra/final e webhooks autenticados como gatilho adicional da sincronização.
- **Conta Bancária opt-in** em módulo separado dos cartões, com saldo disponível, fluxo mensal, extrato e descoberta por Item sem ativação automática.

> O aplicativo organiza movimentações, cartões e responsabilidades financeiras em um único lugar.

### Atualização 8.0.24 — Reformulação de Análises

- `/analytics/:year/:month` recebe o conceito visual aprovado nas quatro visões: **Visão geral**, **Gastos**, **Cartões** e **Fluxo**. Abas discretas, gráficos responsivos, tabelas com busca/ordenação e seleção por cartão. O conceito foi incorporado ao tema real (`--ap-*`, tipografia e navegação Desktop e Mobile/PWA), sem adotar o cabeçalho fictício do protótipo.
- O backend e as fontes de cálculo (`analyticsCharts`, `financeAnalytics`, `getPersonShareMonthlyTrend`, `getCardMonthlyTrend`) são **inalterados**. Compras, categorias e séries mensais continuam usando os mesmos centavos, competência e isolamento por usuário; links de categorias/cartões continuam levando a `/month`.
- Regressões cobrem preservação de dados, abas, períodos, filtros, gráficos, tabelas, tema e navegação. PATCH **8.0.23 → 8.0.24**, sem migration, nova dependência ou `.env`; reiniciar Node/PM2 e reabrir PWA após atualização do cache `v8.0.24-analytics-redesign1`.
- A interface `/analytics` depende da validação visual e funcional em Pré-Produção antes de considerar homologada.

### Atualização 8.0.23 — Detalhes de compras em /month

- A interface visual isolada `/txn/:id` foi removida. A rota GET continua **autenticada** apenas para redirecionar links antigos, limitando a consulta ao proprietário da compra e à competência efetiva (`/month/AAAA/MM?focus_txn=ID`).
- Compras recentes em `/detalhamento` e novas notificações individuais direcionam para `/month`, que localiza o item e destaca a linha. Em períodos fechados, abre um painel compacto de **somente leitura** com total, cartão, categoria e participantes/rateios.
- Os endpoints financeiros POST `/txn/...` **permanecem** para compatibilidade e não são alterados. Todas as compras da competência continuam carregadas; filtros, seleção múltipla e históricos são preservados.
- Os botões **Gerenciar Cartões** de `/cards-overview` e **Importar/Exportar** de `/month` adotam o mesmo tratamento visual neutro dos atalhos vizinhos, sem alterar destinos ou Mobile/PWA.
- PATCH **8.0.22 → 8.0.23**, sem migration, novas dependências ou mudanças financeiras; **remover `views/txn.ejs` após extrair o incremental** (lista `DELETE_FILES_8.0.23.txt`), reiniciar Node/PM2 e reabrir PWA (`v8.0.23-txn-month-focus1`). Compatibilidade de rollback: restaurar os arquivos da 8.0.22 e reiniciar.

### Referência consolidada

Este repositório corresponde à versão **8.0.81**; os contratos financeiros e a trilha de migrations permanecem inalterados nesta revisão. As notas detalhadas de cada versão estão em `docs/releases/` e no histórico abaixo.

---

## 🧭 Navegação rápida

- [📌 O que o app resolve](#o-que-o-app-resolve)
- [🧩 Funcionalidades](#funcionalidades-principais)
- [🧠 Diferenciais](#diferenciais-do-produto)
- [🏗️ Stack](#stack)
- [🗂️ Estrutura do projeto](#estrutura-do-projeto)
- [🚀 Como rodar localmente](#como-rodar-localmente)
- [⚙️ Variáveis de ambiente](#variaveis-de-ambiente)
- [👑 Primeiro acesso e admin](#primeiro-acesso-e-admin)
- [🛠️ Central Admin](#central-admin)
- [📱 PWA e offline](#pwa-e-offline)
- [🧭 Rotas principais](#rotas-principais)
- [🌱 Branches e Laboratório MariaDB](#branches-e-laboratorio-mariadb)
- [📦 Deploy](#deploy)
- [🛡️ Boas práticas de segurança](#boas-praticas-de-seguranca)
- [📄 Licença](#licenca)

---

<a id="o-que-o-app-resolve"></a>
## 📌 O que o app resolve

O AcerttaPay nasceu para lidar com situações que aplicativos genéricos normalmente tratam mal:

- compras que caem em **competências diferentes** por causa do fechamento do cartão;
- gastos que precisam ser **divididos entre 2, 3 ou 20 pessoas**;
- parcelas que precisam manter **histórico e rastreabilidade**;
- distribuição de valores por pessoa sem necessidade de enviar cobranças;
- necessidade de usar o sistema tanto no **mobile/PWA** quanto no **desktop**;
- administração centralizada de integrações e da “memória do app”, incluindo **backup e restauração**.

---

<a id="funcionalidades-principais"></a>
## 🧩 Funcionalidades principais

### 💳 Cartões e competência mensal
- cadastro de cartões com vencimento, fechamento e status ativo/inativo;
- fechamento e vencimento tratados como **dia do mês**, inclusive nos cartões vinculados ao Pluggy;
- cálculo orientado por **competência**, não só por data bruta de compra;
- visão mensal com filtros, seleção em lote e ações compatíveis com a origem do lançamento.

### 🧾 Lançamentos flexíveis
- importação de fatura por **CSV/PDF**;
- lançamento manual à vista;
- compras parceladas com vínculo entre parcelas;
- recorrências mensais com controle de exceções.

### 👥 Rateio por pessoa
- distribuição de um gasto entre uma ou várias pessoas;
- **divisão em partes iguais**;
- **divisão por valor definido**;
- edição individual e também em fluxo de lote na visão mensal;
- participantes selecionados aparecem somente com avatar e primeiro nome na listagem mensal, sem chips auxiliares nessa área.

### 🤝 Amizades e contatos
- convites e vínculos de amizade entre usuários;
- cadastro independente de pessoas para distribuição local;
- foto personalizada por contato, com fallback para foto da rede ou iniciais; o recorte é preparado em JPEG 512×512 no navegador antes do upload;
- nenhuma cobrança ou confirmação de pagamento é enviada entre usuários.

### 📲 Comunicação
- notificações, e-mail e push;
- envio manual de resumos e imagens pelo WhatsApp via Evolution API;
- imagem de resumo com situação do pagamento, já pago, falta pagar, total, Pix e compras do período;
- a antiga automação conversacional via N8N/WhatsApp foi removida na 7.0.0.

### 🛠️ Central administrativa
A rota `/admin` concentra as configurações do sistema em uma central organizada por assunto:

- **Login com Google**;
- **Envio por WhatsApp / Evolution API**;
- **alertas e push**;
- **sessão e segurança**;
- **backup e restauração**;
- **webhook Pluggy / Passaporte**;
- **banco e manutenção**;
- **ajustes estruturais do sistema**.

### ☁️ Backup e restauração
- backup manual e programado;
- retenção configurável;
- cópia em mais de um local do servidor;
- upload opcional para Google Drive;
- restauração a partir de pacote `.zip` gerado pelo próprio app.

### ⚡ Performance e manutenção do banco
- `PRAGMA optimize` executado no bootstrap e na manutenção periódica para manter o planner do SQLite eficiente;
- a 7.0.0 remove as tabelas e configurações técnicas da antiga automação N8N/WhatsApp, eliminando a principal fonte de crescimento inútil do banco;
- a seção **Banco e manutenção** do Admin mostra tamanho do arquivo, espaço reutilizável e datas das últimas operações;
- `VACUUM` permanece manual para evitar bloqueio periódico do banco em runtime;
- requisições dinâmicas acima do limite configurado (300 ms por padrão) são sinalizadas como `[slow-request]` no log do servidor.

### 🏦 Pluggy / Open Finance
- conexões por instituição e vínculo de contas/cartões;
- importação automática, em revisão ou manual conforme a política configurada;
- detecção e decisão humana para possíveis duplicidades;
- tela de **Transações Pluggy** com filtros, origem da sincronização e situação de importação;
- notificações de novas transações apontam para o conjunto exato encontrado naquele `run`, incluindo alterações relevantes e projeções de cartões compartilhados;
- diagnóstico técnico com filtros ampliados para conferência;
- compartilhamento controlado de cartões por final e pessoa;
- categoria da transação Pluggy aplicada automaticamente na criação da compra local, reutilizando a categoria do usuário ou criando-a quando necessário; a categoria continua editável localmente e não é sobrescrita por sincronizações futuras.

### 📊 Análises
- visão geral enxuta de gastos do mês, comparação com o mês anterior e média recente;
- evolução de gastos em 3, 6 ou 12 meses;
- distribuição por categoria com comparação mensal e acesso direto às compras filtradas;
- evolução das faturas por cartão e visão consolidada;
- fluxo de entradas x saídas com acesso ao painel do mês;
- sem ranking ou administração de estabelecimentos na experiência analítica.

---

<a id="diferenciais-do-produto"></a>
## 🧠 Diferenciais do produto

- **Foco em competência mensal**: o mês financeiro manda na experiência.
- **Histórico preservado**: o sistema prefere proteger rastreabilidade a “sumir com o passado”.
- **Experiência híbrida**: funciona bem no celular, no navegador e como PWA instalável.
- **Operação real do dia a dia**: feito para uso contínuo, não só para demo bonita.
- **Tom humano**: o produto conversa de forma leve sem perder clareza.

---

<a id="stack"></a>
## 🏗️ Stack

### Backend
- **Node.js**
- **Express**
- **Express Session**
- **Passport + Google OAuth 2.0**

### Frontend
- **EJS**
- HTML/CSS/JS vanilla
- **html2canvas** para geração visual de compartilhamento

### Dados e processamento
- **SQLite** com `better-sqlite3` (único backend disponível na 8.3.0)
- **MariaDB** opcional: projeto de suporte dual planejado, ainda **não implementado**; consulte o [plano de Laboratório](docs/roadmaps/PLANO_MARIADB_LABORATORIO.md)
- importação com `csv-parse`
- tratamento de datas com `dayjs`
- regras de vencimento úteis com `date-holidays`

### Comunicação e app shell
- **Web Push** com `web-push`
- **PWA** com `manifest.json` + `service worker`
- integração opcional com **Evolution API** para WhatsApp

---

<a id="estrutura-do-projeto"></a>
## 🗂️ Estrutura do projeto

```text
.
├── public/                     # CSS, JS do cliente, ícones, manifest, service worker e docs públicos
├── scripts/                    # migrações, seed e verificações leves da refatoração
├── src/
│   ├── app/                    # createApp, startServer, schedulers e store de sessão
│   ├── bootstrap/              # runtime config e bootstrap explícito do banco
│   ├── controllers/            # handlers HTTP finos por domínio
│   ├── repositories/           # acesso a SQLite por domínio
│   ├── routes/                 # composição express.Router() por área
│   ├── services/               # orquestração de regra de negócio por domínio
│   ├── importers/              # importadores CSV e integrações auxiliares
│   └── *.js                    # módulos de suporte (backup, segurança, utilitários)
├── tests/                      # regressão funcional, Pluggy, UI e contratos de deploy
├── views/                      # páginas EJS
│   └── partials/               # partials reutilizáveis e componentes de tela
├── docs/deployment/            # instalação completa e upgrade de Pre-Prod
├── docs/roadmaps/              # planos de evolução e continuidade (MariaDB)
├── data/                       # banco SQLite local e arquivos auxiliares
├── server.js                   # bootstrap fino: config, migração oficial e start
├── server.runtime.js           # runtime legado já modularizado por routers
├── .env.example                # bootstrap inicial de variáveis
├── ecosystem.config.js         # deploy com PM2
├── generate-vapid.js           # geração de chaves push
└── README.md                   # visão funcional + guia técnico de manutenção
```

### Arquitetura atual da aplicação

A base termina a trilha de refatoração como um **monólito modular enxuto**:

- `server.js` ficou responsável por **bootstrap**, **configuração de runtime** e **start explícito**;
- `server.runtime.js` virou o lugar de **composição do runtime**, sem evoluir esquema no boot;
- `src/routes/` concentra o **registro de rotas por domínio**;
- `src/controllers/` segura o contrato HTTP;
- `src/services/` concentra a orquestração;
- `src/repositories/` encapsula o acesso ao SQLite;
- `scripts/migrate.js` é a **trilha oficial** de migração.

Esse desenho preserva a stack atual, mas deixa a manutenção previsível sem depender de memória oral do `server.js` antigo.

---

<a id="como-rodar-localmente"></a>
## 🚀 Como rodar localmente

### Pré-requisitos
- Node.js
- npm
- credenciais do Google OAuth 2.0

### Instalação

```bash
npm ci
cp .env.example .env
# preencha os segredos do ambiente
npm run migrate
npm test
npm run verify:deployment
npm start
```

Para uma instalação nova, também existe o fluxo automatizado:

```bash
bash scripts/install-fresh.sh
```

A aplicação sobe por padrão em:

```text
http://localhost:3001
```

### Primeira instalação
Em uma instalação nova, o fluxo mais seguro é:

1. preparar o `.env` com o básico;
2. rodar as migrações;
3. executar `npm test` e `npm run verify:refactor` para validar a casca estrutural;
4. subir o servidor;
5. acessar `/setup` ou preparar o primeiro usuário administrador no banco;
6. finalizar o restante das configurações pela rota `/admin`.

### Comandos úteis de manutenção

```bash
npm start                  # sobe o app normalmente
npm run migrate            # executa a trilha oficial completa, inclusive Pluggy
npm test                   # executa toda a suíte empacotada (Pluggy + UI + deploy)
npm run verify:refactor    # confere wiring estrutural e partials críticos
npm run verify:deployment  # confere pacote, lockfile e schema final
npm run pluggy:backfill-categories           # simula categorização histórica Pluggy (dry-run)
npm run pluggy:backfill-categories -- --apply # aplica o backfill após revisão
npm run db:maintenance      # executa PRAGMA optimize e atualiza o estado de manutenção
npm run db:vacuum           # manutenção manual para devolver espaço físico do SQLite ao sistema
```

A pasta `tests/` faz parte da referência do repositório e deve permanecer no GitHub. Ela não é necessária para servir requisições em runtime, mas é usada para homologar upgrades e instalações novas.

### Como manter sem reabrir o caos do entrypoint

- novas rotas entram por `src/routes/<dominio>.routes.js`;
- handlers HTTP novos entram por `src/controllers/`;
- regra de negócio nova ou extraída entra por `src/services/`;
- SQL novo entra por `src/repositories/` ou `scripts/migrate.js`, nunca no bootstrap do runtime;
- views grandes devem preferir `views/partials/**` quando o trecho já tiver vida própria de manutenção.

---

<a id="variaveis-de-ambiente"></a>
## ⚙️ Variáveis de ambiente

O `.env.example` já traz o ponto de partida. Os blocos mais importantes são:

```env
PORT=3001
SESSION_SECRET=uma_chave_longa_e_aleatoria

GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_CALLBACK_URL=http://localhost:3001/auth/google/callback

EVOLUTION_API_URL=https://sua-instancia.com
EVOLUTION_API_KEY=sua-chave
EVOLUTION_INSTANCE_NAME=sua-instancia

VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:voce@dominio.com

INACTIVITY_TIMEOUT_MINUTES=0

CARD_DUE_PUSH_TIMEZONE=America/Sao_Paulo
CARD_DUE_PUSH_HOUR=10
CARD_DUE_PUSH_MINUTE=0
CARD_DUE_PUSH_CHECK_INTERVAL_MINUTES=10

CARD_DUE_PUSH_ENABLED=1
CARD_DUE_PUSH_MAX_SENDS_PER_DAY=1
CARD_DUE_PUSH_REPEAT_INTERVAL_MINUTES=0

# Gere uma vez por ambiente: openssl rand -base64 32
PLUGGY_ENCRYPTION_KEY=...

```

<details>
  <summary><strong>O que cada bloco faz</strong></summary>

- `SESSION_SECRET` → protege a sessão do usuário;
- `GOOGLE_*` → autenticação com Google;
- `EVOLUTION_*` → envio manual de resumos/imagens pelo WhatsApp via Evolution API;
- `VAPID_*` → infraestrutura do push web;
- `INACTIVITY_TIMEOUT_MINUTES` → expiração da sessão por inatividade;
- `CARD_DUE_PUSH_TIMEZONE`, `CARD_DUE_PUSH_HOUR`, `CARD_DUE_PUSH_MINUTE` e `CARD_DUE_PUSH_CHECK_INTERVAL_MINUTES` → agenda compartilhada das rotinas automáticas;
- `CARD_DUE_PUSH_ENABLED`, `CARD_DUE_PUSH_MAX_SENDS_PER_DAY` e `CARD_DUE_PUSH_REPEAT_INTERVAL_MINUTES` → rotina de vencimento da fatura;
- `PLUGGY_ENCRYPTION_KEY` → chave local de 32 bytes em Base64 usada para proteger Client Secret e secrets pessoais de webhook Pluggy salvos no banco. Não deve ser trocada após cadastrar credenciais;

</details>

---

<a id="primeiro-acesso-e-admin"></a>
## 👑 Primeiro acesso e admin

Como o login depende de e-mail autorizado, você precisa ter pelo menos um usuário válido na tabela `users` antes do primeiro acesso com Google.

Exemplo com `sqlite3`:

```bash
sqlite3 data/app.db
```

```sql
INSERT INTO users (email, name, role, created_at)
VALUES ('voce@seudominio.com', 'Seu Nome', 'admin', datetime('now'));
```

Depois disso, faça login com esse mesmo e-mail via Google OAuth.

---

<a id="central-admin"></a>
## 🛠️ Central Admin

A área `/admin` concentra as configurações e operações técnicas do aplicativo. A navegação é separada por seção e cada página carrega apenas os dados necessários para aquela área.

### O que dá para configurar por lá
- acesso com Google;
- envio por WhatsApp / Evolution API;
- push web, agenda automática e rotinas de alerta;
- sessão e segurança;
- rotina de backup e restauração;
- banco e manutenção do SQLite;
- ajustes estruturais do sistema.

### Documentação já disponível no projeto
- [Guia de Backup](public/docs/guia-backup-acerttapay.pdf)

O antigo PDF da Central Admin foi removido na 7.0.0 porque descrevia a estrutura anterior da tela e o WhatsApp automático descontinuado.

---

<a id="pwa-e-offline"></a>
## 📱 PWA e offline


### AcerttaPay 8.0.21 — Compras: navegação compacta e desempenho conservador

**Upgrade 8.0.20 → 8.0.21:** os quatro atalhos Desktop de `/month` (**Resumo, Análises, Importar, Exportar**) seguem as dimensões e grade 2×2 de `/geral`, com **Nova compra** separado. No Mobile/PWA, a seção de recorrências aparece logo abaixo do título **Compras**, antes da busca, e os quatro atalhos estão disponíveis em menu discreto, sem alterar a navegação inferior nem as ações dos lançamentos.

**Etapa A de desempenho:** `getSendCapabilities` reutiliza leituras SQLite em lotes para compras, rateios, projeções, amizades e famílias de parcelas/recorrências. Mantém as regras de permissão, isolamento por usuário, seleção em lote, filtros, ordenação, CSV e listagem integral. **Não foi implementado carregamento progressivo/paginação (Etapa B)**. Não há migration, novas dependências nem alterações de dados. Reabrir o PWA após reiniciar o Node/PM2 para carregar `v8.0.21-month-compact-batch1`. Consulte `docs/releases/8.0.21.md`.

### AcerttaPay 8.0.20 — Refinamento de Compras (/month)

**Upgrade 8.0.19 → 8.0.20:** corrige a faixa de fundo não preenchido na última coluna do cabeçalho Desktop de **Lançamentos do período**, preservando a rolagem quando necessária; remove apenas o chip **Busca e filtros**; reutiliza os botões compactos com ícones de `/geral` nos atalhos **Resumo**, **Análises**, **Importar** e **Exportar** da visão Desktop, mantendo **Nova compra** e todas as ações dos lançamentos. A interface principal Mobile/PWA foi preservada.

O antigo painel sanfonado de **Lançamentos recorrentes** foi substituído por um resumo compacto com **Gerenciar**, que abre um modal responsivo com as mesmas informações e os mesmos formulários de **Pausar, Retomar e Encerrar**, inclusive confirmações existentes. Nenhuma regra de recorrência, competência, pagamento, rateio ou integração foi alterada. Sem migration, nova dependência ou mudança no `.env`. Reiniciar Node/PM2 e reabrir o PWA para atualizar o cache (`v8.0.20-month-ux-recurring1`). Ver `docs/releases/8.0.20.md`.

### AcerttaPay 8.0.19 — Paridade financeira de /geral com /summary

**Upgrade 8.0.18 → 8.0.19:** a Visão Mensal `/geral` passa a incluir os rateios históricos de contatos excluídos e também recebimentos registrados para contatos sem rateio na competência, conforme os critérios da tabela de `/summary`. Os indicadores **Já reunido**, **Falta receber** e **Saldo em caixa** usam valores em centavos, respeitando a titularidade dos contatos, a competência e os cartões com total positivo. Na homologação, as duas telas devem exibir os mesmos totais para a mesma competência, inclusive pagamentos históricos de contatos excluídos; nenhum registro é alterado pela instalação.

O ajuste é restrito ao repositório e serviço de consolidação mensal, preservando o carregamento progressivo (cinco competências por lote), seções de meses abertos/fechados, ações dos cards, integrações e regras de compartilhamento. **Sem migrations, novas dependências nem alteração de `.env`.** Atualizar arquivos, reiniciar Node/PM2 e fechar/reabrir o PWA (cache `v8.0.19-geral-historic-finance1`). Testes novos cobrem histórico excluído, pagamento sem rateio, meses fechados, isolamento entre usuários e paginação. Ver `docs/releases/8.0.19.md`.

### AcerttaPay 8.0.18 — Histórico de contatos excluídos e integridade de rateios

**Upgrade 8.0.17 → 8.0.18:** contatos excluídos continuam fora de novos rateios e compartilhamentos, mas reaparecem nos históricos das competências onde houver valores atribuídos ou recebimentos (inclusive quando houver só recebimento). Seus valores voltam a integrar `/summary` e `/geral`. A identificação visual é discreta (**Excluído**). Excluir um contato agora preserva o nome original com sufixo técnico exclusivo por ID, liberando um novo cadastro com o mesmo nome sem alterar `UNIQUE(user_id,name)` nem reativar o contato antigo. Contatos já excluídos (ex.: **Contato removido 40**) permanecem com a identificação atual; não são restaurados automaticamente. O histórico excluído é somente leitura, e novas distribuições para excluídos permanecem bloqueadas.

Também corrige a classificação dos rateios **antes** da edição de valor e salva compra + divisão em uma transação SQLite, com validação em centavos e rollback. Importações com sobrescrita passam por verificação atômica. **Nenhum registro financeiro histórico é alterado pela instalação**, inclusive divergências antigas das compras 3012 e 97, que exigem regularização separada com aprovação. Sem migrations estruturais, novas dependências ou alterações de `.env`. Reinicie Node/PM2 e feche/reabra o PWA após atualizar (cache `v8.0.18-historical-contacts-finance1`). Ver `docs/releases/8.0.18.md`.

### AcerttaPay 8.0.17 — Cards compactos na Visão Mensal (/geral)

**Upgrade 8.0.16 → 8.0.17:** o card consolidado de cada competência ficou mais compacto, com **Total nas faturas** em destaque moderado, cinco indicadores e progresso preservados. Em Desktop, os quatro botões **Compras, Resumo, Análises e Resumo no e-mail** voltaram à lateral direita, com ícones padronizados; em Mobile/PWA ficam abaixo para não comprimir os valores. A quantidade de cartões, estado do mês, expansão de detalhes, ações de exclusão protegidas e carregamento de cinco em cinco continuam iguais. Sem mudanças de cálculos, serviços financeiros, Pluggy, banco, migrations, dependências ou `.env`. Reiniciar Node/PM2 e reabrir PWA após instalar (cache `v8.0.17-geral-compact1`). Documento: `docs/releases/8.0.17.md`.

### AcerttaPay 8.0.16 — Cards consolidados na Visão Mensal (/geral)

**Upgrade 8.0.15 → 8.0.16:** cada card mensal exibe mês, estado e contagem de cartões, com a visão financeira de `/summary`: Total nas faturas, Pago, Restante, Já reunido, Falta receber, Saldo em caixa e progresso dos pagamentos; não inclui a etiqueta “Visão consolidada”. Os valores de parcerias usam as mesmas tabelas de rateios e recebimentos da tela Resumo, consultados somente para meses carregados. Mantidos todos os botões de cada competência, expansão de cartões, bloqueio dos meses fechados e Carregar mais de cinco em cinco. Sem alterações nos serviços financeiros centrais, banco, migrations, `.env` ou dependências. Cache PWA: `v8.0.16-geral-summary-cards1`. Documento: `docs/releases/8.0.16.md`.

### AcerttaPay 8.0.15 — Visão Mensal progressiva (/geral)

**Upgrade 8.0.14 → 8.0.15:** `/geral` preserva o mês vigente (primeiro aberto disponível) e divide competências em três seções com carga independente: **Meses anteriores em aberto** (decrescente, só aparece quando houver), **Próximos meses em aberto** (crescente) e **Meses fechados** (decrescente). As seções iniciam com até cinco competências, e **Carregar mais** adiciona cinco por solicitação autenticada ao servidor; a última posição exibe **FIM**. O índice de meses é lido separadamente; as somas de cartões e pagamentos são consultadas somente para os meses efetivamente renderizados. O total no topo conta todas as competências reais. Os cabeçalhos adotam o conceito centralizado com ícones e linhas laterais sutis; indicadores: **Total nas faturas, Pago, Restante**. Chips/status recebem linguagem atualizada.

**Compatibilidade:** preservados integralmente os botões e links **Nova compra, Importar fatura, Compras, Resumo, Análises, Resumo no e-mail, Ver compras desse cartão e Apagar compras desse cartão**, incluindo confirmação protegida e bloqueio de exclusão para competência fechada; o modal de e-mail agora usa delegação de evento para os meses adicionados dinamicamente. Sem alterações em cálculos, banco, migrations, Pluggy, compartilhamentos ou `.env`. Sem `npm install`/`npm ci`; reiniciar Node/PM2 e reabrir PWA para atualizar o cache `v8.0.15-geral-progressive1`. Rollback de arquivos para 8.0.14 sem migration, mantendo o banco inalterado. Validar Desktop/Mobile/PWA, temas e controles após implantação em Pré-Produção.

### AcerttaPay 8.0.14 — Continuidade de Entradas e Saídas e regularização sem perdas

**Upgrade 8.0.13 → 8.0.14:** os dois fluxos de edição de nome principal (✓ na lista e **Salvar lançamentos** no modal, em Entradas e Saídas) passam a gravar a descrição do mês atual e de todas as competências futuras **da mesma recorrência**, sem atingir meses anteriores, outras pessoas ou lançamentos individuais de múltiplos itens. O ✓ interno ao modal continua sendo apenas confirmação local; o salvamento geral permanece o único comando que persiste as alterações do modal. Nomes futuros personalizados exigem confirmação explícita com assinatura que impede sobrescrita concorrente. Competências fechadas impedem toda a alteração, sem gravação parcial.

A rotina legada `ensureMonthlyFinanceScaffold()` não clona mais lançamentos sem `carry_key`; a rotina canônica só replica recorrências identificadas. Os valores futuros continuam começando em **R$ 0,00** e a interrupção prospectiva pela interface continua preservando valores anteriores.

**Regularização de dados existentes (etapa separada, aprovada):** o script `scripts/repair-finance-carry-keys-v8-0-14.py` e o manifesto `scripts/repair-finance-carry-keys-v8-0-14-manifest.json` reconhecem os **49 registros** dos usuários 1 e 3 do relatório fornecido. O script **não executa automaticamente ao iniciar ou migrar**: o padrão é apenas leitura, com validação por ID, usuário, descrição e competência, identificação de colisões/interrupções, e assinatura do estado financeiro. Com `--apply` exige aprovação da prévia, backup consistente SQLite/WAL, integridade, assinatura idêntica e transação. **Nenhuma compra, pagamento, valor, data ou descrição é alterada e não existe DELETE.**

**Academia, usuário 3, abril/2026:** o usuário confirmou que é um lançamento histórico, que não deve continuar. Para regularizar, execute a prévia com `--academy-mode historical`; o script preserva abril/2026 e cria uma exceção para interromper a propagação desde maio/2026. O modo `review` bloqueia a aplicação; `continue` foi removido para impedir erro operacional.

**Retificacao do reparo (19/12/2026):** Academia (usuario 3) e historica (`--academy-mode historical`, interrupcao de 05/2026 em diante). Conta Tim foi separada em uma chave historica de 10/2026 (com interrupcao a partir de 11/2026) e outra para a serie 08/2027 em diante. O manifesto e a assinatura foram atualizados; nao utilize o hash da previa anterior. A regularizacao nao gera automaticamente competencias ausentes.

**Procedimento:** instale a atualização sobre a 8.0.13 e reinicie Node/PM2; para o reparo dos dados, faça primeiro `python3 scripts/repair-finance-carry-keys-v8-0-14.py --db /opt/cartoes-jp-app/data/app.db --academy-mode review` e confira a prévia. A aplicação no banco real usa parâmetros de confirmação descritos em `docs/releases/8.0.14.md`, após backup e autorização do relatório específico. **Sem `npm install`, `npm run migrate`, alteração `.env` ou rebuild.** PWA: fechar/reabrir após instalar (cache `v8.0.14-finance-carry1`). Rollback de arquivos para 8.0.13 não reverte chaves aplicadas; use o backup SQLite anterior se for necessário reverter também os dados (com serviço parado). Homologar em Pré-Produção antes de Produção.

### AcerttaPay 8.0.13 — Descrições com lápis em Entradas e Saídas

**Upgrade 8.0.12 → 8.0.13:** os nomes das entradas e saídas em `/detalhamento` passam a ser exibidos como texto com lápis e ações ✓ (confirmar) / X (cancelar). Fora do modal, a confirmação atualiza imediatamente a descrição via endpoint existente `/finances/update/:id`, sujeito à autorização, validação e bloqueio de competência fechada. O nome principal de valor único ou múltiplo é editável também dentro do modal (quando este está em modo de edição); a descrição de cada lançamento individual usa o mesmo padrão. Dentro do modal, a confirmação é somente local: **Salvar lançamentos** permanece responsável pela gravação de todos os dados. Uma descrição em edição não confirmada bloqueia o salvamento, e novos lançamentos continuam nascendo diretamente editáveis. Os controles seguem o design system, temas claro/escuro e responsividade. Nenhum campo de banco, migration, cálculo, rotina Pluggy ou compartilhamento foi alterado. Cache PWA `v8.0.13-detail-text-pencil1`.

### AcerttaPay 8.0.12 — Cinco cartões e cinco compras em `/detalhamento`

**Upgrade 8.0.11 → 8.0.12:** `Meus cartões` mostra até 5 cartões com movimentação na competência: primeiro as faturas com saldo em aberto e, se necessário, as pagas para completar cinco. Cada grupo segue vencimento efetivo crescente. `Compras recentes` mostra até 5 compras, mais recentes primeiro. Nenhum favorito, alteração financeira ou novo campo de banco. Cache PWA `v8.0.12-detail-preview5`.

**Instalação:** aplicar exclusivamente sobre 8.0.11, reiniciar Node/PM2 e reabrir o PWA. Sem migration, dependência ou `.env`. **Rollback:** restaurar os arquivos 8.0.11 e reiniciar.

### AcerttaPay 8.0.11 — Modal de lançamentos múltiplos

**Upgrade 8.0.10 → 8.0.11:** em `/detalhamento`, os campos de data e valor de lançamentos existentes alternam corretamente entre texto com lápis e edição com confirmar/cancelar, eliminando a duplicação visual causada por CSS. Adicionar linha cria um rascunho na própria lista, com data padrão, valor R$ 0,00 e descrição vazia; o foco vai direto para a descrição. Um rascunho incompleto impede que outro seja criado antes de sua conclusão ou descarte. Somente **Salvar lançamentos** grava os dados. Linhas incompletas/zeradas não são persistidas. O mesmo comportamento se aplica a Entradas e Saídas em Desktop/Mobile/PWA e respeita meses fechados. Sem migration, novas dependências ou alteração de `.env`. Cache: `v8.0.11-detail-modal1`.

**Instalação:** somente sobre 8.0.10. Reiniciar Node/PM2 e fechar/reabrir o PWA. **Rollback:** restaurar arquivos 8.0.10, reiniciar e reabrir PWA; nenhuma migration para reverter. Dados financeiros previamente editados permanecem no banco.

### AcerttaPay 8.0.10 — Polimento de `/detalhamento`

**Upgrade 8.0.9 → 8.0.10:** refinamento visual dos campos de descrição de Entradas/Saídas, alinhamento vertical e tipografia dos inputs, ícones SVG idênticos aos de `/summary` nos editores de valor fixo e nos editores de data/valor do modal, comandos de data com espaço próprio, respiro antes de Pontos de atenção e logos um pouco maiores em Contas hoje. Nenhum cálculo, endpoint ou regra de continuidade/exclusão foi alterado. Cache: `v8.0.10-detail-polish1`.

**Instalação:** somente sobre 8.0.9, sem nova dependência, migration ou `.env`; restart Node/PM2 e reabertura do PWA. **Rollback:** voltar os arquivos à 8.0.9, reiniciar e reabrir o PWA; o rollback de código não restaura lançamentos que usuários já tenham excluído.

### AcerttaPay 8.0.9 — Detalhamento: lançamentos e continuidade

**Upgrade 8.0.8 → 8.0.9:** aplicar incremental apenas sobre a 8.0.8 consolidada, reiniciar Node/PM2, fechar e reabrir PWA (`v8.0.9-detail-finance1`). Sem nova migration, dependência ou alteração de `.env`.

- Miniaturas autenticadas de instituições por Item/Account Pluggy nas áreas Meus cartões, Compras recentes e Contas hoje; fallback para o símbolo AcerttaPay sem associação bancária.
- Pontos de atenção movido para o fim, preservando `#op-dashboard-alerts` e os links existentes.
- Entradas e Saídas de valor único com edição por lápis (Somar, Substituir, Zerar, Cancelar), campo inicialmente vazio e validação transacional do valor/fórmula anterior; fórmulas matemáticas continuam permitidas.
- Lançamentos variáveis mantêm modal, detalhe, data e marcação de pagamento; datas e valores existentes são exibidos como texto até clicar no lápis. Gravação do conjunto continua no botão Salvar.
- UI do modal modernizada com tipografia, campos e bordas do design system (Desktop/Mobile/PWA).
- Exclusão interrompe o mesmo `carry_key` desde o mês escolhido, inclusive meses futuros já inicializados. Exige prévia, confirmação adicional para competências futuras preenchidas/pagas e recusa com status 423 quando qualquer competência afetada estiver fechada. O corte persistente é consultado na inicialização mensal para impedir recriação. O banco existente já contém `monthly_finance_carry_exceptions`; não há nova estrutura.
- Linhas históricas sem `carry_key` não podem ser associadas com segurança a outras competências; a exclusão dessas linhas segue individual (sem inferência por nome).

### AcerttaPay 8.0.8 — Pagamentos parciais em `/summary`

A edição inline do **Valor pago** em Faturas e **Valor recebido** em Acertos inicia com a caixa vazia e mantém visível o montante já registrado. As ações são **Somar (+)**, **Substituir (=)**, **Zerar (borracha)** e **Cancelar (X)**. O servidor recebe valores em centavos inteiros, verifica a competência aberta e confirma atomicamente o valor anterior antes de gravar para impedir lançamentos aditivos duplicados e alterações silenciosas de outra aba. A tela recalcula os indicadores somente após resposta confirmada. A edição de vencimento permanece inalterada; nenhum cálculo de competência, rateio ou pagamento automático foi modificado.

**Upgrade 8.0.7 → 8.0.8:** aplicar o incremental sobre 8.0.7 completa, reiniciar o processo Node/PM2 e reabrir o PWA para carregar `v8.0.8-summary-payment-actions1`. Sem migration, `npm install`, rebuild ou mudança de `.env`.


### AcerttaPay 8.0.7 — Alinhamento vertical de Já reunido no Mobile/PWA

PATCH visual restrito ao card consolidado de `/summary` no celular: **Já reunido** permanece à esquerda, porém alinhado verticalmente ao centro entre **Falta receber** e **Saldo em caixa**. Os dois indicadores da direita, seus divisores, cores, valores e cálculos permanecem inalterados; o Desktop não é afetado.

**Upgrade 8.0.6 → 8.0.7:** aplicar apenas sobre a 8.0.6 consolidada; reiniciar Node/PM2, fechar e reabrir PWA para o cache `v8.0.7-summary-cash-align1`. Sem dependências, migrations, mudanças de `.env` ou rebuild.

### AcerttaPay 8.0.6 — Ajustes visuais do resumo Mobile/PWA

PATCH de apresentação sobre a 8.0.5: no resumo Mobile/PWA, **Restante negativo** passa a usar vermelho com contraste nos temas claro/escuro; **Saldo em caixa** é alinhado logo abaixo de **Falta receber**, na segunda coluna, preservando o recuo e o divisor existentes. A visualização Desktop, os cálculos, as edições e os dados permanecem intactos.

**Upgrade 8.0.5 → 8.0.6:** incremental somente sobre a 8.0.5 consolidada; reiniciar Node/PM2 e fechar/reabrir PWA para carregar o cache `v8.0.6-summary-mobile1`. Sem migration, dependência, mudança de `.env` ou rebuild.

### AcerttaPay 8.0.5 — Falta receber no resumo financeiro

O resumo consolidado de `/summary` passa a exibir **Falta receber** ao lado de **Já reunido** e **Saldo em caixa**, usando exatamente a soma dos saldos pendentes positivos por pessoa da tabela **Acertos por pessoa**. Pagamentos excedentes não abatem dívidas de outras pessoas. O valor atualiza depois de salvar alterações em **Valor recebido**, e o cabeçalho **Saldo pendente** é renomeado para **Falta receber** no Desktop e Mobile/PWA. No Desktop, o resumo apresenta cinco indicadores (2 de faturas + 3 de recebimentos/caixa) com divisor entre os grupos. No Mobile/PWA, Já reunido e Falta receber permanecem lado a lado e Saldo em caixa ocupa a linha seguinte no mesmo card, preservando os estilos e a legibilidade nos dois temas.

**Upgrade 8.0.4 → 8.0.5:** incremental somente sobre a árvore completa 8.0.4; reiniciar Node/PM2 e reabrir PWA para o cache `v8.0.5-summary-pending1`. Sem migration, nova dependência, mudança de `.env` ou rebuild.

### AcerttaPay 8.0.4 — polimento da apresentação de `/summary`

O resumo consolidado no Desktop assume a hierarquia visual de `/detalhamento`: título principal, linha de quatro indicadores, divisor central entre **Pago / Restante** e **Já reunido / Saldo em caixa**, e acompanhamento financeiro com valores atualizados após salvamento. O Mobile/PWA mantém sua estrutura homologada.

Nos três painéis do Desktop, a área de scroll deixa de reservar uma faixa vazia nos cabeçalhos. **Valor pago** tem mais espaço; tanto ele quanto **Valor recebido** ficam em uma única linha, alinhados aos cabeçalhos com área independente para o lápis. Em *Acertos por pessoa*, **Já entrou** passa a **Valor recebido** e **Ainda falta** passa a **Saldo pendente**, inclusive nos rótulos mobile. A coluna **Próximo passo** passa a **Compartilhar**, com ícone compacto WhatsApp apenas para administradores com telefone no cadastro, e compartilhamento geral para usuários sem essa possibilidade. **Pessoa** permanece; as duas tabelas por pessoa passam a mostrar miniatura da foto do cadastro (ou da conta vinculada com amizade ativa) e iniciais quando não houver foto. Na distribuição, os dois primeiros nomes ficam na mesma linha, com rolagem horizontal disponível. Nenhuma alteração de regras financeiras, rotas, permissões, banco ou dependências.

**Upgrade 8.0.3 → 8.0.4:** incremental exclusivamente sobre 8.0.3 completa; reiniciar Node/PM2 e reabrir PWA, cache `v8.0.4-summary-polish1`. Sem `npm ci`, migration, `.env` ou rebuild.

### AcerttaPay 8.0.3 — resumo financeiro consolidado em `/summary`

O resumo já utilizado no Mobile/PWA agora é exibido também no Desktop e acrescenta **Já reunido** e **Saldo em caixa**, dispensando o antigo painel separado. Em *Acertos por pessoa*, elimina-se a coluna duplicada **Pagamento**, mantendo **Já entrou** como valor editável por lápis. Em *Faturas do período*, **Valor pago** e **Vencimento** também são apresentados como texto com edição inline. As operações salvam via os endpoints assíncronos existentes; erros de gravação mantêm a edição aberta, e competência fechada permanece protegida. Vencimento pode retornar à data automática. Valores negativos e saldos pendentes mantêm contraste vermelho nos temas claro/escuro. O nome de cartão usa o logo Pluggy autenticado quando vinculado a uma instituição e o símbolo AcerttaPay nos cartões locais/sintéticos. Nenhuma alteração de cálculos, schema ou dependências.

**Upgrade 8.0.2 → 8.0.3:** aplicar incremental somente sobre a baseline completa 8.0.2; reiniciar Node/PM2 e fechar/reabrir o PWA. Não é necessária migration, instalação npm ou mudança de `.env`. Cache `v8.0.3-summary1`. Ver `docs/releases/8.0.3.md`.

### AcerttaPay 8.0.2 — bordas de entrega mais visíveis em `/month`

- Os avatares de participantes com status de entrega vermelho, amarelo, verde ou roxo agora exibem borda circular de **4 px** (antes 2 px); o neutro permanece com 2 px.
- Nenhuma regra de compartilhamento, cálculo, permissão, estrutura de dados, dependência ou `.env` mudou.

**Upgrade 8.0.1 → 8.0.2:** aplicar o incremental somente sobre a instalação consolidada 8.0.1; reiniciar Node/PM2 e fechar/reabrir o PWA. **Não requer** `npm run migrate`, `npm install`, `npm ci` ou rebuild. Cache `v8.0.2-avatar-ring1`. Ver `docs/releases/8.0.2.md`.

### AcerttaPay 8.0.1 — acabamento do envio, avatares e segurança do PIN

- Confirmações de envio em `/month` e `/txn` permanecem abertas com indicador de execução, resultado e **OK**; a reconciliação Pluggy usa o mesmo padrão, com relatório ao final.
- Em `/month`, uma borda discreta nos avatares informa **não enviada** (vermelha), **aguardando** (amarela), **efetivamente recebida** (verde), **contestada/bloqueada** (roxa) ou condição local/neutra.
- O logo passa a levar ao primeiro mês aberto a partir do mês atual; o gate de PIN não deixa a requisição prosseguir depois de responder.
- Sem alteração financeira, migrations, dependências, `.env` ou modificações em `/bank-account`; a investigação do push não gerou alteração neste patch.

**Upgrade 8.0.0 → 8.0.1:** aplicar incremental somente sobre a baseline completa 8.0.0, reiniciar Node/PM2 e fechar/reabrir o PWA. **Não executar `npm run migrate` por causa deste patch**, nem `npm install`/`npm ci`. Novos caches `v8.0.1-sharing-feedback1`.

### AcerttaPay 8.0.0 — compartilhamento unificado de compras

- Amizade ativa passa a autorizar novos recebimentos; compras compartilhadas usam um único vínculo por compra, remetente e destinatário.
- Remove o compartilhamento de cartão local inteiro e mantém a Central Pluggy somente para regras prospectivas por final e reconciliação explícita.
- Adiciona cartão virtual por remetente, mapeamento opcional para cartões locais, contestação/reenvio, duplicidade por destinatário e envio histórico explícito com dry-run em lote.
- Compras recebidas continuam sendo transações financeiras normais, preservando faturas, pagamentos, resumo, detalhamento e posição bancária.
- O histórico anterior não é compartilhado automaticamente; a Pré-Produção foi diagnosticada sem compartilhamentos materializados nos modelos antigos.
- Adiciona migration aditiva do novo domínio; não remove tabelas antigas, não altera `.env` e não adiciona dependências npm.
- `/bank-account` permanece byte a byte na referência visual protegida da 7.16.1.

**Upgrade 7.16.1 → 8.0.0:** fazer backup consistente do SQLite, aplicar o incremental, executar `npm run migrate`, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v8.0.0-sharing1`. Não é necessário `npm install` nem `npm ci`.

### AcerttaPay 7.16.1 — proteção da referência visual da Conta Bancária

- Restaura `/bank-account` exatamente ao template visual aprovado da 7.14.6, removendo somente dessa rota o escopo global introduzido na 7.16.0.
- Mantém a consolidação visual, tipografia, cards e componentes da 7.16.0 em todas as demais rotas.
- Adiciona regressão específica para impedir que a página usada como referência volte a receber `ap-ui-screen` ou `ap-ui-card` sem decisão explícita.
- Não altera cálculos, banco, Pluggy, permissões, compartilhamentos, importação ou regras financeiras.
- Não adiciona migration, dependência npm ou variável `.env`.

**Upgrade 7.16.0 → 7.16.1:** aplicar o incremental sobre a 7.16.0, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v7.16.1-bankreference1`. Não é necessário `npm install`, `npm ci` ou `npm run migrate`.

### AcerttaPay 7.16.0 — consolidação visual completa

- Usa `/bank-account` como referência para uma escala única de tipografia, superfícies, listas, KPIs, controles e estados vazios.
- Adiciona `public/design-system.css` como contrato visual canônico e aplica o escopo `ap-ui-screen` a todas as rotas renderizadas.
- Remove tamanhos arbitrários, raios excessivos e sombras decorativas das superfícies funcionais, preservando elevação apenas em overlays, menus, picklists, notificações e toasts.
- Mantém Desktop e Mobile/PWA como experiências distintas, com a mesma linguagem visual e densidades próprias para celular, paisagem, tablet e desktop.
- Não altera cálculos, banco, Pluggy, permissões, compartilhamentos, importação ou regras financeiras.
- Não adiciona migration, dependência npm ou variável `.env`.

**Upgrade 7.14.6 → 7.16.0:** aplicar o incremental sobre a 7.14.6, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v7.16.0-visualsystem1`. Não é necessário `npm install`, `npm ci` ou `npm run migrate`.

### AcerttaPay 7.14.6 — ciclo de vida Pluggy e notificações funcionais

- Trata `item/created` do webhook como criação automática de uma nova instituição: valida o Item com as credenciais do proprietário, registra a conexão, descobre contas/cartões e, quando o gatilho automático do webhook está habilitado, tenta a primeira `syncAndReconcile`.
- Trata `item/deleted` de forma não destrutiva: a instituição permanece no AcerttaPay como **desativada na Pluggy**, consultas automáticas/manuais são bloqueadas, contas BANK deixam a posição atual e histórico, vínculos, transações e rastreabilidade permanecem preservados.
- Mantém Item IDs distintos como conexões distintas; uma nova autorização no Passport não reaproveita silenciosamente vínculos da conexão antiga.
- Substitui as notificações genéricas de teste para `item/created` e `item/deleted` por mensagens funcionais cadastradas na **Central de Mensagens** (`NTF-069` e `NTF-070`), permitindo customização posterior de título e texto.
- Reaplica a correção do menu `•••` em `/people`, mantendo o menu do contato ativo acima das linhas seguintes no grid compacto de quatro perfis por linha.
- Não adiciona migration, dependência npm ou variável `.env`.

**Upgrade 7.14.5 → 7.14.6:** aplicar o incremental sobre a 7.14.5, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v7.14.6-webhooklife1`. Não é necessário `npm install`, `npm ci` ou `npm run migrate`.

### AcerttaPay 7.14.5 — fluxo bancário e hierarquia visual consolidada

- Renomeia o antigo conceito de saldo mensal para **Fluxo líquido**, calculado diretamente como Entradas `POSTED` menos Saídas `POSTED`, mantendo **Saldo atual** como a posição real informada pela Pluggy.
- Impede navegação da Conta Bancária para competências futuras, sem alterar a navegação futura de cartões.
- Limita **Despesas futuras** a débitos `PENDING` reais dos próximos 30 dias, respeitando o seletor multiconta e sem contaminar os indicadores financeiros.
- Reorganiza os KPIs Mobile da Conta Bancária em duas colunas e move títulos de seção para fora das superfícies de dados, seguindo o padrão de `/detalhamento`.
- Aplica a mesma hierarquia visual em `/import`, compacta **Meu Perfil /people** e usa quatro contatos por linha no Desktop, com ações recolhidas em menu.
- Corrige o rich-select de categorias em modais Mobile para respeitar o rodapé fixo, abrir para cima quando necessário e limitar sua altura ao espaço realmente disponível.
- Não adiciona migration, dependência npm ou variável `.env`.

**Upgrade 7.14.3 → 7.14.5:** aplicar o incremental diretamente sobre a 7.14.3, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v7.14.5-flowui1`. Não é necessário `npm install`, `npm ci` ou `npm run migrate`. A 7.14.4 de snapshots permanece descartada e não faz parte desta linha.

### AcerttaPay 7.14.3 — refinamento multiconta e alinhamento da Conta Bancária

- Normaliza os nomes das instituições somente na apresentação, preservando acrônimos curtos e o valor armazenado.
- Mostra **Atualizado até DD/MM às HH:MM** tanto na distribuição do saldo quanto na aba **Contas bancárias**, usando o `remote_updated_at` do Item Pluggy.
- Corrige o alinhamento à direita do resultado de **Posição após cartões** e centraliza os ícones dos KPIs na origem do CSS.
- Adiciona seletor multiconta global ao módulo: sem filtro, todas as contas participam; com subconjunto, saldo, fluxo, distribuição, categorias, maiores gastos, despesas futuras e extrato são calculados apenas para as contas marcadas.
- A seleção é preservada entre **Visão geral / Fluxo / Contas bancárias** e na troca de competência por query string; ao sair do módulo e entrar novamente pelo menu, o escopo volta para todas as contas.
- As obrigações e previsões de cartões continuam globais, pois pertencem à competência e não a uma conta bancária específica.

**Upgrade 7.14.2 → 7.14.3:** aplicar o incremental, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v7.14.3-bankscope1`. Não é necessário `npm install`, `npm ci` ou migration específica desta versão.

### AcerttaPay 7.14.2 — posição financeira da Conta Bancária

- corrige **Posição após cartões** para usar o mesmo estado financeiro do `/summary`: saldo atual das contas − cartões ainda em aberto + previsão de valores a receber de outras pessoas;
- considera pagamentos já registrados das faturas e recebimentos já registrados por pessoa, evitando dupla contagem;
- muda **Cartões x entradas** para o total geral dos cartões da competência, mantendo o mesmo universo financeiro do módulo bancário;
- detalha no card os três componentes do saldo final previsto sem transformar a tela em painel explicativo;
- mostra ao lado do banco a última atualização da instituição informada pela Pluggy (`remote_updated_at` / `lastUpdatedAt`);
- padroniza o filtro de conta do extrato com o `data-op-rich-select` do design system, incluindo logo e final da conta;
- não altera schema, dependências npm ou variáveis de ambiente.

**Upgrade 7.14.1 → 7.14.2:** aplicar o incremental, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v7.14.2-bankfinance1`. Não é necessário `npm install`, `npm ci` ou migration específica desta versão.

### AcerttaPay 7.14.1 — refinamento UI/UX da Conta Bancária

- aproxima **Visão geral**, **Fluxo** e **Contas bancárias** do layout financeiro aprovado, usando exclusivamente a paleta e os componentes reais do AcerttaPay;
- integra **Conta Bancária** ao seletor global de competência da topbar, removendo o seletor de mês interno e preservando a aba ativa ao navegar entre meses;
- usa os logos institucionais já resolvidos pelo Pluggy nas contas, distribuição de saldo, maiores gastos e extrato, com o fallback institucional existente;
- compacta a tela do Item Pluggy: o bloco bancário só aparece quando há conta `BANK` descoberta e os textos explicativos não essenciais foram removidos;
- corrige o modal de ativação para retornar ao mesmo Item Pluggy após **Ativar selecionadas**, sem interromper a configuração em andamento;
- preserva as regras financeiras da V1: transferências próprias continuam no extrato e fora das métricas analíticas; pagamentos de fatura continuam visíveis e sem dupla contagem no consolidado;
- não altera schema, dependências npm ou variáveis de ambiente.

**Upgrade 7.14.0 → 7.14.1:** aplicar o incremental, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v7.14.1-bankui1`. Não é necessário `npm install`, `npm ci` ou migration específica desta versão.

### AcerttaPay 7.14.0 — Conta Bancária V1

- adiciona o módulo **Conta Bancária** separado do pipeline de cartões de crédito;
- descobre contas `BANK` por Item, sempre desativadas até opt-in individual do usuário;
- importa o histórico disponibilizado pela Pluggy na primeira ativação e preserva-o após desativação;
- cria **Visão geral**, **Fluxo** e **Contas bancárias**, com saldo, extrato, categorias bancárias e insights read-only com cartões;
- exclui transferências entre contas próprias e pagamentos de fatura das métricas consolidadas apropriadas, mantendo ambos visíveis no extrato;
- adiciona **Contas hoje** em `/detalhamento` fora da **Visão financeira do mês**;
- ajusta a navegação condicional: no celular, **Conta Bancária** ocupa a quarta posição quando o módulo está ativo e **Resumo** vai para **Mais**; no Desktop, **Conta Bancária** aparece na lateral;
- mantém scheduler de 6 horas e webhook 7.13.1 como gatilhos do mesmo pipeline, sem novo endpoint público;
- adiciona migration aditiva para `pluggy_bank_item_state`, `pluggy_bank_accounts` e `pluggy_bank_transactions`; sem dependência nova ou alteração de `.env`.

**Upgrade 7.13.1 → 7.14.0:** backup do SQLite, aplicar o incremental, executar `npm run migrate`, reiniciar Node/PM2 e fechar/reabrir o PWA. Depois, usar **Verificar agora** nos Items existentes para descobrir contas BANK; nenhuma será ativada automaticamente. Cache `v7.14.0-bankv1`.

### AcerttaPay 7.13.1 — webhook Pluggy isolado por usuário

- move a configuração de webhook de Admin/.env para **Configurações → Pluggy** de cada usuário;
- adiciona `pluggy_webhook_configs`, com secrets criptografados por usuário usando `PLUGGY_ENCRYPTION_KEY`;
- permite header secret e signing secret atuais + anteriores para rotação segura;
- usa `clientId` apenas para localizar candidatos e só aceita a entrega após validar o header secreto e `X-Pluggy-Signature` daquele usuário;
- separa journals em `data/pluggy-webhooks/user-<id>/AAAA-MM-DD.jsonl`;
- notifica somente o proprietário da integração, nunca todos os admins;
- remove completamente `PLUGGY_WEBHOOK_*` do `.env`, mantendo apenas `PLUGGY_ENCRYPTION_KEY` como chave-mestra local;
- preserva o polling de 6 horas e o webhook como gatilho adicional do mesmo pipeline L5.

**Upgrade 7.13.0 → 7.13.1:** backup do SQLite, aplicar o incremental, executar `npm run migrate`, reiniciar Node/PM2 e configurar o webhook em **Configurações → Pluggy**. Cache `v7.13.1-webhookuser1`.

### AcerttaPay 7.13.0 — webhooks Pluggy/Passaporte com fila persistente

> **Histórico:** a configuração global em Admin/.env descrita nesta seção pertence somente à 7.13.0 e foi substituída na 7.13.1 pela configuração isolada por usuário em **Configurações → Pluggy**.

- adiciona a rota pública autenticada `POST /webhooks/pluggy`, protegida por header secreto e `X-Pluggy-Signature` HMAC sobre o corpo bruto;
- persiste cada `eventId` em `pluggy_webhook_events` para idempotência, retry e recuperação após restart;
- grava cada entrega autenticada em JSONL diário dentro de `data/pluggy-webhooks/` para a fase de observação, sem incluir secrets/cabeçalhos;
- envia uma notificação temporária aos administradores para cada `eventId` novo, controlável em **Admin → Webhook Pluggy**;
- eventos `item/updated` e `transactions/created|updated|deleted` apenas acionam o pipeline financeiro L5 existente, com `trigger_kind=webhook`;
- múltiplos eventos do mesmo Item são agrupados antes da sincronização; itens pausados, credenciais pausadas e políticas manuais continuam respeitados;
- eventos desconhecidos, de erro, login, espera ou exclusão são observados e armazenados, sem mutação financeira automática;
- o scheduler de 6 horas permanece ativo como fallback e a ação manual continua disponível;
- os secrets podem ser semeados pelo `.env` ou gerenciados no Admin; campos sensíveis ficam mascarados e aceitam rotação por valor anterior;
- migration aditiva, sem dependência nova.

**Upgrade 7.12.5 → 7.13.0:** fazer backup do SQLite, aplicar o ZIP incremental, executar `npm run migrate`, configurar **Admin → Webhook Pluggy**, reiniciar e fechar/reabrir o PWA. Cache `v7.13.0-pluggywebhook1`. O polling de 6 horas não deve ser removido nesta fase de observação.

### AcerttaPay 7.12.5 — alinhamento do status Pluggy no Mobile/PWA

- alinha `Pluggy / Fatura Aberta|Fechada` à esquerda nos cards de compra Mobile/PWA, seguindo a mesma coluna visual das demais informações;
- preserva conteúdo, status, cartão, categoria, participantes e comportamento Desktop;
- sem migration, dependência nova, `.env` ou alteração financeira.

**Upgrade 7.12.4 → 7.12.5:** aplicar o ZIP incremental, reiniciar e fechar/reabrir o PWA. Cache `v7.12.5-pluggyleft1`.

### AcerttaPay 7.12.4 — filtros Mobile/PWA e identificação do cartão

- simplifica os filtros de Compras no Mobile/PWA: o botão da busca passa a ser a única entrada para o painel avançado;
- remove os chips redundantes e o aviso de revisão da tela de Compras;
- mostra uma faixa compacta **Filtros aplicados + Limpar** somente quando filtros avançados estiverem ativos, preservando a busca textual ao limpar;
- destaca discretamente o botão de filtros enquanto houver filtros avançados aplicados;
- exibe nos cards Mobile/PWA o nome do cartão e o final mascarado `•••• 1234`, entre descrição/valor e categoria/data;
- preserva status Pluggy, participantes, layout Desktop e regras financeiras.

**Upgrade 7.12.3 → 7.12.4:** aplicar o ZIP incremental, reiniciar e fechar/reabrir o PWA. Não requer `npm run migrate`, `npm install`, `npm ci` nem alteração de `.env`. Cache `v7.12.4-mobilefilters1`.

### AcerttaPay 7.12.3 — refinamentos de Settings e categorias

- remove placeholders vazios do Perfil que podiam renderizar faixas decorativas sem conteúdo;
- compacta **Receber por Pix**, reduzindo espaço ocioso sem remover campos, resumo ou validações;
- mantém o gerenciador de categorias aberto após renomear/remover, preservando a posição de rolagem da lista;
- mantém POST + redirect como fallback sem JavaScript, com resposta JSON apenas para as mutações em-place;
- não altera banco, regras financeiras, dependências ou `.env`.

**Upgrade 7.12.2 → 7.12.3:** aplicar o ZIP incremental, reiniciar e fechar/reabrir o PWA. Não requer `npm run migrate`, `npm install`, `npm ci` nem alteração de `.env`. Cache `v7.12.3-settingsrefine1`.

### AcerttaPay 7.12.2 — Settings, pilha de modais e paridade de Nova compra

- remove na origem o estilo global que ainda transformava `.op-settings-content` em um grande card, deixando cada seção de Configurações visualmente independente como previsto pelo design system;
- posiciona confirmações globais acima do modal de gerenciamento de categorias e impede que `Esc` feche o gerenciador ao mesmo tempo que a confirmação;
- adota o conteúdo do modal **Nova compra** de `/month` como referência também em `/detalhamento` e `/home`, incluindo textos de ajuda, nomes de campos e descrições de categoria, lançamento individual e recorrência;
- adiciona regressões específicas para a ordem efetiva das camadas, para o wrapper de Settings e para a paridade textual dos três fluxos de Nova compra.

**Upgrade 7.12.1 → 7.12.2:** aplicar o ZIP incremental, reiniciar e fechar/reabrir o PWA. Não requer `npm run migrate`, `npm install`, `npm ci` nem alteração de `.env`. Cache `v7.12.2-settingsstack1`.

### AcerttaPay 7.12.1 — Polimento de modais e Configurações

- redistribui no Desktop a primeira linha do modal **Nova compra**, dando mais espaço ao cartão e reduzindo Data, Valor e Parcelas sem alterar o layout Mobile/PWA;
- faz os rich-selects abertos dentro de modais flutuarem sobre a área rolável, com altura limitada ao viewport, evitando que listas longas empurrem ou escondam o rodapé;
- normaliza os rótulos de campos de modais para caixa de sentença, preservando siglas escritas no template;
- deixa `/settings` alinhado ao design system atual: cabeçalho e explicação no fluxo da página, seguidos por uma superfície dedicada, sem um grande card envolvendo todas as seções;
- reduz **Categorias** em Configurações a um resumo com botão **Gerenciar categorias**; o cadastro completo abre em modal dedicado com rolagem interna;
- adiciona títulos coerentes a Perfil, Alertas, Receber por Pix, Segurança e Pluggy, mantendo todas as regras e persistências existentes.

**Upgrade 7.12.0 → 7.12.1:** aplicar o ZIP incremental, reiniciar e fechar/reabrir o PWA. Não requer `npm run migrate`, `npm install`, `npm ci` nem alteração de `.env`. Cache `v7.12.1-settingsmodal1`.

### AcerttaPay 7.12.0 — Categorias em Configurações e picklists de compras

- remove o gerenciamento administrativo de categorias de `/month` e leva a função para uma seção permanente em `/settings`;
- permite criar, renomear e remover categorias em uma lista limpa, sem o antigo card expansível;
- `Remover` apenas desativa a categoria para novos lançamentos: compras e recorrências antigas preservam a identidade e o nome histórico;
- invalida somente os mapeamentos automáticos Pluggy ligados à categoria removida, sem alterar compras existentes;
- adiciona `seed_key` estável às categorias padrão, permitindo renomeá-las sem que o seed recrie o nome original;
- padroniza os picklists de cartão e categoria em criação/edição/ações relacionadas com o rich-select do design system;
- o cartão mostra bandeira e final quando disponíveis e o seletor de categoria oferece busca e criação rápida;
- mantém o `<select>` nativo oculto como contrato interno, preservando drafts, validação backend, cálculo da primeira fatura e regras financeiras.

**Upgrade 7.11.0 → 7.12.0:** aplicar o ZIP incremental, executar `npm run migrate`, reiniciar e fechar/reabrir o PWA. Sem `npm install`, `npm ci` ou alteração de `.env`. Cache `v7.12.0-categoriesux1`.

### AcerttaPay 7.11.0 — Categorias Pluggy oficiais em português

- passa a usar `categoryId` como identidade estável da categoria bancária, em vez de criar a categoria local diretamente a partir do texto inglês da transação;
- sincroniza `GET /categories` da Pluggy em cache local de 24 horas e usa `descriptionTranslated` como tradução oficial em português;
- reaproveita categorias padrão inequívocas do AcerttaPay (por exemplo: Farmácia, Mercado, Transporte, Combustível, Restaurante, Saúde, Educação, Vestuário, Pets, Casa, Viagem e Lazer);
- quando não há equivalente padrão, cria a categoria com a tradução oficial da Pluggy;
- mantém um mapeamento por usuário entre `categoryId` Pluggy e `purchase_category_id`, preservando renomes/organização local posteriores;
- se a taxonomia oficial estiver temporariamente indisponível, não cria uma categoria nova em inglês: a compra permanece sem categoria automática até uma sincronização futura;
- escolhas manuais já continuam preservadas e não são sobrescritas;
- o reset controlado de Pré-Produção remove os mapeamentos do usuário, mas preserva o catálogo global em cache.

**Upgrade 7.10.0 → 7.11.0:** aplicar o ZIP incremental, executar `npm run migrate`, reiniciar a aplicação e fechar/reabrir o PWA. Não requer `npm install`, `npm ci` ou alteração de `.env`. Cache `v7.11.0-categories1`.

### AcerttaPay 7.10.0 — Atenção persistente e refinamentos de interface

- substitui em `/detalhamento` os chips legados de `Pago`, datas e `Adicionar dia` por metadados financeiros compactos, separando visualmente estado, informação e ação;
- corrige a âncora de **Pontos de atenção** para respeitar a topbar sticky e revelar o card completo ao navegar pelo atalho;
- no Mobile/PWA, **Mais → Aparência** fecha o menu Mais antes de abrir o seletor claro/escuro, evitando overlays concorrentes;
- possíveis duplicidades Pluggy mantêm o aviso imediato existente e passam a receber **no máximo 1 lembrete por dia** enquanto a revisão continuar aberta;
- compras sem pessoas definidas ganham aviso imediato na detecção e **no máximo 1 lembrete diário** até receberem distribuição;
- os lembretes reutilizam o mesmo horário/fuso configurado para a agenda automática do servidor e possuem preferências independentes por usuário;
- as seis novas mensagens ficam na **Central de Mensagens**, permitindo editar título/corpo sem novo pacote;
- a migration aditiva cria apenas o estado mínimo dos avisos persistentes e as duas preferências, sem alterar compras, rateios ou dados Pluggy;
- PWA: caches `v7.10.0-attention1`.

**Upgrade 7.9.0 → 7.10.0:** aplicar o ZIP incremental, executar `npm run migrate`, reiniciar a aplicação e fechar/reabrir o PWA. Não há dependência nova nem alteração de `.env`.

### AcerttaPay 7.9.0 — Competência Pluggy pelo ciclo financeiro real

- trata `operation_type=PAGAMENTO_FATURA` como pagamento antes de avaliar `DEBIT/CREDIT`, impedindo pagamento de fatura de virar compra local;
- para transações `POSTED`, usa a fatura concreta (`bill_id → due_date`) como fonte definitiva da competência;
- para transações `PENDING` comuns, confronta `transaction_date` com os fechamentos reais conhecidos e projeta o próximo ciclo pelo contrato `close_day`/`due_day`;
- para parcelas `PENDING`, usa a família parcelada e âncoras confiáveis para avançar uma competência por parcela, sem confiar no `forecast_month` quando ele contradiz o ciclo;
- famílias com número de parcela duplicado, âncoras conflitantes ou snapshots históricos sem ciclo confiável permanecem para revisão em vez de serem deslocadas silenciosamente;
- `forecast_month` continua armazenado para auditoria, junto com a competência resolvida, sua fonte e confiança;
- a simulação multi-instituição com 3.363 transações reproduziu exatamente seis correções de alta confiança: cinco compras Sam’s Club após o fechamento e a parcela `NOGUEIRA AUTO PEC 08/10` do Carrefour;
- PWA: caches `v7.9.0-competence1`.

**Upgrade 7.8.0 → 7.9.0:** aplicar o ZIP incremental, reiniciar a aplicação e fechar/reabrir o PWA. Não há migration nova, dependência nova ou alteração de `.env`. Para uma reimportação limpa, o reset/limpeza dos dados Pluggy continua sendo uma operação separada e explicitamente autorizada.

### AcerttaPay 7.8.0 — Famílias de parcelas Pluggy e quitação visual

- corrige a identidade persistida das famílias parceladas Pluggy usando conta, final do cartão, total de parcelas, timestamp original da compra e descrição/estabelecimento normalizados;
- consolida, durante a reconciliação do Item, grupos fragmentados apenas quando a família é inequívoca; ocorrências ambíguas ou regras conflitantes permanecem separadas;
- preserva rateios já existentes e reaplica uma regra compatível somente às parcelas da mesma família que ainda não tenham decisão local;
- mantém a regra para parcelas futuras e não pergunta por profundidade quando a parcela atual já é a última (`N/N`);
- adiciona `card_last4` e `purchase_datetime` às tabelas de grupos/membros por migration aditiva;
- em Saídas fixas já marcadas como **Pago**, mantém o dia de vencimento editável, mas remove o tom visual de pendência/alerta do botão;
- PWA: caches `v7.8.0-installments1`.

**Upgrade 7.7.0 → 7.8.0:** aplicar o ZIP incremental, executar `npm run migrate`, reiniciar a aplicação e fechar/reabrir o PWA. Não há dependências novas nem alteração de `.env`. A consolidação das famílias existentes ocorre de forma conservadora na próxima reconciliação/sincronização de cada Item Pluggy.

### AcerttaPay 7.7.0 — Navegação mensal persistente

- move o controle mensal do Desktop para a barra superior nas telas `/detalhamento`, `/month`, `/summary`, `/cards-overview` e `/analytics`;
- usa **Anterior**, **Compras · MM/AAAA** e **Próximo** na mesma rota mensal, removendo controles duplicados dos Heroes;
- replica no Mobile/PWA um seletor mensal compartilhado no topo das mesmas telas, inclusive em paisagem;
- mantém a competência escolhida ao navegar pelo aplicativo: Painel, Compras, Resumo, Cartões e Análises continuam no mesmo mês;
- somente clicar na marca **AcerttaPay** redefine a navegação para o mês corrente;
- exibe **Fechar/Abrir mês** e **Nova compra** lado a lado em celulares tanto em retrato quanto em paisagem;
- inclui `/cards-overview` no contexto mensal persistente e atualiza os caches PWA para `v7.7.0-monthnav1`.

**Instalação:** aplicar o ZIP incremental sobre **7.6.3**, reiniciar a aplicação e fechar/reabrir o PWA. Sem migration, novas dependências ou alteração de `.env`.

### AcerttaPay 7.6.3 — Tipografia do Resumo e nome Pluggy persistente

- padroniza em Desktop a escala tipográfica de **Faturas do período**, **Acertos por pessoa** e **Distribuição por pessoa e cartão**, preservando a composição Mobile/PWA;
- rebalanceia somente as colunas de **Faturas do período** para acomodar a fonte maior sem desfazer o alinhamento entre os dois painéis superiores;
- remove a escala exagerada da coluna **Pessoa** em Distribuição por pessoa e cartão;
- ao vincular uma conta/cartão Pluggy a um cartão local, persiste o nome normalizado da Pluggy em `cards.name`, fazendo o novo nome chegar naturalmente a Resumo, Visão Mensal, detalhamentos, WhatsApp, imagens e demais fluxos que consultam o cartão local;
- a renomeação é atômica com o vínculo e respeita a unicidade de nomes por usuário; desvincular não restaura automaticamente o nome anterior;
- atualiza os caches PWA para `v7.6.3-summaryname1`.

### AcerttaPay 7.6.2 — Refinamentos finais de homologação

- separa estruturalmente em `/month` o título **Lançamentos do período** e a ação **Selecionar em lote** da superfície da tabela;
- usa em `/pluggy/items/:itemId/accounts/:accountId` a mesma grade responsiva de cartões físicos de `/cards`, preservando Tipo, Pessoa, compartilhamento e Detalhes abaixo de cada final;
- simplifica o rodapé de **Possíveis transações repetidas**, removendo o texto auxiliar e mantendo as três ações em uma única linha no Desktop, na ordem: manter, importar/mostrar e sobrescrever;
- atualiza os caches PWA para `v7.6.2-polish2`.

**Instalação:** aplicar o ZIP incremental sobre **7.6.1**, reiniciar a aplicação e fechar/reabrir o PWA. Sem migration, novas dependências ou alteração de `.env`.

### AcerttaPay 7.6.1 — Homologação visual e cartões Pluggy

- remove as últimas faixas de fundo legadas em `/detalhamento` e `/month`;
- ajusta a barra de atalhos de `/people` ao conteúdo em Desktop/tablet;
- amplia `/settings` para a largura útil com reorganização interna dos campos no Desktop, preservando o layout Mobile;
- reutiliza a mesma frente física de cartão de `/cards` nos finais identificados em `/pluggy/items/:itemId/accounts/:accountId`, mantendo Tipo, Pessoa, compartilhamento e Detalhes logo abaixo;
- atualiza os caches PWA para `v7.6.1-polish1`.

**Instalação:** aplicar o ZIP incremental sobre **7.6.0**, reiniciar a aplicação e fechar/reabrir o PWA. Sem migration, novas dependências ou alteração de `.env`.

### AcerttaPay 7.6.0 — Design system unificado

**MINOR visual compatível sobre 7.5.0, sem migration, dependências ou alteração de regras financeiras.** A linguagem visual limpa da interface atual passa a ser o padrão global: títulos de página deixam de funcionar como banners decorativos, seções operacionais usam título/ação fora da superfície de dados quando isso melhora a hierarquia, sombras decorativas são removidas e bordas, raios, espaçamentos, controles e tipografia passam a consumir uma escala comum. Dashboard, Resumo, Compras, Cartões, Analytics, Minha Rede, Configurações, Pluggy/Open Finance, Importação, Compartilhamentos, WhatsApp e Administração compartilham os mesmos primitives visuais; modais, alertas semânticos e o desenho dos cartões bancários preservam tratamento próprio porque comunicam função diferente.

Mobile/PWA/iOS e Desktop continuam sendo interfaces distintas quando o espaço e a navegação exigem isso. Celulares mantêm shell, barra inferior e densidade própria em retrato/paisagem; tablets/2 em 1 e Desktop mantêm o shell Desktop, com mais respiro. A identidade de cores, tipografia, superfícies e controles é comum aos dois modos sem reintroduzir uma interface híbrida.

**Instalação:** aplicar o ZIP incremental sobre **7.5.0**, confirmar `package.json` **7.6.0**, reiniciar a aplicação e fechar/reabrir o PWA para renovar os caches `v7.6.0-design1`. Não requer `npm install`, `npm ci`, `npm run migrate`, alteração de `.env` ou rebuild de frontend. Homologar temas claro/escuro, celular retrato/paisagem, tablet touch e Desktop antes de promover para Produção.

### AcerttaPay 7.5.0 — Duas interfaces e sobrescrita Pluggy em lote

**MINOR compatível sobre 7.4.2, sem migration ou dependências novas.** A seleção de interface deixa de usar `hover` ou ponteiro touch como sinônimo de tipo de aparelho. Celulares permanecem na interface Mobile/PWA ao girar para paisagem, com barra inferior e os componentes atuais; `/detalhamento` e `/cards-overview` recebem composições horizontais próprias. Tablets, iPads e Windows 2 em 1 usam a interface Desktop completa mesmo quando possuem tela touch, com variante compacta para larguras menores. A topbar desktop antiga, o seletor `?desktop=legacy` e os blocos legados de hero/KPIs de `/detalhamento` foram removidos do HTML.

Na revisão de possíveis duplicidades Pluggy, o seletor **Compra existente** deixa de aparecer quando existe apenas um alvo manual compatível. Casos realmente ambíguos continuam exigindo escolha explícita. As ações não destrutivas usam o padrão secundário; **Importar e sobrescrever** e **Importar e sobrescrever todas** usam o padrão destrutivo vermelho e exigem confirmação pelo modal do design system. A ação em lote atua somente em casos do titular com um único alvo manual inequívoco e continua passando por todas as proteções financeiras, auditoria e transação SQLite existentes. Casos compartilhados, ambíguos ou bloqueados permanecem na fila.

**Instalação:** aplicar o ZIP incremental sobre **7.4.2**, confirmar `package.json` **7.5.0**, reiniciar a aplicação e fechar/reabrir o PWA para renovar os caches `v7.5.0-layout1`. Não requer `npm install`, `npm ci`, `npm run migrate`, alteração de `.env` ou rebuild de dependências. Homologar celulares em retrato e paisagem, tablet touch em ambas as orientações, desktop, temas claro/escuro e o fluxo real de duplicidades Pluggy antes de promover para Produção.

### AcerttaPay 7.4.2 — Ações de compartilhamento visíveis no PWA

PATCH de apresentação sobre **7.4.1**, sem migration, dependências ou alterações financeiras. Em `/whatsapp/:year/:month/:personId`, os botões **Resumo**, **Baixar imagem** e **Enviar no WhatsApp** (quando a pessoa possui telefone) aparecem em linhas completas no modo retrato, sem rolagem horizontal oculta. A experiência desktop é preservada. Os atalhos do menu desktop e do menu Mais mobile continuam apontando para a distribuição do Resumo, mas utilizam a descrição neutra **“Imagem e resumo por pessoa”**. O envio automático pelo WhatsApp permanece restrito aos administradores no backend; usuários comuns acessam o resumo e a geração de imagem.

**Instalação:** aplicar ZIP incremental sobre **7.4.1**, reiniciar a aplicação e fechar/reabrir o PWA (cache `v7.4.2-whatsapp1`). Não requer `npm install`, `npm ci`, `npm run migrate`, alteração de `.env` ou rebuild de dependências. Validar em Pre-Prod o envio no PWA vertical, a ausência do botão para pessoa sem telefone e as permissões de usuários comuns.

### AcerttaPay 7.4.1 — Resumo mobile com campos alinhados

PATCH visual sobre a 7.4.0. No Resumo Mobile/PWA, **Faturas do período** apresenta Fatura e Restante lado a lado, seguidos de Vencimento e Pago em duas colunas, com **inputs de mesma altura (44 px)**. A data calculada aparece abaixo do input sem deslocar seu alinhamento; em larguras inferiores a 360 px, os campos editáveis ocupam linhas inteiras para evitar cortes do seletor de data. Em **Acertos por pessoa**, Já entrou e Restante ficam alinhados à direita do card. A composição desktop, os cálculos, o autosave e os dados financeiros permanecem inalterados.

**Instalação:** aplicar ZIP incremental sobre **7.4.0**, reiniciar o processo e fechar/reabrir o PWA (cache `v7.4.1-summary1`). **Não requer** `npm install`, `npm ci`, `npm run migrate`, alterações de `.env` ou rebuild de dependências. Validar em Pre-Prod os inputs e autosave em telas 320/360/390 px e nos temas claro/escuro.

### AcerttaPay 7.4.0 — Compartilhamento por cartão local e sobrescrita segura

**MINOR sobre 7.3.4, com migration aditiva obrigatória.** A central `/pluggy/compartilhamentos` permite convidar um contato vinculado à Minha Rede para compartilhar um **cartão local** específico. A autorização independe do final bancário e da origem da compra: manual, PDF/CSV ou Pluggy. Apenas as compras com rateio positivo para a pessoa são projetadas; o destinatário vê o valor da própria participação, não o valor integral. A autorização de outros cartões da mesma instituição não é presumida.

Ao aceitar o convite, o destinatário escolhe ou cria seu cartão local. Compras cuja **data original** é anterior ou igual ao dia do aceite ficam para revisão, com decisões individuais ou em lote; compras posteriores são projetadas automaticamente. Parcelas de uma mesma compra histórica são tratadas como um grupo: a decisão de importar/ignorar alcança as parcelas presentes e orienta as parcelas futuras. Decisões são independentes do titular. O destinatário pode ignorar, importar mantendo ambas ou importar e sobrescrever uma compra manual compatível. Na sobrescrita, preservam-se o ID local, categoria manual e rateios; em caso de revogação, uma compra manual independente não é apagada. Competências fechadas, vínculos bancários já ativos e casos ambíguos são protegidos.

A revisão de duplicidades Pluggy do titular também oferece **Importar e sobrescrever**, vinculando a transação bancária à compra manual selecionada, sem excluir a compra nem seus rateios. A ação registra auditoria (`pluggy_overwrite_audit`). Não é oferecida para alvos importados de PDF, parcelamentos locais, compras já vinculadas ou períodos fechados.

**Categorias Pluggy:** o fluxo `/pluggy` agora recebe o mesmo resolvedor de categorias da sincronização agendada; reutiliza categorias existentes ou cria novas no pool do usuário. Categorias manuais nunca são sobrescritas. A nova projeção compartilhada usa o pool do destinatário.

**Resumo:** removido definitivamente o bloco redundante “Enviar resumo por pessoa” em Desktop e Mobile/PWA. A geração de imagem e o WhatsApp permanecem na tabela **Distribuição por pessoa e cartão** e nos atalhos de navegação.

**Instalação:** aplicar o ZIP incremental sobre **7.3.4**, executar `npm run migrate`, reiniciar a aplicação e fechar/reabrir o PWA (cache `v7.4.0-share1`). Sem novas dependências, `npm ci`, alterações de `.env` ou rebuild de frontend. O script `reset-pluggy-preprod.js` continua separado; executar seu dry-run e confirmar backup antes de qualquer limpeza. O reset não remove cartões locais ou credenciais e recusa exclusão quando há compartilhamentos locais ativos dependentes das compras Pluggy.

**Homologação prioritária:** convite/aceite em duas contas, compra manual/PDF/Pluggy, alteração e retirada de rateio, histórico parcelado, três decisões de duplicidade, categoria Pluggy e PWA claro/escuro. Não promover para Produção antes de validar com dados reais em Pré-Produção.

### Correção Pluggy 7.3.4 — migração entre Items e reset controlado de Pré-Produção

PATCH sobre a 7.3.3, com migration aditiva de índices (`idx_pluggy_financial_bank_identity` e `idx_txn_duplicate_lookup`) e sem dependências novas. Quando uma conexão do Dashboard é substituída por outra do Passaporte, a identidade bancária é verificada por **usuário + Account ID + Transaction ID**, inclusive entre Items diferentes. Se o Item antigo já foi removido e os dados financeiros locais coincidem, o vínculo é transferido atomicamente para a nova conexão, preservando a compra original, os rateios, a categoria e o histórico; um evento `item_migrated` registra a operação. Quando o Item antigo ainda está cadastrado, os dados divergem ou há dependências de compartilhamento/parcelamento, a importação fica retida para revisão, sem criar outra compra. Exclusões manuais anteriores permanecem suprimidas.

**Reset de Pré-Produção (independente da aplicação):** `scripts/reset-pluggy-preprod.js` executa apenas simulação por padrão e exige backup SQLite consistente e confirmação explícita para aplicar. Apaga os registros e compras **originados no Pluggy** do usuário, incluindo snapshots, vínculos, políticas, grupos de parcelamento, duplicidades e projeções derivadas. Preserva **Client ID/Secret criptografado, cartões locais/manuais, compras manuais/PDF/CSV, pessoas, categorias e configurações**. Não exclui automaticamente nenhum cartão da tabela `cards`, pois esses cartões são cadastrados localmente e podem ser compartilhados por compras manuais. Para compartilhamentos com outros usuários exige `--include-shared` após inspeção.

```bash
# Pare a aplicação/worker antes de executar. Dry-run (não altera nada):
node scripts/reset-pluggy-preprod.js --db /opt/cartoes-jp-app/data/app.db --user-id 1

# Depois de conferir as contagens e ter certeza de que é Pre-Prod:
node scripts/reset-pluggy-preprod.js --db /opt/cartoes-jp-app/data/app.db --user-id 1 \
  --apply --preprod --confirm RESET-PLUGGY-1 \
  --backup /opt/cartoes-jp-app/data/app-backup-pre-reset-734.db
```

O backup indicado deve ter um nome novo, em diretório existente. A execução aborta se houver sincronização ativa, guardas financeiras, referências desconhecidas ou compartilhamentos com outros usuários sem confirmação específica. Após o reset, reinicie a aplicação, confirme as credenciais e refaça os vínculos dos Items e contas com os cartões locais antes de reimportar.

**Upgrade 7.3.3 → 7.3.4:** aplicar ZIP incremental, executar **`npm run migrate`**, reiniciar o processo e validar importação/duplicidades Pluggy. Cache PWA `v7.3.4-pluggy1`. Sem `npm install`, `npm ci` ou alteração de `.env` por esta atualização.

### Refinamentos 7.3.3 — Resumo, Compras, Pluggy e Passkey no PWA

PATCH sobre 7.3.2, sem migrations ou mudanças financeiras. No Resumo, os títulos das planilhas passam a ser **Faturas do período** e **Acertos por pessoa**, com cabeçalhos de tabelas em caixa normal. As larguras do desktop permanecem intactas; os cartões editáveis do Resumo mobile agora têm uma grade explícita para evitar cortes em vencimento, fatura, pagamento e restante. Em Compras (`/month`), os cabeçalhos da tabela seguem a mesma tipografia, e a tabela ocupa toda a superfície sem a moldura/gradiente antigo. Os filtros rich-select e `select` no tema escuro usam os tokens do rebrand. Na lista Pluggy, o card inteiro permanece clicável, com uma seta fixa à direita em vez do botão redundante "Gerenciar".

No PWA instalado, quando há Passkey cadastrada e o bloqueio por PIN está disponível, o aplicativo tenta **uma única vez** iniciar a autenticação WebAuthn ao abrir a tela de bloqueio. Navegadores podem exigir gesto do usuário e recusar a abertura automática; nesse caso, o botão Passkey e o PIN permanecem disponíveis. A tentativa automática não roda em aba comum, em recuperação, com cooldown ou se o usuário já iniciou o PIN. Nenhum fluxo de validação no servidor foi alterado. Homologar em Android PWA com Passkey real e confirmar os fallbacks.

**Upgrade 7.3.2 → 7.3.3:** aplicar ZIP incremental, reiniciar o processo e fechar/reabrir o PWA para renovar o cache `v7.3.3-polish1`. Sem `npm install`, `npm ci`, migration, alteração de `.env` ou rebuild de dependências.

### Unificação visual 7.3.2 — superfícies e tema escuro

A versão 7.3.2 é um PATCH visual sobre a 7.3.1. A linguagem Executivo Claro/Escuro passa a ser usada em todos os templates e nos componentes criados pelo JavaScript, por meio de três famílias de tokens (`ap-neutral`, `ap-accent`, `ap-positive`) definidas em `views/partials/theme-palette.ejs`. As páginas independentes de login, setup, PIN e privacidade compartilham a mesma paleta.

O CSS original recebeu migração direta de superfícies e fundos azul-marinho para neutros verde-petróleo. A camada `public/rebrand.css` passou a definir os componentes semânticos de **Pontos de atenção, Entradas, Saídas, Conta rápida e Anotações do mês**, com cabeçalhos claros, ações consistentes, campos editáveis e layout responsivo. Permanecem as cores de alerta/erro e as cores identificadoras dos cartões/bancos quando necessárias.

**Upgrade 7.3.1 → 7.3.2:** aplicar o ZIP incremental, reiniciar a aplicação e fechar/reabrir o PWA para atualizar o cache `v7.3.2-theme1`. Sem `npm install`, `npm ci`, migration, mudança de `.env` ou rebuild de dependências. Homologar tema claro/escuro, formulários e modais nas telas `/detalhamento`, `/geral`, `/summary`, `/month`, importação, configurações e Pluggy.

### Refinamentos 7.3.1 — Home, Resumo, marca e responsividade

A versão 7.3.1 é um PATCH visual sobre a 7.3.0. Na Home (Desktop/Mobile/PWA), **Compras recentes** lista apenas transações com `allocations.share_cents > 0` para a pessoa titular logada e mostra **o valor da sua parte**, não o valor integral da compra. A seleção continua obedecendo à competência efetiva e à ordem cronológica já existentes.

No Desktop, o painel "Painel do mês / Painel financeiro" foi retirado da composição e os controles de Fechar/Abrir mês, Nova compra e navegação mensal foram integrados à **Visão financeira do mês**. A partir da 7.4.0, o bloco redundante "Enviar resumo por pessoa" foi removido de Desktop e Mobile/PWA; as ações de imagem/WhatsApp permanecem na tabela **Distribuição por pessoa e cartão**.

No Resumo mobile, os campos de vencimento, pagamento e totais agora cabem na tela, e a distribuição detalhada por pessoa/cartão permite rolagem horizontal com indicação visual e primeira coluna fixa. Em Análises, **Evolução — Gastos mês a mês** inicia em **12 meses**, mantendo as opções 3/6/12 e sem alterar a média de 6 meses.

A carteira original do AcerttaPay foi recuperada e adaptada ao verde-petróleo, preservando coroa e moeda douradas. `brand-mark.svg`, `logo.png`, favicons, ícones PWA e Apple foram atualizados. Botões principais legados azuis/ciano/verde foram harmonizados com a paleta do aplicativo, preservando ações destrutivas, alertas e secundárias.

**Upgrade 7.3.0 → 7.3.1:** aplicar o ZIP incremental sobre 7.3.0, reiniciar a aplicação e fechar/reabrir o PWA para ativar o cache `v7.3.1-polish1`. Não há migration, alteração de `.env` ou dependências novas. Homologar as telas de Resumo, distribuição horizontal e ações financeiras em Desktop/Mobile.

### Rebrand Executivo Claro 7.3.0 - Desktop e Mobile/PWA

A versao 7.3.0 amplia a identidade Executivo Claro para toda a interface, sem alterar regras financeiras, schema ou integracoes. O shell desktop passa a utilizar barra lateral clara com navegacao agrupada e barra superior contextual; as telas reutilizam um design system de superficies, botoes, campos, tabelas e alertas em `public/rebrand.css`. O painel desktop exibe a mesma visao financeira completa da Home mobile e mantem os controles existentes de receitas, despesas, notas, competencias e fechamento. A tela de faturas mensais (`/cards-overview/:year/:month`) tambem ganha apresentacao desktop.

O compartilhamento de imagem e WhatsApp permanece em `/whatsapp/:year/:month/:personId` e fica acessível em **Resumo > Distribuição por pessoa e cartão**, pela barra lateral desktop e pelo menu **Mais** do Mobile/PWA. As permissoes originais de envio continuam valendo. O modo offline foi redesenhado, preservando a ultima pagina visitada e a indicacao de rascunhos locais. Login, configuracao inicial, bloqueio por PIN e politica de privacidade tambem recebem a nova identidade. Tablets/telas touch usam a navegacao compacta. Os icones PWA passam a usar a nova marca geometrica em verde-petroleo. O `manifest.json` inicia na Home (`/`).

**Upgrade incremental 7.2.1 -> 7.3.0:** aplicar os arquivos do ZIP sobre a 7.2.1, reiniciar a aplicacao e fechar/reabrir o PWA para renovar o cache `v7.3.0-rebrand1`. Nao ha `npm install`, `npm ci`, migration, alteracao de `.env` ou rebuild de dependencias por causa desta versao. Validar Desktop e Mobile/PWA em Pre-Producao antes de promover para Producao.

### Refinamento da Home Mobile/PWA 7.2.1

A Home móvel agora começa por **Visão financeira do mês**: o valor principal é o **saldo previsto** (`entradas - despesas fora dos cartões - sua parte nos cartões`), acompanhado por **Entradas**, **Despesas do mês**, **Cartões · sua parte** e **Total comprometido**. O progresso **Pago/Restante** continua disponível, mas explicitamente identificado como acompanhamento dos cartões, sem ser confundido com o saldo financeiro. Os cálculos existentes do desktop foram reutilizados, sem novas regras, migrations ou alteração no banco. O botão de privacidade do novo bloco permite ocultar os valores financeiros na Home.

### Experiência Mobile/PWA 7.2.0

A camada móvel foi reorganizada para priorizar acompanhamento diário e reduzir a sensação de “desktop comprimido”. No PWA, a navegação principal passa a ser **Início · Compras · Cartões · Resumo · Mais**. O destino **Cartões** apresenta a visão mensal das faturas; o cadastro técnico dos cartões permanece em **Mais → Gerenciar cartões**. Visão Mensal, Minha Rede, Análises, Pluggy, Importar e Configurações ficam concentrados em **Mais**, sem remover funcionalidades.

A Home móvel prioriza o saldo previsto, as entradas, as despesas do mês, a parte do usuário nos cartões, o total comprometido e o progresso pago/restante dos cartões, seguidos pelas faturas e compras recentes. Compras e Resumo mantêm as mesmas regras e ações do backend, mas usam hierarquia e densidade próprias para telas pequenas. O desktop preserva sua navegação lateral e sua organização atual.

O AcerttaPay pode ser instalado como app em dispositivos compatíveis e já conta com:

- `manifest.json`;
- ícones para instalação;
- `service worker`;
- modo `standalone`;
- página offline amigável para quando a conexão dá uma escapada.

> A proposta do offline aqui é de **modo sobrevivência inteligente**: manter o app elegante e informativo quando a internet cair, sem fingir que fluxos críticos online continuam funcionando normalmente.

---

<a id="rotas-principais"></a>
## 🧭 Rotas principais

| Área | Rota | Função |
|---|---|---|
| Home | `/` | redireciona para a experiência autenticada |
| Visão Mensal | `/geral` | competências, cartões e navegação mensal principal |
| Gestão mensal | `/month/:year/:month` | lançamentos da competência |
| Resumo | `/summary/:year/:month` | fechamento consolidado por pessoa e cartão |
| Cartões do período | `/cards-overview/:year/:month` | visão móvel mensal de faturas e progresso dos cartões |
| Detalhamento | `/detalhamento/:year/:month` | visão ampliada do mês |
| Análises | `/analytics/:year/:month` | evolução de gastos, categorias, cartões e fluxo |
| Pessoas | `/people` | cadastro e vínculos |
| Cartões | `/cards` | cadastro e manutenção dos cartões |
| Pluggy | `/pluggy` | instituições, cartões, importação bancária, revisão e compartilhamentos |
| Conta Bancária | `/bank-account` | saldos, fluxo, extrato e contas BANK ativadas pelo usuário |
| Transações Pluggy | `/pluggy/items/:itemId/transacoes` | transações da instituição, filtros e estado de importação |
| Diagnóstico Pluggy | `/pluggy/items/:itemId/diagnostico` | conferência técnica de sincronizações e transações |
| Webhook Pluggy | `POST /webhooks/pluggy` | recebimento autenticado de eventos do Passaporte Pluggy |
| Importação | `/import` | upload e processamento de CSV/PDF |
| Administração | `/admin` | central de configurações e manutenção |

---

## 🔔 Push notifications

Se as chaves VAPID estiverem configuradas, o projeto já suporta notificações push web.

Além disso, a central `/admin` separa o tema em três camadas para evitar confusão:
- **infraestrutura push web** (`VAPID_*`);
- **agenda compartilhada** dos alertas automáticos (`CARD_DUE_PUSH_TIMEZONE`, `CARD_DUE_PUSH_HOUR`, `CARD_DUE_PUSH_MINUTE`, `CARD_DUE_PUSH_CHECK_INTERVAL_MINUTES`);
- **rotinas automáticas com toggle próprio** para fatura, datas do mês e datas combinadas.

### Gerar chaves

```bash
node generate-vapid.js
```

### Requisitos práticos
- HTTPS em produção;
- permissão de notificação concedida;
- VAPID configurado corretamente.

---

## 💬 Compartilhamento e WhatsApp

### `/share`
- usa a Web Share API quando disponível;
- faz fallback para download da imagem;
- gera imagem completa com situação do pagamento, valores pago/pendente, total, Pix e compras do período;
- funciona bem como ponto de compartilhamento rápido no celular.

### `/whatsapp`
- disponível apenas para administradores;
- envia imagem + mensagem pelo backend;
- depende da configuração correta da Evolution API.

---

<a id="deploy"></a>
## 📦 Deploy

O projeto já possui um `ecosystem.config.js` pronto para uso com PM2.

```bash
pm2 start ecosystem.config.js
```

### Scripts úteis

```bash
npm start
npm run migrate
npm test
npm run verify:deployment
npm run seed
```

### Categorização histórica da Pluggy (7.1.0)

Após aplicar `npm run migrate`, sincronize novamente as conexões Pluggy para preencher `category`/`categoryId` no snapshot local. Para compras Pluggy antigas que ainda estejam sem categoria, revise primeiro o backfill em modo seguro:

```bash
npm run pluggy:backfill-categories
npm run pluggy:backfill-categories -- --apply
```

O script só preenche compras cujo `purchase_category_id` ainda seja `NULL`; categorias escolhidas manualmente não são substituídas. Transações sem categoria na própria Pluggy permanecem sem categoria.

Guias de implantação consolidados:

- `docs/deployment/FULL_INSTALL.md` — instalação do zero / nova referência GitHub;
- `docs/deployment/PREPROD_UPGRADE.md` — atualização do Pre-Prod para a referência consolidada 7.12.1.

---

<a id="boas-praticas-de-seguranca"></a>
## 🛡️ Boas práticas de segurança

- não versione `.env`, banco real, backups exportados ou arquivos com credenciais;
- use um `SESSION_SECRET` longo e realmente aleatório;
- mantenha Google OAuth, push e integrações administrativas restritos ao que for necessário;
- prefira HTTPS em qualquer ambiente acessível externamente;
- antes de atualizar em produção, faça backup do banco e valide migrações em ambiente de desenvolvimento.

---

## 🗺️ Roadmap natural do produto

Evoluções que combinam com o AcerttaPay:

- auditoria de ações sensíveis;
- regras automáticas por estabelecimento/descrição;
- orçamento vs realizado;
- autenticação reforçada com passkeys ou biometria quando fizer sentido;
- relatórios visuais mais executivos para compartilhamento.

---

## 🤝 Contribuição

Se este repositório for mantido em equipe, vale ouro seguir uma linha simples:

- PRs pequenos e focados;
- descrição clara de impacto em banco, rotas e UI;
- atenção redobrada com histórico financeiro e integridade dos dados;
- qualquer mudança em fluxo crítico deve ser validada em mobile e desktop.

---

<a id="licenca"></a>
## 📄 Licença

Este projeto está sob a licença **MIT**. Veja o arquivo [LICENSE](LICENSE).

---

<div align="center">
  Controle financeiro com clareza, segurança e respeito às responsabilidades de cada pessoa.
</div>


### AcerttaPay 8.0.22 — Cartões e atalho Nova compra no Desktop

**Upgrade 8.0.21 → 8.0.22:** a página `/cards-overview` remove apenas o card redundante **Resumo do período** e recebe quatro atalhos na ordem **Gerenciar Cartões**, **Compras**, **Resumo** e **Análises**, com dimensões compactas do padrão de `/geral`. Permanecem o total de faturas, pagamentos e a listagem de cartões. Na página `/month`, **Nova compra** passa para a esquerda de **Selecionar em lote**, sobre a tabela, exclusivamente no Desktop. O Mobile/PWA de Compras permanece inalterado. Não houve mudança financeira nem migration. Reabrir o PWA após reiniciar o Node/PM2 para carregar `v8.0.22-cards-overview1`. Consulte `docs/releases/8.0.22.md`.


## v8.0.69 — Compras (`/month`)

Reorganiza a apresentacao de Compras por competencia com indicadores financeiros no topo, recorrencias com acesso ao gerenciamento existente, filtros completos e tabela integral compacta, no Desktop e Mobile/PWA. Nao modifica endpoints, regras de competencia, autorizacoes, rateios ou persistencia.

Indicadores reutilizam os totais de `/summary` (periodo integral, sem depender dos filtros da tabela): Fatura do periodo, Minha parte = total dos cartoes menos rateios de terceiros, A receber = rateios de terceiros ainda nao pagos. Os valores sao calculados em centavos no service `src/services/monthPageKpis.service.js`.

Novo CSS em `public/month-concept.css`, mantido isolado a pagina. Recorrencias, edicao, selecao em lote, novo lancamento, importacao e exportacao seguem as mesmas rotas e controles.

---

## Histórico cronológico detalhado de atualizações (arquivo de referência)

<details>
<summary>Expandir histórico técnico e notas de versões anteriores</summary>

## Atualizacao 8.0.78 - Filtros temporarios de Compras e refinamentos Desktop

PATCH **8.0.77 -> 8.0.78**. Em `/month`, os filtros e a ordenacao acompanham as trocas de competencia via barra superior Desktop e Mobile/PWA. A busca rapida preserva os filtros nao editados; sair de Compras encerra o contexto, inclusive ao retornar pelo historico do navegador, sem afetar links explicitos que chegam filtrados de outras areas. Remove a contagem duplicada junto ao titulo e aplica espacamento discreto entre Valor, Status e Distribuicao no Desktop. Contagem da area de filtros, funcoes financeiras, UI Mobile e validacoes anteriores preservadas. Sem migration, dependencias ou mudancas em banco/`.env`. Cache `v8.0.78-month-filter-context1`. Reiniciar Node/PM2 e reabrir PWA. Ver `docs/releases/8.0.78.md`.

## Atualizacao 8.0.77 - Animacao de verificacao e acesso confirmado no bloqueio

PATCH **8.0.76 -> 8.0.77**. A tela `/lock` exibe uma animacao discreta enquanto verifica PIN/Passkey e so anuncia `Acesso liberado` apos resposta positiva do servidor. Navega sem atraso fixo para o destino anterior. Preserva PIN configuravel (4 a 6 digitos), bloqueio/cooldown, recuperacao Google, erros e sessao expirada; no envio de PIN sem suporte a `fetch` mantem a rota tradicional. Transicao responsiva com temas claro/escuro e movimento reduzido. Sem migrations, banco, dependencias ou alteracoes financeiras. Cache `v8.0.77-pin-unlock-transition1`; reiniciar Node/PM2, reabrir PWA e validar em Pre-Producao. Detalhes em `docs/releases/8.0.77.md`.

## Atualizacao 8.0.76 - Central de Alertas PWA em tela inteira e switch compacto

PATCH **8.0.75 -> 8.0.76**. Corrige a Central de Alertas PWA para ocupar o viewport desde o topo, cobrindo a pagina e a navegacao inferiores. Remove os offsets calculados a partir da barra superior e do menu, que deixavam a pagina antiga visivel. O switch permanece no cabecalho com geometria fixa de 39 x 23 px, sem empurrar o titulo. Preserva safe-area, filtros, exclusao por gesto, controle push por navegador e fluxo de fechamento. Desktop intacto; sem migrations, novas dependencias ou alteracoes financeiras. Cache `v8.0.76-notification-pwa-fullscreen1`.

## Atualizacao 8.0.75 - Push direto, filtros PWA e exclusao individual

PATCH **8.0.74 -> 8.0.75**. Corrige a regressao do controle push na Central de Alertas: Desktop e Mobile/PWA exibem o mesmo interruptor de Configuracoes no cabecalho, substituindo a engrenagem. O PWA tem apenas **Todas**, **Nao lidas** e **Marcar todas como lidas**; o Desktop preserva **Acoes** e **Limpar lidas**. No PWA, deslizar um aviso para a esquerda revela **Excluir**; o gesto sozinho nao apaga nada. A exclusao individual exige toque, sessao autenticada e token CSRF e remove exclusivamente a notificacao pertencente ao usuario, sem alterar a compra ou a pendencia relacionada. A preferencia push permanece por aparelho e notificacoes internas seguem independentes. Sem migrations, dependencias ou mudancas financeiras. Cache `v8.0.75-notification-swipe1`; reiniciar Node/PM2 e reabrir o PWA. Testes automatizados nao substituem homologacao em dispositivo real. Documentacao: `docs/releases/8.0.75.md`.

## Atualizacao 8.0.74 - Central de Alertas Desktop e Mobile/PWA

PATCH **8.0.73 -> 8.0.74**. A Central de Alertas usa o conceito aprovado: painel lateral compacto no Desktop e apresentacao de tela na area util Mobile/PWA, preservando cabecalho e navegacao reais. As notificacoes sao agrupadas por data, diferenciam lidas/nao lidas, exibem icones por categoria e oferecem os filtros **Todas**, **Nao lidas** e **Acoes**. O Desktop tem interruptor de push para este navegador; no PWA as preferencias ficam em `/settings#alerts`. Permanecem as acoes de marcar como lidas, limpar lidas e resolver a navegacao contextual no servidor antes de abrir uma notificacao. Nao altera regras financeiras, Pluggy, banco, migracoes, autenticacao ou dependencias. Cache `v8.0.74-notifications-redesign1`; reiniciar Node/PM2 e reabrir PWA. Homologacao funcional pendente em Pre-Producao. Documentacao em `docs/releases/8.0.74.md`.

## Atualizacao 8.0.73 - Centralizacao da selecao em lote em Compras

PATCH **8.0.72 -> 8.0.73**, exclusivo de UI no Desktop de `/month`. A barra flutuante **Selecao em lote** passa a se centralizar na area de trabalho a direita da barra lateral, respeitando tambem a largura menor do shell em tablets/2-em-1. Os indicadores de selecao em cada compra ficam verticalmente centralizados na propria linha, inclusive em compras sem participantes. Permanecem as acoes de Participantes, Categoria, Mover Fatura, Enviar compras, Excluir e Cancelar, sem modificar regras de permissoes, selecao, rateios ou dados. No Mobile/PWA, disposicao e interacoes preservadas. Sem migrations, novas dependencias ou mudanca de `.env`. Cache `v8.0.73-month-batch-alignment1`; reiniciar Node/PM2 e reabrir o PWA. Homologacao visual pendente em Pre-Producao. Veja `docs/releases/8.0.73.md`.

## Atualizacao 8.0.72 - Correcoes do tema Mobile, alertas sem pessoa e retorno apos PIN

PATCH **8.0.71 -> 8.0.72**. O menu **Mais** do Mobile/PWA alterna diretamente entre modo claro e escuro com icones de sol/lua e sem painel flutuante. Compras sem pessoa passam a aguardar pelo menos **24h desde a criacao** para o primeiro alerta, com no minimo 24h entre avisos e novo prazo se a pendencia for encerrada e reaberta. No bloqueio por PIN/Passkey, o navegador preserva a URL, os filtros e a ancora da aba; chamadas assincronas nao substituem o retorno por rotas tecnicas ou paginas de outras abas. Sem migrations, novas dependencias ou mudanca financeira. Cache `v8.0.72-pin-theme-attention1`; reiniciar Node/PM2 e fechar/reabrir PWA. Avaliacao em Pre-Producao pendente. Detalhes em `docs/releases/8.0.72.md`.

## Atualizacao 8.0.71 - Compras compactas no Mobile/PWA

PATCH **8.0.70 -> 8.0.71**. A pagina `/month` apresenta os tres valores financeiros em uma unica linha no Mobile/PWA, com titulos legiveis e centavos preservados. O atalho de recorrencias passa a exibir somente titulo, contagens e Gerenciar (modal e acoes intactos); o seletor de competencia duplicado foi removido, mantendo o controle global. A experiencia Desktop e os contratos financeiros nao mudaram. Sem migration, nova dependencia, banco real ou `.env`. Cache `v8.0.71-month-mobile-compact1`; reiniciar Node/PM2 e fechar/reabrir PWA. Homologacao pendente. Detalhes em `docs/releases/8.0.71.md`.

## Atualizacao 8.0.70 - Refinamentos de Compras no Desktop

PATCH **8.0.69 -> 8.0.70**. A pagina `/month` deixa de duplicar o seletor de mes da barra superior, remove o icone do carrinho no titulo e abre com os nove filtros recolhidos no Desktop. A tabela exibe as bandeiras reais da tela `/cards` pelo ID do cartao (inclusive vinculacoes Pluggy e historicos), alinha nomes longos e nomeia a ultima coluna **Distribuicao**. O Mobile/PWA conserva o seu seletor de competencia e seu fluxo de filtros. Sem mudancas financeiras, no banco, em migrations, `.env` ou dependencias. Cache PWA `v8.0.70-month-desktop-polish1`, reiniciar Node/PM2 e reabrir PWA. Homologacao em Pre-Producao pendente. Detalhes em `docs/releases/8.0.70.md`.

## Atualizacao 8.0.69 - Conceito de Compras

PATCH **8.0.68 -> 8.0.69**. Compras recebeu tres indicadores financeiros, resumo compacto de recorrencias, nove filtros e oito colunas preservadas, com adaptacao Mobile/PWA e regras financeiras existentes. Cache `v8.0.69-month-concept1`. Detalhes em `docs/releases/8.0.69.md`.

## Atualizacao 8.0.68 - Telas auxiliares de Setup, Diagnostico, Offline e Erro

PATCH **8.0.67 -> 8.0.68**. Renovadas quatro interfaces ainda pendentes no inventario UI/UX, preservando todas as funcoes e contratos reais:

- `/setup`: Google OAuth (Client ID, Client Secret e callback) e primeiro administrador (nome e email) em duas secoes compactas com explicacao curta sobre callback. Formulario continua enviando via POST `/setup`; o Client Secret salvo nao volta ao navegador e um campo vazio preserva a credencial preexistente no servidor. Nao muda autenticacao nem permissoes.
- `/pluggy/items/:itemId/diagnostico`: resumo da fonte, datas, consentimento, verificacao manual, contas, finais de cartoes, status, tabela completa de transacoes/filtros, faturas e consultas em uma estrutura mais compacta. Mesmo CSRF e endpoint de verificacao. Rota tecnica, nao fluxo comum.
- `/offline.html`: estado sem internet, tentar novamente, ultima pagina e ultimo acesso quando disponiveis, rascunho local em leitura e aviso de que nenhuma operacao financeira offline e confirmada. Preserva cache/service worker e dados locais.
- `error.ejs`: visual coeso com alerta, mensagem dinamica e retorno seguro ao app, sem alterar fluxo de erros e tratamento da resposta.

Os estilos estao isolados em `public/final-screens.css` e na propria pagina offline autocontida, sem empilhar estilos antigos. Atualizacao de cache PWA: `v8.0.68-final-aux-views1`. Sem migrations, mudanca de banco, novas dependencias ou alteracoes de `.env`. O PATCH deve ser aplicado apenas sobre a 8.0.67 consolidada; reiniciar Node/PM2 e reabrir PWA. Testes e limites em `docs/releases/8.0.68.md`.

## Atualizacao 8.0.67 - Acesso e desbloqueio fiéis aos conceitos aprovados

PATCH **8.0.66 -> 8.0.67**. `/login` e `/lock` ganharam apresentações próprias e consistentes com o conceito aprovado: painel com ondas discretas, logo original, contraste claro/escuro e adaptação Desktop/Mobile/PWA. O Login conserva exclusivamente a autenticação Google e o link da Política de Privacidade. O Bloqueio mostra foto/nome do usuário, PIN conforme configuração (4 a 6 dígitos), Passkey quando disponível, detalhes de cooldown, opção de revelar PIN, recuperação por Google e saída da conta em **Outras opções**. A etapa de recuperação de PIN também recebeu a mesma identidade visual. Nenhum endpoint, regra de sessão, passkey, PIN, finanças, banco ou `.env` foi alterado. Sem nova dependência ou migration. Novo CSS isolado `public/auth-access.css`, cache PWA `v8.0.67-access-gate1`; reiniciar Node/PM2 e reabrir PWA. A homologação real de OAuth, PIN, passkeys, recuperação e PWA deve ocorrer em Pré-Produção. Detalhes em `docs/releases/8.0.67.md`.

## Atualizacao 8.0.66 - Notificacoes contextuais e links seguros

PATCH **8.0.65 -> 8.0.66**. A Central de Alertas valida em tempo de abertura as permissoes, a existencia e o estado atual de cada recurso, evitando links expirados para duplicidades, contestacoes e reenvios resolvidos. Avisos informativos (compra retirada, reenvio respondido) ficam sem seta/acao, mas permanecem legiveis e podem ser marcados como lidos. O Service Worker passa a abrir o ID persistido da notificacao em vez do href historico, com compatibilidade para pushes antigos. Casos de Pluggy, PDF, amizade e compra sem pessoa tambem possuem validacao contextual. Alguns retornos antigos para `/month` foram substituidos por destinos validos. Nenhuma notificacao existente foi excluida, nem foram alterados banco, decisoes financeiras ou credenciais. Cache PWA `v8.0.66-contextual-notifications1`. Detalhes em `docs/releases/8.0.66.md`.

## Atualizacao 8.0.65 - Contestacao e reenvio em Pontos de atencao e retorno seguro

PATCH **8.0.64 -> 8.0.65**. Em `/detalhamento`, a secao existente **Pontos de atencao** passa a mostrar contestações para o titular e reenvios para o destinatario, contando **grupos** pendentes em todas as competencias, com botao Revisar para as sanfonas ja existentes. Alerta de duplicidades e demais avisos preservados. Nas tres telas de decisao, **Voltar** retorna a origem interna validada; ao avancar entre pendencias a origem e preservada, e o fallback usa Detalhamento ou `/` em vez de `/month` inexistente. Nao houve alteracoes nas decisoes financeiras, permissoes, CSRF ou banco. Cache PWA `v8.0.65-sharing-attention-return1`, reiniciar PM2 e reabrir PWA. Detalhes em `docs/releases/8.0.65.md`.

## Atualizacao 8.0.64 - Contestacao e reenvio em grupos compactos

PATCH **8.0.63 -> 8.0.64**. As telas `/sharing/contests/:groupId` e `/sharing/resends/:groupId` reproduzem a experiencia aprovada em cards de revisao por **GRUPO**, com foto do contato (foto local, perfil vinculado quando autorizado, iniciais), resumo de competencia/cartao e linhas de compras. Quando existirem varios grupos pendentes do usuario, sao exibidos em **duas colunas no Desktop >=1180px e uma no Mobile/PWA**, com sanfonas individuais. A URL da notificacao abre o grupo selecionado primeiro. As decisoes continuam por grupo, sempre por POST protegido por CSRF e autorizado pelo service existente; fechar a sanfona nao toma nenhuma decisao. Apos responder com sucesso, abre a proxima pendencia; erros mantem o grupo visivel. Nenhuma regra financeira, migration, nova dependencia ou `.env` foi alterada. Cache PWA `v8.0.64-sharing-group-decisions1`; reiniciar Node/PM2 e reabrir PWA apos instalar. Ver `docs/releases/8.0.64.md`.

## Atualizacao 8.0.63 - Duplicidades compactas e escolha explicita

PATCH **8.0.62 -> 8.0.63**. Em `/sharing/duplicates/:id`, mostra **dois cards por linha no Desktop** (um por linha no Mobile/PWA) mantendo as sanfonas e a decisao individual. A area **Possivel compra existente** e somente leitura enquanto nenhuma substituicao estiver sendo realizada: nao existe bolinha verde pre-marcada. Ao escolher **Substituir manual**, uma unica candidata elegivel e identificada por texto e exige confirmacao; se houver varias candidatas manuais elegiveis, o usuario precisa selecionar explicitamente qual substituir antes de confirmar. `Manter existente` e `Mostrar ambas` mantem os contratos financeiros. Sem mudancas de servico, banco, migrations, permissoes ou dependencias. Cache `v8.0.63-sharing-duplicates-grid1`. Documentacao: `docs/releases/8.0.63.md`.

## Atualizacao 8.0.62 - Duplicidades em Pontos de atencao

PATCH **8.0.61 -> 8.0.62**. Adiciona um aviso condicional em **Pontos de atencao** de `/detalhamento` para compras recebidas com possivel duplicidade pendente. O indicador conta exclusivamente projecoes `duplicate_pending` do destinatario autenticado, em **todas as competencias**, e o botao **Revisar** abre a primeira pendencia em `/sharing/duplicates/:id`, onde a pagina de sanfonas da 8.0.61 permite revisar todas as demais individualmente. O aviso desaparece apos as decisoes e aparece tambem no indicador mobile de pontos de atencao. Mantidas a aparencia atual da pagina, os demais alertas e a separacao em relacao a duplicidades Pluggy. As telas `/sharing/contests` e `/sharing/resends` nao foram alteradas porque a decisao delas e por grupo, nao por compra. Nenhuma regra financeira, migration, dependencia ou configuracao mudou. Cache PWA `v8.0.62-dashboard-share-duplicate-attention1`. Detalhes e testes em `docs/releases/8.0.62.md`.

## Atualizacao 8.0.61 - Revisao de compras duplicadas por sanfonas

PATCH **8.0.60 -> 8.0.61**. Moderniza exclusivamente `/sharing/duplicates/:id` conforme o conceito aprovado para uma ou varias compras pendentes: lista compacta de sanfonas, comparacao contextual, foto do contato remetente (foto local -> conta vinculada em amizade ativa -> iniciais) e tres decisoes preservadas por compra. A URL da notificacao abre primeiro a duplicidade correspondente, e cada resposta retorna a proxima pendente sem mudar as regras de negocio. Substituir manual e oferecido somente quando existir candidata manual elegivel, exige selecao e confirmacao. Backend preserva verificacao de destinatario e CSRF, centavos e integridade dos rateios. Layout claro/escuro, Desktop/Mobile/PWA; sem novas dependencias, migration, configuracao de ambiente ou alteracao de dados. Cache PWA `v8.0.61-sharing-duplicates-accordion1`. Testes adicionais e limitacoes em `docs/releases/8.0.61.md`.

## Atualizacao 8.0.60 - Captura fiel do recibo compartilhado

PATCH **8.0.59 -> 8.0.60**. As paginas `/share` e `/whatsapp` agora tentam primeiro a captura do recibo usando a renderizacao HTML nativa do navegador em SVG `foreignObject` autocontido, preservando layout, selo de pagamento, detalhes Pix, QR e extrato. Diferentemente do `html2canvas`, o caminho nativo utiliza o mesmo motor de layout do navegador. Se o navegador nao suportar a tecnica ou recusar o PNG, a implementacao anterior com `html2canvas` permanece como fallback automatico. A paleta clara nao segue o tema, e a exportacao continua em PNG de alta resolucao: largura-base 860 px, 2x nas listas habituais; listas longas seguem a politica de escala/limite de pixels existente. Sem novas dependencias, migrations, ajustes financeiros ou mudancas nos endpoints. Testes reais de renderizacao nativa executados no Chromium, incluindo PNGs de 7, 74 e 0 compras e comparacao entre temas. Em Pre-Producao, homologar o download e envio reais pelo WhatsApp, principalmente no iOS/Safari. Cache PWA `v8.0.60-share-native-capture1`. Detalhes em `docs/releases/8.0.60.md`.

## Atualização 8.0.59 — Fidelidade da imagem compartilhada

PATCH **8.0.58 → 8.0.59**. Corrige a estabilidade do texto e dos ícones pequenos durante a geração de imagens PNG do resumo em `/share` e `/whatsapp`, principalmente selo de pagamento, dados de Pix e extrato. Fixa caixas tipográficas e alinhamentos, elimina animações da cópia usada por `html2canvas` e captura com contexto de viewport Desktop para evitar influência da largura do celular. **Mantém resolução alta**: base de 860 px, escala 2× nas listas habituais (PNG de 1720 px de largura); apenas imagens excepcionalmente extensas podem ter escala reduzida pelo limite de segurança de pixels que já existia. Preservados centavos, valores, Pix/QR, contratos de compartilhamento e cores claras fixas em qualquer tema. Sem migrations, dependências, alterações financeiras ou `.env`. Reiniciar Node/PM2 e reabrir PWA para cache `v8.0.59-share-whatsapp-capture1`. Homologação com PNG real de `html2canvas` e WhatsApp em Pré-Produção pendente. Detalhes em `docs/releases/8.0.59.md`.

## Atualização 8.0.58 — Resumo compartilhado / WhatsApp

PATCH **8.0.57 → 8.0.58**. Reproduz no recibo compartilhado de `/share` e `/whatsapp` a imagem financeira aprovada: marca, destinatário, competência, destaque de Falta pagar, Total do período, Já pago, status, Pix com QR e chave quando configurados, e compras em extrato. O **mesmo componente** alimenta a prévia e o PNG; cores claras são fixas, independentemente do tema do aplicativo. O seletor de ordenação e a organização das ações externas foram padronizados. Preservados centavos, ordem, parcelas, rateios, pagamentos, chamadas WhatsApp, QR e todos os contratos existentes. Sem migration, dependência, `.env` ou alteração financeira. Reiniciar Node/PM2, reabrir PWA para cache `v8.0.58-share-whatsapp-receipt1`. **Validação com dados reais em Pré-Produção pendente.** Detalhes em `docs/releases/8.0.58.md`.

## Atualização 8.0.57 — Central de Mensagens no padrão de UI/UX

PATCH **8.0.56 → 8.0.57**. Aplica os refinamentos aprovados em `/admin/messages` sem reconstruir o fluxo funcional: botões superiores compactos (Exportar CSV / Limpar filtros), remoção do retorno redundante, filtros com listboxes do design system, eliminação de chips decorativos, separação da importação CSV e apresentação discreta dos status. Preservados todos os endpoints, permissões, edições, placeholders, prévias, push e importação em lote. Sem migration, nova dependência, alteração financeira, `.env` ou rebuild. Cache `v8.0.57-admin-messages-polish1`; reiniciar Node/PM2 e reabrir PWA. **Não homologado em Pré-Produção.** Ver `docs/releases/8.0.57.md`.

## Atualização 8.0.56 — Exportação de mensagens visível no Desktop

PATCH **8.0.55 → 8.0.56**. Corrige o compartilhamento indevido de regras Desktop de `/admin` com a Central de Mensagens `/admin/messages`, restaurando o grupo de ações que inclui **Exportar CSV**, **Limpar filtros** e **Voltar para administração**. Os cards estatísticos continuam compactados no Desktop como antes. O botão **Ver prévia do lote** passa a se chamar **Conferir importação**, sem executar a gravação; **Aplicar lote** permanece como confirmação posterior. Rotas, permissões, dados e regras financeiras inalterados. Sem migration, dependências novas, `.env` ou rebuild. Cache PWA `v8.0.56-admin-messages-export1`; reiniciar Node/PM2 e fechar/reabrir PWA. Homologação em Pré-Produção pendente. Ver `docs/releases/8.0.56.md`.

## Atualização 8.0.55 — Administração integralmente redesenhada (homologação pendente)

PATCH **8.0.54 → 8.0.55**, baseado no protótipo navegável de `/admin` aprovado. A nova apresentação substitui integralmente os componentes visuais legados da área administrativa: visão geral, acessos, oito grupos de configurações (55 campos), painel SMTP, rotinas push, backup/restauração, Google Drive e manutenção SQLite; `/admin/messages` permanece independente e acessível. Preservados endpoints, autorizações, dados e regras financeiras. Os secrets são mascarados no HTML e mantidos ao salvar com campo vazio. Incluídos os cinco refinamentos de Pix enfileirados (listas, dicas por tipo, Cidade sem seletor e alinhamento de Nome). Sem migration, nova dependência ou `.env`. Cache PWA `v8.0.55-admin-prototype1`; reiniciar Node/PM2 e reabrir o PWA. **Entrega para Pré-Produção, ainda não homologada.** Detalhes em `docs/releases/8.0.55.md`.

## Atualização 8.0.54 — Receber por Pix compacto e alinhado ao tema (pendente de homologação)

PATCH **8.0.53 → 8.0.54**. Em `/settings#pix`, os cinco valores são exibidos como linhas informativas, **sem aparência de textbox fora da edição**. Lápis individuais abrem os campos no próprio lugar, e os seletores Tipo de chave/Estado utilizam o rich-select já existente com menu flutuante adaptado a telas estreitas. O painel foi compactado em duas colunas no Desktop e uma coluna no Mobile, reunindo resumo da configuração salva e botão **Salvar Pix** no rodapé. Mantidos `POST /settings/pix`, salvamento conjunto, validações e máscara da chave no resumo. Sem migration, dependências ou mudança de `.env`. Cache PWA: `v8.0.54-settings-pix-compact1`. Reiniciar Node/PM2 e reabrir o PWA. **Homologação em Pré-Produção pendente.** Detalhes em `docs/releases/8.0.54.md`.

## Atualização 8.0.53 — Alinhamento inline e edição por lápis no Pix (pendente de homologação)

PATCH **8.0.52 → 8.0.53** para `/settings`: editores de Perfil/Categorias mantidos na posição original do valor/nome (sem quebrar para a linha seguinte), vermelho mais escuro para push desativado, edição contextual dos cinco campos do Pix por lápis com Confirmar/Cancelar e listboxes Tipo de chave/Estado iguais ao rich-select de Segurança. O Pix continua sendo salvo integralmente pelo botão **Salvar Pix**, após confirmação local de cada campo, preservando validação backend. Sem migrations, dependências novas ou `.env`. Cache `v8.0.53-settings-final-alignment1`. Reiniciar Node/PM2 e reabrir PWA. Homologação pendente. Detalhes em `docs/releases/8.0.53.md`.

## Atualização 8.0.52 — Edições inline, controles padronizados e tutorial Pluggy (pendente de homologação)

PATCH **8.0.51 → 8.0.52** exclusivo para `/settings`. Edição inline de nome, e-mail, País/Telefone (DDI), renomeação de categorias sem modal, prévia circular de foto fiel ao protótipo, interruptores corrigidos em Alertas/Pix/Pluggy, status real Ativado/Desativado de push, tempo de PIN com listbox padrão `/import` e limpeza confirmada/desfazível de secrets. O modal Pluggy inclui tutorial curto sobre criação de secret do header, obtenção de `whsec_` e rotação. Backend preserva as validações e passa a suportar a atualização assíncrona de um único campo de identidade sem sobrescrever os demais. Sem migrations, dependências novas, alteração financeira ou `.env`. Cache `v8.0.52-settings-inline1`; reiniciar Node/PM2 e reabrir PWA. Homologação com dados reais ainda pendente; detalhes em `docs/releases/8.0.52.md`.

## Atualização 8.0.51 — /settings fiel ao protótipo aprovado (pendente de homologação)

A versão 8.0.50 não foi homologada. Este PATCH substitui **a apresentação de todas as seções e modais de `/settings`** pelo conceito aprovado (`AcerttaPay_Settings_Prototipo_Navegavel(2).zip`): Visão geral, Perfil, Minha Rede, Alertas, Categorias, Pix, Segurança e Pluggy. A capa e os fluxos internos usam a mesma geometria, controles, títulos e hierarquia visual, com integração ao tema e à navegação reais do AcerttaPay. A exceção do Perfil usa lápis individual para editar nome, e-mail e telefone.

- Os parciais e modais visuais antigos não são mais renderizados em `/settings`; os endpoints e validações do backend são preservados.
- Edição contextual real de perfil, recorte/foto, alertas, categorias, Pix, PIN, passkeys, credenciais e webhook Pluggy. Secrets e PIN não são injetados no HTML.
- PATCH **8.0.50 → 8.0.51**; **sem migration, alteração financeira, `.env` ou nova dependência**. Cache PWA `v8.0.51-settings-fidelity1`.
- Reiniciar Node/PM2 e fechar/reabrir o PWA após aplicar o incremental. **Pré-Produção pendente de homologação real**; ver `docs/releases/8.0.51.md` para testes, limitações e rollback.

## Atualização 8.0.50 — Configurações alinhadas integralmente ao protótipo aprovado

- **Correção da entrega 8.0.49:** `/settings` agora aplica o conceito compacto em **todas as seções**, não apenas na tela inicial: Perfil, Minha Rede, Alertas, Categorias, Pix, Segurança e Pluggy.
- **Perfil:** lápis individual para nome, e-mail e telefone. O formulário original continua responsável pela validação/salvamento; os demais valores são preservados durante a edição.
- **Alertas:** preferências em linhas com interruptores; botão de permissão push e salvamento existentes preservados.
- **Categorias:** lista compacta e operações abrir, editar, remover no gerenciador existente, com atualização em-place e histórico preservado.
- **Pix:** formulário compacto com todos os campos, estado, ativação e valores ocultos originais mantidos.
- **Segurança:** PIN, bloqueio automático e passkeys em painéis compactos; operações e confirmações originais preservadas.
- **Pluggy:** credenciais e webhook em painéis compactos; rotação de segredos sob demanda, confirmação explícita para remoção e permissões intactas.
- **Escopo:** somente UI/UX e testes da apresentação. Nenhum cálculo financeiro, migration, API ou novo armazenamento.
- **Implantação:** PATCH incremental **8.0.49 → 8.0.50**, cache `v8.0.50-settings-prototype-complete1`; reiniciar Node/PM2 e reabrir PWA. Requer validação real em Pré-Produção.

## Atualização 8.0.49 — Configurações sociais e ajustes finais de Pluggy

- **/settings:** nova central compacta aprovada, com identidade da conta, busca por configuração, grupos temáticos e navegação contextual. Cada seção só é exibida ao ser aberta. Perfil, foto/recorte, alertas, categorias, Pix, PIN, passkeys, credenciais e webhooks continuam usando os formulários e as validações existentes.
- **Mobile/PWA:** mesma experiência adaptada à largura disponível, com barra inferior existente e proteção de área segura. Temas claro/escuro preservados.
- **Pluggy:** seletor de seção sem texto redundante "Seção"; ações Gerenciar vínculos e Salvar configuração alinhadas à direita, inclusive no Mobile/PWA.
- Não altera o modelo financeiro, migrations, autenticação, permissões, CSRF, contratos Pluggy, dependências nem `.env`. PATCH 8.0.48 → 8.0.49. Cache `v8.0.49-settings-social1`. Reiniciar Node/PM2 e fechar/reabrir o PWA após atualização. Homologação com dados reais permanece necessária.

## Atualização 8.0.48 — Botões compactos em Pluggy

Corrige a 8.0.47 no card **Atualização da conexão**: ações Verificar agora e Remover instituição compactas e alinhadas à direita no Desktop, lado a lado no Mobile/PWA. O controle Pausar/Retomar por ícone, a navegação contextual e as operações Pluggy permanecem inalterados. PATCH 8.0.47 → 8.0.48, sem migração ou dependências novas. Cache `v8.0.48-pluggy-sync-actions1`.

## Atualização 8.0.47 — Navegação de instituições no Mobile/PWA

- Nas páginas internas de instituição Pluggy, a navegação horizontal de abas foi substituída, em telas estreitas, por um seletor de seção que apresenta todas as cinco áreas sem rolagem lateral.
- A navegação Desktop permanece inalterada. Todas as URLs diretas, troca de conteúdo via GET, fallback e funções financeiras foram preservadas.
- No card Atualização da conexão, Pausar/Retomar passa a ser um controle de ícone no cabeçalho, e Verificar agora/Remover instituição ficam alinhados, sem modificar suas operações.
- PATCH incremental **8.0.46 → 8.0.47**. Reiniciar Node/PM2 e reabrir o PWA. Cache `v8.0.47-pluggy-mobile-section1`.

## Atualização 8.0.46 — Busca e filtros alinhados no Open Finance

- **/pluggy:** busca e filtros de instituições passam a compartilhar a mesma largura, sem desalinhamento entre os controles.
- Desktop: quatro filtros em uma única linha, com larguras uniformes. Smartphones/PWA: grade simétrica de duas colunas, inclusive em 320 px, com alvos de toque de 44 px.
- Buscas, estados, rótulos, acessibilidade, ações e cards das instituições preservados. Sem alteração financeira, migration, novas dependências ou modificação de endpoints.
- PATCH incremental **8.0.45 → 8.0.46**, aplicar exclusivamente sobre a 8.0.45 consolidada; reiniciar Node/PM2 e reabrir PWA. Cache `v8.0.46-pluggy-filter-grid1`.

---

## Atualização 8.0.45 — Picklists de Importação e reconciliação Pluggy

- **/import:** removidos os quatro chips informativos do cabeçalho. Cartão, Mês e Ano dos formulários CSV/PDF e o seletor de quantidade de linhas na revisão de duplicidades passaram a usar `op-rich-select` sem alterar os valores dos formulários.
- **/pluggy/compartilhamentos:** o seletor Período do modal Reconciliar compras passou ao mesmo componente. Foco e estado desabilitado seguem o modal, mantendo a prévia, confirmação, regras e requisições de negócio.
- Só apresentação: sem alterações financeiras, novas migrations, integrações, campos ou dependências. Cache `v8.0.45-import-picklists1`; reiniciar Node/PM2 e reabrir o PWA. Aplicar exclusivamente sobre a 8.0.44 consolidada.

---

## Atualização 8.0.44 - Importação automática sem prévia manual

- Na aba Importação do Pluggy, a política Automático exibe apenas a configuração e as demais pendências/operações pertinentes. Os cards **Resumo encontrado** e **Revisar transações** ficam exclusivos dos modos **Manual** e **Com revisão**.
- Quando Automático está configurado, a rota não calcula `previewer.preview()` nem `finance.summary()` para montar esses dois cards. A execução automática e a reconciliação de duplicidades permanecem nos serviços existentes, sem alterar cálculos, persistência ou regras de negócio.
- A aba Transações continua disponível para conferência; alertas de duplicidades, pendências de reconciliação e restauração de exclusões permanecem acessíveis em seus controles originais.
- Cache PWA `v8.0.44-pluggy-auto-review1`. Sem migration, `.env` ou dependências novas. Reiniciar Node e reabrir PWA após aplicar.

## Atualização 8.0.43 — Pluggy: navegação responsiva e textos essenciais

A área Pluggy teve removidas três explicações redundantes na gestão de finais de cartões (mantendo um rótulo funcional para Adicionar novo cartão) e o contador “X instituições exibidas” da lista principal, preservando as escolhas, filtros e regras financeiras. A navegação por abas da instituição agora solicita somente o conteúdo necessário por GET autenticado: Importação, Transações e Visão geral possuem respostas HTML parciais. Links diretos continuam servindo a página inteira.

Em consultas mais longas, aparece uma indicação discreta junto à aba. Se uma resposta falhar ou exceder o limite de espera, a navegação tradicional é usada. As consultas permanecem sem cache para evitar dados financeiros desatualizados. O cabeçalho `Server-Timing` informa apenas a duração do processamento de dados da rota, sem conteúdo financeiro. Não há alteração de SQL, integrações, formulários POST, permissões, migrations ou persistência.

**PATCH 8.0.42 → 8.0.43**, aplicável exclusivamente sobre a 8.0.42 consolidada. Sem dependências novas, alteração de `.env` ou migration; reiniciar Node/PM2 e reabrir o PWA. Cache `v8.0.43-pluggy-tab-fragments1`. Homologação com dados Pluggy em Pré-Produção continua necessária. Ver `docs/releases/8.0.43.md`.

---

## Atualização 8.0.42 — Cartões Pluggy sem sobreposição na gestão de finais

Corrige a distribuição visual dos cartões em `/pluggy/items/:itemId/accounts/:accountId`: chip centralizado, numeração completa abaixo dele, titular e bandeira separados no rodapé, inclusive quando a grade é compacta. Usa o mesmo componente de `/cards`, adaptando proporcionalmente o conteúdo somente nas prévias de Pluggy e evitando colunas estreitas demais. Não altera `/cards`, `/geral`, decisões de Tipo/Pessoa, CSRF, regras de vínculo ou qualquer dado financeiro.

**PATCH 8.0.41 → 8.0.42**, aplicar somente sobre 8.0.41 consolidada. Sem migration, dependências novas ou `.env`; reiniciar Node/PM2 e fechar/reabrir PWA. Cache `v8.0.42-pluggy-card-layout1`. Validação em Pré-Produção ainda necessária. Veja `docs/releases/8.0.42.md`.

---

## Atualização 8.0.41 — Abas reais no Pluggy e cartões compactos

A barra de navegação da instituição agora troca o conteúdo da mesma tela entre **Visão geral**, **Cartões e vínculos**, **Importação**, **Transações** e **Histórico**. A Visão geral permanece apenas com Atualização da conexão e Conta bancária. As rotas diretas, formulários POST e operações Pluggy continuam funcionando; a troca de abas usa GET e possui fallback por navegação tradicional. O editor da instituição permanece acessível em todas as abas.

O hub mostra **três cards de instituições por linha no Desktop amplo** e reduz a quantidade nas telas menores. Os cartões de gestão de vínculos usam dimensões compactas, alinhadas a `/cards`, sem perder logotipos e controles. Foram removidos o bloco redundante Proteções mantidas em Compartilhamentos e os três chips do cabeçalho de instituição, **sem modificar as proteções reais**.

**PATCH 8.0.40 → 8.0.41**, para aplicar somente sobre a 8.0.40 consolidada. Sem migrações, novas dependências, mudanças em `.env` ou alterações das regras financeiras. Reiniciar Node/PM2 e reabrir PWA após o deploy; novo cache `v8.0.41-pluggy-tabs-compact1`. Fluxos reais e compatibilidade Mobile/Tablet/Desktop exigem homologação na Pré-Produção. Ver `docs/releases/8.0.41.md`.

---

## Atualização 8.0.40 — Integração fiel do protótipo Open Finance (todas as rotas `/pluggy`)

Corrige as lacunas de fidelidade da versão 8.0.39: a experiência aprovada foi aplicada em **todo** o fluxo Open Finance, não apenas na lista de instituições. Entrada, detalhe de instituição, cartões/vínculos por conta, política e revisão de importação, transações, histórico, compartilhamentos, reconciliação e revisão de duplicidades usam agora a mesma hierarquia e o design system responsivo, com temas claro/escuro. As telas técnicas de diagnóstico permanecem acessíveis separadamente, com acabamento visual consistente.

O gerenciamento de vínculos passa a usar os logotipos originais das instituições, transparentes, e bandeiras **ampliadas**, inclusive nas frentes dos cartões dos finais detectados. O chip e a numeração utilizam o modo de cartão já aprovado em `/cards` e `/geral`. Na área de compartilhamentos, as regras são contextualizadas e há uma explicação das proteções de autorizações; o modal de reconciliação mantém a operação em duas etapas (prévia, confirmação) e todos os tratamentos de erro e bloqueio já existentes. No histórico, as consultas recentes podem ser lidas diretamente, sem abrir o diagnóstico técnico.

**Contrato de estabilidade:** nenhuma rota, serviço, repository, migration, política financeira, regra de compartilhamento, ação destrutiva, token ou dados do Pluggy foi alterado. Sem novas dependências e sem alterações no `.env`. PATCH **8.0.39 → 8.0.40**, instalar exclusivamente sobre a 8.0.39 consolidada; revisar o diff, commit/push, `git pull`, reiniciar Node/PM2 e fechar/reabrir o PWA. Cache `v8.0.40-pluggy-full-prototype1`. Testes e limites estão detalhados em `docs/releases/8.0.40.md`. A homologação visual/funcional com dados reais em Pré-Produção continua indispensável.

---

## Atualização 8.0.39 — Open Finance renovado (`/pluggy`)

Reformulação visual da área Pluggy/Open Finance conforme o protótipo aprovado. Removida a faixa de três contadores globais. Cards de instituições com logotipo original, sem fundo artificial, busca e filtros locais (conectadas, atenção e desativadas). Visão de saúde da integração e atalhos de compartilhamentos/configurações preservados. Inclusão de navegação contextual para os fluxos existentes de cartões/vínculos, importação, transações e histórico, nos temas claro/escuro e em Desktop/Mobile/PWA. Formulários, rotas, CSRF, autorizações, sincronização, banco e regras financeiras permanecem intactos. O visual do protótipo é integrado ao shell do aplicativo, sem simulações de dados. **PATCH 8.0.38 → 8.0.39**. Cache `v8.0.39-pluggy-openfinance1`. Reiniciar Node/PM2 e reabrir PWA. Ver `docs/releases/8.0.39.md`.

---

## Atualização 8.0.38 — Geometria do chip e limpeza do cabeçalho

Nas frentes de cartão de `/cards` e na seção **Cartões do mês** de `/geral`, o chip voltou a ocupar o eixo horizontal central do cartão (50% de sua altura), com os números posicionados abaixo e espaçamento positivo antes do titular. A correção usa o modo `op-credit-card-front--enlarged-logos` já aprovado, mantendo a transparência e o tamanho das imagens institucionais e das bandeiras. Ajustes responsivos protegem o texto do titular e a marca Pluggy em 320–390 px, tablets e Desktop; a tela técnica Pluggy permanece com a apresentação anterior.

O cabeçalho Desktop compartilhado de todas as rotas deixa de exibir **“Seu espaço / [nome da página]”**. O título abaixo permanece e fica centralizado verticalmente na mesma barra, sem deslocar os controles de competência, notificações, tema e perfil. O cabeçalho Mobile/PWA já não possuía essa linha e não foi modificado. Sem alterações em cálculos, permissões, banco, migrations, `.env` ou dependências. **PATCH 8.0.37 → 8.0.38**. Validação: 677/679 testes aprovados (1 falha preexistente por ausência de `ejs`, 1 ignorado), 11/11 testes focados, 5/6 verificadores oficiais (pendência preexistente em script Pluggy), 14 combinações de cartão e 6 do cabeçalho em Chromium. Cache PWA `v8.0.38-card-chip-header1`; reiniciar Node/PM2 e reabrir o PWA após instalar. Ver `docs/releases/8.0.38.md`.

## Atualização 8.0.37 — Ícones de instituições e bandeiras dos cartões

Em `/cards` e na seção **Cartões do mês** de `/geral`, o logotipo da instituição vinculada ao Pluggy deixa de receber fundo branco, padding e sombra da caixa. A imagem original permanece íntegra e é exibida sobre o gradiente do cartão. Os ícones da instituição e da bandeira passam a ocupar aproximadamente **o dobro de sua dimensão visual anterior**, com tamanhos ajustados por largura para preservar o cartão e seus dados. A bandeira continua com fundo transparente; nomes de titulares podem quebrar linha em celulares estreitos para não serem encobertos.

O ajuste utiliza o mesmo componente EJS, mas é ativado somente nessas duas páginas. A tela técnica `/pluggy/items/.../accounts/...`, demais telas, edição de cartões, dados financeiros e vínculos Pluggy não foram alterados. Se o arquivo recebido da instituição tiver pixels brancos incorporados, o CSS não os remove. Não há migrations, alterações de `.env`, dependências novas ou mudança de banco. **PATCH 8.0.36 → 8.0.37**. Validação: 671/673 testes aprovados (1 falha preexistente e 1 ignorado), 16/16 testes focados, 5/6 verificadores oficiais, prévia Chromium em 10 cenários. Cache PWA `v8.0.37-card-logos2x1`; reiniciar Node/PM2 e reabrir o PWA. Ver `docs/releases/8.0.37.md`.

## Atualização 8.0.36 — Pesquisa de categorias e retrato no PWA de smartphones

No `op-rich-select`, o campo de pesquisa fica em uma área fixa, separada da lista rolável. As opções não podem mais aparecer por cima ou por trás da busca, inclusive no menu flutuante de Categoria do formulário global **Nova compra**. O comportamento de seleção, pesquisa, criação de categorias e os demais controles permanece intacto.

No **PWA instalado em smartphones compatíveis**, o aplicativo solicita orientação retrato por meio da Screen Orientation API. **Tablets e dispositivos 2-em-1 mantêm orientação livre**, inclusive horizontal, assim como abas do navegador e Desktop. O `manifest.json` continua sem orientação fixa, pois ela afetaria todos os dispositivos; no iOS ou em navegadores sem suporte, a tentativa falha sem bloquear a navegação. Exige homologação real em Android e iOS. Não há mudanças em dados financeiros ou backend.

PATCH **8.0.35 → 8.0.36**, sem migration nem dependências novas. Cache PWA `v8.0.36-listbox-portrait1`; reiniciar Node/PM2 e fechar/reabrir o PWA. Veja `docs/releases/8.0.36.md`.

## Atualização 8.0.35 — Listboxes do formulário global Nova compra

O cadastro Mobile/PWA aberto pelo botão `+` reutiliza agora o **mesmo componente `op-rich-select`** usado em `/month` e `/detalhamento` nos campos **Cartão** e **Categoria**. Preserva os campos HTML originais, o salvamento assíncrono, botões, demais inputs, tema, navegação e regras financeiras. O seletor de categoria oferece pesquisa quando há mais de seis opções, mantém "Sem categoria" e "Nova categoria" e atualiza a seleção visível após carregamento da API ou restauração do rascunho. Menus flutuantes fecham junto com o modal; a apresentação dos listboxes não depende de resets fornecidos pelo Tailwind CDN.

PATCH sobre **8.0.34**. Não há migrations, novas dependências, alteração em `.env`, no manifesto PWA, no banco ou no backend financeiro. Cache PWA: `v8.0.35-global-rich-select1`. Reiniciar Node/PM2 e fechar/reabrir o PWA para atualizar CSS e JS. Mais detalhes em `docs/releases/8.0.35.md`.

## Atualização 8.0.34 — Acabamento de navegação Mobile e cabeçalho de ponta a ponta

PATCH visual sobre a **baseline consolidada 8.0.33**, sem reabrir as nove telas de UI/UX já concluídas. No Mobile/PWA, o fundo translúcido (50%, blur 5px) da barra inferior começa 4 px abaixo, sem mover o botão + ou os quatro destinos. O recorte circular agora está centrado no botão e tem raio de 39 px para melhorar o respiro.

O cabeçalho pinta a largura completa da tela (o efeito de cor deixa de estar no contêiner interno), com cantos retos, ícone do AcerttaPay ampliado para 40 px e espaçamento entre notificações e perfil ampliado para 14 px (compactado proporcionalmente nas telas de até 355 px). A interface Desktop/tablet, o cadastro de compras e as regras financeiras permanecem inalterados. A cor preta fixa do PWA Android foi preservada; a integração Edge-to-Edge continua dependendo do Chrome.

Sem migrations, instalação de dependências, alterações no banco ou `.env`. Cache PWA: `v8.0.34-mobile-nav-header-polish1`. Aplicar sobre 8.0.33, reiniciar Node/PM2 e fechar/reabrir o PWA. Detalhes em `docs/releases/8.0.34.md`.

## Atualização 8.0.33 — Preto fixo no PWA Android e navegação Mobile translúcida

Aplicada **diretamente à baseline 8.0.31**, sem incluir o patch 8.0.32 descartado. O manifesto solicita `theme_color: #000000` ao Android para que a faixa nativa do PWA permaneça preta; a metatag da página mantém essa solicitação apenas no PWA Android instalado, enquanto o Chrome normal e o iOS continuam atualizando a cor por tema. A aparência nativa depende do Chrome/WebAPK e exige homologação nos aparelhos reais.

Na barra inferior do telefone, os cantos superiores ficam retos, a superfície cobre a largura inteira e recebe fundo de 50% de opacidade com desfoque de 5px, **sem reduzir a opacidade de ícones ou textos**. O indicador da opção ativa desce 8px sem deslocar os ícones, o botão global + ou os alvos de toque. Não altera tablet, Desktop, regras financeiras, compartilhamentos ou cadastro.

Sem migrations, alteração no banco, dependências ou `.env`. Cache PWA `v8.0.33-fixed-black-glass-nav1`. Reiniciar Node/PM2 e fechar/reabrir o PWA; a cor nativa poderá depender da atualização do WebAPK. Detalhes em `docs/releases/8.0.33.md`.

## Atualização 8.0.31 — Encaixe inferior da barra Mobile/PWA

Corrige apenas o acabamento da barra de navegação Mobile/PWA: remove a folga inferior que deixava conteúdo das páginas visível sob a barra e estende a superfície até o limite inferior da área segura. A borda superior arredondada e o recorte circular central, os cinco controles, a cor, o botão + e os comportamentos de navegação/cadastro permanecem intactos. A área do gesto do sistema operacional é respeitada com preenchimento `safe-area-inset-bottom` interno. Corrige a faixa estreita nos cantos laterais inferiores sem afetar Desktop/tablet.

Sem migrations, dependências, alterações de `.env` ou dados. Cache PWA: `v8.0.31-bottom-nav-safe-area1`. Reiniciar Node/PM2 e reabrir o PWA. Detalhes em `docs/releases/8.0.31.md`.

## Atualização 8.0.30 — Nova compra global no Mobile/PWA

A barra inferior do **Mobile/PWA** agora reproduz o conceito aprovado: **Painel · Compras · + · Cartões · Mais**, com botão verde elevado no centro, encaixado em recorte circular, e menu Mais com reticências verticais. Resumo e Conta Bancária permanecem acessíveis pelo menu Mais quando disponíveis. Tablet e Desktop mantêm a navegação existente.

O botão central abre **um único formulário global**, em qualquer tela autenticada, sem replicar o modal em cada página. Os cartões e categorias ativos são carregados apenas quando o formulário é aberto. Preserva data, valor, descrição, competência sugerida por fechamento/vencimento, parcelas, recorrências, categoria e atribuição ao próprio usuário. O backend continua aplicando todas as validações de cartão, competência fechada e permissões.

O cadastro global é enviado por **POST assíncrono** à mesma rota `/txn/manual`, com resposta JSON para este fluxo. Ao salvar, o usuário permanece na página e recebe uma confirmação discreta. O cadastro Desktop continua com seu redirecionamento tradicional. Os outros botões locais de Nova compra são ocultados somente no Mobile/PWA. Rascunhos offline são preservados; não há reenvio automático em situação de resposta incerta.

Sem migration, dependências ou alterações de `.env`; cache PWA `v8.0.30-mobile-global-purchase1`. Reiniciar Node/PM2 e fechar/reabrir PWA na instalação. Veja `docs/releases/8.0.30.md`.

## Atualização 8.0.29 — Perfis compactos, recado inline e fotos sem recarregar

A tela `/people` mantém seu tema e navegação, mas exibe uma **grade responsiva de até seis contatos por linha** no Desktop e até dois no Mobile/PWA (em 320 px, uma coluna quando necessário). A foto, o vínculo, o Recado rápido autorizado e todos os controles de contato permanecem disponíveis.

O **Recado rápido** passa a ser editado diretamente no card Meu perfil, por lápis discreto, com ações Salvar/Cancelar e contador de até 60 caracteres; quando vazio, mostra **Adicionar recado**. Não há modal nem prévia. Dados pessoais e foto de perfil próprio continuam em Configurações, sem atalho duplicado.

O modal **Editar contato** utiliza cabeçalho e campos mais claros. A foto enviada com recorte é atualizada imediatamente no avatar do modal e no card do contato sem recarregar; a remoção também atualiza o fallback (foto da amizade quando disponível ou iniciais). Campos do formulário ainda não salvos não são descartados por ações de foto; falhas de envio mostram erro no próprio modal.

Os endpoints existentes e as regras de amizade, segurança, rateio e finanças permanecem preservados. Sem migration, dependências ou mudanças em `.env`. Cache `v8.0.29-people-inline-photo1`. Testar e homologar em Pré-Produção. Veja `docs/releases/8.0.29.md`.

## Atualização 8.0.28 — Minha Rede, visual social compacto

A página `/people` foi reorganizada em **Meu perfil**, **Convites** (somente quando houver) e **Pessoas da sua rede**. No Desktop, os contatos aparecem em duas colunas; no Mobile/PWA, em lista única, sem chips e descrições redundantes. Busca por nome, telefone e e-mail, filtros por relacionamento, avatares, foto de contato e menu com **todas as operações existentes** permanecem disponíveis.

O botão **Editar perfil** abre um modal com **Recado rápido**, opcional (até 60 caracteres), contagem e prévia; nome, dados e foto continuam editáveis em Configurações por link dedicado. O seletor legado **Seu status por aqui** foi descontinuado sem remover seu campo do SQLite; a visualização dos amigos usa somente o recado e respeita a amizade ativa. Nenhum relacionamento, permissão, compartilhamento ou dado financeiro foi alterado. Não há migrations nem novas dependências. Cache `v8.0.28-people-social1`.

A versão exige validação funcional e visual em Pré-Produção antes de homologação. Veja `docs/releases/8.0.28.md`.

## Atualização 8.0.27 — Tabela de Fluxo e alinhamento de Gastos

Em `/analytics`, o histórico da aba **Fluxo** segue o padrão visual da tabela de lançamentos de `/month` (cabeçalho suave, divisórias, tipografia e valores alinhados). Na aba **Gastos**, o espaçamento entre títulos e painéis foi compactado e as duas superfícies permanecem alinhadas no Desktop. O Mobile/PWA conserva os cartões adaptados para valores completos. Não altera dados, filtros, cálculos ou rotas; sem migration. Veja `docs/releases/8.0.27.md`.

## Atualização 8.0.26 — Cabeçalhos externos nos gráficos de Análises

Em `/analytics`, os títulos e subtítulos dos gráficos e painéis analíticos das quatro abas passam a ficar **fora dos contêineres de fundo**, seguindo o padrão existente em Conta bancária. Os controles de período, seleção de cartões e links foram preservados, assim como os dados, a navegação Desktop/Mobile/PWA e os cálculos. Não há migrations ou alterações de dependências. Mais detalhes em `docs/releases/8.0.26.md`.

## Atualização 8.0.25 — Refinamento compacto de Análises

Visão Geral, Cartões e Fluxo de `/analytics` foram compactadas conforme conceito aprovado. Visão Geral mantém 12 meses sem rolagem lateral no Desktop e deixa de repetir a competência. Cartões combina participação, valores e seleção múltipla em uma única lista ao lado do gráfico; **Limpar** restaura o consolidado. Fluxo mostra 12 meses e histórico em coluna lateral no Desktop, com apresentação responsiva no Mobile. Aba Gastos, cálculos, banco e navegação global preservados. Documentação em `docs/releases/8.0.25.md`.


</details>


### Laboratório MariaDB — 8.3.13 (E05-D)

A E05-C foi validada no Odroid com duas conexões reais TLS, isolamento, BigInt, commit e rollback, sem escrita permanente. O PATCH 8.3.13 acrescenta um ensaio **opt-in** das cinco leituras SQL existentes em Notificações e Pessoas/Perfil contra o MariaDB descartável `acerttapay_e04c_scratch`: `--check` somente leitura e `--exercise-temp` com tabelas TEMPORARY e dados sintéticos. O SQLite continua operacional, e o esquema de `acerttapay_lab` não é utilizado.

A configuração administrativa MariaDB permanece **proposta**, em `docs/roadmaps/E06_PREPARACAO_CONFIGURACAO_MARIADB.md`. O plano canônico de continuidade está em `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md`. O driver continua externo ao aplicativo até produzir o lockfile real pelo npm (o registro está indisponível aqui).


### Laboratório MariaDB — 8.3.14 (E05-E: dependência reproduzível)

- O usuário gerou `package.json` e `package-lock.json` autênticos via npm 10 no Odroid a partir da 8.3.13; foram conferidos e a aplicação foi versionada em 8.3.14.
- O pacote inclui `mariadb@3.5.6` **exato** em `dependencies` e lockfile npm v3 com integridade para sete entradas adicionais. É a primeira versão com o driver como dependência regular do aplicativo.
- `node scripts/verify-mariadb-e05e-dependency.js --check` verifica offline o lockfile e o bloqueio do MariaDB no startup. Depois de `npm ci` no Laboratório, `--installed` verifica a instalação real **sem abrir uma conexão**.
- A importação da nova dependência **não altera a engine operacional**: SQLite é o padrão, `ACERTTAPAY_DB_ENGINE=mariadb` continua rejeitado. As rotas, migrations, sessões, financeiro e Pluggy não foram modificados.
- Os ensaios de SQL MariaDB continuam restritos a `acerttapay_e04c_scratch` com TLS e tabelas temporárias, mediante comando expresso. O banco `acerttapay_lab` e os dados SQLite não são envolvidos.
- O npm comunicou **21 alertas de segurança** (3 baixos, 4 moderados, 12 altos e 2 críticos) durante a geração do lockfile. O detalhamento dos advisories não foi fornecido; nenhuma correção automática de dependências foi aplicada. É necessário classificar esses alertas antes de promover alterações de dependências a outros ambientes.
- A documentação canônica e as instruções de continuidade permanecem em `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md`; ver `docs/roadmaps/RELATORIO_E05E.md` e `docs/releases/8.3.14.md`.

### AcerttaPay 8.5.3 — MariaDB Marco 1, compatibilidade BigInt na contestação

PATCH do Laboratório: snapshots de contestação e retirada usam IDs MariaDB `BIGINT` como strings decimais exatas, preservando centavos, decisões independentes de duplicidade e histórico de contestação após resposta do titular. Adicionadas regressões com tipos nativos no fluxo HTTP e diagnóstico sanitizado de erro de execução. A interface operacional permanece SQLite. `--check` e `--exercise-temp` são restritos a `acerttapay_e04c_scratch`; o teste real após 8.5.3 segue pendente. Ver `docs/releases/8.5.3.md`.


### Migração MariaDB — candidata 8.17.0 M5-D (24/12/2026)

**Baseline publicada no Laboratório: 8.16.0**, commit `61a58c6`, SQLite operacional no HDD. A candidata 8.17.0 adiciona um núcleo de envelope criptografado de configuração de segundo nó após aprovação Ed25519/30 min, validável com dois nós fictícios sobre as tabelas TEMPORARY do SCRATCH. **Não disponibiliza pareamento real, transporte HTTPS entre servidores, mudança de engine ou migração de dados.** Ver `docs/roadmaps/RELATORIO_M5D.md`, `CONTRATO_WIZARDS_E_PAREAMENTO.md` e `docs/releases/8.17.0.md`.


### Migração MariaDB — 8.18.0 M5-E candidata (24/12/2026)

**Baseline instalada no Laboratório:** 8.17.0 (`d927e02`), SQLite operacional no HDD. A 8.18.0 adiciona transporte HTTPS **opt-in** para desafio Ed25519, consentimento administrativo e envelope criptografado de configuração do segundo nó. Teste isolado com HTTPS local e duas tabelas temporárias no scratch. Não ativa o pareamento real, nem transfere credenciais da instalação, nem troca o motor. Ver `docs/roadmaps/RELATORIO_M5E.md` e `docs/roadmaps/CONTRATO_WIZARDS_E_PAREAMENTO.md`.
