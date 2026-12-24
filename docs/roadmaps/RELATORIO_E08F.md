# E08-F — Carteira de cartões com contratos assíncronos (Laboratório)

**AcerttaPay 8.4.14** · **Baseline de desenvolvimento: 8.4.13** · branch `mariadb_implementar`.

**Estado:** implementada e testada no ambiente local; **não instalada e não homologada no Odroid**. O SQLite é o único banco operacional; `ACERTTAPAY_DB_ENGINE=mariadb` permanece bloqueado. Nenhum registro real foi transferido ou alterado por um ensaio de migração.

## Evidência da predecessora

O operador instalou a E08-E/8.4.13 por `git pull --ff-only` até o commit `62acf1e`, com **370/370** testes de persistência e **13/13** de notificações e PM2 `online` na versão 8.4.13. O log enviado **não apresenta** `E08E_READONLY_PASS`, `E08E_NOTIFICATION_ASYNC_PARITY_PASS` ou `TEMP_ONLY_CLEANUP_COMPLETE`. Esses ensaios reais no scratch permanecem pendentes. A instalação não equivale à homologação integral das funcionalidades novas.

## Motivação e implementação

O módulo de cartões já possuía separação `routes → controllers → services → repositories`, mas o repository acessava `db.prepare` e `db.transaction` síncronos, consultava `PRAGMA`/`sqlite_master` e o controller respondia antes de um eventual SQL assíncrono. A E08-F consolida **um domínio funcional em vez de entregas por SELECT**:

1. **Repository novo `src/repositories/cardsAsync.repository.js`:** consulta/operacionalização por `queryOne`, `queryAll` e `execute`, SQL parametrizado e `user_id`. Listagem, decoração de cartões sintéticos, vínculo Item/Account Pluggy, contas e faturas, busca por nome, cadastro, edição e toggle. Nada importa driver nem cria conexão ao carregar o módulo.
2. **Valores monetários exatos:** limites e totais bancários são lidos com `CAST(... AS CHAR)` compatível com SQLite e MariaDB para evitar conversão prematura pelo driver SQLite quando `BIGINT` excede 2^53. O serviço formata inteiro em centavos com `BigInt`, sem arredondar. Nenhum fechamento, vencimento, rateio ou competência é recalculado.
3. **Services compatíveis:** métodos `getCardsPageAsync`, `saveCardAsync`, `updateCardAsync`, `toggleCardAsync` e `deleteCardAsync` preservam validação de nome, dias de mês, quatro dígitos, escolha de cor, dados bancários somente leitura e cartão sintético indisponível para edição. APIs síncronas legadas continuam disponíveis, incluindo consumidores de `/geral`.
4. **Exclusão conservadora:** no runtime SQLite mantém o caminho síncrono e a transação legada que apaga imports/cartão após verificar histórico. No contrato MariaDB de ensaio exige `withTransaction()` verdadeiro com mesma conexão, lock `FOR UPDATE`, checagem de histórico dentro da transação e rollback em falha. **Não** executa mutações MariaDB quando serviço de compartilhamento ainda depender do SQLite. A exclusão operacional futura exige completar as proteções cruzadas e o domínio de sharing antes de habilitar o motor.
5. **Controllers Express 4:** aguardam as Promises antes de renderizar ou redirecionar, evitam duas respostas e não afirmam sucesso em erro do repository. Mensagens técnicas de falha não expõem SQL ou dados no log.
6. **Composição (`server.runtime.js`):** injeta o adaptador SQLite de Promise nas rotas de cartões. Não toca bootstrap, migrations, Pluggy, E08-D, compartilhamentos, `.env`, banco definitivo ou engine.
7. **Ensaio real opt-in (`scripts/mariadb-e08f-cards-parity.js`):** `--check` verifica TLS, schema scratch exato e 93 tabelas permanentes vazias em modo leitura. `--exercise-temp` exige confirmação distinta, 2 conexões, lock fixo, cria dez tabelas **TEMPORARY** de sessão homônimas às reais, insere apenas linhas fictícias, executa consultas/CRUD, testes de centavos BIGINT, proteção de campos Pluggy, isolamento por usuário, exclusão transacional e rollback de falha, remove todas as temporárias e confere o scratch vazio. Não usa arquivos SQLite reais nem acessa `acerttapay_lab`.

## Proteções e limites

- `normalizeSafeId` rejeita ID `0x10`, `1e2`, casas decimais e inteiro acima da precisão segura; falhas SQL não geram feedback falso de sucesso.
- Atualizações de cartão sempre incluem `WHERE id=? AND user_id=?`; nenhum cartão alheio deve ser alterado. Perfis sintéticos não podem ser editados, pausados ou apagados pelos métodos da carteira.
- Cartões locais **não** são equivalentes a account/item Pluggy; nome, marca, datas e final bancário de contas vinculadas permanecem preservados quando administrados pelo Pluggy.
- Ainda existem módulos financeiros, Pluggy, bancos, compartilhamentos e scheduler com SQL SQLite síncrono. O uso operacional de MariaDB e a concorrência multi-instância **seguem bloqueados**, sem autorização para cutover.
- O novo ensaio MariaDB foi testado com *conector simulado* executando SQL SQLite `:memory:`; não foi conectado a MariaDB real nesta montagem. A homologação de paridade real exige validação pelo operador e deve ser separada das regressões locais.
- E08-E scratch permanece pendente; E08-F não o substitui. Nenhum ensaio real é pré-requisito automático de instalação e nenhuma etapa executa escrita em dados reais.

## Testes e verificadores

- Novos testes E08-F: **19/19 aprovados** (contratos SQLite/MariaDB simulado, sintético, Pluggy, BIGINT, isolamentos, CRUD, lock/rollback, CLI conservadora, controllers e IDs).
- Persistência local: **389 casos, 384 aprovados, 5 ignorados, zero falhas**; notificações direcionadas: **13/13 aprovados**. O incremental reaplicado sobre cópia limpa da 8.4.13 produziu **849/849 arquivos idênticos por SHA-256** e repetiu os mesmos resultados dos testes direcionados.
- Suíte geral executada com concorrência de quatro arquivos: **1.499 casos, 1.304 aprovados, 189 falhas, 6 ignorados**. A baseline 8.4.13 registrou **1.480 casos, 1.285 aprovados, 189 falhas e 6 ignorados**. Comparação nominal confirmou **zero novas falhas**, mas a suíte geral permanece **não aprovada**.
- `verify:summary` e `verify:summary-ui` aprovados. `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand` ainda falham em regras legadas que já falhavam na 8.4.13.

## Instalação, homologação e rollback

- Aplicar incremental somente na 8.4.13 da branch `mariadb_implementar`; conferir diff, publicar commit, `git pull --ff-only`, regressões, reiniciar PM2 e validar `/cards`, `/detalhamento`, `/month`, cartões sintéticos e Pluggy. Nenhum `npm ci`, `npm run migrate` ou `.env` requerido.
- Separadamente, executar E08-E `--check` e `--exercise-temp` no scratch real e registrar seus códigos. Depois E08-F `--check`; somente sob condições seguras e após PASS executar `--exercise-temp`. Não usar MariaDB definitivo ou bancos com dados.
- Rollback: reverter o commit da 8.4.14 (preferir `git revert`), `git pull --ff-only`, reiniciar PM2; as escritas normais SQLite feitas pelos usuários permanecem intactas. Sem migration a desfazer.

## Próxima frente

Compatibilidade transacional e financeira do Controle Financeiro, compartilhamentos, categorias e projeções; preservar controles de meses fechados, histórico, centavos e idempotência; depois orquestração global de manutenção/snapshot WAL/corte, wizard de três modos e pareamento por 30 minutos, sessões/arquivos/jobs multi-instância e homologação completa. Evitar dividir por consultas individuais. A estimativa anterior de 6–8 grandes blocos continua qualitativa, sujeita a reavaliação após auditoria do SQL síncrono restante.
