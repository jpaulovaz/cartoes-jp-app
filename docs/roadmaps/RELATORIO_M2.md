# Marco 2-B — Interface de compartilhamentos — candidata 8.7.0

Sobre a baseline 8.6.0, estende o mesmo servidor EJS do Lab com a area `/sharing` e cinco formularios protegidos por sessao/CSRF: envio individual, lote de parcelas com escopo explicito, decisao independente de duplicidade, contestacao, resposta do titular. A consulta de elegibilidade exige vinculacao explicita, amizade ativa, parcela de rateio ja existente e usuario ativo. A service faz preflight transacional adicional para meses fechados, importacao, familias, soma de centavos, consentimento, historico e isolamento. Um historico paginado exibe apenas eventos seguros, sem SQL ou snapshot bancario.

Nao implementa o caminho ausente de criar rateio de contato vinculado e propagar em uma transacao. A area nao deve oferecer acao falsa para isso. Para ensaio, usa compras autorizadas **ja presentes na massa sintetica** (`501`, `601` a `603`) do M1 e as 35 sombras TEMPORARY existentes. Nenhuma tabela permanente e criada/alterada.

Versao de codigo 8.7.0 **candidata de Laboratorio, sem instalacao**. Exigir `--check` read-only + `--exercise-temp` no Odroid com `M2B_OPERATIONAL_EJS_SHARING_PASS` / `TEMP_ONLY_CLEANUP_COMPLETE`. Se falhar, guardar apenas `M2_FAIL` sanitizado e corrigir **a candidata**, nao abrir release. O teste real HTTP/EJS e a revisao visual de compartilhamento ainda nao foram executados no MariaDB fisico.

Fonte E07-A (24/12/2026): 93 tabelas, 48.297 linhas, sem violacao FK/centavos. Fonte E07-B: ordem de 93 tabelas, 152 lotes agregados. Nenhuma transferencia de dados foi autorizada nem executada.

**Expectativa preliminar revisada:** 5–8 pacotes grandes apos 8.6.0 (incluindo este), conforme: M2-B compartilhamento; Pluggy/rotinas e outros caminhos operacionais (1 a 3 conjuntos); motor de copia/corte controlado (1 a 2); operacao distribuida, recuperacao e homologacao (1 a 2). O numero nao e compromisso fixo e deve ser reavaliado na revisao de dependencias de Pluggy e do runtime. Correcoes antes de homologar devem ocorrer dentro da mesma candidata.

---

# Marco 2 — Bridge operacional EJS/MariaDB — candidata 8.6.0

## Ponto de partida

A baseline 8.5.4 foi verificada (package/lock, README, migrations, testes, scripts e docs). O gateway M1 passou no Odroid em 33 passos reais com 34 TEMPORARY e dois usuarios. A aplicacao principal continua SQLite, com `server.js`, `server.runtime.js` e `connect-sqlite3`; portanto NAO basta setar a variavel do motor.

## Arquitetura da candidata

`node scripts/mariadb-m2-operational-web.js` cria o driver scratch validado, duas conexoes TLS, sombras das 34 tabelas da sessao primaria, uma tabela TEMPORARY adicional de sessoes e somente registros inventados. O novo root `src/app/mariadbOperationalApp.js` conecta `routes -> controllers -> services -> repositories` e implementa Passport, sessao MariaDB (SHA256 SID), CSRF, EJS, carteira original, formularios de finanças e compras. Uma fila serializa HTTP enquanto a fixture usa apenas uma conexao SQL. A segunda sessao garante que as 93 tabelas permanentes ainda estejam vazias no final. O objetivo e validar uma fatia REAL de interface e dominio, nao criar outro gateway JSON.

## Riscos e bloqueios

- Session SQL temporaria nao equivale a multi-instancia. Uma futura tabela persistente exigira migration aditiva e autorizacao. Nenhum DDL persistente foi criado ou executado.
- Login Google exige uma conta ativa previamente migrada; nunca cria conta. Nesta candidata o ensaio real habilita somente login ficticio `.invalid` no loopback; nao existe acesso de usuarios reais.
- Compartilhamento entre contas, duplicidades, contestacao, Pluggy, jobs, importar, contas bancarias, papeis administrativos e demais telas da aplicacao original nao foram conectados; nao devem aparecer como botoes ativos.
- Tela EJS original de cartoes tem controles de cor e edicao/autosave cuja compatibilidade visual real depende de navegacao no browser. O teste estatico EJS nao substitui homologacao visual.
- `env.minimal` potencialmente contendo segredos existia na baseline consolidada. Nao faz parte do diff/ZIP. Auditoria e rotacao sao atividades separadas.
- O ambiente de montagem não tinha driver web disponível; o ensaio Express/EJS com MariaDB real e a navegacao da interface M2 foram executados e aprovados pelo operador no Odroid. Nao foram realizados aqui testes com MariaDB real nem comprovacao integral da responsividade do PWA.

## Resultado real recebido em 24/12/2026

- Odroid com a 8.5.4 operacional mantida, candidata 8.6.0 em diretório separado; 21/21 testes da candidata no stage, sem falhas.
- `--check`: `M2_READONLY_PASS`, TLS, 93 permanentes vazias e 35 temporárias previstas.
- `--exercise-temp`: `M2_OPERATIONAL_EJS_PARITY_PASS` com 26 HTTP reais, duas contas inventadas, sessões MariaDB, CSRF, telas EJS, cartões, finanças, pagamento, compras, bloqueio cross-user e logout; código de retorno zero e `TEMP_ONLY_CLEANUP_COMPLETE`.
- Correção na própria candidata: o runner precisava passar `waitForStop:waitForSignal` para a função `run`; o ZIP revisto contém isso e um teste de ponto de entrada. Não publicar o ZIP original com a referência indefinida.
- **Aceite tecnico M2 deste recorte: aprovado; login e navegacao visual das partes disponibilizadas: confirmados sem problemas pelo operador apos o timeout fix.** Isso nao homologa o app completo. Ctrl+C e cleanup do ultimo preview interativo nao foram explicitamente informados. Nenhuma migracao, DDL permanente ou mudanca do PM2 autorizada.

## Critérios de aceite

- `--check` devolve `M2_READONLY_PASS`, tls/scratch estritos, sem criar objetos.
- `--exercise-temp` cria 35 temporarias, testes HTTP `GET /login`, login e logout sinteticos, csrf, `/cards` com view original, carteira isolada entre dois usuarios, formulario de despesas, plano fixo pago em fevereiro dia 28, compra com centavos exatos, detalhes e tentativa de acesso cruzado negada.
- Somente `M2_OPERATIONAL_EJS_PARITY_PASS` junto com `TEMP_ONLY_CLEANUP_COMPLETE` encerra o gate tecnicamente no Odroid.
- Sem instalar candidato, alterar dados reais, mexer no banco MariaDB operacional, `npm run migrate` ou mudar o servidor/PM2. Logs sanitizados por fase/etapa/codigo, sem SQL nem credenciais.

## Investigacao do login visual em `--serve-temp` (24/12/2026)

- Ensaio automatizado real no Odroid: `M2_OPERATIONAL_EJS_PARITY_PASS`, 26 etapas e limpeza TEMP, **aprovado no recorte**.
- Navegador/inspecao visual: o operador recebeu HTTP 500 em `POST /lab/fixture-login`; observador sanitizado `M2_WEB_ERROR` retornou `driverCode=ER_CMD_CONNECTION_CLOSED`, `driverErrno=45013` em `adapter.js:59`. O tunel SSH funcionou. O token efemero foi exposto em captura; encerrar a sessao do preview invalida-o.
- Causa tecnica fortemente indicada: `scratchPool.js` configura `socketTimeout: 20000`. A sessao MariaDB primaria fica emprestada durante toda a espera humana no navegador, para preservar 35 tabelas TEMPORARY; apos ~20 s de inatividade o conector pode fechar a conexao. A jornada automatizada nao esperava este periodo. O codigo da biblioteca documenta `socketTimeout=0` como forma de desativar o timer de inatividade (sem desativar `queryTimeout`).
- Ajuste em **candidata, sem versao oficial nova**: `createScratchPool(...,{interactivePreview:true})` exclusivamente para `--serve-temp`: `socketTimeout=0`, `queryTimeout=20000`; todas as demais modalidades continuam com `socketTimeout=20000`. TLS, scratch-only, BigInt, conexoes isoladas, cleanup e app principal SQLite preservados.
- Testes locais da candidata de trabalho apos ajuste: E05-B+M2 **45/45**, persistencia **546 aprovados / 5 ignorados / 0 falhas**, notificacoes **13/13**, suite geral **1.661 casos, 1.466 aprovados, 189 falhas legadas, 6 ignorados**, com as **mesmas 189 falhas** observadas na candidata antes da alteracao.
- O ajuste foi tambem reaplicado em replica da candidata diagnosticada com hashes de origem e destino conferidos. Para o Odroid foi disponibilizado um reparo de dois arquivos com backup, valido SOMENTE na pasta temporaria `preview.*`; nenhuma alteracao em GitHub ou PM2.
- **Reteste manual aprovado:** o operador confirmou login e navegacao sem problemas por todas as partes da pagina de teste apos aplicar o reparo, sem novos erros. Nao foi declarado que todas as resolucoes 320/360/390px ou PWA e telas antigas foram inspecionadas. O ultimo cleanup interativo precisa de confirmacao. O reparo pertence a mesma candidata 8.6.0; nenhum release corretivo separado.
