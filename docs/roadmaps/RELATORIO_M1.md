# RELATÓRIO M1 — Integração HTTP real de Laboratório MariaDB (8.5.0)

## Objetivo e critério de conclusão

O objetivo estratégico mudou de pequenos adapters isolados para **uma jornada HTTP integrada** com serviços existentes e MariaDB real, como evidência concreta. Esta entrega é o **primeiro checkpoint técnico do Marco 1**, não o motor operacional completo. Marco 1 só estará concluído quando as rotas e jornadas principais do aplicativo (incluindo autenticação real no ambiente de laboratório) estiverem comprovadas no MariaDB sem acessar SQLite; esta entrega deliberadamente não afirma isso.

## Código novo e arquitetura

- `src/app/mariadbLabGateway.js`: servidor HTTP built-in, somente loopback, fila serializada (uma sessão SQL TEMPORARY), autenticação de contas fictícias, token 15min, proteções de entrada e erro. Não importado por `server.js`.
- `src/routes/mariadbLab.routes.js`: endpoints do laboratório, IDs positivos seguros, `actor` obtido exclusivamente da sessão.
- `src/controllers/mariadbLab.controller.js`: orquestra `cards.service`, `financeControlAsync.service`, `purchaseLedgerAsync.service`, `purchaseSharingAsync.service`, sem SQL nas rotas.
- `src/repositories/mariadbLab.repository.js`: leitura de avisos por `user_id` e ping do banco pela persistência injetada.
- `scripts/mariadb-m1-integrated-http.js`: gate TLS/93 tabelas vazias, duas conexões físicas, advisory lock, 34 clones `TEMPORARY`, fixture de duas contas, execução HTTP integrada por `fetch`, isolamento da sessão, limpeza verificada e fim de pool. Acesso apenas a `acerttapay_e04c_scratch`, nunca `acerttapay_lab`.
- `tests/persistence/m1-mariadb-lab-http.test.js`: segurança HTTP e contrato de rotas com injeção.
- `tests/persistence/m1-mariadb-lab-real-services.test.js`: HTTP real até todos os quatro serviços de domínio reais, usando adaptador MariaDB sobre SQL SQLite **em memória**, sem rede externa ou banco operacional.

## Jornada demonstrada

1. `GET /lab/health`, login de duas identidades fictícias, teste de bloqueio sem autenticação.
2. Criar/listar cartões, provar isolamento por titular e destinatário.
3. Criar recebimento e despesa variável e conferir centavos, fluxo da competência e isolamento.
4. Criar despesa fixa com vencimento no dia 31, conferir 28/02/2027 e pagar com data efetiva; validar snapshot e usuário.
5. Criar compra de R$ 100,01 com cartão do titular, verificar recusa por usuário alheio, dividir R$ 50,00/R$ 50,01 com pessoa local.
6. Provar que tentar compartilhar via rateio com contato vinculado a outra conta **falha fechado**, sem alterar a distribuição anterior.
7. Enviar **compra fictícia previamente autorizada** para outro usuário em uma transação, receber notificação, contestar e aceitar contestação.
8. Enviar família fictícia de três parcelas com escopo `following` iniciado na segunda; comprovar seleção de apenas duas e notificações. Login expira e logout revoga token.

## Riscos e incompatibilidades em aberto

- **Bloqueio real:** o serviço `purchaseLedgerAsync` não admite converter automaticamente rateio local em rateio entre contas vinculadas; o fluxo de compartilhamento exige autorização existente. A jornada atual não gera um compartilhamento a partir da compra criada via HTTP. Corrigir requer transação coordenada em ambos os serviços sem ampliar permissões ou alterar compras de outro usuário, a ser tratado em integração posterior.
- Toda escrita no scratch é restrita a `TEMPORARY`. Clones `CREATE TEMPORARY TABLE ... LIKE` **não reproduzem FKs/triggers de origem**. O ensaio não substitui verificação do schema permanente nem o ensaio de constraints E07-E.
- A fila HTTP global é adequada **apenas para um processo de teste e uma conexão TEMPORARY**; não é arquitetura de produção ou multi-instância. Token inventado não é sessão, autorização nem CSRF do app real.
- O uso do conector MariaDB, o cache PWA e a interface completa permanecem pendentes de verificação no Odroid; não alterar a engine sem uma homologação posterior.
- O schema real pode produzir incompatibilidades SQL não captadas pelo teste SQLite em memória. Sempre falhar fechado e investigar em caso de `M1_FAIL`.

## Regressões e proveniência

- **Novos testes M1:** 10/10 aprovados em SQL em memória, incluindo uma jornada HTTP integrada com services reais.
- **Persistência direcionada local:** 503 casos, 498 aprovados, 0 falhas, 5 ignorados (módulos nativos não instalados neste container).
- **Notificações:** 13/13 aprovados.
- **Suíte geral:** 1.613 casos, 1.418 aprovados, 189 falhas, 6 ignorados. A lista de 189 falhas é nominalmente idêntica à da 8.4.18; **a suíte geral NÃO está aprovada**.
- `verify:summary` e `verify:summary-ui`: aprovados. `verify:refactor`, `verify:deployment`, `verify:ui-theme`, `verify:rebrand`: falharam nas mesmas condições legadas (versões esperadas antigas, artefatos legados e regras antigas de precache). Não modificar testes para forçar sucesso.
- `node --check` nos sete novos JS: aprovado. **MariaDB real não executado nesta sessão** (sem host/credenciais acessíveis e sem driver instalado localmente). A evidência SQL em memória não substitui a prova no Odroid.

## Plano macro (aprovado)

Quatro grandes marcos, previsão de **4–6 pacotes maiores partindo de 8.4.18**, sujeita à validação. O Marco 1 permanece parcialmente implementado; os marcos seguintes são funcionalidade Pluggy/jobs/complexos, migração/wizard, e sessões/backup/multi-instância/homologação. Qualquer alteração na previsão deve ser informada antes de nova divisão.

## Atualização 8.5.1 — Falha de ensaio real e análise

- Evidência fornecida pelo operador após instalar 8.5.0: `M1_READONLY_PASS` real (TLS, 93 tabelas permanentes vazias), seguido de `M1_FAIL M1_UNEXPECTED_FAILURE` em `--exercise-temp`. A etapa precisa **não pode ser inferida** desse log; não repetir a 8.5.0.
- Código da 8.5.0 continha uma allowlist de identificadores só com letras e underscore; seis tabelas `fin_v2_*` eram rejeitadas. Havia tentativa `CREATE TEMPORARY TABLE table LIKE table`, potencial falha de alias e diagnóstico muito genérico. Além disso, uma contagem de permanentes na conexão com sombras ativas encontraria registros artificiais nas temporárias.
- 8.5.1 introduz preparação com fonte qualificada `acerttapay_e04c_scratch`, intermediária com outro nome, e depois sombra com nome operacional; **somente `CREATE TEMPORARY TABLE` / `DROP TEMPORARY TABLE`**. Cada objeto é registrado para cleanup mesmo em falha parcial. Verificação de 93 tabelas permanentes pela sessão separada, inclusive na limpeza de erro.
- As falhas reportam apenas `stage`, `table` pertencente à allowlist, `httpStep`/`httpArea` e, quando presentes, `driverCode`/`driverErrno` — nunca SQL, mensagens completas ou credenciais. Não existe afirmação de sucesso no MariaDB real sem novo log.
- O POST de rateio local para conta vinculada continua propositalmente bloqueado. A aplicação real continua SQLite, e as 189 falhas históricas da suíte geral permanecem em revisão.

## Seguimento M1: 8.5.2 (24/12/2026)

Log do Odroid: 8.5.1 código instalado parcialmente; 511 testes de persistência aprovados, 12/13 notificações (falha coerência `package.json` 8.5.0 contra cache 8.5.1), PM2 8.5.0. `M1_READONLY_PASS` com TLS, 93 tabelas permanentes vazias e 34 temporárias validadas. Primeiro erro real do exercício: `M1_FAIL {"stage":"http_journey","httpStep":24,"httpArea":"share","errorCode":"M1_STAGE_FAILED"}`. Identificada consulta do serviço MariaDB `app_settings` sem escapar coluna reservada `key`; corrigido para identificador delimitado e parâmetro, com testes de jornada simulando recusa do SQL anterior. Acrescentado diagnóstico interno somente com enumerações de códigos e status, sem dados privados. Ainda requer execução MariaDB real para homologar. Nenhuma transferência real; operacional continua SQLite.

## Seguimento M1 — 8.5.3 / diagnóstico do Odroid

Na 8.5.2, o operador confirmou **514/514 persistência + 13/13 notificações**, PM2 8.5.2 e `M1_READONLY_PASS`. O `--exercise-temp` avançou ao **passo 28, `share`, HTTP 500**, ação `POST /lab/share/:id/contest` da conta destinatária. A reprodução local com tipos nativos equivalentes a MariaDB (`BigInt`) falhou com `Do not know how to serialize a BigInt` no snapshot JSON de histórico da contestação. O esquema E04 converte os `INTEGER` SQLite em `BIGINT` MariaDB, e o driver mantém conversão não destrutiva. O PATCH 8.5.3 corrige essa serialização por strings decimais exatas e impede a perda de snapshot/decisão individual na resposta à contestação. A jornada HTTP em memória com retorno BigInt e as regressões precisam passar antes da entrega; **o MariaDB real no Odroid segue pendente** para conclusão do teste. O gateway mantém somente diagnóstico sanitizado. Não afirmar Marco 1 concluído nem mudar a engine sem homologação.

## Auditoria de qualidade e sequência M1 — 8.5.4

O log real da 8.5.3 demonstrou que a correção de snapshots `BigInt` era incompleta: HTTP 500 no passo 28, tipo JS. A investigação ampliou o simulador para todas as colunas `INTEGER→BIGINT` do esquema E04-C; a regressão reproduziu o mesmo erro em `activeFriend`, onde `Math.min/Math.max` recebiam `BigInt` de uma coluna de dono. A normalização explícita de ambos os IDs tornou a jornada toda verde em emulação desde o primeiro SQL. Nenhuma alteração da engine ativa.

O processo anterior falhou em qualidade preditiva porque os testes em memória imitavam somente duas consultas com ID `BigInt` e os ensaios MariaDB reais só aconteciam **depois** de empacotar e instalar cada PATCH. A prevenção agora obriga simulação integral de tipos, teste red/green, revisão do esquema, identificadores SQL, APIs entre módulos, preservação financeira/histórica e diagnóstico com localização sanitizada. Isso reduz riscos, mas não homologa a implementação sem teste real.

**Decisão de planejamento:** manter quatro marcos de resultado. Colocar a estimativa anterior de 3–5 pacotes restantes em revisão até que o caminho operacional do app (EJS/PWA, autenticação, todos os repositories, Pluggy, jobs, sessões) seja dimensionado. O ensaio HTTP de laboratório **não** é o runtime completo. Sem cutover, dados reais ou MariaDB operacional antes de autorização/homologação.
