## ESTADO VIGENTE — 24/12/2026 — baseline 8.19.0 publicada; candidata 8.20.0 M5-G

- **Baseline publicada e testada:** AcerttaPay 8.19.0, commit `13584a9`, branch `mariadb_implementar`, HDD `/downloads/acerttapay-recuperado`, PM2 SQLite. O operador comprovou **698/698 testes de persistência**, **13/13 notificações** e prova OAuth HTTP sintética entre dois processos após corrigir o Host do cliente de teste. Sem comunicação real com o Google nem failover de dois servidores.
- **M5-G candidata (ainda não publicada):** ampliação do runtime Express/EJS **MariaDB isolado** com tela `/bank-account`, leitura de contas e extratos por mês, filtro por conta pertencente ao usuário, saldo exato em `BIGINT`/centavos, preservação do histórico de contas pausadas/desconectadas e operação de **pausa explícita** (transação atômica com `SELECT ... FOR UPDATE`, token CSRF e confirmação). Não ativa conta ou reconsulta banco remoto sem autorização. Sem refatoração de `server.runtime.js` e sem mudança no banco operacional.
- **Ensaio obrigatório M5-G:** testes de persistência e notificações, depois HTTP/EJS sobre **42 tabelas exclusivamente TEMPORARY** no MariaDB scratch TLS. Deve provar listagem, centavos exatos, bloqueio de conta estrangeira, ausência de CSRF, pausa e preservação de movimentações. Senha fornecida apenas no Odroid, sem compartilhar logs/segredos. Nenhum dado real e nenhuma escrita em tabelas permanentes.
- **Gap para cutover:** funcionalidades bancárias no MariaDB isolado não substituem o fluxo completo da página `/bank-account` do SQLite. Falta ativação e coleta remota, navegação financeira integral, notificações e importações, compartilhamento multi-instância de sessões/arquivos/jobs, configuração Google, pareamento real e migrations/cutover. O staging M4 de 93 tabelas é snapshot histórico; **não conectar nem recarregar automaticamente**.
- **Decisão normativa preservada:** dois wizards independentes (`/setup` novo: SQLite, MariaDB ou nó existente; `/admin` existente SQLite: migrador), janela de pareamento de 30 minutos na origem MariaDB e consentimento admin. Refinamento visual dos wizards permanece pendente por decisão do operador. Ver `CONTRATO_WIZARDS_E_PAREAMENTO.md`.
- **Previsão:** priorizar blocos operacionais substanciais, não microversões de testes. Quantidade restante depende de auditoria efetiva de todas as rotas SQLite; não declarar migração concluída por sucesso de uma tela isolada. Não atualizar a contagem sem evidência.

---

## ESTADO VIGENTE — 24/12/2026 — baseline 8.18.0 publicada; candidata 8.19.0 M5-F

- **Baseline efetivamente publicada:** AcerttaPay 8.18.0, commit `ac7b6b8`, branch `mariadb_implementar`, diretório `/downloads/acerttapay-recuperado` no HDD do Laboratório. O usuário comprovou 691/691 persistência, 13/13 notificações, ensaio HTTPS sintético no scratch e PM2 8.18.0 online. **SQLite ainda é o runtime.** O stage MariaDB permanente contém snapshot histórico, não é destino operacional ativo.
- **M5-F candidata (não publicada):** contrato para dois nós **sob uma única origem pública HTTPS** com Google OAuth compartilhando Client ID/Secret, callback canônico, chave de assinatura da sessão e sessões armazenadas no mesmo MariaDB. Verificação em memória recusa incompatibilidades, sem revelar segredos. Teste HTTP com duas instâncias Express e fluxo Passport/GoogleStrategy real, substituindo apenas chamadas externas por respostas sintéticas. Não prova conexão a dois MariaDB físicos nem login com o Google real. Indicador discreto da instância (hostname curto, opção `ACERTTAPAY_INSTANCE_LABEL`) no rodapé da sidebar Desktop.
- **Configurações NÃO estão todas centralizadas ainda:** o runtime SQLite utiliza `app_settings` para diversas preferências e Google OAuth, mas sua sessão é `sessions.sqlite`; configurações de ambiente/chaves e uploads permanecem locais. O runtime MariaDB isolado recebe `oauth`, `sessionSecret`, `publicOrigin` por injeção/secret store e persiste sessão em `app_http_sessions`. A configuração central, arquivos compartilhados, concorrência Pluggy/jobs e pareamento efetivo são pré-requisitos antes do cutover. **Não presumir failover só por compartilhar o banco.**
- **Gates para login através do load balancer:** registrar somente `https://DOMINIO_PUBLICO/auth/google/callback` no Google, mesma origem pública em ambos os nós, certificados TLS válidos e proxies de confiança explícitos, chaves e OAuth iguais, cookies Secure/HttpOnly/SameSite=Lax, sessões compartilhadas, relógios sincronizados. Rejeitar alteração silenciosa de origem/segredo. Testar login iniciado em A e callback entregue em B, renovação de sessão e failover de arquivos/jobs.
- **M5-F não habilita** segunda instância real, não altera `/setup`/migrador, não faz DDL/migration, não transfere configuração real, não mexe no SQLite/stage nem ativa o motor MariaDB. A candidata precisa passar no Odroid com dependências instaladas; localmente alguns testes HTTP são ignorados se Express/Passport não estiverem disponíveis.
- **Pendências para marcos seguintes:** runtime financeiro/Pluggy completo com semântica assíncrona; segurança da configuração compartilhada e arquivos; ativação real do pareamento, migração atualizada com manutenção e rollback, multi-instância e homologação. Estimativas quantitativas são metas sujeitas à auditoria do gap; não criar uma release por cada teste/ajuste.
- **Bloqueio M5-F no ensaio real (24/12/2026):** o Odroid executou os testes HTTP Express/Passport e bloqueou a candidata 8.19.0 na primeira solicitação Google: esperado HTTP 302, recebido **403** (`m5f-oauth-cross-node-http.test.js`, asserção inicial). O erro foi reproduzido isoladamente (`2 testes: 1 passou, 1 falhou`). A causa é o **cliente HTTP do ensaio**, que usava `fetch`/Undici e substituía o cabeçalho `Host` canônico pelo hostname de conexão `127.0.0.1`. O middleware de origem HTTPS do aplicativo rejeitou CORRETAMENTE a requisição. **Não afrouxar nem contornar essa guarda em produção.**
- **Correção na própria candidata 8.19.0, sem novo PATCH:** cliente de teste agora usa `node:http.request` para conectar apenas ao loopback e preservar `Host: pay.example.test` e `X-Forwarded-Proto: https`, reproduzindo o proxy confiável. Novo teste isolado confirma **302 com Host canônico** e **403 com Host diferente**, além dos fluxos existentes de estado OAuth compartilhado A → B, callback sem cookie e replay. Regressão local após correção: **698 testes de persistência, 689 aprovados, 9 ignorados, 0 falhas**; notificações **13/13**. **Express/Passport indisponíveis no ambiente local: a prova HTTP real A → B permanece PENDENTE no Odroid, sem skips permitidos.** Não publicar até obter `M5F_OAUTH_CROSS_NODE_HTTP_CORRIGIDO_PASS`, regressão completa sem skips no Odroid e aprovação do operador. A 8.18.0 continua o runtime SQLite publicado; não houve pareamento nem cutover.

---

## ESTADO VIGENTE — 24/12/2026 — baseline publicada 8.17.0; candidata 8.18.0 M5-E

- **8.17.0 instalada e publicada no Laboratório:** commit `d927e02` da branch `mariadb_implementar`, no HDD `/downloads/acerttapay-recuperado`. O operador comprovou 682/682 persistência, 13/13 notificações, `M5D_SEALED_BOOTSTRAP_PASS` no MariaDB SCRATCH (2 TEMPORARY, sem gravações permanentes), commit/push e PM2 8.17.0 online. **SQLite permanece operacional; nenhum pareamento real foi ativado.**
- **8.18.0 M5-E candidata (não instalada):** transporte servidor-servidor HTTPS com certificado CA validado, IP explicitamente fixado, ausência de redirects e autenticação por desafio Ed25519, consentimento humano administrativo **na origem** e entrega do envelope X25519/AES-GCM de uso único. Um cliente separado mantém as chaves de nó em memória no ensaio. O endpoint HTTPS só é montado em runtime MariaDB real com OAuth, HTTPS e opção explícita; **jamais em `server.runtime.js`/PM2 SQLite**, nem em preview sintético.
- **Ensaio M5-E:** `scripts/mariadb-m5e-https-live.js --check` valida apenas scratch/TLS/93 permanentes vazias e ausência de tabelas permanentes de pareamento. `--exercise-temp`, com autorização separada, cria **duas tabelas TEMPORARY**, certificado TLS descartável gerado localmente com OpenSSL e HTTPS no loopback, gera credenciais **fictícias** e confere consentimento, cifra, replay e cleanup. Não acessa `.env`, Pluggy, staging M4, SQLite financeiro ou outros servidores.
- **Não está concluído:** transporte real entre dois hosts habilitado/configurado no wizard; persistência privada de configuração no nó novo, OAuth/Google callback por nó, uploads e jobs compartilhados, equivalência completa do runtime assíncrono, migração final com reconciliacão atualizada e corte/rollback. **Nem segunda instância, nem engine MariaDB podem ser ativadas pelo wizard ainda.**
- **Dois wizards normativos:** `/setup` só para nova instalação (SQLite/MariaDB novo/instância MariaDB existente), `/admin` SQLite só para migração com edição de credenciais dentro do assistente, `/admin` MariaDB com janela de 30 min separada. Refinamento visual foi adiado pelo operador. Ver `CONTRATO_WIZARDS_E_PAREAMENTO.md`.
- **Status prudente:** 8.18.0 só pode ser promovida após regressões no Odroid e prova do SCRATCH real. A estimativa anterior de 2–3 macroentregas não equivale a cutover aprovado; reavaliar pela abrangência dos consumidores síncronos de `server.runtime.js` e ensaio de dois nós.

---

## ESTADO VIGENTE — 24/12/2026 — baseline publicada 8.15.0; candidata 8.16.0 M5-C

- **8.15.0 publicada no Laboratório:** commit `8f97cb9` na branch `mariadb_implementar`, PM2 em SQLite no `/downloads/acerttapay-recuperado` (HDD), 652/652 testes de persistência e 13/13 notificações. O operador aprovou prosseguir e deixou o **refinamento visual dos wizards para depois**. Não reabrir a decisão de dois wizards nem confundir com pareamento ativado.
- **8.16.0 M5-C candidata NÃO instalada:** módulo MariaDB transacional de autorização de pareamento. Uma janela por banco, aberta somente por administrador, validade de 30 minutos pelo relógio MariaDB (expira mesmo sem requisições), revogação, desafio Ed25519 do destino amarrado à URL HTTPS e janela, tentativas limitadas, consentimento separado e replay bloqueado. O backend Express/EJS MariaDB isolado só permite montar rotas administrativas com OAuth e HTTPS explícitos e cookie `Secure`, proxy restrito a IPs confiáveis. Toda a instalação operacional SQLite permanece intacta.
- **Segurança de implantação:** DDL manual ADITIVO (`docs/mariadb/M5C_PAIRING_TABLES_MANUAL.sql`) somente para uma futura instância MariaDB operacional, **NÃO no stage histórico M4 nem no scratch permanente**, nunca executado automaticamente. O ensaio `scripts/mariadb-m5c-pairing-live.js --exercise-temp` usa duas tabelas TEMPORARY no scratch fixo. `--check` faz só leitura e valida TLS, 93 permanentes vazias e ausência de colisões. Nenhum dado real/credencial é enviado.
- **Ainda bloqueados:** entrada pública do novo nó, descoberta HTTPS com proteção SSRF/DNS, consentimento remoto no navegador, transporte seguro de segredos e validação mútua, conclusão do pareamento, instalações MariaDB novas, runtime integral, compartilhamento de arquivos e jobs distribuídos, cutover. `exchangeConfiguration()` e `completePairing()` recusam explicitamente. A UI não apresenta pareamento como concluível.
- **Próximo gate:** equivalência completa das rotas do runtime (finanças, Pluggy, notificações, usuários e compartilhamentos) com os serviços MariaDB async, sessões OAuth/arquivos/jobs em 2 instâncias, snapshot SQLite ATUAL em manutenção, carga reconciliada e teste real de rollback e corte. A auditoria estática `mariadb-m5c-runtime-gap.js --check` aponta chamadas SQLite restantes, não mede cobertura runtime. Não prometer corte antes desses critérios.

---

## DECISÃO VIGENTE E CONTRATO — 24/12/2026 — WIZARDS E PAREAMENTO

**FONTE NORMATIVA:** [`CONTRATO_WIZARDS_E_PAREAMENTO.md`](./CONTRATO_WIZARDS_E_PAREAMENTO.md). A seção abaixo substitui interpretações anteriores de “wizard com três fluxos dentro de /admin” ou “parear apenas informando banco”. As notas históricas abaixo permanecem apenas como histórico técnico.

- Existem **EXATAMENTE DOIS WIZARDS**, de finalidades diferentes:
  1. **`/setup` — primeira instalação totalmente nova**: escolher **SQLite**, **MariaDB novo** ou **conectar a instância MariaDB existente**. Em instalações locais novas, configurar **todos os dados obrigatórios do AcerttaPay**, incluindo Google Client ID/Secret/callback e primeiro administrador, além da configuração apropriada ao banco. Na opção de conexão, **não** pedir novo Google ID/Secret ou criar administrador; obter a configuração necessária da origem **depois de autenticação e consentimento na origem**. Sem migrador em `/setup`.
  2. **`/admin` → Banco — instalação SQLite já funcionando**: exclusivamente **migrador SQLite → MariaDB**, do backup WAL e criação manual da estrutura à reconciliação, manutenção, corte e rollback. Host/porta/banco/usuário/senha/CA **só são editáveis dentro do wizard**. Fora dele, painel somente informativo e alertas, sem edição livre. Não misturar pareamento nem instalação nova nesse migrador.
- **Pareamento de uma segunda instância (sem dados) a uma instalação MariaDB existente**: a **instância de origem** apresenta no `/admin`, separadamente do migrador, a opção administrativa **Permitir solicitações de conexão**. Desligada por padrão; administrador liga expressamente, a permissão expira **automaticamente em no máximo 30 minutos mesmo se ninguém solicitar conexão**, e desliga ao parear com sucesso ou ao revogar manualmente. Só uma instância já em MariaDB pode receber solicitação.
- **Novo nó** informa a URL HTTPS da instância existente → abre login **na instância de origem** → **administrador de origem** consente explicitamente com pedido e destino identificados → servidores estabelecem canal seguro e transferem **somente configuração necessária**, com segredo protegido, para a nova instância acessar o **mesmo MariaDB**. Não duplicar dados em outro banco. Recusar origem SQLite, permissão ausente/expirada, login não-admin, ausência de consentimento, URL/certificado host inválido ou versões incompatíveis. Permissão temporária é de uso único; auditar sem segredos.
- **Instâncias gêmeas e balanceamento** só serão declarados funcionais após testar sessão compartilhada, arquivos/uploads, chaves comuns protegidas, Google OAuth, Pluggy/webhooks, locks/jobs distribuídos, health check, failover e rollback. O aplicativo **não** executa `CREATE DATABASE`, `CREATE USER` ou `GRANT`; os três fluxos guiam o operador na administração manual necessária.
- **Estado nesta candidata 8.15.0:** separação e telas instrucionais em `/setup` e `/admin` implementadas; SQLite inicial funciona; MariaDB desde o início e conexão a outra instância **ainda bloqueados em backend/frontend**; pareamento e permissão de 30 minutos **aprovados no contrato, não implementados**. Runtime MariaDB integral e cutover continuam pendentes. Nenhuma troca de banco no ZIP.
- **Gates de aceitação** e controles detalhados: no contrato normativo. Não publicar funcionalidades de pareamento como completas até haver evidência de dois nós reais, permissões e expiração.

---

## ESTADO VIGENTE — 24/12/2026 — baseline 8.14.0; candidata 8.15.0 M5-B

- **8.14.0 publicada no Laboratório:** `mariadb_implementar`, commit `deb1c95`, PM2 8.14.0 no HDD `/downloads/acerttapay-recuperado`, SQLite operacional. No Odroid, 645/645 persistência e 13/13 notificações; M5-A em leitura somente reportou 93 tabelas e 48.562 linhas de cada lado, sem diferenças de contagem, mas `M5_STAGE_STALE` por diferença de conteúdo. Não executar corte nem recarga da M4 sobre stage já preenchido.
- **Decisão corrigida pelo operador — dois wizards separados:** (1) na primeira instalação `/setup`, escolher **SQLite**, **MariaDB novo** ou **Conectar a uma instância MariaDB existente**; este fluxo NÃO migra dados anteriores. (2) em `/admin?section=database`, para instalação existente com SQLite, exibir **somente** o wizard de **Migração SQLite → MariaDB**. Host/usuário/senha/CA configuráveis apenas dentro das etapas do wizard; fora dele, estado e alertas somente leitura. O operador executa CREATE DATABASE/USER/GRANT/DDL no servidor MariaDB manualmente, orientado pelo tutorial; o aplicativo nunca executa SQL administrativo.
- **8.15.0 M5-B candidata, não instalada:** telas e rotas ajustadas à separação, `/setup` bloqueia no backend a conclusão de MariaDB novo/instância existente enquanto runtime/pairing não estiverem homologados (nenhum fallback silencioso para SQLite). `/admin` tem configurador somente dentro do migrador, com autenticação designada, CSRF, confirmação administrativa, TLS e cofre preexistentes. Auditoria M5-A passa a indicar primeira tabela divergente e contagem efetiva de tabelas/linhas totalmente comparadas, sem valores privados.
- **Limites de implementação:** novas escolhas de `/setup` são apresentadas mas **somente SQLite pode ser concluído nesta candidata**; MariaDB inicial, pareamento multi-instância e corte de instalação existente ainda requerem implementação de runtime completo, jobs/sessões/arquivos distribuídos, manutenção, transferência final e rollback homologados. Nenhum banco nem `.env`/PM2 é alterado por este pacote durante teste de candidata.
- **Previsão e continuidade:** 2–3 macroentregas adicionais para runtime operacional e cutover/multi-instância/homologação, condicionadas à auditoria de consumidores síncronos; não considerar M5-B substituto do runtime. Consultar `RELATORIO_M5B.md` e `docs/releases/8.15.0.md`. Pasta antiga `/opt/cartoes-jp-app` danificada no MMC, fora de uso.

---

## ESTADO COMPROVADO — 24/12/2026 — baseline 8.13.0; candidata 8.14.0 M5-A

- **8.13.0 publicada e instalada no Laboratório:** branch `mariadb_implementar`, commit `f6f9e79`, Git limpo, PM2 8.13.0 online no diretório `/downloads/acerttapay-recuperado`; SQLite permanece operacional. Odroid: testes 635/635 persistência e 13/13 notificações; **carga permanente aprovada em `acerttapay_m4_stage`** (93 tabelas, 48.562 registros, 600.735 valores, 1.556 lotes), validação pós-COMMIT independente `M4_STAGE_DURABLE_VERIFIED`, zero troca de motor. A homologação funcional do PWA após o último restart não foi documentada em detalhe.
- **8.14.0 M5-A candidata, ainda não instalada:** auditoria **somente leitura** de *novo* snapshot SQLite WAL-consistente contra stage durável M4, com catálogo PK/FK/índices/triggers/TLS e comparação de valores exatos, detectando mudanças ocorridas após a transferência M4. O stage não recebe SQL de escrita; divergência `M5_STAGE_STALE` **bloqueia qualquer corte**, não apaga/recarrega tabelas. Script exige cópia privada fora da aplicação e oferece comandos completos de ensaio e futura publicação apenas após aprovação do usuário.
- **Wizard na Administração > Banco:** implementado como GUIA de quatro passos e três fluxos (nova instalação, nova instância a um banco existente e migração). Reutiliza o formulário protegido já existente para salvar/testar credenciais. O aplicativo **não executa** `CREATE DATABASE`, `CREATE TABLE`, `CREATE USER`, `GRANT`, bootstrap de DB ou switch de motor pelo wizard. Modo multi-instância ainda não operacional.
- **Bloqueios críticos antes do cutover:** `server.runtime.js` e módulos Pluggy/agendamentos continuam com muitas chamadas síncronas SQLite; é necessário portar regras/rotas e validar multi-instância, isolamento, compatibilidade de sessões/arquivos, jobs, reconciliação após congelamento de escritas e rollback. O stage é snapshot histórico, NÃO banco operacional. Nenhuma migração final foi autorizada a ser executada automaticamente.
- **Instalação:** permanecer no HDD `/downloads/acerttapay-recuperado` até diagnosticar/substituir MMC; antigo `/opt/cartoes-jp-app` está corrompido. Proteger backups, `.env`, sessões, fotos, chaves e tokens, não distribuir no Git.
- **Previsão técnica reavaliada:** após 8.14.0, o corte integral precisará de **pelo menos dois blocos de implementação/validação** (runtime assíncrono completo; cutover seguro e homologação), possivelmente três se as dependências Pluggy e multi-instância exigirem separação. A meta anterior de um único ZIP final não está tecnicamente comprovada. Correções de uma candidata não viram novas versões.

---

## ESTADO ATUAL COMPROVADO — 24/12/2026 — baseline 8.12.0, candidata 8.13.0 M4

- **Publicado e instalado no Laboratorio:** `8.12.0` / commit `8bd327b` em `mariadb_implementar`; Git e PM2 da pasta `/downloads/acerttapay-recuperado`. Usuario enviou o log de 621/621 persistencia, 13/13 notificacoes, fonte E07A/B (93 tabelas, 48.562 registros, 600.735 valores, 0 FKs inconsistentes), M3 reconciliado em 93 TEMPORARY (1.556 lotes) com rollback e limpeza completos; PM2 8.12.0 SQLite online. **M3 concluido e validado no escopo de transporte, mas nao ha dados permanentes no MariaDB operacional.** A checagem funcional posterior do PWA operacional nao foi registrada no log enviado.
- **Candidata em construcao/entrega:** `8.13.0` / M4. Gera SQL para DB isolado vazio `acerttapay_m4_stage` e implementa --check apenas SELECT, --apply-stage opt-in com COMMIT e verificacao duravel completa, --verify-stage para conferir apos COMMIT. **NAO executar no scratch ou em Producao; nem ativar MariaDB no runtime.** Mais detalhes em `RELATORIO_M4.md`.
- **Pasta oficial do Laboratorio:** `/downloads/acerttapay-recuperado` no HDD separado (Git/PM2/SQLite). `/opt/cartoes-jp-app` esta corrompido no MMC e deve permanecer fora de uso ate reparo/diagnostico. Nao copiar DB, `.env`, sessoes ou uploads para Git.
- **Wizard aprovado como diretriz (a implementar):** Manter configuracao MariaDB na area atual, com fluxo guiado para instalacao nova, associacao a instancia ativa e migracao SQLite->MariaDB. O wizard **NAO cria base, tabelas, conta ou GRANTs**; oferece microtutorial/codigo revisavel para executar pelo operador no console do banco, recebe parametros e realiza testes de conexao e preflight. Regras de licenca/acesso e grants minimos, sem segredos no frontend ou log. Nao implementar wizard durante M4 se atrasar teste de migração.
- **Proximos gates:** ensaio REAL M4 stage apos DDL manual, checagem de constraints e reconciliacao permanente; snapshot FINAL sob manutencao para corte; runtime MariaDB integral + Pluggy/jobs multi-instancia e PWA + Wizard; rollback validado. **Meta:** 2 macroentregas incluindo candidata M4 e marco final M5; estimativa sob risco, nao promessa de dois ZIPs se contratos incompletos exigirem desdobramento.

---

## Atualização 24/12/2026 — candidata 8.11.0 / Marco M2-F

- **Baseline operacional comprovada:** 8.10.0, commit `93d0ce9`, publicada e testada no Odroid com 596/596 persistência, 13/13 notificações e 45 etapas HTTP MariaDB sintético; PM2 e navegação aprovados. SQLite segue motor operacional.
- **M2-F implementado, não publicado:** cliente Pluggy criptografado sob demanda por identidade MariaDB; tick agendado **manual** com autorização e lock; importação explicitamente confirmada de compra única sem parcelas e sem compartilhamento, categoria da transação e competência local. Ensaio sintético com 42 sombras TEMPORARY, sem chamadas reais, sem importação em lote, sem cron, sem troca de banco. Veja `RELATORIO_M2F.md`.
- **Gates:** regressões, 93 tabelas permanentes scratch vazias, TLS, `M2F_OPERATIONAL_API_SCHEDULE_IMPORT_PASS`, `TEMP_ONLY_CLEANUP_COMPLETE`, inspeção visual e aprovação explícita antes de Git/PM2. Backup SQLite WAL/dry-run/reconciliação são obrigatórios antes de transferir dados reais.
- **Expectativa:** meta de duas macroentregas após 8.11.0, com margem de uma adicional mediante impedimento comprovado; compatibilizar essa meta com contratos ainda não migrados, não prometer corte sem validação integral.

## Atualização 24/12/2026 — candidata 8.10.0 / Marco M2-E

- **Baseline operacional comprovada:** 8.9.0, commit `08fd19e`, 583/583 testes persistência e 13/13 notificações no Odroid; 45 etapas HTTP MariaDB real, 40 sombras TEMPORARY, cleanup e publicação concluída. Aplicação principal continua SQLite. Conferir estabilidade/UX do aplicativo habitual após restart.
- **M2-E implementado para teste isolado:** trabalhador sem scheduler que consome inbox autenticada com `FOR UPDATE SKIP LOCKED`, respeita habilitação por Item e credencial, trava job `webhook`, obtém snapshot completo de cliente remoto injetado e aplica M2-D atomicamente. Erros usam retry limitado; pós-COMMIT incerto falha fechado. `item/created` e `item/deleted` não são automatizados. Nenhuma chamada à API real, endpoint público ou importação financeira foi habilitada.
- **Ensaio pendente no Odroid:** `--check`, depois `--exercise-temp` exigindo `M2E_OPERATIONAL_WEBHOOK_WORKER_PASS` e `TEMP_ONLY_CLEANUP_COMPLETE`; inspeção visual do histórico e isolamento de usuários antes de promover.
- **Gates finais:** API/webhooks/jobs reais, contratos de importação; backup consistente e migração das 93 tabelas com reconciliação; runtime MariaDB para módulos restantes e multi-instância. Autorização do operador para preparar migração não autoriza execução destrutiva sem verificações e confirmação de escopo.
- **Expectativa:** após aprovação da 8.10.0, estimar três frentes grandes de encerramento com possível agrupamento, sem assumir que serão exatamente três ZIPs. Qualquer revisão deve vir acompanhada de risco, validação e mudança justificada da previsão.

## Atualizacao 24/12/2026 — Marco M2-D / candidata 8.9.0

- **Baseline real:** 8.8.0, `b7c3fd3` publicado e PM2 online; testes 576/576 persistencia, 13/13 notificacoes, 45 etapas HTTP no MariaDB real e navegacao da candidata aprovada pelo operador.
- **Candidata M2-D:** snapshots completos ja coletados por Pluggy sao gravados em cinco dominios com transacao atomica/identidade `user_id,item_id`/run `RUNNING`, upsert sem apagar ausentes, preservando centavos, categorias existentes e preferencias manuais. Inbox assinada e idempotente (somente enfileira, sem processar), com autenticacao de header e assinatura HMAC, nao exposta como rota publica.
- **Gates:** 40 sombras exclusivamente `TEMPORARY` no schema descartavel, 93 tabelas permanentes vazias, TLS, lock e limpeza. Candidata nao publicada; sem API externa, engine switch, migração de dados reais, jobs ativos ou webhooks remotos. `M2D_OPERATIONAL_SNAPSHOT_INBOX_PASS` e navegador no Odroid continuam pendentes.
- **Macroblocos restantes:** concluir integracao de API/scheduler/importacao financeira com contratos de concorrencia e reconciliacao; migrar dados SQLite via backup/rollback; terminar runtime e operacao multi-instancia. Preferir entregas grandes e correcoes dentro da mesma candidata.

## Marco atual — 8.8.0 candidata M2-C (24/12/2026)

- **Baseline consolidada e comprovada:** 8.7.0 (`7a4b19c`), GitHub `mariadb_implementar`, 560/560 testes de persistencia, 13/13 notificacoes, PM2 8.7.0, navegador SQLite aprovado. Candidato 8.8.0 ainda nao aplicado/homologado no Odroid.
- **M2-C implementado:** leitura real MariaDB de instituicoes/Items, contas, transacoes, Bills, banking e runs na interface EJS do Laboratorio, sem segredos nem writes. Primitiva transacional (FOR UPDATE) impede duas claims de job para o mesmo Item. O scheduler remoto, webhooks, API Pluggy e conciliacao **nao foram ativados**.
- **Ensaio:** 43 sombras e sessao TEMPORARY em `acerttapay_e04c_scratch`; `--check` apenas SELECT; `--exercise-temp` HTTP/EJS e lock sintéticos, com limpeza obrigatoria; `--serve-temp` so 127.0.0.1. Sem migracao real de dados.
- **Consentimento:** operador aprovou continuar e preparar migracao real em 24/12/2026. Antes da transferencia/corte exige mecanismo testado, backup consistente, dry-run, contagem/reconciliacao, manutencao e plano de retorno. Nao inferir autorizacao para operacao destrutiva indiscriminada nem alterar Producao.
- **Proximo bloco:** completar escritor Pluggy com idempotencia e preservacao de categorias, webhooks e scheduler; em paralelo, preparar transferidor SQLite->MariaDB das 93 tabelas com trilha auditavel; somente depois avaliar engine e multi-instancia. Historico abaixo permanece evidência de etapas anteriores.

# Estado vigente — 8.7.0 CANDIDATA M2-B (24/12/2026)

- **8.6.0 validada no Odroid:** 551/551 testes de persistencia, 13/13 notificacoes, PM2 8.6.0 online no instante do log. `git commit` falhou por falta de identidade e `git push` enviou zero commits; o sucesso posterior do commit/push ainda nao foi comprovado. SQLite permanece unico banco operacional.
- **8.7.0 candidata em construcao:** interface Express/EJS de compartilhamentos com autorizacao existente, envio individual, familia com escopo explicito, decisao de duplicidades independente, contestacao, resposta e historico. Composicao reaproveita servicos assinc. M1 e sessao/CSRF MariaDB M2. Schema scratch 93 tabelas permanentes, 35 TEMPORARY. Nenhum corte ou dado real.
- **Aceite ainda necessario:** teste MariaDB/EJS no Odroid: `M2B_OPERATIONAL_EJS_SHARING_PASS` junto a `TEMP_ONLY_CLEANUP_COMPLETE`, depois inspeção visual das areas novas. Nao publicar candidato na branch, nao reiniciar PM2 ou habilitar engine antes desse gate.
- **Pendencias:** rateio local com contatos vinculados precisa de transacao intercontas explicita; Pluggy/webhooks/importacao, agendamentos, sessoes persistentes e arquivo compartilhado, copia/reconciliacao de 48.297 registros e multi-instancia permanecem pendentes.
- **Previsao atual:** 5–8 **pacotes funcionais maiores** apos 8.6.0, incluindo a candidata 8.7.0; apenas estimativa, reavaliar apos a integracao do Pluggy. Correcao de uma candidata deve ser absorvida sem elevar a versao de release.

## Historico de continuidade (M2 8.6.0 e anteriores)

# Estado de continuidade — candidata 8.6.0 / M2 (24/12/2026)

- **Versao instalada comprovada:** 8.5.4 no Odroid, M1 integrado com MariaDB real **PASSOU**: 33 etapas, `M1_HTTP_INTEGRATED_PARITY_PASS` e `TEMP_ONLY_CLEANUP_COMPLETE`. 523 testes de persistencia e 13 notificacoes aprovados no Odroid. Sem migracao de dados reais.
- **Nova candidata, nao instalada:** 8.6.0 implementa primeiro caminho EJS/Express sobre MariaDB em runner separado da aplicacao SQLite. No scratch, apenas 35 tabelas TEMPORARY e identidades ficticias; login Google/cookies MariaDB compoem uma futura trilha com dados migrados, mas sem habilitacao operacional. O SQL da tabela de sessoes persistentes nao e aplicado nesta candidata.
- **Resultado local:** testes dirigidos e verificacoes estruturais, incluindo EJS sintatico com renderizador de teste. **Nenhum ensaio MariaDB/EJS real na maquina de montagem.** Nao publicar a candidata como release final ate rodar `mariadb-m2-operational-web.js --check` e `--exercise-temp` no scratch do Odroid, mantendo Git/PM2 8.5.4.
- **Escopo pendente:** Pluggy e webhooks, compartilhamento com rateio de conta vinculada, recorrencia/sweeps, importacao, jobs, historico e multi-instancia, persistencia integral, migração da base consistente e homologacao visual PWA. O SQLite segue motor atual; `server.js`/`server.runtime.js` nao foram alterados.
- **E07-A/B:** inventario mais recente: 93 tabelas, 1.016 colunas, 48.297 linhas, sem desvio; plano de 152 lotes de 500 registros, sem ciclo de FK. Somente agregados, ainda sem transferencia de registros.
- **Politica de entregas:** manter a 8.6.0 como candidata local ate passar aceites reais; corrigir no mesmo candidato, sem gerar novas versoes Git por teste. A estimativa de pacotes maiores ainda esta **em reavaliacao**; nao repetir estimativas antigas em blocos historicos abaixo como previsao atual.

## Historico de marcos anteriores

# AcerttaPay — Plano mestre de suporte SQLite + MariaDB

> **Documento canônico de continuidade, arquitetura, segurança e implantação por etapas.**
> **Estado vigente — M3 / candidata 8.12.0 (24/12/2026):** 8.11.0 foi publicada na branch `mariadb_implementar` (commit `6ef5c2d`) e validada pelo operador: 611/611 persistência, 13/13 notificações, 47 HTTP reais com MariaDB scratch, telas aprovadas e PM2 8.11.0 online, **SQLite operacional** em `/downloads/acerttapay-recuperado`. O diretório histórico `/opt/cartoes-jp-app` na mídia MMC sofreu corrupção e não é baseline nem alvo de instalação. A 8.12.0 é apenas candidata local sobre o ZIP completo 8.11.0: prepara snapshot SQLite consistente, inventário E07-A, plano E07-B e prova real da cópia **de todas as 93 tabelas** para 93 sombras estritamente TEMPORARY no scratch (com consentimento explícito, TLS, reconciliação valor a valor e rollback). Não há cópia permanente, cutover, API Pluggy ou job automático. O ensaio no Odroid ainda não foi executado nesta versão. Ver `RELATORIO_M3.md`; seções anteriores são históricas.


> **Estado canônico (24/12/2026):** AcerttaPay **8.6.0 CANDIDATA M2** sobre baseline completa 8.5.4; ainda não publicada no Git/PM2. O operador comprovou `M2_OPERATIONAL_EJS_PARITY_PASS` com 26 HTTP reais, autenticação e sessão MariaDB, CSRF, EJS, cartões, finanças, pagamentos, compras, duas identidades fictícias e `TEMP_ONLY_CLEANUP_COMPLETE` no scratch `acerttapay_e04c_scratch`; o operador confirmou que o login e a navegacao de todas as partes disponibilizadas na pagina de teste M2 funcionaram sem problemas apos corrigir o timeout de inatividade do preview. A homologacao Desktop/Mobile/PWA integral e o encerramento da ultima sessao temporaria permanecem sem confirmacao.
> **Última versão instalada e operacional:** AcerttaPay **8.5.4** com SQLite; 523/523 testes de persistência e 13/13 notificações no Odroid, e M1 `M1_HTTP_INTEGRATED_PARITY_PASS` com 33 etapas reais. Nenhum dado migrado nem engine operacional alterado.
> **Histórico:** seções datadas abaixo registram decisões e estados anteriores, não substituem este cabeçalho como referência de continuidade. O escopo de 8.6.0 é restrito à interface EJS de laboratório, não à migração integral do AcerttaPay.


## 8.5.2 — Bloqueio do passo 24 no MariaDB scratch

- Log real recebido: `--check` `M1_READONLY_PASS` (93 tabelas permanentes vazias, TLS, 34 TEMPORARY validadas). `--exercise-temp` falhou na área `share`, passo HTTP 24, após seed e outros módulos passarem. **Ainda não existe `M1_HTTP_INTEGRATED_PARITY_PASS` real.**
- Causa provável identificada por auditoria do SQL: consulta `app_settings WHERE key=...` usava identificador `KEY` reservado no MariaDB. Corrigido com delimitadores e parâmetro SQL. Teste reproduz a rejeição com simulação de sintaxe MariaDB em uma jornada HTTP completa.
- Falha independente de publicação Git no Odroid: instalação de 8.5.1 trouxe script atualizado mas deixou `package.json` e PM2 em 8.5.0; o pacote consolidado ZIP do usuário contém os metadados 8.5.1 corretos. O incremental 8.5.2 atualiza obrigatoriamente package, lockfile e PWA em conjunto.
- Diagnóstico seguro: `M1_FAIL` pode incluir status HTTP, código de negócio, código e errno do driver somente dentro de padrões permitidos; sem SQL, senhas, parâmetros, payloads ou identificadores privados.
- Não altera runtime, integrações Pluggy, compartilhamentos operacionais, migração ou schema. SQLite segue ativo. Instalar no Laboratório e confirmar `node -p "require('./package.json').version"` = 8.5.2; depois executar `--check`; ensaio `--exercise-temp` apenas contra `acerttapay_e04c_scratch` e após validação/autorização.
- Estimativa de marcos **permanece 3 a 5 pacotes MAIORES adicionais após primeiro checkpoint**. Este PATCH corretivo é adicional e não pode ser considerado conclusão do M1; avisar o operador se forem necessários outros ZIPs.

## 8.5.1 — Correção de bloqueio M1, sem ativar MariaDB operacional

- 8.5.0 foi instalada no Odroid: **503/503 persistência + 13/13 notificações**, PM2 online. `--check` na MariaDB real scratch passou (93 tabelas vazias, TLS); `--exercise-temp` falhou com `M1_UNEXPECTED_FAILURE`, sem etapa ou código SQL visível.
- Correção 8.5.1: nomes `fin_v2_*` válidos na allowlist; clonagem em duas etapas exclusivamente `TEMPORARY` para evitar a origem e o destino de `LIKE` com o mesmo nome; verificação do scratch permanente pela segunda conexão; resumo de erro só com fase, tabela permitida, número de requisição/área HTTP e errno do driver quando disponível; rollback/cleanup não presume sucesso.
- **Ensaios MariaDB reais E08-E..J e M1 ainda pendentes**: testes simulados locais não são homologação. Nenhuma transferência de dados reais, nenhum engine switch, nenhuma alteração estrutural do banco operacional.
- Contagem de escopo: mantém-se **4–6 marcos/pacotes maiores desde a 8.4.18**, com **3–5 grandes entregas ainda projetadas após o primeiro checkpoint**, além da correção PATCH 8.5.1. Revisar a estimativa se a integração real exigir mudança.

## Marco 1 — 8.5.0: entrada HTTP integrada para Laboratório (checkpoint, ainda não concluído)

- **Última versão comprovada no Odroid:** AcerttaPay **8.4.18**, com **493/493 testes de persistência + 13/13 notificações = 506/506**, PM2 online conforme log do operador. `8.5.0` foi preparada sobre essa baseline, com versão/lock conferidos.
- **Novo resultado transversal:** HTTP real com serviços assíncronos existentes dos cartões, Controle Financeiro, compras/rateios e compartilhamentos, além de avisos/contestação; uma sessão MariaDB temporária do scratch executa todo o percurso, sem carregar o runtime SQLite. O teste local usa SQL em memória, **não o MariaDB real**.
- **Ensaio operacional permitido:** `node scripts/mariadb-m1-integrated-http.js --check` somente SELECT; após PASS e autorização específica `--exercise-temp` reproduz a jornada em 34 tabelas TEMPORARY, com TLS, 2 conexões e cleanup; `--serve-temp` somente loopback permite inspeção manual. Esses comandos não rodam no PM2 nem são ativados por variável de engine.
- **Limite explícito:** `server.runtime.js`, EJS/PWA real, Pluggy, auth/sessão real e jobs ainda usam SQLite ou serviços legados. A formação de rateio compartilhado para contato vinculado continua bloqueada e requer uma única transação entre contas. O Marco 1 permanece incompleto; não autorizar cutover por esta etapa.
- **Planejamento aprovado:** quatro marcos, **estimativa 4–6 pacotes maiores a partir da 8.4.18**, e aviso explícito ao usuário antes de alterar a faixa. Não fazer novos incrementais para um SELECT isolado.
- Evidência: [RELATORIO_M1](RELATORIO_M1.md) e [release 8.5.0](../releases/8.5.0.md).

## Estado atual — E08-J / 8.4.18 (candidato de Laboratório)

- **Baseline:** 8.4.17 reconstruída, package/lock idênticos e 13/13 arquivos do incremental E08-I conferidos. O operador comprovou a instalação e a suíte dirigida **478/478** no Odroid, não homologação do MariaDB real.
- `purchaseSharingAsync.service.js` recebeu **syncInstallments** com escolha explícita de **uma parcela**, **esta e seguintes** ou **todas**. Validação de raiz e de sequências (2 a 120, competências consecutivas, rótulos e mesma data/cartão), vínculos, status, total dos rateios e guardas Pluggy/recorrência antes do primeiro INSERT. Uma transação por família selecionada, rollback integral e idempotência.
- Cada projeção de recebimento, duplicidade e contestação permanece **individual** por competência. Não há herança automática de autorização, ampliação de histórico, criação de família ligada no destinatário, reenvio, alterações futuras, rotinas assíncronas completas ou integração com o runtime SQLite. O serviço é opt-in por injeção, sem motor MariaDB operacional.
- `mariadb-e08j-family-sharing-parity.js` possui `--check` read-only e `--exercise-temp` separado, somente scratch `acerttapay_e04c_scratch` e 22 tabelas temporárias/dados inventados. Prova com driver MariaDB real no Odroid **pendente**.
- **Macroprogresso:** E08-C loader sintético e E08-D preboot comprovados, E08-E/F/G/H/I/J domínios isolados sendo desenvolvidos; nenhum deles equivale a compatibilidade integral de rotas, jobs, Pluggy ou multi-instância. Estimativa de planejamento **7 a 13 pacotes após a 8.4.17**, sujeita a reavaliação; o intervalo anterior 6-8 referia-se a blocos macro, 8-14 a pacotes incrementais, não a retrocesso real.
- Evidências: [RELATORIO_E08J](RELATORIO_E08J.md) e [release 8.4.18](../releases/8.4.18.md).

## Estado atual — E08-I / 8.4.17 (candidato de Laboratorio)

- **Ultima versao comprovada no Odroid:** 8.4.16 (`bf54336`) com 447/447 testes direcionados e PM2 online; E08-H validada no escopo do log. Ensaios MariaDB reais E08-E/F/G/H pendentes.
- **Novo nucleo de compartilhamentos isolado:** repository/service MariaDB com transacao unica para ambos os usuarios, SELECT FOR UPDATE em ordem, conta/amizade/vinculo, compras locais simples, projeção de destinataria, categoria normalizada, cartao sintetico/mapeado, compra, rateio, notificacao e evento juntos. Revisao de duplicidades independentes, contestacao individual, aceite/recusa pelo titular e reversao da compra manual protegida por snapshot.
- **Nao equivale ao motor pronto:** somente ocorrencia unica sem importacao Pluggy, familia, agenda, reenvio ou propagacao futura. Estados legados nao cobertos e alteracoes incompletas falham fechados; sem troca de runtime nem ativacao MariaDB.
- **Teste scratch E08-I:** `mariadb-e08i-sharing-parity.js --check` somente leitura; `--exercise-temp` apos PASS usa 22 TEMPORARY, duas conexoes e carga inventada. Ensaio real do Odroid **pendente**. Nenhum banco permanente ou dado real alterado.
- **Documentos:** [RELATORIO_E08I](RELATORIO_E08I.md) e [release 8.4.17](../releases/8.4.17.md). Os blocos E08-H e anteriores continuam abaixo como historico.

## Estado atual — E08-H / 8.4.16 (candidato de Laboratorio)

- **Base comprovada:** 8.4.15 instalada no Odroid, `git pull` ate `a1c32ad`, 409 testes de persistencia + 13 de notificacoes aprovados e PM2 online, segundo log enviado pelo operador em 24/12/2026. Nao confundir com ensaio MariaDB real do E08-G, ainda pendente.
- **Novo nucleo local de compras/parcelas/rateios:** repository/service em Promise, com travamento do registro do usuario, transacao MariaDB unica, limites de precisao, competencia por fechamento do cartao (dias do mes), escopo atual/futuro, categorias, rateio igual e exato, e rollback em falha. **Nao ligado ao runtime SQLite; nao disponivel em rotas publicas.**
- **Compartilhamentos e Pluggy:** guardas fail-closed bloqueiam compras importadas, vinculos Pluggy, projeções e contatos com outra conta. Este escopo nao implementa acordos, duplicidades, notificacoes ou a sincronizacao entre usuario titular e destinatario. Recorrencias criadas na trilha nova ainda nao ativam scheduler MariaDB.
- **Ensaio protegido:** `mariadb-e08h-purchase-ledger-parity.js --check` consulta apenas metadata do `acerttapay_e04c_scratch`; `--exercise-temp` apos PASS usa 15 tabelas temporarias e duas sessoes, sem transferir dados reais ou escrever DDL permanente. Teste MariaDB real no Odroid pendente.
- **Dependencias restantes:** adaptacao integral das transacoes/compartilhamentos/Pluggy/importacao/categorias, migrador com manutencao global e WAL, wizard 3 modos, pareamento 30 minutos, multi-instancia com sessoes, jobs e arquivos, homologacao de operacoes financeiras. Sem cutover autorizado.
- **Documentos:** [RELATORIO_E08H](RELATORIO_E08H.md) e [release 8.4.16](../releases/8.4.16.md).

## Estado atual — E08-G / 8.4.15 (candidato de Laboratório)

- **Novo domínio de Controle Financeiro assíncrono isolado:** `src/repositories/financeControlAsync.repository.js` e `src/services/financeControlAsync.service.js` suportam consulta de mês e fluxo, recebimentos, despesas variáveis, despesas fixas, pagamento/estorno, edição isolada/seguintes, pausa, reativação, prazo e encerramento. SQL MariaDB usa placeholders e `ON DUPLICATE KEY UPDATE` onde necessário; totais inteiros são retornados como texto e conferidos com BigInt antes da conversão segura para a UI. IDs não representáveis em JavaScript falham fechados.
- **Modelo de execução e segurança:** todo comando financeiro no serviço MariaDB é protegido por `withTransaction` com conexão fixa e `SELECT id FROM users ... FOR UPDATE`, valida escopo/competências fechadas na mesma transação, e impede INSERTs dependentes de plano sem vínculo ao usuário no SQL. Leituras de mês/fluxo usam snapshot transacional do driver. **Este lock não protege outras instâncias SQLite, rotas legadas ou jobs; não autoriza cutover.**
- **Preservação do aplicativo instalado:** o serviço síncrono SQLite continua injetado no `server.runtime.js`; módulos legados, backups e banco operacional não mudam. `src/controllers/financeControl.controller.js` aguarda a operação para respostas HTTP e trata rejeição do Express 4 sem segunda resposta. Nenhum novo fluxo MariaDB é ativado por `.env`.
- **Prova local:** testes de paridade contra duas bases SQLite sintéticas independentes com contrato MariaDB simulado; incluem competência fechada, dia 31 em fevereiro, prazo sem prorrogação na pausa, futuro vs passado, datas efetivas, centavos sem arredondamento, multiusuário e rollback. **Não equivalem a ensaio MariaDB real.**
- **Ensaio MariaDB isolado:** `scripts/mariadb-e08g-finance-control-parity.js` aceita somente `--check` (TLS, esquema scratch exato e 93 tabelas permanentes vazias) ou `--exercise-temp` após PASS, duas conexões e lock. Exercita dez tabelas `TEMPORARY`, dados exclusivamente inventados, rollback e cleanup, sem gravar no `acerttapay_lab` nem ler o SQLite real. Ensaio real no Odroid **pendente**.
- **Pré-requisitos ainda pendentes:** E08-E e E08-F scratch reais, adaptação de compras/parcelas/rateios/compartilhamentos e categorias, orquestração global de manutenção e backup WAL, migração integral reconciliada, wizard (três modos e pareamento 30 minutos), sessões/jobs/webhooks multi-instância, falhas e homologação. Não estimar percentual concluído pelo número de subetapas.
- **Documentação:** [RELATORIO_E08G](RELATORIO_E08G.md) e [release 8.4.15](../releases/8.4.15.md). E08-F encontra-se instalada no Odroid conforme log 24/12/2026, porém seu ensaio de MariaDB real permanece sem evidência.

## Estado anterior — E08-F / 8.4.14 (instalada no Odroid; ensaio scratch pendente)

- **E08-E 8.4.13 INSTALADA e testada no Odroid, parcialmente validada:** `git pull` avancou de `60b580a` para `62acf1e` em `mariadb_implementar`; os logs apresentam 370/370 testes de persistencia, 13/13 notificacoes e PM2 8.4.13 online. Ainda faltam comprovacao do ensaio `mariadb-e08e-notification-parity.js --check` / `--exercise-temp` no scratch real e validacao das acoes de notificacoes entre contas separadas. Nao considerar E08-E homologada em MariaDB real sem essas evidencias.
- **E08-F implementada e testada localmente:** `src/repositories/cardsAsync.repository.js` usa consultas parametrizadas portaveis ao contrato Promise para listagem de cartoes locais, virtuais/sinteticos e vinculados ao Pluggy, cadastro, cor, edicao e ativacao. Centavos acima de `2^53` sao lidos como texto decimal exato e formatados com BigInt, sem arredondamento. O servico oferece metodos async sem romper a API sincrona historica; controllers Express 4 aguardam SQL e nao anunciam sucesso em erro.
- **Exclusao conservadora:** no SQLite segue `db.transaction()` sincrona historica e protecao de historico/compartilhamento. MariaDB isolado exige `withTransaction()` com conexao fixa, `SELECT ... FOR UPDATE`, verificacao de historico e rollback; **bloqueia** mutacoes de cartao quando uma service de compartilhamentos ainda estiver ligada ao SQLite. Essa trilha NAO esta habilitada no runtime operacional nem substitui a futura portabilidade de compartilhamentos.
- **Ensaio real E08-F ainda pendente:** `node scripts/mariadb-e08f-cards-parity.js --check` e, somente se PASS, `--exercise-temp`, exclusivamente no `acerttapay_e04c_scratch` com TLS, 93 tabelas permanentes vazias, duas conexoes e lock. Usa 10 tabelas TEMPORARY homonimas, linhas inventadas, leitura BIGINT, escopo de usuarios, protecao Pluggy, CRUD e rollback. Todas as temporarias sao removidas; `acerttapay_lab` fica intocado. O script nao abre SQLite real nem alterna engine.
- **Limites E08-F:** apesar de operar a carteira no SQLite via Promise, o restante do aplicativo continua sincrono, com agregacoes financeiras, compartilhamentos, sessoes e jobs dependentes do banco atual. Sem cutover, DDL, migrations, alteracao de `.env`, migracao efetiva, wizard ou multi-instancia. [RELATORIO_E08F](RELATORIO_E08F.md) e [release 8.4.14](../releases/8.4.14.md).
- **Aceleracao com portas de qualidade:** agrupar por dominio completo sempre que seguro, nao criar um pacote para cada SELECT; manter regressao baselined, diferenciar teste simulado de MariaDB real, exigir paridade funcional e preservar historico financeiro antes de autorizar o motor.

## E08-D — 8.4.12: manutencao anterior ao bootstrap (homologada no Odroid)

- **Motivacao:** a inicializacao anterior executava `bootstrapDatabase()` (e migrations SQLite) antes de importar `server.runtime.js`. Uma tela ou middleware no runtime surgiria tarde demais para proteger o SQLite durante a futura janela de corte.
- **Implementado:** `server.js` avalia `getMaintenanceStartup()` antes do bootstrap. Quando explicitamente habilitado, carrega somente `src/app/maintenanceServer.js` (Node HTTP nativo), sem migrations, abertura SQLite, sessoes, runtime financeiro ou schedulers. HTTP 503 em rotas de leitura/escrita, pagina sem cache, `Retry-After: 120`, rejeicao de upgrade/CONNECT/100-continue e readiness negativa.
- **Opt-in estrito, nao habilitar nesta entrega:** `ACERTTAPAY_MAINTENANCE_MODE=prebootstrap` mais `ACERTTAPAY_MAINTENANCE_CONTROL_FILE` absoluto, externo ao repositorio, privado `0600`, com JSON exato `{"enabled":true,"mode":"prebootstrap","version":1}`. Caminhos/formatos/permissoes invalidos falham antes de abrir banco e nao retornam ao SQLite; escolha fixa ate reinicio.
- **Com modo desligado:** segue exatamente o caminho SQLite existente, sem alterar consultas, migrations, servicos financeiros, jobs ou selecao da engine. Nenhum `.env` deve ser atualizado para ativar manutencao nesta etapa.
- **Limite estrutural:** nao e manutencao global: processos CLI, outras instancias PM2, webhooks externos, drenagem de requisicoes e protecao de escrita na persistencia ainda precisam de orquestracao E08 antes de qualquer transferencia real. Nao foi criado canal administrativo para progresso.
- **Validacao E08-D:** os 23 testes novos passaram na entrega original. O operador instalou a 8.4.12 no Odroid e comprovou 353/353 persistencia, 13/13 notificacoes, PM2 8.4.12 online e navegacao `/detalhamento` + `/month`. A suite geral local da 8.4.12 teve 189 falhas historicas, nao aprovada. Esta homologacao nao comprova o modo de manutencao ativado, nem cutover.
- **Referencia:** [RELATORIO_E08D](RELATORIO_E08D.md) e [release 8.4.12](../releases/8.4.12.md).

## E08-C — homologacao tecnica recebida apos a 8.4.11

- O usuario comprovou no Odroid que a correcao `E08C_SCRATCH_TABLE_DRIFT` funcionou: **343/343 testes**, 93 tabelas / 1.018 colunas / 605 entradas de indice, 196 registros ficticios em 16 lotes, reconcilicao/rollback/cleanup aprovados, **0 registros reais** migrados. `acerttapay_lab` intacto; SQLite segue ativo.
- A secao historica da correcao E08-C abaixo conserva o estado no momento do PATCH 8.4.11; nao interpretar sua antiga pendencia como status atual.

## Correcao E08-C — 8.4.11 (aguardando validacao no Odroid)

- **Sintoma real:** `E08C_FAIL E08C_SCRATCH_TABLE_DRIFT` durante a verificacao exclusivamente de leitura da 8.4.10; `--exercise-temp` NAO deve ser usado enquanto `--check` falhar.
- **Diagnostico no codigo:** a lista devolvida por `ORDER BY TABLE_NAME` no MariaDB era comparada posicionalmente com uma lista `.sort()` em JavaScript, embora a ordenacao por collation possa divergir. E07-D ja validava corretamente a identidade do conjunto de tabelas no mesmo scratch.
- **PATCH:** verificacao do conjunto exato (93 nomes validos sem ausentes, extras ou duplicados). Preservados controles de TLS, scratch fixo, vazio, colisoes, rollback e cleanup. Nao inclui escrita em MariaDB nem alteracao do SQLite.
- **Prova local:** teste com catalogo invertido passa, enquanto catalogo ausente/extra/duplicado falha antes de staging. Causa especifica do Odroid ainda exige reteste real; se persistir investigar drift verdadeiro com consultas somente leitura.

## Estado vigente - E08-C (8.4.10; carregador integral validavel no driver real, TEMPORARY)

- **E08-B HOMOLOGADA tecnicamente no Odroid:** commit `428267a`, 315/315 testes persistencia e 13/13 notificacoes (328/328), PM2 8.4.9 iniciou. `E08B_WIRE_DRYRUN_PASS`: 93 tabelas, 47.788 registros, 592.920 campos, 1.038 lotes, 0 conexoes MariaDB e 0 SQL writes. Arquivos agregados privados na pasta persistente `$HOME/.local/state/acerttapay-lab/e08b/`.
- **E08-C IMPLEMENTADA/TESTADA localmente:** SQLite `:memory:` com esquema sintetico das 93 tabelas (sem dados reais), fixture 196 registros em 13 tabelas; dados incluindo PK composta, BLOB de 70 KiB, BigInt acima de `2^53`, centavos e DOUBLE. A mesma rotina parametrizada E08-B `insertAndCheckBatch` e exercitada com `mariadb@3.5.6` num destino de tabelas de sessao `e08c_*` com schema estrutural verdadeiro. Todo INSERT ocorre APOS validar 93 clones TEMPORARY, com ROLLBACK e cleanup sem COMMIT.
- **Gate somente leitura:** `--check --plan /.../E07B_Planejamento_Readonly.json` valida TLS, 93 tabelas originais vazias, identidade do scratch e ausencia de colisoes de nomes; nao cria tabelas, lock nem transacao. `--exercise-temp` exige acao explicita e lock, refaz o gate, valida colunas e indices, transfere 196 linhas ficticias e verifica a limpeza posterior; nenhuma carga real. O relatorio de sucesso inclui apenas contagens.
- **Seguranca:** nomes fixos `e08c_*`, conexao unica, DML apenas nas temporarias, nenhuma permissao de `--apply`, selecao arbitraria de banco, SQLite operacional, deploy, migrations ou cutover. Falhas de DDL, DML, reconciliacao, rollback e limpeza falham fechado.
- **Limitacoes:** clones `CREATE TEMPORARY TABLE LIKE` nao copiam FK nem triggers; E07-E testou regras reais separadamente. Este exercicio NAO demonstra capacidade de importar 47.788 linhas em definitivo, nem estabilidade do runtime MariaDB. A validacao do driver no Odroid continua pendente.
- **Proximos macroblocos maiores:** preparacao de migracao verificavel a partir de snapshot WAL sob manutencao e autorizacao especifica; adaptacao ampla de acessos SQLite sincronos do runtime para driver async; wizard com modos SQLite/MariaDB/vinculacao, ativacao de pareamento administrada por 30 minutos; integracao multi-instancia de sessoes, arquivos e jobs. Restaurabilidade e tratamento de segredos precisam ser comprovados antes de operar com dados reais.

## Historico — E08-B (8.4.9; nucleo de carregamento integral, SEM migracao)

- **E08-A HOMOLOGADA tecnicamente no Odroid:** `git pull` até commit `8c379e5` da branch `mariadb_implementar`, persistência 295/295 + notificações 13/13 (**308/308**), PM2 8.4.8 iniciado. `E08A_SOURCE_PAYLOAD_PASS tables=93 rows=47788 values=592920 issues=0 stalePlans=0 SQLiteReadOnly=1 MariaDBConnections=0 SQLWrites=0 DataExport=0`. Relatórios privados persistentes no `$HOME/.local/state/acerttapay-lab/e08a/`. Não houve migração real.
- **E08-B IMPLEMENTADA nesta entrega:** o núcleo `src/persistence/mariadb/e08bTransfer.js` monta a ordem das 93 tabelas a partir de E07-B e do snapshot E04, exclui colunas geradas do `INSERT`, preserva os valores originais `BIGINT`, centavos, `DOUBLE`, BLOB, textos e `NULL`, monta `INSERT`s parametrizados por lote, verifica `affectedRows`, relê usando PK simples ou composta e detecta diferenças de conteúdo com hash interno canônico. A função de ensaio injetado exige marcador de destino **somente sintético**, schema scratch com TLS e **ROLLBACK obrigatório**, nunca `COMMIT`. **Não oferece caminho real de gravação MariaDB.**
- **E08-B CLI para o operador:** `scripts/mariadb-e08b-wire-dryrun.js` lê o SQLite explícito em modo somente leitura com transação consistente, verifica tabela/coluna/trigger/integridade, varre toda a carga (inclusive dados privados apenas em memória), aplica a codificação do futuro transporte e compara o roundtrip local. Relatórios apenas com contagens, em diretório 0700 / arquivos 0600, sem qualquer payload ou hash. Não abre conexão MariaDB. Um PASS não autoriza copiar nem mudar o motor.
- **Separação proposta para próximos blocos maiores:** integrar a camada de gravação real SOMENTE em destino descartável e explicitamente autorizado, depois preparar um migrador transacional completo e verificável sobre snapshot WAL durante manutenção; em paralelo converter TODOS os consumidores SQLite do runtime, preparar wizard de três modos/pareamento admin habilitável por 30 minutos, e coordenar sessões/uploads/jobs entre instâncias. Ainda **não existe garantia de um número fixo de pacotes** nem autorização de transferência real.
- **Bloqueios antes de E08 efetiva:** evitar alterações de `AUTO_INCREMENT` InnoDB em ensaios, preservar origem e histórico, credenciais e tokens, PKs/FKs/triggers em operação real, restaurabilidade dos backups, capacidade de rollback, TLS, proteção de jobs/notificações e 21 alertas npm em avaliação. `acerttapay_lab` continua vazio; SQLite operacional. E08-B local aguarda validação no Odroid.

## Histórico — E08-A (8.4.8; homologada posteriormente no Odroid)

> Os parágrafos abaixo preservam o estado **no momento da entrega da 8.4.8**. A E08-A já foi homologada conforme os resultados registrados acima; referências a validações pendentes nesses parágrafos são históricas.



> **Baseline reconstruída e conferida:** AcerttaPay 8.4.7, `package.json` e `package-lock.json` coerentes, 11/11 arquivos do último incremental idênticos. **Nova versão 8.4.8:** E08-A implementada/testada localmente, aguardando aplicação/ensaio real no Odroid. **Banco ativo SQLite; MariaDB `acerttapay_lab` vazio e intacto.**

- **E07-F HOMOLOGADA pelo usuário no Odroid:** `git pull` até commit `80d0bdc`; 278/278 testes de persistência e 13/13 notificações (**291/291**), PM2 8.4.7 iniciado; `E07F_READONLY_PASS` e `E07F_BATCH_PARITY_PASS` no MariaDB real scratch com TLS, 730 linhas fictícias em 19 lotes, seis tabelas temporárias, rateios/centavos, rollback e `TEMP_ONLY_CLEANUP_COMPLETE`. Nenhuma migração de dados reais.
- **Mudança de ritmo aprovada pelo pedido de aceleração:** encerrar a sequência E07-A/B/C/D/E/F de provas sintéticas. Priorizar agora componentes reutilizáveis no fluxo real, sem afirmar que o cutover esteja pronto.
- **E08-A IMPLEMENTADA:** `scripts/mariadb-e08a-source-readiness.js` examina somente em leitura o `data/app.db` explicitamente selecionado no Laboratório. Valida valores existentes contra tipos/limites do candidato MariaDB: 93 tabelas, 1.016 colunas, FK, quick_check, contagens E07-B, `BIGINT`/centavos, UTF-8, `VARCHAR`, `TEXT/MEDIUMTEXT`, BLOB e `NULL`. Os relatórios apresentam somente tabelas/colunas/contagens de incompatibilidades; **não exportam linhas, IDs, senhas, passkeys, tokens, BLOBs, conteúdo financeiro ou hashes**. Arquivos privados em diretório persistente, `0700`/`0600` e sem sobrescrita.
- **Status E08-A:** suíte nova local aprovada, **execução no SQLite real do Odroid ainda pendente**. Mesmo `E08A_SOURCE_PAYLOAD_PASS` não autoriza migração, instalação DDL, alteração de engine ou cutover.
- **Macroblocos restantes (não equivalem a números fixos de pacotes):** (1) migrador integral, manutenção/snapshot WAL/reconciliação/corte; (2) converter todas as operações de banco do aplicativo e suas transações para MariaDB; (3) wizard SQLite/MariaDB/pareamento com autorização admin ativa no máximo 30 minutos; (4) sessões/arquivos/jobs compartilhados e testes de múltiplas instâncias. Não há estimativa honesta de quantos PATCHes sem auditoria completa dos consumidores SQLite.
- **Pendências obrigatórias:** revisar restore de backup antes de qualquer corte, política de tratamento/rotação dos segredos, certificados TLS, permissão de schema/migrations separada, integridade dos meses fechados e financeiras, 21 alertas npm e operação coordenada de jobs, uploads e sessões. **Nenhuma transferência real está aprovada nesta entrega.**

## Histórico — E07-F (8.4.7; reconciliação por lotes sintéticos)

- **E07-E HOMOLOGADA pelo usuário no Odroid:** git pull `e1085e9` na branch `mariadb_implementar`, PM2 8.4.6 iniciou, 255/255 testes de persistência e 13/13 notificações aprovados (**268/268**). `E07E_READONLY_PASS` validou TLS, 93 tabelas InnoDB vazias, 85 FKs, 38 CHECKs e três triggers. `E07E_REAL_CONSTRAINTS_ROLLBACK_PASS` inseriu/testou **18 linhas 100% inventadas em dez tabelas PERMANENTES exclusivamente do scratch** e reverteu, incluindo 8 bloqueios de FK/índices/triggers; resultado `ROLLBACK_AND_EMPTY_VERIFIED`, 93 tabelas novamente vazias e AUTO_INCREMENT igual antes/depois. **Não houve migração real**.
- **E07-F ENTREGUE E DEPOIS HOMOLOGADA NO ODROID:** novo `src/persistence/mariadb/e07fBatch.js` produz 730 registros fictícios numa SQLite **em memória** (2 usuários, 2 cartões, 4 pessoas, 240 compras, 480 rateios e 2 BLOBs). Origem nunca abre arquivos do projeto ou SQLite operacional. Novo CLI `scripts/mariadb-e07f-batch-parity.js` usa TLS e exclusivamente `acerttapay_e04c_scratch`, oferece `--check` somente leitura e `--exercise-temp` opt-in que cria **seis tabelas TEMPORARY e07f_***, transfere por lotes parametrizados de 48 (19 lotes), confere IDs, contagens, texto/Unicode/NULL/BLOB, centavos e BigInt via SHA-256 canônico por lote, commit apenas de dados TEMPORARY e teste posterior de mutação + rollback. Exclui os objetos temporários mesmo após falha.
- **Testes novos:** 23/23 unitários/simulados aprovados na montagem (erro DDL, lote incompleto, contagem divergente, conteúdo adulterado, rollback ou cleanup com erro); ver `docs/roadmaps/RELATORIO_E07F.md` para total dirigido e verificadores após embalagem. **Homologação posteriormente confirmada pelo usuário**: `E07F_READONLY_PASS`, `E07F_BATCH_PARITY_PASS` e `TEMP_ONLY_CLEANUP_COMPLETE` no MariaDB real.
- **Limites:** os 730 registros são **fictícios** e referem-se a seis modelos reduzidos; o teste não cobre a cópia de todas as 93 tabelas, 47.788 linhas reais, gatilhos/constraints nas temporárias (cobertos parcialmente em E07-E), recuperação multi-instância ou troca do motor. Nenhum `COMMIT` de dados permanentes é realizado. `acerttapay_lab` permanece vazio.
- **Próximos gates:** ampliar planejamento do loader integral, reconciliação de payloads sensíveis/rotacionados, revisão do restore, manutenção/global read-only durante o cutover, backup SQLite WAL consistente, recuperação de falhas e gestão de jobs/sessões; habilitar dados reais **somente com aprovação específica**. Manter wizard 3 modos e pareamento administrativo com autorização ativa por 30 minutos no escopo futuro. Auditoria dos 21 alertas npm segue pendente; evitar `npm audit fix --force`. Relatórios privados no `$HOME/.local/state/acerttapay-lab/`.

## Estado vigente — E07-E (8.4.6; constraints reais com rollback obrigatório)

- **E07-D HOMOLOGADA pelo usuário (Odroid, 23/12/2026):** PM2 8.4.5 iniciado, 240/240 persistência e 13/13 notificações aprovados (253/253); `E07D_METADATA_PASS` validou 93 tabelas, 1.018 colunas, 85 FKs; `E07D_TEMP_STAGE_PASS` criou e limpou 93 clones temporários, comparou 605 entradas de índices e reiterou 12 registros sintéticos (`TEMP_ONLY_CLEANUP_COMPLETE`). Não houve cópia de dados reais.
- **E07-E NOVA:** `scripts/mariadb-e07e-real-constraints-rollback.js` exige plano E07-B agregado e válido, TLS e somente `acerttapay_e04c_scratch`. O modo `--check` é somente leitura, verifica 93 tabelas vazias, FKs habilitadas, 93 engines InnoDB e três triggers com corpo esperado. O modo `--exercise-rollback` requer confirmação textual explícita e trava por conexão, testa 18 registros inventados em dez tabelas permanentes do schema **descartável**, rollback inevitável, conferência de 93 tabelas vazias após o teste e comparação de AUTO_INCREMENT antes/depois; nenhuma operação COMMIT ou DDL.
- **Risco importante:** pela primeira vez o teste faz INSERT/UPDATE/DELETE em tabelas verdadeiras do *scratch*, embora revertidos. Portanto, não é equivalente ao ensaio 100% TEMPORARY anterior. O operador deve confirmar o escopo e executar o modo de escrita **somente após `--check`**; o script nunca deve rodar em `acerttapay_lab`, em base com dados existentes ou fora do Laboratório. Testes locais são com conexão simulada: **15/15 novos aprovados**, seleção dirigida final 250 aprovados/5 ignorados persistência e 13/13 notificações (0 falhas). Suíte geral 1.365/1.170 aprovados/189 falhas históricas/6 ignorados, não aprovada (executada antes do último reforço de engine/trigger; dirigida final repetida). **Homologação real pendente**.
- **Cobertura:** integridade referencial e violações esperadas, unicidade de rateio e perfil, proteção de cartão compartilhado, imutabilidade de compra Pluggy vinculada, guarda de gravação, edição de categoria, recorrência, centavos, compartilhamento e separação de dois usuários. IDs explícitos negativos reduzem risco de incrementar sequências; contadores são comparados antes/depois por precaução — valores AUTO_INCREMENT do InnoDB não são transacionais. Não cobre todos os módulos, operações funcionais reais ou dados dos 47.788 registros.
- **Próximo gate E07-F:** ampliar lotes sintéticos, reconciliar metadados sensíveis e planejar dry-run completo **somente após aprovação específica de migração**, corrigindo a rotina de restore de backup e mantendo o SQLite operacional. O wizard de três modos e a permissão de pareamento por 30 minutos seguem aprovados para implementação futura, não implementados. Manter os relatórios em diretório persistente privado, nunca somente `/tmp`.

## Histórico — E07-D (8.4.5; staging TEMPORARY das 93 tabelas, sem dados reais)

- **E07-C HOMOLOGADA tecnicamente no Odroid:** 222/222 persistência e 13/13 notificações (235/235). No MariaDB descartável `acerttapay_e04c_scratch`, `E07C_READONLY_PASS` e `E07C_SYNTHETIC_PARITY_PASS` confirmaram TLS, 12 registros inventados em seis tabelas temporárias, centavos, BigInt, Unicode, BLOB, rollback e `TEMP_ONLY_CLEANUP_COMPLETE`. PM2 8.4.4 iniciou; não afirmar homologação da engine MariaDB para usuários.
- **E07-D IMPLEMENTADA nesta entrega, aguardando instalação/ensaios no Odroid:** `scripts/mariadb-e07d-full-schema-stage.js` exige E07-B agregada e ordenada em diretório persistente (`$HOME/.local/state/acerttapay-lab/e07b`), confere TLS e cada nome/tipo/collation das 93 tabelas e 1.018 colunas no scratch. `--check` é somente leitura; `--exercise-temp` cria 93 clones temporários vazios `e07d_*` com `CREATE TEMPORARY TABLE ... LIKE`, compara colunas/índices e reaproveita os **12** registros sintéticos E07-C em seis outras temporárias, limpando tudo. É um teste de *staging*, não carregador integral.
- **Proteção essencial:** cópias temporárias `LIKE` não trazem FKs/triggers; estas continuam verificadas separadamente no scratch. **Nenhum dado real dos 47.788 registros foi transferido**. `acerttapay_lab` fica preservado e o runtime continua SQLite. Não executar SQL permanente, migrations ou mudanças do seletor de engine.
- **Testes da montagem:** 18/18 regressões E07-D aprovadas; persistência 235 aprovados, cinco ignorados (falta driver SQLite nativo nesta montagem), zero falhas; notificações 13/13 aprovados. Suíte geral alcançou 1.350 casos e foi interrompida por limite de execução antes do resumo, com 189 falhas observadas nominalmente iguais às da 8.4.4; não declarar a suíte aprovada.
- **Após ensaio E07-D real:** E07-E deve exercitar registros sintéticos nas tabelas estruturais verdadeiras, com FKs/guards, grandes volumes, falhas parciais, soma de centavos, sequências/auto_increment, rateios, Pluggy e isolamento multiusuário. Só depois planejar dry-run de dados reais mediante autorização específica, snapshot WAL íntegro e manutenção global; não converter E08 implicitamente em migração.
- **Pendências transversais:** janela de pareamento opcional 30 minutos, wizard de três instalações, sessões/arquivos/jobs multi-instância, proteção da rotina de restauração, 21 alertas npm e recuperação após queda de energia. Os resultados do Odroid do E07-D ainda não existem nesta versão do plano.

## Histórico — E07-C (8.4.4; depois homologada no ensaio real do Odroid)

- **E07-B HOMOLOGADA pelo usuário:** após falta de energia e limpeza de `/tmp`, os relatórios E07-A/E07-B foram regenerados com sucesso em `$HOME/.local/state/acerttapay-lab/` (privado/persistente). E07A_PASS: 93 tabelas, 1.016 colunas, 47.788 linhas, 0 drift, integridade e FKs OK; E07B_PLAN_PASS: 93 ordenadas e 0 ciclos; nenhum SQL write, nenhuma conexão MariaDB. No Odroid foram 208/208 persistência e 13/13 notificações (221/221), PM2 8.4.3 online.
- **E07-C implementada:** `src/persistence/mariadb/e07cSynthetic.js` gera SQLite **exclusivamente em memória** com 12 linhas fictícias. `scripts/mariadb-e07c-synthetic-parity.js` valida TLS/esquema do MariaDB scratch E04-C em `--check` e, somente com `--exercise-temp`, reproduz a carga em **seis tabelas TEMPORARY e07c_***. O motor do aplicativo segue SQLite.
- **Reconciliação rigorosa:** valida counts, PKs, relações e usuário, conteúdo completo de linhas (SHA-256 canônico), `NULL`, strings Unicode e espaços finais, `BigInt` e centavos, dias de vencimento/fechamento, BLOB 70 KiB. Simula rollback de UPDATE e falha SQL capturada, com `DROP TEMPORARY` garantido no `finally`. Proíbe executar qualquer SQL de carga sem criar as seis temporárias.
- **Fronteira estrita:** nenhum caminho de banco operacional pode ser informado, nenhuma fonte SQLite real é lida, nenhuma linha é enviada a tabelas permanentes, nenhuma tabela é criada no `acerttapay_lab`. O destino fixo `acerttapay_e04c_scratch` permanece o único permitido e exige TLS, validação de identidade e estrutura E04-C. Scripts não conectam automaticamente no import.
- **Testes na montagem:** E07-C 14/14 aprovados; 222 de persistência (217 aprovados, 5 ignorados por ausência do driver SQLite nativo, 0 falhas), 13/13 notificações. Suíte geral: 1.332 (1.137 aprovados, 189 falhas históricas nominais, 6 ignorados), **não aprovada**. Verificadores summary/summary-ui aprovados; demais legados ainda falham.
- **Limitação:** as seis tabelas são formas reduzidas, **não** implementam os 93 schemas completos nem comprovam todas as constraints, triggers, semântica financeira, dados pessoais ou autenticação. Ensaios com MariaDB real ainda pendentes do Odroid. Planejamento não equivale a aprovação de migração real.
- **E07-D futura:** amplia o carregador e reconciliação para a matriz completa com dados sintéticos, valida sequences, constraints, credenciais/rotação e recuperação; somente depois considerar dry-run de dados reais sob autorização e manutenção. Nenhuma ativação MariaDB/produção.
- **Persistência de relatórios:** artefatos de continuidade devem ficar fora de `/tmp` e do Git, em diretório privado persistente; a queda de energia mostrou que `/tmp` não pode ser única fonte dos resultados.
- **Segurança pendente:** revisar procedimento de restore/backup de segurança antes de E08; proteger/rotacionar tokens, passkeys, .env e dados sensíveis; auditar alertas npm; preparar wizard de 3 modos e pareamento por administrador por 30 minutos; coordenar sessões, uploads e jobs antes de múltiplas instâncias. Ver `docs/roadmaps/RELATORIO_E07C.md` e `docs/releases/8.4.4.md`.

## Estado vigente — E07-B (8.4.3; ferramenta de planejamento e snapshot opt-in)

- **E07-A homologada no Odroid pelo usuário:** Git branch `mariadb_implementar` avançou para `405692c`, pacote 8.4.2 instalado, 193/193 testes de persistência e 13/13 de notificações (206/206), PM2 8.4.2 online logo após reinício, `git status` com somente `scripts/__pycache__/` gerado por testes Python. O relatório real confirma `E07A_PASS`, 93 tabelas, 1.016 colunas, 191 índices, 85 FKs, 3 triggers, 47.788 linhas, `quick_check=ok`, zero FK inválida, centavos inválidos e desvios estruturais. **Esse inventário não valida o destino MariaDB.**
- **E07-B implementada nesta versão:** `scripts/mariadb-e07b-transfer-plan.py` apenas transforma o inventário agregado E07-A em ordem determinística, sem conexão com bancos. Para a estrutura atual, todas as 93 tabelas podem ser ordenadas pelas 85 FKs e não há ciclos nem FKs para a mesma tabela. O plano lista contagens, dependências, blocos teóricos de 500 linhas, índices únicos condicionais, tabelas sensíveis e gates restantes. Não há transferência/loader.
- **Snapshot opcional, somente LAB:** `scripts/mariadb-e07b-snapshot.py` produz via `sqlite3.Connection.backup()` cópia consistente com committed WAL, somente sob opção explícita e destino novo fora do repositório, em pasta privada 0700. Valida `quick_check`, FKs, drift e tipos de centavos após cópia. O snapshot completo **contém dados privados e credenciais**, nunca deve ser anexado, enviado ao GitHub, incluído em ZIP ou compartilhado. Testes sintéticos confirmam comportamento; nenhum backup real foi efetuado nesta montagem. Não usar em produção/pré-prod.
- **Guardrails:** os `pluggy_credentials`, passkeys, configurações de webhook e tokens precisam de decisão explícita de transferência/rotação e não podem ser exportados em relatórios. Preservar IDs/seqs, centavos, meses fechados, compartilhamentos, objetos binários. Um snapshot isolado com app ativo não substitui a manutenção global sem gravações exigida no corte E08.
- **Bloqueios antes do loader:** validar equivalência real do destino, privilégio separado de DDL, simular integralmente transferência com massa sintética, reconciliação por chaves/dados completos, freeze de Pluggy/webhooks/jobs, revisão do backup de segurança de restauração, sessão/uploads e locks. Não conectar MariaDB como engine nem gravar `acerttapay_lab` ainda.
- **Próxima E07-C:** criar e testar loader/reconciliador em destino descartável com dados sintéticos, com tratamento de PKs, triggers e falhas em lote; não habilitar cópia de dados reais nem cortar o aplicativo. Mais detalhes em `docs/roadmaps/RELATORIO_E07B.md` e `docs/releases/8.4.3.md`.
- **Decisões preservadas:** wizard 3 modos; para parear, administrador habilita permissão por 30 minutos, desativada por padrão, sem expor segredo ao navegador; ambas as instâncias usarão a mesma base apenas após as garantias de E09.

## Estado vigente — E07-A (8.4.2; inventário de origem, sem migração)

- **E06-B HOMOLOGADA pelo usuário no Laboratório:** testes 180/180 persistência e 13/13 notificações; validação real da UI `Verificar estrutura` com MariaDB 11.8.9 e TLS devolveu banco vazio 0/93 e nenhum write. Nota: não há evidência de criação/restauração de backup real; proteção `.env` foi testada estaticamente e por testes sintéticos.
- **E07-A implementada nesta versão:** script `scripts/mariadb-e07a-readonly-preflight.py` exige caminhos absolutos `--source` (SQLite do Lab) e `--output` (/tmp privado), abre conexão `mode=ro`, `query_only=ON` e transação de leitura; agrega contagens por tabela, deriva checks de integridade/foreign keys e do tipo dos campos de centavos, compara colunas/índices/triggers com snapshot estrutural E04-C e gera JSON/Markdown sem valores de linhas. Falhas geram `E07A_BLOCKED`, sem reparar dados nem fazer DDL/DML.
- **Não é migrador ainda:** nenhum dado vai para MariaDB, nenhuma conexão ou mudança do banco configurado na E06, nenhum backup automático, nenhuma manutenção global e nenhum motor selecionável. Mesmo `E07A_PASS` só confirma que o **inventário** da origem é consistente com os gates verificados; não garante equivalência completa nem autorização de corte.
- **E07-B planejada:** especificar backup consistente SQLite com WAL, importação por relações/ordem, sequência/IDs, collation e reconciliação, primeiro em ambientes sintéticos. Antes de restauração/corte, investigar potencial bloqueio do backup de segurança em `restoreServerBackupFromZip`, sem executar restaurações de banco real sem autorização específica.
- **Decisões preservadas:** wizard de três modos (SQLite, MariaDB direto/migrar e parear com instância MariaDB), pareamento habilitado manualmente por admin por no máximo 30 minutos no servidor de origem, desativado por padrão, troca de segredos entre servidores autenticados e sessões/arquivos/jobs compartilhados só na E09. Nenhuma UI de pareamento funcional ainda.
- **Segurança:** backups anteriores podem conter `.env`; as chaves no `.env` local devem permanecer privadas. 21 alertas npm ainda não auditados. E07-A não realiza operações de rede, não cria migrações nem depende de novas variáveis.
- **Rastreabilidade:** `docs/roadmaps/RELATORIO_E07A.md` e `docs/releases/8.4.2.md`. Incluir este plano atualizado em todo PATCH.

## Histórico — E06-B (8.4.1, posteriormente homologada no Odroid)

- **E06-A já homologada pelo usuário no Laboratório em 23/12/2026:** atualização 8.4.0 com 183/183 testes Node aprovados, login do administrador designado ID 1, credenciais MariaDB salvas em cofre AES-256-GCM e teste real da conexão com TLS MariaDB 11.8.9 retornando sucesso. SQLite continua operacional; `acerttapay_lab` ainda não contém dados migrados.
- **E06-B está implementada neste PATCH, não instalada/homologada no servidor:** novos backups excluem `.env` e arquivos de segredos da instalação via allowlist; restauração de backups antigos ignora `.env` mesmo quando embutido no ZIP. Arquivos de backup anteriores podem expor segredos: não apagar/alterar automaticamente, conferir e proteger. O cofre criptografado continua fora do repositório.
- **Verificação de estrutura:** botão no `/admin?section=database` usa TLS, o administrador designado, CSRF e código adicional; consulta somente `information_schema` do banco salvo e o classifica vazio/candidato/incompleto. Meta de referência E04-C: 93 tabelas, 1.018 colunas, 85 FKs, 38 CHECK, 3 triggers, collation NO PAD. Mesmo um candidato completo **não habilita MariaDB ou autoriza migração**; visibilidade limitada da conta DML pode exigir inspeção com privilégio de catálogo apropriado.
- **Wizard aprovado para futuro:** (1) SQLite novo; (2) MariaDB novo/direto ou migração SQLite existente via admin; (3) vincular uma nova instalação a outra já MariaDB por URL e autorização administrativa. O servidor de origem terá a opção **Permitir pareamento**, desligada por padrão, habilitada por administrador e expira automaticamente em 30 minutos; pode desabilitar antes. O navegador não receberá credenciais MariaDB; um canal autenticado entre servidores realizará troca segura, e a instância nova se conectará diretamente ao banco comum. **Nenhum wizard/pareamento funcional está ativo nesta entrega.** E09 deve compartilhar sessões, arquivos e execução coordenada de jobs.
- **Segurança pendente:** o `.env` foi preenchido no Laboratório para configuração administrativa; até instalar E06-B, backup interno pode copiá-lo. Após instalar, arquivos antigos continuam sensíveis; recomendar avaliação e eventual rotação específica com o operador, sem exclusão automática. Revisar também vulnerabilidades npm antes de promoção de ambiente. **Risco adicional:** `restoreServerBackupFromZip()` marca restore ativo antes de chamar `createServerBackup()` que recusa restore ativo; fluxo preexistente de backup de segurança/restauração requer investigação e teste sintético antes de E07/E08 (não modificado neste PATCH).
- **Próximos marcos:** homologar E06-B no navegador e Odroid, definir E07 dry-run/reconciliação, depois E08 manutenção/corte com autorização explícita. Sem migrations MariaDB, conexão operacional ou alteração em Produção/Pré-Produção.
- **Rastreabilidade:** `docs/roadmaps/RELATORIO_E06B.md` e `docs/releases/8.4.1.md`. Pacote ZIP incremental deve incluir este plano mestre atualizado.

## Estado vigente — E06-A (8.4.0)

- **Autorização:** o usuário autorizou em 23/12/2026 prosseguir com E06 conforme proposta anterior (formulário administrativo, teste TLS, armazenamento protegido, identificação do motor ativo, sem migração/ativação).
- **Local da UI:** Configurações → Banco de dados (atalho condicionado ao operador da instalação) abre a seção administrativa existente Banco e manutenção, preservando a manutenção SQLite já existente.
- **Fronteira administrativa:** somente usuário com `role=admin` **e** ID igual a `ACERTTAPAY_MARIADB_ADMIN_USER_ID`. Para salvar/testar, exige `ACERTTAPAY_MARIADB_SETUP_CODE` adicional, CSRF da sessão e limite de cinco tentativas em dez minutos. Usuários comuns não recebem informação sobre configuração de instalação.
- **Segredos:** arquivo AES-256-GCM com autenticação, fora do repositório/webroot/banco, `0700` na pasta, `0600` no arquivo. Chave de 32 bytes base64 armazenada em variável `ACERTTAPAY_MARIADB_SETTINGS_KEY`. Chave/código/credenciais nunca entram no ZIP; salvar só se todas as precondições forem cumpridas. Não há migração ou rollback de dados.
- **Teste:** serviço usa conector npm `mariadb@3.5.6`, TLS com `rejectUnauthorized: true`, verifica base de destino, servidor MariaDB e cipher da sessão; **somente SELECT/SHOW**, com encerramento de conexão/pool. Testar não salva automaticamente.
- **Estado:** E06-A entregue após testes da montagem, mas **não instalado nem homologado**. Não há interface para migrar/ativar: E07/E08 separadas.
- **Limitações:** cofre local em uma instância; proteção contra DNS rebinding e auditoria de segurança completa exigirão revisão antes de Produção. Rotação de chave, compatibilidade de esquema por UI e acesso multi-instância ficam para entregas futuras.
- **Detalhes e testes:** `docs/roadmaps/RELATORIO_E06A.md` e `docs/releases/8.4.0.md`.

## Estado vigente — correção E05-E 8.3.15 (verificação do driver, sem banco)

- **Evidência recebida do Odroid para 8.3.14:** `git pull` até `e900d00`, `E05E_LOCKFILE_PASS`, `npm ci` concluído (`added 328 packages`), PM2 iniciou 8.3.14, 154/155 testes de persistência aprovados (1 falha no verificador) e 13/13 testes de notificações aprovados. Estabilidade prolongada e validação completa ainda pendentes.
- **Causa verificada:** `verifyInstalled()` conferia a presença de `node_modules/mariadb/package.json`, mas executava `require('/.../node_modules/mariadb')`. O MariaDB 3.5.6 possui `exports` condicionais (`require` → `dist/promise.cjs`) e não define `main`, então o carregamento direto do diretório falha mesmo com o driver instalado. O teste E05-E reproduziu precisamente esse erro ao entrar no ramo de metadados presentes.
- **Correção 8.3.15:** carregar `mariadb` pelo resolvedor Node contextualizado no repositório, exigir que `require.resolve('mariadb')` aponte para arquivo dentro do `node_modules/mariadb` local, preservar conferência de versão 3.5.6, sem aceitar apenas `NODE_PATH`. Incluída regressão de pacote exports-only. **Não alterar driver ou lockfile npm além da versão da aplicação**, nem reinstalar dependências desnecessariamente.
- **Validação montagem 8.3.15:** 157 testes de persistência (152 aprovados, 5 ignorados por driver SQLite nativo ausente, 0 falhas), 13/13 de notificações; suíte geral 1.267 testes (1.072 aprovados, 189 falhas, 6 ignorados), com **as mesmas 189 falhas nominais da 8.3.14**. `verify:summary` e `verify:summary-ui` passam; demais verificadores históricos seguem com falhas. ZIP reaplicado sobre 8.3.14 limpa: 772/772 arquivos idênticos. `--installed` com o driver real segue pendente no Odroid.
- **Próxima validação no Odroid:** `git pull` da 8.3.15, `node scripts/verify-mariadb-e05e-dependency.js --installed`, `node --test tests/persistence/*.test.js`, testes de notificações, PM2, navegação e `git status`; `npm ci` não é necessário. Se passar, registrar E05-E como homologada tecnicamente.
- **Segurança:** `npm ci` reportou 21 vulnerabilidades (3 low, 4 moderate, 12 high, 2 critical) e módulos obsoletos, ainda sem advisories individuais. Não executar `npm audit fix --force`; auditar em trilha separada antes de promover.
- **Isolamento:** SQLite operacional; MariaDB como engine segue bloqueado, `acerttapay_lab` intocado e nenhum dado migrado.

## Histórico — E05-E 8.3.14 (integração de dependência, NÃO ativação da engine)

- **Resultado E05-D comprovado no Odroid:** usuário aplicou 8.3.13 (commit `e4c251f`), executou 144/144 testes de persistência e 13/13 de notificações, PM2 iniciou a versão. `E05D_READONLY_REPOSITORIES_PASS` e `E05D_TEMP_REPOSITORY_PARITY_PASS {realRepositoryMethods:5,isolation:true,bigInt:true,tempOnly:true} TEMP_ONLY_CLEANUP_COMPLETE` passaram no MariaDB scratch com TLS. Não foi realizada migração.
- **E05-E 8.3.14 implementada localmente:** incorporados `package.json` e `package-lock.json` autênticos gerados via npm no Odroid, com `mariadb@3.5.6` pinado, sete novas entradas de dependências e integridades verificadas; versões atualizadas em manifestos e Service Worker. Script offline `scripts/verify-mariadb-e05e-dependency.js` e regressões não acessam banco. A instalação real com `npm ci` **ainda deve ser executada e comprovada no Odroid**.
- **SQLite continua único motor ativo:** `resolveEngine('mariadb')` rejeita explicitamente; nenhum controller, repository financeiro, worker, migration, sessão, segredo, esquema ou DDL foi modificado por E05-E. A presença do driver instalado não significa que a engine MariaDB está pronta para operar.
- **Alertas npm:** saída fornecida do Odroid indica 21 vulnerabilidades (3 baixas/4 moderadas/12 altas/2 críticas). Esta contagem não indica causas nem novos problemas atribuíveis ao driver; falta relatório por pacote/advisory e avaliação de exposição real. Não rodar `npm audit fix --force`; tratar em trabalho separado antes de promoção a desenvolvimento/produção.
- **Próximos comandos na branch do Laboratório:** aplicar 8.3.14, validar lock offline, instalar via `npm ci` (janela controlada), validar `--installed`, executar testes dirigidos, PM2 e UI; executar `npm audit` para classificar alertas sem atualizar bibliotecas. Se houver erro em `npm ci`, interromper sem ligar MariaDB.
- **E06 ainda apenas desenho** em `docs/roadmaps/E06_PREPARACAO_CONFIGURACAO_MARIADB.md`. Antes de UI de configuração: definir fronteira de superadmin da instalação, armazenamento seguro de segredos, permissões e controle do fluxo de migração. Não habilitar MariaDB nem gravar credenciais no SQLite sem aprovação específica.

## Estado vigente — E05-D 8.3.13

- **E05-C validada pelo responsável:** versão 8.3.12 instalada, `138/138` testes persistência + `13/13` notificações aprovados, `E05C_READONLY_TWO_CONNECTIONS_PASS` e `E05C_TEMP_ISOLATION_PASS {temporaryTables,sessionIsolation,bigInt,rollback,commit,namedParameters} TEMP_ONLY_CLEANUP_COMPLETE`. A senha foi removida da sessão com `unset`.
- **E05-D implementada:** script `scripts/mariadb-e05d-repository-parity.js` importa os repositories reais de Notificações e Pessoas/Perfil, usa o adaptador E05-A/B/C e exige scratch E04-C e TLS. `--check` somente leitura; `--exercise-temp` três tabelas `TEMPORARY` para comprovar `user_id`, `deleted`, `self`, Pix, fotos, ordenação e BigInt sem dados permanentes. Interface SQLite inalterada.
- **E06 pré-desenhada, não aprovada nem implementada:** `docs/roadmaps/E06_PREPARACAO_CONFIGURACAO_MARIADB.md`. Respeitar pedido de uma conta operacional configurada na interface, não exigir duas contas permanentes; DDL só por etapa administrativa separada. Projetar criptografia/segredos/autorizações antes de qualquer UI ou tabela de credenciais.
- **Bloqueio de dependência:** npm registry retorna `EAI_AGAIN` neste ambiente. Conector continua fora do aplicativo, em `/tmp/acerttapay-e05b-driver` no Odroid. Não forjar entradas em lockfile e não modificar dependências até geração real e verificável.
- **Critérios antes de E06:** comprovar E05-D no MariaDB 11.8.9 do scratch, registrar resultados, discutir persistência de segredos e fronteira de administrador, validar configuração read-only. Não iniciar migrador, manutenção ou switch de engine por implicação.
- **Histórico de E05-C anterior preservado abaixo** para rastreabilidade; instruções anteriores de repetir auditorias não prevalecem.

### Histórico

## Estado vigente — correção E05-B 8.3.11 (23/12/2026)

**Fonte:** dados do Odroid fornecidos pelo responsável. Baseline técnica do PATCH: AcerttaPay 8.3.10, `package.json` e `package-lock.json` coincidentes; incremento anterior 12/12 arquivos idênticos após reaplicação. Branch `mariadb_implementar`.

- **E04-C concluída nos ensaios sintéticos reais:** 93 tabelas, 1.018 colunas, 85 FKs, 38 CHECKs, 3 triggers e `utf8mb4_nopad_bin`; 29+16 verificações sintéticas, ambos rollback completo.
- **8.3.10 instalada:** usuário executou 126/126 testes de persistência e 13/13 notificações aprovados no Odroid; PM2 iniciou versão 8.3.10. O driver oficial 3.5.6 foi instalado fora do projeto em `/tmp/acerttapay-e05b-driver`, com resolução Node confirmada.
- **Falha no primeiro ensaio real E05-B:** `--check` e `--exercise-tx` falharam antes de SQL: `Cannot assign to read only property 'rejectUnauthorized'`. A fábrica 8.3.10 usava `Object.freeze` em `options.ssl`; o conector normaliza a propriedade. Nenhum dado foi alterado por esses comandos.
- **8.3.11 implementada para corrigir:** remover apenas o congelamento de `ssl` e acrescentar regressões. **`rejectUnauthorized: true` permanece**, CA opcional preservada, pool continua opt-in e fixo em `acerttapay_e04c_scratch`. Ainda não comprova handshake/verificação de identidade real; reexecutar após instalar o PATCH, sem desabilitar TLS.
- **Testes 8.3.11 na montagem:** direcionados 141/136 aprovados/5 ignorados/0 falhas; suíte geral 1.238/1.043 aprovados/189 falhas/6 ignorados (não aprovada). Os verificadores de resumo passaram e os históricos de implantação, refatoração, tema e rebrand continuam falhando.
- **E05-B pendente de homologação real:** `E05B_READONLY_PASS` é a condição para testar `--exercise-tx`, e `E05B_TEMPORARY_TX_PASS` será exigido para concluir os contratos. Não ligar `ACERTTAPAY_DB_ENGINE=mariadb`, não migrar dados e não aplicar DDL ao `acerttapay_lab`.
- **E05-C futura:** incorporar dependência oficial com lockfile válido depois do ensaio, decidir TLS/identidade do serviço e novas etapas de adaptação. SQLite operacional é preservado, assim como sessão, migrations SQLite, financeiro e Pluggy.

### Instruções seguintes (Laboratório)

1. Publicar o PATCH incremental 8.3.11 na branch `mariadb_implementar`, atualizar o Odroid, executar os testes direcionados (esperado: 141/141 com driver SQLite nativo) e reiniciar o PM2 do Laboratório.
2. No terminal de teste, definir somente as variáveis E05-B (não colocar senha em arquivos/commits). `unset ACERTTAPAY_E05B_CA_FILE` se não houver CA real; nunca usar caminho fictício. O driver `mariadb@3.5.6` permanece em `/tmp/acerttapay-e05b-driver/node_modules`.
3. Rodar `NODE_PATH=/tmp/acerttapay-e05b-driver/node_modules node scripts/mariadb-e05b-live-smoke.js --check` e interromper em caso de falha de certificado ou qualquer outra. Só depois de `E05B_READONLY_PASS` executar `--exercise-tx` (somente tabela TEMPORÁRIA da sessão, com limpeza).
4. Registrar saídas sem segredos, `unset ACERTTAPAY_E05B_PASSWORD` após os testes; não executar migrations ou qualquer SQL manual no MariaDB real. Se falhar, analisar antes de alterar segurança ou gerar novo pacote.

### Histórico de estados anteriores

## Estado vigente — E05-B em teste real (8.3.10)

**Fonte da verdade:** baseline 8.3.9 validada contra o incremental entregue; branch `mariadb_implementar`, somente Laboratório.

- **E04-C CONCLUÍDA em scratch:** usuário executou no MariaDB 11.8.9 `acerttapay_e04c_scratch` a criação das 93 tabelas, 3 triggers, 1.018 colunas, 85 FKs, 38 CHECKs, 0 colunas texto com collation inesperada, MEDIUMBLOB presente; executou SQL sintético `E04C_REFERENCE_29_PASS` e `E04C_NOPAD_PARITY_PASS` com 29+16 testes e `ROLLBACK_COMPLETE` em ambos. Foi validada apenas equivalência dos cenários sintéticos, **não** migração/uso financeiro completo.
- **E05-A 8.3.9 instalada/testada:** `git pull` para commit `02a6a3d` e 111/111 testes de persistência + 13/13 de notificações aprovados, sem ignorados; PM2 8.3.9 iniciado. O MariaDB ainda **não** é motor do aplicativo.
- **E05-B 8.3.10 IMPLEMENTADA, TESTADA LOCALMENTE E EMPACOTADA, NÃO TESTADA NO MARIADB REAL:** fábrica TLS de pool opt-in restrita por igualdade de nome `acerttapay_e04c_scratch`; execução CLI padrão somente leitura; opção `--exercise-tx` exige decisão do operador e usa apenas uma tabela temporária de sessão. Inteiros `BIGINT`, transações `COMMIT` e `ROLLBACK`, limpeza e tratamento de erro cobertos por testes com doubles. Falhas de TLS/certificado/hostname devem impedir a conexão, sem bypass de certificado.
- **Testes de montagem E05-B:** 15/15 novos testes aprovados, dirigida persistência 121 aprovados/5 ignorados/0 falhas, notificações 13/13 aprovadas; suíte geral 1.236 com 1.041 aprovados, 189 falhas e 6 ignorados (mesma contagem histórica). Resumo/UI aprovados; demais verificadores históricos não verdes. Driver real pendente.
- **Bloqueio técnico:** não foi possível obter `mariadb@3.5.6` do registro npm no ambiente de montagem (`EAI_AGAIN`); sem integração do driver no `package.json` nem `package-lock.json`, que permanecem coerentes na versão 8.3.10. No Lab, instalação de driver somente para teste (`npm install --prefix /tmp/acerttapay-e05b-driver --no-save --package-lock=false mariadb@3.5.6`) é requisito apenas em `/tmp` com `NODE_PATH` do ensaio; não instalar o driver no `node_modules` operacional do AcerttaPay. **Não dizer que o driver real foi testado antes da execução no Odroid**. A próxima entrega validará dependência definitiva e lockfile sem fabricar metadados.
- **Fora de escopo:** nenhuma instalação em `desenvolvimento`/`main`, nenhuma importação/migração, nenhuma mudança na configuração MariaDB pela UI, nenhum DDL no `acerttapay_lab`, nenhuma alteração em métodos financeiros e nenhuma seleção `ACERTTAPAY_DB_ENGINE=mariadb`.
- **Segurança pendente:** confirmar certificado/identidade TLS, credencial exclusiva não compartilhada com root e variáveis efetivas do ambiente antes de dados reais. Não transmitir senhas nem certificados privados.
- **Próxima execução:** instalar 8.3.10, rodar regressões Node e o ensaio CLI E05-B no scratch já testado; registrar êxito/erros sem segredos e evoluir E05-C.

Ver `docs/roadmaps/RELATORIO_E05B.md` e `docs/releases/8.3.10.md`.

### Histórico (preservado)

## Estado vigente - E05-A implementada (8.3.9), E04-C em teste

- **8.3.8 instalada no Odroid em `mariadb_implementar`**: 86 testes de persistencia e 13 de notificacoes aprovados, Git limpo e PM2 iniciou 8.3.8. Banco `acerttapay_e04c_scratch` foi criado; **o log ainda nao comprova a criacao das 93 tabelas, tres triggers e os 45 testes sintenticos**. E04-C aguardando SQL real.
- **8.3.9 E05-A (LAB, IMPLEMENTADA, NAO INSTALADA/HOMOLOGADA):** novo adaptador opt-in `src/persistence/mariadb/adapter.js` para pool explicitamente injetado, interfaces async e `withTransaction` com conexao fixa, rollback e liberacao. Nao cria pool, nao le credenciais, nao faz conexao nem altera `createPersistence`/`resolveEngine` em startup. Testes simulados no `tests/persistence/e05a-mariadb-adapter.test.js` nao substituem conector real.
- **Conector real ainda pendente:** ambiente de montagem nao acessa registry npm para gerar lockfile verificavel. Por isso E05-A **nao adicionou** dependencia `mariadb`. E05-B fara a integracao do pacote npm oficial com lockfile, CA e TLS de identidade, e testes reais apenas em scratch. SQLite mantido, engine MariaDB continua bloqueado.
- **Nao tocar:** `acerttapay_lab`, `data/app.db`, PM2 de outros ambientes, migrations SQLite e integracoes externas. Em E04-C os SQLs sao DDL no scratch descartavel, nunca repetidos se houver falha parcial.
- **Proxima acao do usuario E04-C:** verificar zero tabelas no scratch ja criado; executar na ordem `E04C_Schema_New_Scratch_ONLY.sql`, `E04C_Triggers_New_Scratch_ONLY.sql`, `E04C_Readonly_Check.sql` e depois `E04C_Reference_29_ROLLBACK.sql` e `E04C_Nopad_Parity_ROLLBACK.sql`. Se falhar, parar sem `--force` ou repeticao. Registrar contagens e PASS/ROLLBACK.
- **Proxima acao 8.3.9:** aplicar incremental somente sobre baseline 8.3.8 consolidada e rodar testes de persistencia/notificacoes. Nao mudar `ACERTTAPAY_DB_ENGINE`. A homologacao do aplicativo MariaDB, migracao de dados, manutencao e multi-instancia continuam FUTURAS.

## Estado mais recente — E04-C (8.3.8, Laboratório; aguardando ensaio MariaDB)

- **Baseline:** código completo 8.3.0 + incrementais E02-A/B/C, E03-A/B e E04-A/B homologados até 8.3.7; conferidos `package.json`/lockfile e os 11 arquivos da última atualização (11/11 idênticos). Branch `mariadb_implementar`. **Novo PATCH** 8.3.8 é candidato em laboratório, ainda não instalado/homologado pelo usuário.
- **E04-B do usuário:** 78/78 de persistência, 13/13 de notificações, 29/29 casos sintéticos reais em `acerttapay_e04_scratch` com `ROLLBACK_COMPLETE`. 93 tabelas, 1.018 colunas incluindo 2 geradas, 85 FKs, 38 CHECK, 3 triggers. Prova da divergência PAD SPACE vs NO PAD, não da equivalência completa SQLite/MariaDB.
- **E04-C implementada:** `scripts/mariadb-e04c-candidate.js` gera, sem conexão, cinco SQLs para **outro banco novo e descartável** `acerttapay_e04c_scratch`: esquema NO PAD (93 tabelas, 85 FKs), 3 triggers originais, 29 casos E04-B reutilizados e **16 casos novos** de unicidade textual/`DEFAULT`/BLOB maior que 65.535 bytes/`BIGINT` em centavos, com `ROLLBACK`. Script readonly mede estrutura e collations. Teste gerador `tests/persistence/e04c-nopad-schema.test.js`. Tudo específico para scratch; **NÃO há execução automática de DDL ou conexão real**.
- **Decisão E04-C:** testar `utf8mb4_nopad_bin` como candidato para preservar `BINARY` do SQLite (inclui espaços finais); não modificar o esquema anterior nem o banco `acerttapay_lab`. A validação da primeira versão em scratch permanece disponível para comparação e não será apagada.
- **Riscos ainda pendentes:** índices e VARCHAR para dados futuros; regras CHECK e DEFAULT além dos casos sintéticos; semântica de afinidade e `NULL`; concorrência, conexão fixa e guarda Pluggy; backup/restore; TLS com identidade verificada; migrations MariaDB finais e múltiplas instâncias. A E05 continua pendente de escopo/testes. Nenhuma migração de dados, seleção MariaDB ou promoção de branch foi autorizada.
- **Teste seguinte:** aplicar PATCH 8.3.8 somente na branch Lab, executar regressões Node e gerar SQL em `/tmp/acerttapay-e04c`; conferir que `acerttapay_e04c_scratch` não existe, criar manualmente o scratch vazio e aplicar 93 tabelas + FKs, 3 triggers, introspecção readonly e depois dois ensaios de 29+16 casos. **Se ocorrer erro, parar, não usar `--force`, nem repetir DDL ou apagar esquema.** Registrar resultados no próximo PATCH/documento.
- **Arquivos:** `docs/roadmaps/RELATORIO_E04C.md`, `docs/releases/8.3.8.md`, README e este documento mestre. O plano é atualizado dentro dos pacotes de implementação, não como ZIP avulso a cada resposta.

## Estado vigente — E04-B validada no MariaDB (AcerttaPay 8.3.7, 23/12/2026)

**Fonte desta atualização:** saídas de terminal fornecidas pelo responsável pelo Laboratório. Não houve conexão direta desta análise ao MariaDB, nem revisão da configuração PM2 efetiva. Os resultados abaixo são **comprovações do ensaio sintético**, não homologação completa de todos os recursos do aplicativo sobre MariaDB.

- **Branch:** `mariadb_implementar`; `git pull --ff-only` aplicado do commit `3085d9b` para `fad22da`. `package.json` e lockfile 8.3.7 conforme PATCH instalado. `git status --short` após a instalação **não foi enviado** nesta rodada.
- **Runtime:** PM2 reportou AcerttaPay `8.3.7`, PID `18499`, `online` imediatamente após o reinício autorizado, contador acumulado `15`. Estabilidade prolongada da 8.3.7 **não comprovada** por essa saída.
- **Testes Node no Odroid:** 78/78 de persistência aprovados, 13/13 de notificações aprovados; **91/91 aprovados, 0 falhas, 0 ignorados**. A suíte geral executada na montagem do PATCH teve 1.188 testes, 993 aprovados, 189 falhas históricas, 6 ignorados; isso **não** equivale à suíte geral verde no Odroid.
- **Banco de testes:** MariaDB `11.8.9`, conexão ao host do contêiner via `192.168.0.124:3315`, esquema exclusivamente descartável `acerttapay_e04_scratch` (não confundir com o banco de destino futuro `acerttapay_lab`).
- **DDL aplicado no scratch:** primeiro confirmadas 0 triggers; SQL gerado por `scripts/mariadb-e04b-candidate.js` aplicado **uma única vez** sem erro relatado. Introspecção posterior: **93 tabelas, 1.018 colunas (incluindo 2 geradas), 85 FKs, 38 CHECK e exatamente 3 triggers**, nomes e tabelas correspondentes ao SQLite.
- **Testes comportamentais MariaDB:** `E04B_SYNTHETIC_PASS`, `tests_passed=29`, `schema_checked=acerttapay_e04_scratch`, `cleanup=ROLLBACK_COMPLETE`; dados de ensaio revertidos na transação. Triggers do schema permanecem instaladas, pois DDL não é revertido com o ensaio.
- **Collation comprovada pelo ensaio:** `utf8mb4_bin_treats_trailing_space_as_equal = 1`; `utf8mb4_nopad_bin_treats_trailing_space_as_equal = 0`. E04-C precisa decidir e demonstrar a collation de cada campo/índice para preservar regras do SQLite `BINARY`.
- **E04-B:** **IMPLEMENTADA e TESTADA em MariaDB descartável**, com critérios funcionais dos 29 cenários atendidos. A validação é restrita ao comportamento exercitado e ao schema candidato. Não declarar que todos os contratos financeiros, migrações ou multi-instância estão homologados.
- **Banco operacional:** SQLite `data/app.db` continua ativo. O `acerttapay_lab` ainda **não recebeu tabelas/dados de migração** por estes passos; não há engine MariaDB habilitado na aplicação. Nenhuma ação autorizada nesta etapa em Produção/Pré-Produção.
- **Riscos e pendências E04-C:** `utf8mb4_nopad_bin` versus collation original, campos VARCHAR/JSON/date e seus limites, `DEFAULT` e `CHECK` sob valores extremos, índices únicos condicionais e correspondência binária, FKs e dados sintéticos; regra Pluggy `pluggy_financial_write_guards` na **mesma conexão/transação**, idempotência/concorrência; `TRUNCATE` não dispara triggers `DELETE` e não deve estar disponível à conta normal do aplicativo. Certificado TLS/identidade do servidor, segregação de permissões e PM2 permanecem gates futuros.
- **Próximo passo autorizado apenas como escopo técnico:** planejar E04-C, criar e testar gerador **em outro banco descartável**, com confirmação expressa antes de executar DDL novo. Não executar novamente as 3 triggers no scratch existente, não usar `--force`, não executar migrations do SQLite sobre o MariaDB e não ativar o migrador. A fase E05 (adaptador MariaDB) permanece futura.
- **Documentos de rastreabilidade:** `docs/roadmaps/RELATORIO_E04B.md` atualizado com evidências; `docs/releases/8.3.7.md` descreve a entrega original (estado pré-ensaio); seção 2.3 e tabela da seção 5 mantidas com o estado atual.

**Continuidade em outro chat:** ler este bloco e a seção 2.3 **antes** dos registros históricos abaixo. Confirme o pacote completo consolidado mais recente da branch e `package.json`/lockfile no código efetivamente entregue; documentos não substituem código, migrations e testes. Não presumir instalação/homologação de E04-C.

## Histórico — E04-A estrutural (8.3.6, estado anterior à E04-B)

- **Baseline funcional comprovada:** 8.3.5 E03-B na branch `mariadb_implementar`, commit `e082da0` pelo usuario. 60/60 testes de persistencia e 13/13 de notificacoes aprovados no Odroid, PM2 8.3.5 online apos restart e **telas confirmadas OK pelo usuario**. E03-B **HOMOLOGADA no Laboratorio** (sem afirmar disponibilidade prolongada).
- **E04-A implementada/TESTADA ESTATICAMENTE; nao homologada no MariaDB:** `scripts/mariadb-schema-candidate.js` produz SQL apenas para `acerttapay_e04_scratch`, banco descartavel que precisa ser criado separadamente para ensaio. Nenhuma conexao ao MariaDB, nenhum DDL executado pela ferramenta.
- **Rastreabilidade do schema:** `src/persistence/mariadb/schema-snapshot.json` derivado do inventario E01-C da 8.3.0 confrontado com migrations/codigo da 8.3.5 e perfil de textos E01-D, sem dados de negocio. 93 tabelas, 1.016 colunas, 167 defaults mapeados; indices, PKs, 85 FKs, 23 tabelas com CHECK (38 expressoes candidatas), 3 UNIQUEs parciais tratados e colunas de logos como MEDIUMBLOB. Collation binaria candidata por coluna/index, sem prova de identidade integral com SQLite.
- **Bloqueios explicitos:** 3 triggers de protecao nao convertidas; CHECKs, valores padrao, comprimentos VARCHAR e collation exigem testes no MariaDB 11.8 e com dados sinteticos; nao ativar app ou importar dados reais. O SQL nao e migration definitiva e nao fornece rollback automatico de DDL.
- **E00 pendencias complementares:** validar identidade/certificado TLS, senha operacional exclusiva, variaveis PM2 antes de transportar dados reais.
- **Proxima etapa:** E04-B — testar SQL isolado no MariaDB `acerttapay_e04_scratch`, revisar falhas, converter triggers e criar regressao de equivalencia entre os bancos, SEM tocar `acerttapay_lab` nem `data/app.db`.
- **Escopo de implantacao:** branch `mariadb_implementar`, exclusivamente Laboratorio; nenhum merge `desenvolvimento`/`main`, nenhuma migration real, nenhuma instalacao de driver MariaDB no app.
- **Evidencias:** `docs/roadmaps/RELATORIO_E04A.md`, `docs/releases/8.3.6.md`; status e testes detalhados nesses arquivos.

## Histórico — E03-B consolidada + E04-P preliminar (8.3.5)

**Bloco histórico:** o estado atual é o da E04-B no início do documento e na seção 2.3. Os marcos anteriores são preservados por rastreabilidade.

- **Baseline funcional homologada no Lab:** 8.3.4 E03-A, branch `mariadb_implementar`, commit `028f8f1` aplicado pelo usuário. Persistência 45/45 e notificações 13/13 no Odroid; usuário informou "Validações OK!". O último status PM2 estava online aos 7 segundos do reinício manual; não afirmar disponibilidade prolongada sem outro status.
- **E03-B consolidada: APROVADA e IMPLEMENTADA no PATCH 8.3.5.** Três consultas SQL de leitura no `people.repository` (`getEditablePerson`, perfil `self` Pix e snapshot da foto do usuário) disponibilizadas pelo adaptador async injetado em `registerPeopleRoutes`. Fluxos: upload/remover foto contato, upload/restaurar/ocultar foto perfil, salvar configuração Pix. Service aguarda as leituras; o controller da rota Pix e callbacks de foto tratam rejeições em Express 4, impedem resposta duplicada e mantêm a limpeza de upload temporário. APIs síncronas antigas preservadas.
- **Nenhuma alteração financeira:** gravacoes do modulo Pessoas e configuracao Pix continuam com `better-sqlite3` sincrono. Nenhum `await` foi inserido dentro de `db.transaction`. Não houve alteração de triggers, meses, valores, parcelas, rateios, Pluggy, sessões, banco ou webhooks.
- **E04-P: PREPARAÇÃO SEM DDL.** `scripts/mariadb-schema-preflight.js` analisa matriz E01-C externa/opt-in, gera perfil estrutural sem dados e sem conexão. Coleta de E01-C de referência: 93 tabelas, 1.016 colunas, 191 índices (inclui automáticos), 85 FKs declaradas, 23 tabelas com CHECK, três índices únicos parciais, uma coluna BLOB. Checagem de tipo/collation e SQL de triggers/índices permanece obrigatória antes de migrations MariaDB.
- **Modo acelerado aprovado pelo usuário:** agrupar trabalho por domínios coerentes e preparar E04 sem criar nem usar tabelas MariaDB; preservar revisões, testes, integridade, checkpoints e rollback simples por PATCH. Em fases futuras, operações financeiras exigirão contrato transacional equivalente; este pacote não habilita escrita MariaDB.
- **Status operacional:** 8.3.5 preparada para entrega. **Não presumir instalada ou homologada**; provas de testes estão em `docs/roadmaps/RELATORIO_E03B.md`, com limitações. MariaDB 11.8.9 `192.168.0.124:3315`, `acerttapay_lab`, não usado pelo AcerttaPay.
- **E00 pendências antes de transportar dados reais:** TLS com verificação de identidade/cadeia, senha da conta app diferente do root e variáveis efetivas PM2; não registrar segredos.
- **Instalação/retorno:** aplicar somente sobre baseline 8.3.4 consolidada, validar testes Node e navegador, conferir PM2 e Git. Reverter patch/commit para 8.3.4 se necessário (sem migração). Não criar banco nem rodar `npm run migrate` por esta etapa.
- **Próximo marco após homologação:** E04-A esquema/migrations MariaDB isolados em banco de teste DESCARTÁVEL (sem conectar banco real do Laboratório); aprovar revisão de collations, constraints, triggers e dados sintéticos; E03 futura conversão de mais módulos por marcos com a nova persistência. Não habilitar engine MariaDB no runtime antes da preparação integral.

## Estado vigente — E03-A implementada, aguardando homologação (8.3.4)

- **Baseline:** pacote COMPLETO 8.3.0 (`cartoes-jp-app-new-baseline.zip`) + incrementais 8.3.1 E02-A, 8.3.2 E02-B e 8.3.3 E02-C conferidos por SHA dos arquivos; 723/723 arquivos idênticos à baseline reaplicada 8.3.3. Branch de destino: **`mariadb_implementar`**. Nova versão do PATCH: **8.3.4**.
- **E02-A/B/C HOMOLOGADAS no Laboratório:** E02-C 30/30 testes de persistência e 13/13 de notificações no Odroid N2, navegação funcional confirmada, PM2 online. Investigação de restarts adicionais demonstrou encerramentos comandados (`Stopping app`, SIGINT, exit 0), `unstable restarts = 0`; não há indícios de crash causado pelos PATCHes. Não inferir autor dos comandos PM2.
- **E03-A IMPLEMENTADA, NÃO instalada/homologada ainda:** `readNotificationAsync()` em `notifications.service` usa SELECT por ID e `user_id` (mesmo repository da E02-C) para o POST `/notifications/:id/read`; `markNotificationAsRead` continua sendo a escrita SQLite síncrona existente. Fluxos GET de abrir por ID/legado e POST de leitura compartilham limite assíncrono Express 4 com await, captura de rejeições e guarda de resposta já enviada. `readNotification()`, `openNotification()` e `openLegacyNotification()` síncronos continuam disponíveis.
- **Segurança/compatibilidade:** operações HTTP continuam autenticadas, destinos internos e flash preservados; nenhuma transação async, operação financeira, alteração de SQL de escrita, migration, segredo, sessão, job, tabela MariaDB, fallback ou integração externa. `ACERTTAPAY_DB_ENGINE` continua ausente/`sqlite`.
- **Testes e evidências:** direcionados 58 (54 aprovados, 0 falhas, 4 ignorados por driver ausente nesta montagem); suíte geral 1.155 (961 aprovados, 189 falhas históricas, 5 ignorados); mesmas **189 falhas nominais** da 8.3.3. Reaplicação do ZIP: 726/726 arquivos idênticos. Detalhes em `docs/roadmaps/RELATORIO_E03A.md` e `docs/releases/8.3.4.md`. Rodar testes no Odroid com driver nativo e navegador autenticado antes de homologar; os resultados locais **não substituem** homologação.
- **E00 pendências antes de transferência real:** verificação do certificado/identidade TLS, senha operacional exclusiva e configuração efetiva PM2 sem revelar segredos. MariaDB 11.8.9 (Laboratório) `192.168.0.124:3315` segue **não ativado**.
- **Próxima etapa após homologação:** E03-B — escolher e testar mais um recorte seguro de fluxo assíncrono, sem converter transações financeiras antes de definir estratégia transacional equivalente SQLite/MariaDB. Não antecipar E04 ou migração.

## Estado histórico — E02-C implementada antes da homologação (8.3.3)

**Este bloco é histórico. O estado vigente é E03-A, descrito acima.**

- **Baseline verificada:** pacote completo 8.3.0 + incrementais 8.3.1 e 8.3.2; `package.json`/lockfile = 8.3.2 antes da modificacao; nova entrega 8.3.3. Branch `mariadb_implementar` exclusiva do Laboratorio.
- **E02-A e E02-B HOMOLOGADAS:** E02-A 10/10; E02-B 19/19 testes persistencia, 13/13 testes de notificacoes, total 32/32 no Odroid; PM2 online sem reinicios adicionais apos 7min, `git status --short` limpo. Usuario confirmou no navegador que aviso antigo abre o destino e fica marcado como lido.
- **E02-C IMPLEMENTADA, aguardando instalacao e homologacao:** nova consulta `SELECT * FROM notifications WHERE id=? AND user_id=? LIMIT 1` usa adaptador da E02-A em `/notifications/:id/open`. O `UPDATE` de marcar como lido ainda usa codigo SQLite sincrono. API sincrona anterior e rota POST de leitura preservadas.
- **Contrato transacional E02-C:** guarda `requireAsyncTransactionSupport(persistence)` falha fechada no adaptador SQLite, com codigo `ACERTTAPAY_ASYNC_TRANSACTION_UNAVAILABLE`. Nao implementa transacoes async, nao substitui `better-sqlite3.transaction()` nem permite callback async no driver sincrono. Detalhes: `src/persistence/TRANSACTIONS.md`.
- **Sem impacto financeiro/DB:** nenhuma migration, DDL, DML de migracao, novo segredo, pacote npm ou acesso MariaDB. Motor operacional continua SQLite.
- **E00 seguranca complementar pendente:** identidade TLS do MariaDB, senha distinta do root e ambiente efetivo PM2; checar antes de qualquer transferencia de dados. MariaDB 11.8.9 em `192.168.0.124:3315`, banco `acerttapay_lab`, sem tabelas do app na ultima conferencia.
- **Proxima acao:** aplicar o PATCH 8.3.3 sobre 8.3.2, executar testes no Odroid, validar a abertura por ID e a marcacao de leitura, estabilidade PM2 e Git limpo; somente depois homologar e delimitar E03.

## Historico E02-B — implementada antes da homologacao (8.3.2)

**Esta secao prevalece sobre o historico de E02-A que vem abaixo.**

- **Baseline tecnica:** pacote completo 8.3.0 recebido do usuario + incremental E02-A 8.3.1. `package.json`/lockfile da nova entrega: 8.3.2. Branch alvo `mariadb_implementar`.
- **E02-A HOMOLOGADA:** testes reais no Odroid 10/10, PM2 8.3.1 online apos 88s, Git limpo, navegacao confirmada pelo usuario. Os logs incluiram tracos de erro sem timestamps compativeis com revisoes antigas; nao foram atribuidos a E02-A. Se reaparecerem, investigar separadamente com log datado.
- **E02-B IMPLEMENTADA (pendente instalacao):** adaptador SQLite conectado a `src/repositories/notifications.repository.js` somente para SELECT por `href` e `user_id` via metodo async. Rota legada aguarda Promise e captura erro; consumidores sincronicos preservados. A marcação como lido permanece no fluxo antigo. Testes sinteticos adicionados.
- **Transacoes:** especificacao em `src/persistence/TRANSACTIONS.md`; nao ha implementacao de `withTransaction` nem alteracao financeira.
- **Motor ativo:** SQLite. MariaDB 11.8.9 no Laboratorio `192.168.0.124:3315`, banco `acerttapay_lab`, sem schema/dados migrados. Nao definir `ACERTTAPAY_DB_ENGINE=mariadb`.
- **E00 aberto (seguranca complementar):** identidade TLS/certificado MariaDB, senha exclusiva da conta Lab, variaveis efetivas PM2. `app.db` raiz protegido por `.gitignore` e `git status --short` reportado limpo no Odroid.
- **Proxima acao:** aplicar 8.3.2 apenas sobre a 8.3.1, executar testes de persistencia e notificacoes no Odroid, verificar notificacoes e navegador e homologar; depois delimitar E02-C. Ver `docs/roadmaps/RELATORIO_E02B.md`.

## Historico E02-A — Antes da instalacao/homologacao (23/12/2026)

**Registro historico:** esta secao descreve o estado ANTERIOR a E02-B. A secao E02-B no inicio do plano e a vigente.

- **Baseline de referência:** AcerttaPay **8.3.0**; pacote completo `cartoes-jp-app-new-baseline.zip` (package.json/lockfile 8.3.0), branch laboratorial **`mariadb_implementar`**. PATCH **8.3.1 E02-A** implementado sobre esta baseline, ainda nao instalado/homologado.
- **Banco ativo:** SQLite `data/app.db`. Servidor MariaDB 11.8.9 remoto `192.168.0.124:3315`, banco `acerttapay_lab`, autenticação `acerttapay_lab_app` verificada com conexão TLS. **MariaDB ainda sem tabelas do AcerttaPay ou dados migrados**, conforme última verificação fornecida.
- **E00:** conectividade validada; pendências complementares de identidade TLS, confirmação de senha exclusiva, variáveis efetivas PM2 e exclusão de `app.db` raiz do Git (regra `/app.db` adicionada ao `.gitignore` no PATCH 8.3.1; verificacao de aplicacao pendente).
- **E01-A:** 93 tabelas, 1.016 colunas, 46.653 registros na coleta, 85 referências FK, 191 índices, 3 triggers, 23 tabelas CHECK; quick_check OK, zero violações FKs.
- **E01-B:** 27 `_cents` sem tipos anômalos, 176 TEXT indexados sem >768 bytes, 239 datas em formatos reconhecidos, nenhuma colisão textual identificada pela heurística; três índices únicos parciais pendentes de equivalência. Maior BLOB: 572.441 bytes -> pelo menos MEDIUMBLOB.
- **E01-C:** as 93 tabelas e 1.016 colunas rastreadas no código completo 8.3.0; 3 triggers e 3 índices únicos parciais com predicados definidos. Startup executa migrations SQLite e sessões usam store SQLite; múltiplas instâncias requerem trabalho adicional.
- **E01-D: CONCLUÍDA E ANALISADA:** 636/636 colunas TEXT verificadas e cruzadas com matriz E01-C, nenhuma >65.535 bytes, máximo 21.423 bytes em `pluggy_openfinance_organisations.organisations_json`. Propor MEDIUMTEXT para JSON de crescimento variável, com limites funcionais, índices e collations decididos por coluna. Ver `docs/roadmaps/RELATORIO_E01D.md`.
- **E02-A:** aprovada pelo usuario e implementada no PATCH 8.3.1 (apenas Laboratorio): `src/persistence` com interface de consultas, adaptador SQLite com conexao injetada, bloqueio explicito para engine ainda nao suportado, testes sinteticos e docs. **Nao altera repositories de negocio nem executa migracoes de dados; nao cria tabela MariaDB.**
- **Proximo marco:** aplicar 8.3.1 sobre 8.3.0 na branch `mariadb_implementar`, verificar testes com `better-sqlite3` real no Odroid e homologar SQLite. Planejar E02-B apenas apos resultado; nenhum corte para MariaDB aprovado.

## E02-A — Escopo aprovado e implementado no Laboratorio (8.3.1)

**Objetivo:** criar uma fronteira técnica de acesso ao banco para adaptação incremental, mantendo SQLite como engine único em funcionamento e sem tocar nas regras financeiras.

**Escopo aprovado (implementado conforme o relatorio da E02-A):**

1. Introduzir módulo de persistência isolado em `src/persistence/`, com contratos explícitos de consulta de uma linha, lista e comando; retornos padronizados e injeção de conexão para testes. Não tentar simular `.prepare()` de `better-sqlite3` no MariaDB.
2. Adicionar implementação SQLite usando o driver atual, **sem alegar que envolver a chamada síncrona em Promise a torna não bloqueante**. Especificar interfaces async para consumidores novos, enquanto os consumidores legados continuam operando sem alterações.
3. Manter `src/db.js`, inicialização, migrations, sessões, rotas financeiras e tasks Pluggy com exatamente o mesmo comportamento. Nenhuma conexão MariaDB, nenhuma interface de cadastro MariaDB e nenhuma mudança na seleção do banco nessa etapa.
4. Criar testes com base SQLite sintética: consultas, parâmetros, `NULL`, inteiro em centavos, retorno de IDs, múltiplos usuários, falhas de consulta e integração básica com um repositório **somente de leitura**. Quando houver migração real de repository, selecionar um não financeiro e preservar sua interface pública.
5. Documentar semântica de transações: `better-sqlite3` usa callbacks síncronos; não inserir `await` dentro de `db.transaction()` e presumir que a transação continua aberta. Definir o contrato de transação async e de conexão fixada na etapa apropriada, antes de adaptar o primeiro service transacional.
6. Adicionar teste de regressão que garanta **SQLite padrão** e falha fechada se houver tentativa de selecionar `mariadb` antes de existir suporte validado.
7. Entregar como PATCH incremental com SemVer, diff, testes relatados fielmente, instalação e rollback. Aplicação **somente no Laboratório** `mariadb_implementar`, após aprovação explícita.

**Critérios de aceite E02-A:** SQLite idêntico funcionalmente; nenhum DDL/DML inesperado no startup; nenhuma conexão com MariaDB; suites específicas aprovadas; testes e limites reportados (incluindo falhas herdadas); dados de usuários não exportados; scripts de compatibilidade não modificam produção/pré-produção. Falhas impedem promoção de etapa.

**Fora do escopo E02-A:** migrador, manutenção global, cópia de dados, migrations MariaDB, senha/configuração na interface, compartilhamento de sessões, lock de schedulers, suporte real do engine MariaDB, corte definitivo e rollback de engine. Essas funções têm etapas posteriores.

**Aprovacao registrada:** usuario autorizou expressamente a E02-A em 23/12/2026. **A implementacao 8.3.1 nao implica instalacao ou homologacao.** Evidencias e limites em `docs/roadmaps/RELATORIO_E02A.md` e `docs/releases/8.3.1.md`. A decisao de que nao havera reversao para SQLite apos ativacao MariaDB permanece valida somente para o futuro corte E08.

**Criterios ainda pendentes em Lab:** testar contra `better-sqlite3` nativo e instancia real, conferir configuracao PM2 e segredo/TLS do MariaDB, encerrar revisao da regressao de startup. Nao iniciar E02-B ate discutir seu escopo. As transacoes async, migrador e UI de banco permanecem fora do codigo.

---

## Registros históricos preservados

O conteúdo abaixo é histórico do plano anterior, incluído para continuidade. Instruções antigas de repetir E01-D ou de solicitar a baseline novamente **não se aplicam** ao estado vigente descrito acima.

## Histórico — Situação registrada após E01-C (23/12/2026)

**Esta seção prevalece sobre estados históricos inferiores.** Não presuma que ações descritas como pendentes em registros anteriores continuem pendentes.

- Branch do Laboratório: **`mariadb_implementar`**, 8.3.0 confirmado pelo diagnóstico no Odroid N2.
- MariaDB remoto **11.8.9**, `192.168.0.124:3315`, `acerttapay_lab`, usuário restrito `acerttapay_lab_app` autenticado; sessão com TLS. MariaDB permanece sem dados/tabelas migrados.
- E01-A executada no SQLite **`data/app.db`**: **93 tabelas, 46.653 registros (coleta pontual), 85 entradas de FK, 191 índices, 3 triggers, 23 tabelas com CHECK**. Integridade rápida **ok**; violações de FKs **zero**.
- Riscos especialmente relevantes: **3 índices únicos parciais**, semântica de collation `BINARY` versus `utf8mb4_uca1400_ai_ci`, **3 triggers de proteção**, integridade de `_cents` e chaves compostas Pluggy, 1.047 `.prepare()` e 95 `.transaction()` no scanner.
- Relatório técnico completo: `docs/roadmaps/RELATORIO_E01.md`; original da coleta: `E01_Inventario_Estrutural.json` e `E01_Resumo.md` (conservar fora de Git se contiver dados ou metadados sensíveis).
- **E01-B executada no Laboratório e analisada:** 93 tabelas, nenhuma variação de contagem desde E01-A, 27 `_cents` sem tipos anômalos, 176 textos indexados sem entradas >768 bytes, 239 datas sem formatos divergentes, zero triagens de colisão, zero PK textual NULL; 3 índices únicos parciais ainda exigem tradução. O cache de logos tem BLOB de até 572.441 bytes: usar ao menos MEDIUMBLOB no destino. Ver relatório `AcerttaPay_MariaDB_Relatorio_E01B_8.3.0.md`.

**Comando histórico da coleta E01-B já realizada (não é necessário repetir):**

```bash
cd /opt/cartoes-jp-app
python3 /tmp/AcerttaPay_E01B_Perfil_SQLite_Somente_Leitura.py \
  --project /opt/cartoes-jp-app \
  --db /opt/cartoes-jp-app/data/app.db \
  --inventory /tmp/acerttapay-e01/E01_Inventario_Estrutural.json \
  --output /tmp/acerttapay-e01b
```

**Gate atualizado:** E01-C foi concluída sobre o pacote completo 8.3.0. Para avançar à implementação E02, concluir E01-D e demais validações, obter aprovação explícita e preservar a possibilidade de rollback por etapa antes do corte de engine. O SQLite continua como banco ativo e fonte de verdade. **Não executar `npm run migrate`, `CREATE TABLE`, importações ou mudanças de conexão nesta etapa.**


### Consolidação das evidências E01-B (23/12/2026)

- Arquivos recebidos: `E01B_Resumo.md`, `E01B_Perfil_Agregado.json`, gerados pelo SQLite em modo somente leitura no Laboratório.
- **Resultado:** zero alertas automáticos nos 27 campos de centavos, 176 colunas textuais indexadas, 239 campos de data, chaves primárias textuais e triagem de colisões. Nenhuma mudança de contagem desde a E01-A.
- **Descoberta concreta:** `pluggy_institution_logo_cache.body` possui 111 BLOBs, maior com **572.441 bytes**, exigindo ao menos `MEDIUMBLOB` no MariaDB.
- **Predicados identificados na referência de código 8.3.0:** `people` -> `profile_kind = 'self'`; `purchase_categories` -> `seed_key IS NOT NULL AND seed_key <> ''`; `monthly_finances` -> `carry_key IS NOT NULL`. São regras, não somente nomes de índices.
- **Atenção Pluggy:** a trigger vigente vem da migração 7.1 e permite edição da categoria local. `pluggy_financial_write_guards` depende de transação atômica. Exigir equivalência no destino.
- **Limitações registradas na E01-B:** a collation MariaDB não foi testada com dados de linha e os formatos de data não foram validados semanticamente. Naquele momento, a fonte de código era remontada; **essa pendência foi resolvida na E01-C com o pacote completo enviado**.
- **Gate E01-B (histórico, já atendido):** confrontar baseline consolidada na E01-C. **O gate atual é E01-D**, seguido de decisão sobre E02-A. Não executar DDL/DML, importação ou `npm run migrate`.

---

## Atualização E01-C — pacote completo 8.3.0 recebido (23/12/2026)

**Esta atualização prevalece sobre instruções históricas que pedem novamente a baseline ou tratam E01-C como pendente.** A branch informada e diagnosticada é **`mariadb_implementar`**; não usar comandos antigos que tentem recriá-la. O ZIP entregue não contém `.git` e não demonstra commit remoto; validar o Git no servidor antes de commits.

**Baseline:** `cartoes-jp-app-new-baseline.zip`, SHA-256 `4b51e474e2c9d5f3b4e95fa13d953b9eb111d737b6d673c0ca40ed7a7974cd72`. `package.json`, `package-lock.json` e lock raiz = **8.3.0**; **752 entradas, 701 arquivos**; sem `.env` e sem banco real. SQLite em operação, MariaDB ainda vazio.

**E01-C: CONCLUÍDA (investigação estática).** O esquema real E01-A contém **93 tabelas e 1.016 colunas**, todas rastreadas nas `CREATE TABLE`/`ALTER TABLE` do código 8.3.0, incluindo as três colunas Pluggy criadas em loop. Existem **191 índices** (124 explícitos, 67 SQLite automáticos), **85 FKs** (sem ciclos entre tabelas declaradas), **3 triggers**, **23 tabelas com CHECK**. Uma nomenclatura de índice é histórica e tolerada (`idx_recurring_exceptions_user_rule_month`, `idx_recurring_exceptions_rule_month`). Nenhuma tabela depende de criar uma estrutura inexistente no código.

**Riscos abertos:** semântica dos 3 índices únicos parciais, guardas transacionais Pluggy, diferenças de SQL/`COLLATE`, 111 BLOBs de logo (max 572.441 bytes => `MEDIUMBLOB`), 636 colunas de texto, 376 inteiros, 3 reais; migrações executadas no startup; sessões SQLite locais; backups e jobs por processo. Não copiar DDL SQLite nem rodar `scripts/migrate.js` no MariaDB.

**Arquivos de continuidade da E01-C:** `docs/roadmaps/RELATORIO_E01C.md` (relatório/93 tabelas) e `AcerttaPay_MariaDB_E01C_Matriz_Estrutural.json` (arquivo de evidência externo, sem valores de linhas).

**Próxima ação E01-D já preparada (somente leitura):** copiar `AcerttaPay_E01D_Perfil_Textos_Leitura.py` para `/tmp` no Odroid N2; executar:

```bash
cd /opt/cartoes-jp-app
python3 /tmp/AcerttaPay_E01D_Perfil_Textos_Leitura.py \
  --project /opt/cartoes-jp-app \
  --db /opt/cartoes-jp-app/data/app.db \
  --output /tmp/acerttapay-e01d
```

Enviar `E01D_Resumo.md` e `E01D_Perfil_Agregado.json`. A E01-D **não foi executada no banco do usuário**; um teste isolado com SQLite sintético passou. Não executar migrations/DDL/importação, nem editar `.env`/PM2. E02-A **somente após aprovação explícita e após análise do E01-D**.

**Pendências E00:** validar identidade TLS por certificado, confirmar rotação da senha MariaDB da conta operacional (não igual à administrativa), configuração efetiva das variáveis do PM2 e não versionar o `app.db` na raiz (atualmente não coberto por `.gitignore`).

---

## E01 - Instrucoes operacionais para o Laboratorio (23/12/2026)

**Status histórico (antes da coleta):** preparação e teste local do auditor concluídos. **O inventário E01-A já foi executado em 23/12/2026.** Consultar a seção "Estado mais recente" acima para a próxima ação. Banco MariaDB continua sem tabelas migradas.

### Procedimento histórico já executado: inventário sem escrita (NÃO repetir sem necessidade)

1. Copiar `AcerttaPay_E01_Auditoria_SQLite_Leitura.py` para o **Laboratorio**, de preferencia fora do repositorio Git.
2. Confirmar qual SQLite e usado **de fato** pelo processo PM2. O padrao do codigo atual, quando nao sobrescrito, e `data/app.db` (ver `src/bootstrap/runtimeConfig.js`). O arquivo `app.db` solto na raiz e outro caminho e **nao deve ser escolhido automaticamente**.
3. Executar, no servidor **Odroid N2**:

```bash
cd /opt/cartoes-jp-app
ls -lh data/app.db app.db 2>/dev/null
python3 /caminho/AcerttaPay_E01_Auditoria_SQLite_Leitura.py \
  --project /opt/cartoes-jp-app \
  --db /opt/cartoes-jp-app/data/app.db \
  --output /tmp/acerttapay-e01
```

Se o banco real definido nas variaveis do PM2 for outro, substituir **apenas** `--db` pelo caminho correto. O script se recusa a abrir banco inexistente, usa `mode=ro` e `PRAGMA query_only=ON`, nao carrega linhas de dados e nao usa MariaDB. Pode ler o WAL vigente; nao e necessario desligar o Lab para coletar estrutura. Volumes podem variar se houver gravacoes simultaneas.

4. Se `sessions.sqlite` for o arquivo de sessoes ativo no Lab, executar opcionalmente o mesmo inventario **separado**, com outro diretorio de saida:

```bash
python3 /caminho/AcerttaPay_E01_Auditoria_SQLite_Leitura.py \
  --project /opt/cartoes-jp-app \
  --db /opt/cartoes-jp-app/sessions.sqlite \
  --output /tmp/acerttapay-e01-sessoes
```

O caminho da sessao pode ser configurado pelo PM2. Usar exclusivamente o arquivo local **confirmado**, nunca inventar ou criar arquivos novos. O relatorio inclui apenas metadados e contagem, nao conteudo das sessoes.

5. Enviar somente os arquivos gerados em `/tmp/acerttapay-e01` (e, se executado, `/tmp/acerttapay-e01-sessoes`):

- `E01_Resumo.md`: tabelas, quantidade estimada de registros, verificacoes de integridade e concentracao de SQL.
- `E01_Inventario_Estrutural.json`: colunas/tipos, FKs, indices, CHECKs, triggers e views (nomes e hashes, sem SQL bruto ou valores de linhas).

**Nao enviar:** `app.db`, `.env`, `sessions.sqlite`, arquivos `-wal` ou `-shm`, senhas ou dumps. Conferir os relatorios antes de compartilhar.

### Depois do retorno: completar a E01 sem escrita

- Cruzar o inventario real com `scripts/migrate.js` e migrations restantes, detectando tabelas nao cobertas e objetos legados.
- Mapear relacoes entre tabelas e ordem de copia segura; verificar tipos mistos SQLite, chaves, indexes parciais e conflitos de collation.
- Classificar consultas SQLite por modulo e criticidade e estabelecer quais precisam ser convertidas para chamadas assincronas MariaDB.
- Registrar riscos para sessoes, PIN, Pluggy, webhooks, pagamentos, rateios, concorrencia e centavos.
- **Gate E01:** inventario completo revisado, rastreavel e aprovado. Em seguida, propor **E02 - fronteira de persistencia mantendo SQLite**, sem iniciar implementacao sem aprovacao.

### Protecoes / ambiente

- Branch: `mariadb_implementar`; codigo de referencia: 8.3.0.
- SQLite ativo no Lab; MariaDB 11.8.9 disponivel em `192.168.0.124:3315`, banco `acerttapay_lab` vazio; usuario `acerttapay_lab_app` restrito.
- Manter Lab isolado de Desenvolvimento/Producao. Nao executar `npm run migrate`, `CREATE TABLE`, alteracoes de engine ou importacao de dados nesta etapa.
- Ainda conferir identidade do servidor TLS, senha unica do usuario MariaDB e variaveis PM2 sem exibir credenciais antes da migracao real.

---

## Atualizacao E00/E01 - 23/12/2026 (evidencias do usuario e auditoria estatica)

**Marco atingido: teste de rede MariaDB autenticado a partir do Odroid N2 concluido com sucesso.** O Laboratorio permanece em SQLite; MariaDB ainda vazio e nao ativado.

| Evidencia | Resultado |
|---|---|
| Branch informada | `mariadb_implementar`, commit de diagnostico `8d717d0` |
| AcerttaPay (package/lock) | 8.3.0 / 8.3.0 |
| MariaDB (Docker) | 11.8.9, host privado `192.168.0.124`, porta publicada `3315` (porta interna 3306) |
| Banco de destino | `acerttapay_lab` |
| Conta autenticada | `acerttapay_lab_app`@`192.168.0.24` |
| Privilegios concedidos | SELECT, INSERT, UPDATE e DELETE apenas em `acerttapay_lab` |
| Prova de conexao segura | `Ssl_cipher = TLS_AES_256_GCM_SHA384`; **nao prova por si so validacao do certificado/identidade do servidor** |
| Contagem de tabelas | `0` - destino vazio, esperado |
| SQLite e sessoes | Usuario atesta isolamento do Laboratorio |
| Git | `app.db` nao rastreado; **nao excluir nem adicionar a commits** |

**Pendencias operacionais que nao impedem a auditoria estatica E01:** verificar `SESSION_SECRET`, `PORT` e demais variaveis efetivas do processo PM2 sem revelar valores; confirmar senha exclusiva da conta da aplicacao (hash anteriormente coincidente com a conta administrativa); verificar certificado do servidor MariaDB antes de qualquer transferencia de dados. Confirmar depois o isolamento efetivo no servidor.

**Estado:** E00 conectividade validada; isolamento atestado pelo usuario, com conferencias complementares abertas. E01 **INICIADA, somente leitura estatica**, e ainda nao homologada. Nenhum `CREATE TABLE`, migration, copia de dados ou alteracao do app foi executado nesta auditoria.

### E01 - resultado preliminar do codigo da 8.3.0

Fonte: copia de auditoria remontada com `cartoes-jp-app-baseline(8).zip` e incrementais ate 8.3.0. `package.json`/`package-lock.json` coincidem em `8.3.0` (709 arquivos de codigo/documentacao). O conteudo deve ser confrontado com o **pacote consolidado atual da branch do Laboratorio** antes da primeira implementacao.

| Padrao no codigo e scripts (excluindo testes/docs) | Ocorrencias estaticas |
|---|---:|
| `.prepare(` | 1.048 |
| `.transaction(` | 95 |
| `PRAGMA` | 61 |
| `sqlite_master` | 76 |
| `INSERT OR IGNORE` | 21 |
| `ON CONFLICT` | 33 |

Essas contagens incluem scripts de historico/manutencao, nao apenas chamadas de producao: **nao equivalem a numero de queries nem a esforco de migracao**. Pontos de concentracao incluem `server.runtime.js`, `src/pluggy`, `src/sharing`, `src/repositories`, `scripts/migrate.js`, `src/db.js`, `src/app/sessionStore.js` e `src/app/schedulers.js`.

**E01-A agora concluída:** levantamento de esquema, índices, FKs, triggers, views, volumetria e integridade. **Ainda pendentes:** confronto integral com código/migrations consolidados, referências a storage/APIs, ordem de dependências e matriz de compatibilidade por módulo. A E01-B foi concluída posteriormente conforme estado mais recente. Não executar o migrador agora.

---

## Historico E00 antes da validacao de rede (23/12/2026)

**Estado historico antes do teste de rede.** Esta secao registra o estado anterior; consultar a atualizacao E00/E01 acima para o estado atual.

- Branch real: `mariadb_implementar`; projeto Laboratório em 8.3.0, package e lockfile coincidentes, commit visto no diagnóstico `8d717d0`.
- Node.js 22.24.0, npm 10.9.9; cliente CLI MariaDB ainda não instalado no Odroid (isso não impede futuro conector Node).
- SQLite financeiro, SQLite de sessão e `public/uploads` relatados como internos ao Laboratório. `app.db` aparece como **arquivo Git não rastreado**; não adicioná-lo a commit nem apagá-lo sem conferir.
- Usuário informou portas, cookies, PWA, jobs, webhook, Pluggy, push, e-mail, WhatsApp, n8n e dados de teste isolados; verificar configurações de execução quando aplicável.
- MariaDB Docker remoto **11.8.9**, usuário administrador `root@localhost` conferido no servidor.
- Banco `acerttapay_lab` criado; usuário `acerttapay_lab_app`@`192.168.0.24` criado e `GRANT SELECT, INSERT, UPDATE, DELETE ON acerttapay_lab.*` confirmado no MariaDB.
- Como os hashes de senha vistos para `root` e usuário de app eram iguais, **verificar se a senha foi efetivamente separada**; não registrar a senha ou hash em documentos.
- **Pendente:** teste autenticado de leitura a partir do Odroid, com o usuário restrito; confirmar `CURRENT_USER()`, banco escolhido, rede/TLS e permissões. `PORT` e `SESSION_SECRET` não foram detectados no `.env` pelo script; examinar a configuração efetiva do PM2 **sem exibir os valores**.
- **Não executar nesta etapa:** importar tabelas, `npm run migrate` contra MariaDB, alterar engine, habilitar integrações ou apontar qualquer outro ambiente para `acerttapay_lab`.
- **Próximo gate:** confirmar teste autenticado e isolamento; somente então marcar E00 concluída e abrir E01 (inventário SQL e schema) como etapa ativa.

---

## 1. Objetivo, limites e decisões aprovadas

### 1.1 Objetivo do produto

1. Uma instalação nova do AcerttaPay inicia com **SQLite funcional por padrão**, sem exigir MariaDB.
2. O administrador pode, futuramente, configurar um servidor MariaDB opcional em **Configurações → Banco de dados**, verificar conexão/segurança e iniciar uma migração assistida.
3. A migração copia integralmente os **dados de negócio existentes**, incluindo IDs, relacionamentos, valores, competências históricas internas, usuários, configurações, compras, cartões, parcelas, rateios, controles financeiros, compartilhamentos, Pluggy, auditorias e notificações; a lista exata será extraída do esquema real, não de uma lista manual incompleta.
4. Enquanto a migração ocorre, a aplicação entra em **manutenção global e sem gravações**, inclusive jobs, webhooks, scripts e instâncias adicionais. Dados são copiados, conferidos e somente então o banco ativo é alterado.
5. Após o corte para MariaDB, a instalação usa **apenas MariaDB como fonte de verdade**. O SQLite anterior é preservado como **backup histórico imutável**, **não** como fallback ou retorno automático.
6. O MariaDB deve permitir **duas ou três instâncias do AcerttaPay** compartilhando dados, sessões e arquivos necessários, sem execução duplicada de tarefas.
7. Quem não deseja migrar continua em SQLite com o mesmo comportamento e regras financeiras.

### 1.2 Decisões fixadas

| Decisão | Estado |
|---|---|
| Dois mecanismos de banco em um **único aplicativo** | **Aprovada como direção arquitetural** |
| SQLite como configuração padrão de instalação nova | **Aprovada** |
| MariaDB opcional por configuração administrativa | **Aprovada** |
| Processo de migração assistida com manutenção e validação | **Aprovada como objetivo** |
| Mudança **unidirecional** de SQLite para MariaDB | **Aprovada** |
| Não implementar retorno automático MariaDB → SQLite | **Aprovada** |
| Testar desenvolvimento de banco **somente no Laboratório** | **Aprovada** |
| Branch específica derivada de `desenvolvimento` | **Aprovada**; criada como `mariadb_implementar` |
| Integrar à `desenvolvimento` **apenas após testes e aprovação** | **Aprovada** |
| Levar à `main` **somente após a etapa de homologação aplicável** | **Aprovada** |
| Versão MariaDB e topologia de conexão | **11.8.9 em 192.168.0.124:3315** no Lab; storage compartilhado da futura multi-instância permanece pendente |

### 1.2.1 Decisão posterior: uma configuração de conexão MariaDB (aprovada em 23/12/2026)

- A interface do AcerttaPay pede **um único conjunto** de servidor, porta, banco, usuário e senha. Não exige cadastrar duas contas MariaDB.
- A conta de aplicação tem apenas as permissões necessárias para uso normal. Quando uma preparação ou migration exigir DDL, o sistema verifica permissões e orienta concessão **temporária** por administrador ou outro mecanismo autorizado. A conta administrativa não é armazenada na interface como credencial permanente.
- A possibilidade de uma conta técnica separada permanece **opcional**, não obrigatória. Ao encerrar a tarefa, reduzir permissões ao mínimo necessário. Não usar `root` como conexão do aplicativo.
- A migração continua unidirecional: depois de ativar MariaDB e realizar novas gravações, não retornar ao SQLite antigo automaticamente.

### 1.3 O que não está aprovado nesta fase

- Alterar o banco de Pré-Produção ou Produção, executar migrações em dados reais ou apontar o Laboratório para esses bancos.
- Habilitar automaticamente Pluggy real, webhooks públicos, push, envio de e-mails/WhatsApp ou jobs de importação no Laboratório.
- Copiar dados pessoais reais para ambientes menos protegidos sem autorização, isolamento e tratamento apropriados.
- Fazer *dual-write* SQLite+MariaDB durante a operação normal. **O corte será único; não haverá gravação simultânea nos dois bancos.**
- Adotar uma camada de compatibilidade que preserve a aparência das APIs mas altere silenciosamente transações, garantias financeiras ou permissões.
- Renomear campos de banco, tabelas, IDs ou contratos financeiros apenas por estética.

### 1.4 Terminologia de estado

**Proposto → aprovado → implementado → testado → homologado.** Um teste técnico não é homologação; um ZIP gerado não significa instalado. Atualizar cada estado separadamente neste documento.

---

## 2. Baseline, evidências e continuidade

### 2.1 Referência examinada para esta versão do plano

- Pacote completo original da branch informado e entregue em **23/12/2026** (ZIP `cartoes-jp-app-new-baseline.zip`); `package.json` e lockfile com versão `8.3.0`, SHA-256 registrado na E01-C. As notas abaixo descrevem a auditoria anterior, que foi remontada.
- A 8.3.0 está **entregue**, mas a instalação/homologação não foi comprovada nesta análise. Isso precisa ser revalidado antes da primeira implementação.
- Atualmente `src/db.js` exporta um objeto `better-sqlite3` síncrono com `journal_mode=WAL`.
- `scripts/migrate.js` concentra a trilha SQLite e utiliza `PRAGMA`/`sqlite_master`.
- `src/bootstrap/runtimeConfig.js` resolve caminho do banco e das sessões usando, por compatibilidade histórica, `ORGANIZAPAY_DB_PATH`, `ORGANIZAPAY_SESSION_DB_PATH`, `ORGANIZAPAY_SESSION_DIR` e `ORGANIZAPAY_SESSION_DB`.
- `src/app/sessionStore.js` utiliza `connect-sqlite3`; o arquivo de sessões é independente do banco financeiro.
- `server.runtime.js`, `src/services`, `src/repositories`, módulos Pluggy e scripts contêm SQL e operações síncronas; a inspeção estática encontrou aproximadamente **1.048 ocorrências de `.prepare(`** (inclusive scripts e usos não necessariamente executados em produção). Esse número é apenas um indicador de dimensão, **não** uma lista validada de consultas a migrar.
- Existem uploads/fotos locais sob `public/uploads` e outros arquivos operacionais fora do SQLite; devem ser auditados separadamente.
- `src/app/schedulers.js` e `server.runtime.js` coordenam trabalhos agendados; múltiplas instâncias exigem controle de execução.

### 2.2 Fontes de verdade em cada novo chat

1. **Pacote completo consolidado mais recente da branch em trabalho**, com `package.json`/lockfile.
2. Código da branch e migrations efetivamente executadas no Laboratório.
3. Testes e relatórios reais daquele pacote.
4. Este plano e seus registros de evidências.
5. README, notas de release e decisões previamente aprovadas.

**Não usar incremental isolado como baseline.** Se o pacote completo não estiver disponível, pedir ao usuário: **“Envie o pacote completo mais atual do AcerttaPay para eu utilizá-lo como baseline.”** Não presumir que o último ZIP entregue está instalado nem que a branch remota foi atualizada.

### 2.3 Registro de continuidade — M5-B vigente; quadros E08-J/E04-B históricos

**Registro vigente (24/12/2026):** 8.14.0 publicada, commit `deb1c95`, PM2 no SQLite. Stage `acerttapay_m4_stage` 93 tabelas / 48.562 linhas; M5-A detectou divergência de conteúdo com contagens iguais, bloqueando corte. 8.15.0 candidata separa os wizards, torna configuração externa a eles somente informativa e melhora o diagnóstico por tabela; MariaDB integral e pareamento continuam bloqueados. O quadro abaixo é histórico. Consulte `RELATORIO_M5B.md`.

### 2.3 Registro de continuidade — E08-J vigente; quadro E04-B histórico

**Atualizacao vigente 24/12/2026 (E08-J):** 8.4.17 instalada no Odroid (465/465 persistencia + 13/13 notificacoes, PM2 online, arvore Git limpa). 8.4.18 E08-J implementada/testada localmente, aguardando instalacao; MariaDB operacional bloqueado, SQLite ativo. Ensaios E08-E/F/G/H/I/J no scratch real pendentes; nenhum registro real migrado. Os quadros antigos abaixo ficam somente para historico.

**Registro historico (E08-I):** 8.4.16 instalada no Odroid (`bf54336`, 447/447 dirigidos, PM2 online); 8.4.17 era entao candidata local. O estado atual esta no topo.

**Registro historico (E08-E/F, 24/12/2026):** a tabela abaixo registra E04-B/8.3.7, e a nota E08-E/F descreve estado mais antigo; nenhum deles substitui o estado E08-J no topo. MariaDB operacional segue bloqueado e nenhum corte foi autorizado.


| Campo | Situação atual comprovada |
|---|---|
| Documento canônico | `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md` |
| Data de referência | 23/12/2026 |
| Branch exclusiva | `mariadb_implementar` — `git pull` até commit remoto `fad22da` |
| Versão de código no Laboratório | **AcerttaPay 8.3.7** (PM2 8.3.7 após reinício; pacote incremental sobre 8.3.6) |
| Baseline consolidada | Pacote completo 8.3.0 + incrementais 8.3.1–8.3.7; reconfirmar pela fonte de verdade antes de novo PATCH |
| Banco operacional do aplicativo | **SQLite** (`data/app.db`); engine MariaDB não habilitado |
| MariaDB descartável de ensaio | `acerttapay_e04_scratch`, MariaDB 11.8.9, host `192.168.0.124:3315`; 93 tabelas, 1.018 colunas, 85 FKs, 38 CHECK, 3 triggers |
| MariaDB de destino futuro | `acerttapay_lab`: sem migração de dados, não tocar nesta fase |
| Última etapa implementada | **E04-B — 8.3.7**, triggers e ensaios sintéticos |
| Última etapa validada no MariaDB | **E04-B**: 29/29 cenários, `ROLLBACK_COMPLETE` |
| Testes no Odroid | **91/91 aprovados**, 78 persistência + 13 notificações, 0 falhas e 0 ignorados |
| Suíte geral na montagem | 1.188 total / 993 aprovados / 189 falhas históricas / 6 ignorados; **não aprovada integralmente** |
| Homologações anteriores | E02-A/B/C e E03-A/B homologadas funcionalmente no Laboratório |
| PM2 | 8.3.7 online logo após reinício (PID 18499, acumulado 15); estabilidade prolongada e `git status` não relatados |
| Próxima etapa | **E04-C**, equivalência de collations, defaults, índices, CHECK/FK, transação guard e esquema recriável em ambiente descartável |
| Bloqueios | Sem DDL em `acerttapay_lab`; sem migração real/ativação MariaDB; não reaplicar triggers existentes; validação TLS de identidade e permissões antes de dados reais |
| Autorização para migração de dados/corte | **Não concedida**; retorno automático ao SQLite pós-corte permanece fora do desenho aprovado |

**Importante:** a E04-B foi testada em MariaDB no scratch, mas isso **não** equivale à homologação global da aplicação no MariaDB. Qualquer etapa nova precisa de revisão de escopo e deve registrar testes, riscos e rollback. Os demais trechos abaixo preservam instruções históricas, não substituem este registro.

---

## 3. Estratégia Git e ambientes isolados

### 3.1 Papéis das branches

| Branch | Uso previsto | Regra de entrada |
|---|---|---|
| `main` | Histórico estável destinado à Produção | Somente mudanças avaliadas e autorizadas; não experimentar MariaDB |
| `desenvolvimento` | Evolução normal e Pré-Produção | Base de integração estável; não receber trabalho MariaDB incompleto |
| `mariadb_implementar` | Branch de Laboratório efetivamente criada pelo usuário | Isolada de `desenvolvimento`; integrar de volta apenas ao completar os critérios |

A intenção do usuário é atualizar `main` com o conteúdo validado da `desenvolvimento` **antes de abrir a nova branch**. Esta promoção deve ser feita com comparação e revisão do histórico, **não** por `git reset --hard`, `push --force` ou cópia por cima sem histórico.

**Referência histórica (a branch já foi criada como `mariadb_implementar`; não executar novamente estes passos de criação):**

```bash
# Primeiro, em desenvolvimento, aplicar e commitar este pacote APENAS de documentação.
git status --short
git branch --show-current
git fetch origin
git switch desenvolvimento
git pull --ff-only origin desenvolvimento
# Revisar diff; adicionar somente README.md e o plano.
git add README.md docs/roadmaps/PLANO_MARIADB_LABORATORIO.md
git commit -m "docs: plano de laboratorio SQLite e MariaDB"
git push origin desenvolvimento

# Verificar divergencias ANTES da promocao para main.
git fetch origin
git log --oneline origin/main..origin/desenvolvimento
git log --oneline origin/desenvolvimento..origin/main
# Preferir Pull Request revisado: desenvolvimento -> main.
# Se a politica local permitir e main for ancestral, pode-se usar merge fast-forward.

# Somente depois de main ter sido atualizada e a base aprovada:
git switch desenvolvimento
git pull --ff-only origin desenvolvimento
git switch -c mariadb_implementar
git push -u origin mariadb_implementar
```

**Os comandos acima não foram executados por esta documentação.** Caso haja commits exclusivos em `main`, divergência, proteções de branch ou conflitos, usar Pull Request/merge revisado. Não forçar alinhamento. Um novo chat deverá consultar `git status`, `git branch -vv`, `git log` e o histórico real antes de agir.

### 3.2 Branch não é isolamento de dados

O Laboratório precisa, **além da branch Git**, de:

- **Instalação própria** em diretório isolado (sem apontar para `/opt/cartoes-jp-app` em operação).
- **SQLite exclusivo** (se usar `ORGANIZAPAY_DB_PATH`, informar um caminho lab), **sessões SQLite exclusivas** e uploads separados.
- MariaDB **exclusivo** com base e usuário dedicados, de privilégio mínimo, sem permissões em bases reais.
- `.env` próprio, sem copiar credenciais de produção; `SESSION_SECRET` e chaves próprias para testes.
- Porta, domínio/host, cookies, callback OAuth e escopo do Service Worker/PWA distintos.
- Diretórios de backup, logs, anexos e trabalhos temporários diferentes.
- Integrações externas, webhooks, sincronizações, push, WhatsApp, e-mail, n8n e jobs agendados **desligados por padrão** até testes com mocks/credenciais de laboratório.
- Firewall e regras de rede impedindo o Laboratório de alcançar bancos de Produção/Pré-Produção.

**Atenção:** os nomes de variáveis `ORGANIZAPAY_*` são os nomes reais do código 8.3.0. Não são variáveis novas propostas e não devem ser renomeadas sem compatibilidade. Já `DATABASE_ENGINE`, `MARIADB_*` e similares são **nomes de design futuros, ainda não implementados**.

### 3.3 Segurança dos dados usados no teste

Usar **dados sintéticos** como padrão. Se algum teste exigir dados representativos, preparar cópia sanitizada, com autorização específica, armazenamento e descarte controlados; nunca levar `.env`, chaves Pluggy, IDs sensíveis, fotos reais ou banco operacional ao Git/ZIP. A migração destrutiva exige aprovação específica até no Laboratório; a existência de backup não é licença para apagar bancos sem escopo.

### 3.4 Promoção entre ambientes

`mariadb_implementar` → revisão e testes → **Pull Request** → `desenvolvimento` → homologação de Pré-Produção **após explicitamente autorizada** → Pull Request → `main`. Nenhum deploy automático do Laboratório sobre outros ambientes. Migrations só executadas no banco do ambiente cujo deployment foi aprovado.

---

## 4. Arquitetura-alvo

### 4.1 Modos de operação

```text
Instalação nova
     |
     +--> SQLite (padrão) ----------------------> App completa (uma instância)
     |
     +--> [admin configura MariaDB] -- conexão validada
                                     |
                                     v
                         Assistente de migração (somente SQLite -> MariaDB)
                         manutenção + backup + cópia + conferência
                                     |
                           [aprovação para ativar]
                                     |
                                     v
                         MariaDB como ÚNICA fonte de verdade
                                     |
                          1, 2 ou 3 instâncias Node/PM2
                    com sessões/arquivos/jobs coordenados
```

Não criar duas implementações separadas de serviços financeiros. O objetivo é uma **interface de persistência comum**, com adaptadores `sqlite` e `mariadb` e contratos equivalentes. Arquitetura mantida: `routes → controllers → services → repositories`. A tradução específica de SQL permanece em repositories/adaptadores, não em EJS ou CSS.

### 4.2 Desafio síncrono/assíncrono

`better-sqlite3` é síncrono, enquanto o conector oficial MariaDB usa, preferencialmente, `Promise` e pool de conexões. A E02–E05 deverá converter chamadas e fluxos gradualmente para contratos assíncronos (`async/await`) sem alterar o comportamento SQLite. **Não** usar sincronização artificial, bloqueio do event loop ou “shim” que apenas devolva Promises mantendo transações inconsistentes.

Definir uma API por operação, por exemplo `getOne`, `getAll`, `execute`, `transaction` dentro da camada de repositório, sem exigir que todas as consultas sejam SQL intercambiáveis em texto puro. Em transações, garantir que as consultas usem a **mesma conexão** e que commit/rollback sejam aguardados. Não passar uma transação como callback síncrono ao MariaDB sem adaptação real.

### 4.3 Regras de dinheiro e calendários

- Valores monetários permanecem exatos em **centavos** ou tipo decimal exato conforme o contrato real de cada coluna, nunca arredondados por `FLOAT` nem por conversões JavaScript inseguras.
- Mapear **cada coluna** existente antes de escolher `BIGINT`, `DECIMAL`, `INT`, `DATE`, `DATETIME`, `TEXT` etc.; não assumir que toda coluna de valor já armazena centavos inteiros no SQLite.
- Preservar `close_day`/`due_day` como **dias do mês**, e não datas completas. Não alterar fechamento, vencimento, competência interna, pagamentos, mês fechado, parcelas, recorrências ou rateios.
- Preservar semântica temporal existente (strings locais versus UTC, ausência de fuso em alguns campos, data de conciliação Pluggy). Comparar *antes e depois*, sem conversões automáticas de timezone.
- `DECIMAL` pode voltar como string e `BIGINT` como BigInt no Connector/Node.js. Definir conversões explícitas, testar JSON/serialização e manter IDs e valores exatos.
- Manter restrições por `user_id`, IDs locais, IDs bancários Pluggy, compras e compartilhamentos independentes; nunca relacionar destinatários apenas por final de cartão.

### 4.4 Diferenças SQL a tratar

Auditar `PRAGMA`, `sqlite_master`/`sqlite_schema`, `AUTOINCREMENT`, `last_insert_rowid`, `INSERT OR IGNORE`, `ON CONFLICT`, `RETURNING`, `REPLACE`, UPSERT, placeholders, `datetime('now')`, `strftime`, collation/CASE, `LIKE`, CTE, JSON, `ROWID`, `GROUP_CONCAT`, índices parciais, unicidade de `NULL`, booleanos, `CHECK`, chaves estrangeiras, triggers e concorrência. **Não** automatizar conversões por substituição simples de strings.

Definir explicitamente `utf8mb4` e collation compatível com regras de igualdade atuais; diferenças entre collation case-sensitive/case-insensitive podem alterar categorias normalizadas, emails e deduplicação Pluggy. Testar acentos, nomes idênticos, espaços e Unicode.

### 4.5 Configuração e credenciais

O seletor de banco ativo precisa ser lido **antes** de iniciar a conexão principal; por isso não pode depender exclusivamente de uma tabela do próprio banco em migração. Propor configuração de bootstrap fora do banco (arquivo privado/variável de ambiente/secret store, com escrita atômica e controle de acesso). A tela administrativa deverá usar backend protegido, CSRF, reautenticação quando apropriado e não expor senhas em HTML, logs, Git ou exportações. Teste de conexão valida TLS/certificados, privilégios mínimos, hostname autorizado e tempo limite; impedir exploração da função de teste de conexão para varrer redes internas.

### 4.6 Arquivos, sessões e tarefas distribuídas

MariaDB compartilhado **não** replica fotos/arquivos do filesystem. Escolher e validar armazenamento partilhado ou serviço de objetos para uploads, com acesso e exclusão seguros. Sessões devem ir para um **store compartilhado** entre instâncias e usar segredos/cookies compatíveis; sessões atuais `sessions.sqlite` podem requerer novo login após ativação, sujeito a decisão explícita. Agendamentos, Pluggy, webhooks, e-mails, alertas e backups exigem **execução única, deduplicação durável ou particionamento seguro**. Locks com `GET_LOCK` são **por conexão**, não fazem parte da transação e não substituem idempotência; jobs longos precisam de heartbeat/lease/fencing ou equivalente.

### 4.7 Integridade do mecanismo de manutenção

Manutenção global não é só uma página visual. É uma barreira efetiva de gravações, incluindo:

1. Requisições HTTP e endpoints GET com efeitos colaterais.
2. Workers/schedulers/filas e integradores.
3. Webhooks Pluggy recebidos durante a janela — responder de forma que o provedor consiga tentar novamente **ou** enfileirar duravelmente antes de confirmar recebimento; verificar o contrato real antes de escolher.
4. Importações, upload, notificações, scripts CLI e outras instâncias.
5. Transações já iniciadas — aguardar a conclusão ou encerrar com rollback antes do snapshot.
6. Proteção no backend/persistência contra gravação mesmo se alguém contornar a interface.

Preferir `503 Service Unavailable`, página de manutenção e `Retry-After` quando apropriado, com readiness negativa, preservando um canal administrativo autenticado para acompanhamento. Não responder sucesso a operação que não foi persistida. O estado de manutenção deve ficar acessível a todas as instâncias e sobreviver a reinício; **não** depender apenas de memória local do processo.

---

## 5. Roadmap incremental e critérios de aprovação

**Regra de execução:** implementar somente uma etapa/pacote por vez após aprovar o escopo correspondente. Cada etapa deve funcionar com SQLite e conter instalação, testes, limites, rollback de código e evidências. Migrations de banco MariaDB serão sempre separadas, idempotentes e aplicadas só no Laboratório até nova autorização.

| Etapa | Conteúdo | Estado | Principal condição de saída |
|---|---|---|---|
| **E00** | Git, isolamento e infraestrutura Laboratório | **Conexao validada; conferencias complementares** | Teste provando impossibilidade de tocar banco/serviços reais |
| **E01** | Inventário SQL, esquema, volumes e dados externos | **E01-A/B/C/D concluídas** | Limites TEXT e pendências finais documentados |
| **E02** | Contratos de repositório e transações, sem MariaDB ativo | **E02-A/B/C homologadas no Lab** | SQLite passa regressões sem diferença financeira |
| **E03** | Adaptação progressiva de services/controllers para async | **E03-A/B homologadas no Laboratório (recortes implementados)** | Principais fluxos e scripts usam contratos seguros |
| **E04** | Esquema e migrations exclusivas MariaDB | **E04-A validada estruturalmente e E04-B testada em scratch; E04-C pendente** | Criar/recriar schema vazio, integridade e índices OK |
| **E05** | Adaptador MariaDB e paridade funcional | **Adaptador e testes de leitura/isolamento validados; compatibilidade operacional completa pendente** | Suíte equivalente nos dois motores com fixtures |
| **E06** | Configuração administrativa e teste de conexão | **TLS/inspeção homologadas; dois wizards separados na candidata 8.15.0; modos MariaDB/pareamento ainda bloqueados** | Opção segura, somente admin, sem mudança involuntária de banco |
| **E07** | Migração em dry-run e reconciliação integral | **Núcleo e ensaios E07/E08-C validados; transferência real ainda não autorizada** | Contagens, hashes e somatórios aprovados |
| **E08** | Orquestração de manutenção e corte definitivo | **E08-D homologada; E08-E/F/G/H/I em contratos de compatibilidade; corte e orquestração global pendentes** | Falhas antes do corte não alteram SQLite; pós-corte sem fallback |
| **E09** | Sessões, arquivos, jobs e operação multi-instância | **Pendente** | 2–3 instâncias sem duplicidade e com persistência comum |
| **E10** | Testes de estresse, falhas e recuperação MariaDB | **Pendente** | Desempenho, backup/restore e failover documentados |
| **E11** | Homologação Laboratório e decisão de promoção | **Pendente** | Critérios completos e autorização explícita para PR |

### E00 — Montar ambiente isolado

**Entregáveis:** branch `mariadb_implementar` criada a partir do commit correto de `desenvolvimento`, projeto em diretório de lab, `.env` isolado, SQLite sintético, MariaDB dedicado (pode ser contêiner local), portas/dominios/callbacks separados, jobs e integrações externas bloqueados. Definir versões de Node.js, MariaDB, conector e SO **após** consultar requisitos e ambiente real. Documentar recursos, controle de acesso e rede.

**Testes:** fazer leitura dos endpoints e da configuração efetiva; confirmar nenhum caminho de storage/dados/host/porta em comum com outro ambiente. Simular chamada de webhook e impedir saída para serviço externo real. **Gate:** evidência de isolamento aceita pelo usuário. **Rollback:** descartar apenas o ambiente de lab; nunca alterar ambientes reais.

### E01 — Inventário de compatibilidade

**Entregáveis:** levantamento automatizado de **todas** as tabelas, colunas/tipos, FK, triggers, views, índices, volume, dados SQLite, migrations, chamadas SQL e acessos diretos; mapa `rota/serviço/repositório/tabelas`; matriz de dados binários, hashes criptográficos, preferências, jobs, sessões e arquivos locais; classificação de risco e ordem de migração por dependências. Referências de código iniciais: `src/db.js`, `scripts/migrate.js`, `server.runtime.js`, `src/repositories`, `src/services`, `src/pluggy`, `src/app/sessionStore.js`, `src/app/schedulers.js`, `src/services/adminCore.service.js`.

**Testes:** inventário reproduzível a partir de banco sintético e do schema real da versão; nenhum objeto ignorado. **Gate:** esquema e operações cobertos e mapeados. **Rollback:** sem mudança de dados.

### E02 — Criar fronteira de persistência mantendo SQLite

**Entregáveis:** contratos de repository e de transação isolados; reduzir SQL em services e runtime; wrappers assíncronos reais onde necessários; SQLite permanece padrão e único motor ativo. Preservar APIs externas, middlewares, índices e idempotência.

**Testes:** regressão por operações e por módulo; confrontar SQL, IDs, erros e valores antes/depois; confirmar não bloquear event loop desnecessariamente. **Gate:** paridade SQLite comprovada. **Rollback:** pacote anterior sobre lab SQLite, sem mudança no schema operacional.

### E03 — Adaptação de fluxo assíncrono

**Entregáveis:** atualizar controllers/services/schedulers e scripts para chamadas awaited, tratamento correto de erros, sessões de transação, cancelamentos/timeout e concorrência. Revisar todos os caminhos, inclusive exceções Pluggy e importações, preservando responsabilidades de `routes → controllers → services → repositories`.

**Testes:** cenários de falha no meio de transação, exclusões, rateios em lote, meses fechados, concursos de atualização, retry sem duplicação, execução do scheduler. **Gate:** nenhuma transação parcial observada e SQLite continua íntegro. **Rollback:** restore de código no Lab.

### E04 — Schema/migrations MariaDB

**Entregáveis:** DDL **independente** para MariaDB/InnoDB, sem reutilizar cegamente SQL SQLite; tabelas com PK/FK, tipos mapeados, índices/constraints de dedup, charset/collation explícitos e tabela de versão de migrations. Criar migrações aditivas/idempotentes, revisadas por etapa. Não alterar schema SQLite por necessidade estética.

**Testes:** criar schema vazio várias vezes; FK/uniques/índices/colunas; casos `NULL`, acentos, BLOB, JSON, datas e centavos. **Gate:** esquema equivalente e auditado. **Rollback:** apagar exclusivamente base descartável do Laboratório, sob autorização específica.

### E05 — Adaptador MariaDB e testes de equivalência

**Entregáveis:** pool, timeouts, TLS, transactions, CRUD, repositórios e SQL específicos MariaDB; engine selecionada somente por configuração server-side; startup deve falhar explicitamente se MariaDB ativo estiver indisponível (**nunca cair silenciosamente em SQLite**). Testes reproduzíveis com fixtures iguais nos dois bancos.

**Testes:** catálogo de compras, cartões, faturas, parcelas, rateios, compartilhamentos, pessoas, notificações, Pluggy, banco, categorias, correções, exclusão, duplicidades, status, meses fechados, Controle Financeiro, importação, edição em lote. **Gate:** nenhuma diferença de resultados financeiros/segurança entre engines.

### E06 — Interface administrativa de configuração

**Entregáveis:** área Banco de dados em Configurações com estado ativo, endereço/porta/banco/usuário, credencial mascarada, TLS e **Testar conexão**; permissões de admin e proteção antifraude; diagnósticos de rede e esquema; botões futuros separados: Preparar migração, Simular, Migrar, consultar progresso. UI informa claramente que a migração é **definitiva** depois de ativada.

**Testes:** usuário comum não vê/usa ações; admin reautenticado; CSRF, SSRF, segredo nunca retorna ao cliente/log/backup público; falha de rede não altera configuração ativa; UI PWA/Desktop/tema. **Gate:** configurações persistidas e não ativadas até comando explícito.

### E07 — Motor de cópia integral, primeiro em dry-run

**Entregáveis:** pré-flight (integridade, disponibilidade, destino vazio/compatível, versão, espaço, PK, FK); snapshot SQLite consistente com WAL; plano de ordem por tabelas; copia em lotes **preservando IDs e bytes**; validações por tabela e por grupo financeiro; progresso persistente; checkpoint, logs sem segredos; resume seguro apenas antes do corte, sem duplicar registros; relatório JSON/Markdown. **Dry-run padrão**: executar preflight e simulação, sem mutar o destino produtivo nem o engine ativo.

**Testes:** datasets pequenos/grandes, dados antigos, tabelas vazias, relações com usuários, imagens referenciadas, interrupção, destino parcialmente preenchido, repetição de lote, perda de conexão, campos nulos, centavos. **Gate:** relatório 100% consistente, sem diferenças não explicadas. **Rollback:** interromper experimento e descartar apenas staging lab com autorização; SQLite original imutável.

### E08 — Manutenção coordenada e corte irreversível

**Entregáveis:** barreira de escrita global, suspend/resume de workers e webhooks, drenagem de requisições, backup SQLite WAL íntegro, cópia/reconciliação, validação final, **aprovação humana distinta para ATIVAR MariaDB**, escrita atômica da configuração do engine, reinício controlado e readiness/health. Antes da ativação, reabrir SQLite após erro; após a ativação, **proibir fallback automático**, manter manutenção em caso de incidente e restaurar o MariaDB a partir de backup quando necessário.

**Testes:** falha em cada ponto, transação em andamento, webhook repetido, concorrência, reboot no meio, browser aberto, bloqueio de todas as rotas de escrita, não perda/duplicação de eventos. **Gate:** pelo menos um ensaio completo de ativação em lab com relatório e autorização. **Rollback:** somente antes da ativação. Após ativação, recuperar MariaDB; SQLite é snapshot histórico, não fonte ativa.

### E09 — 2/3 instâncias, sessões e arquivos

**Entregáveis:** sessão compartilhada (avaliar store MariaDB ou outra solução sustentada), `SESSION_SECRET` e política de cookie consistentes, arquivos de upload em volume/objeto comum, balanceador, health/readiness e bloqueios para jobs; locks por conexão para tarefas curtas e leases/fencing/idempotência para tarefas longas; agendamentos Pluggy, faturas, alertas e limpeza coordenados.

**Testes:** login/lock/PIN na instância A e navegação na B, upload na A lido na C, compra criada simultaneamente em duas instâncias, apenas um alerta, webhook repetido idempotente, queda de uma instância sem perda de sessão/compra. **Gate:** nenhuma duplicação, perda de dados ou sessão não explicada.

### E10 — Estabilidade, backup e recuperação

**Entregáveis:** backup MariaDB consistente + criptografado + retenção; restauração testada; indicadores (latência p50/p95, erros, deadlocks, pool, locks, jobs, duração da migração); alertas de saúde; teste de 2–3 instâncias sob carga. Plano de atualização/migrations com instâncias antigas e novas (compatibilidade de schema), parada segura e rotação de chaves. Comparar desempenho SQLite e MariaDB com **mesma carga**; não prometer que MariaDB será mais rápido por si só.

**Testes:** reinício de MariaDB, instância Node indisponível, conexão perdida no commit, timeout, deadlock, falha de rede, backup e recuperação completa, retenção em bytes e integridade. **Gate:** indicadores comparados contra referência e recuperação demonstrada.

### E11 — Homologação do Laboratório e decisão de integração

**Entregáveis:** checklist funcional, relatório de diferenças, registro de riscos residuais, changelog, README atualizado, documentação de instalação/upgrade/rollback de código, matriz de compatibilidade de ambas engines, evidência de migração unidirecional e regras de operação distribuída. Revisão do diff e segurança, sem dados reais no ZIP.

**Gate:** usuário homologa explicitamente no Laboratório e autoriza Pull Request para `desenvolvimento`. **Integrar não autoriza deploy em Pré-Produção/Produção.** O passo futuro de liberar MariaDB em ambientes reais depende de aprovação adicional com migração de dados próprios e backup real validado.

---

## 6. Contrato da migração SQLite → MariaDB

### 6.1 Pré-condições obrigatórias

- Administrador autorizado e reautenticado; operação auditada com ator, instante e identificador.
- Banco origem SQLite funcional, com `integrity_check` e verificação de FK; backup consistente com WAL e teste de leitura.
- Banco MariaDB destinado **exclusivamente** à migração atual ou schema staging isolado, com privilégios mínimos.
- Destino com versão/schema/migrations compatíveis, índices/constraints existentes e charset/collation explicitamente selecionados.
- Inventário de todas as tabelas e dependências, inclusive legadas e auditorias; nenhuma exclusão de dados por estarem “sem uso”.
- Tempo de manutenção previsto e operação externa coordenada; os serviços não podem continuar alterando origem.
- Plano de tratamento de sessões, uploads e eventos recebidos durante manutenção definido e testado.
- Espaço em disco, pool, limites de timeout, quota de backups e acesso administrativo confirmados.

### 6.2 Fases e transições de estado (projeto futuro)

| Estado | Efeito | Falha permitida |
|---|---|---|
| `READY` | SQLite ativo, nenhum efeito sobre dados | Apenas cancelar |
| `PREFLIGHT` | Testes e inventário, read-only | Cancelar |
| `MAINTENANCE` | Barrier global e jobs pausados | Voltar a SQLite com reabertura controlada |
| `SNAPSHOT_OK` | Backup e marca de consistência registrados | Voltar a SQLite |
| `COPYING` | Destino de staging recebe dados | Voltar a SQLite, sem ativar staging |
| `VALIDATING` | Contagens/IDs/valores/FK/hashes comparados | Voltar a SQLite |
| `AWAITING_ACTIVATION` | Relatório e aprovação humana para corte | Voltar a SQLite |
| `ACTIVATING` | Troca única e atômica do engine + startup validado | Não liberar requisições antes de confirmar engine único |
| `MARIADB_ACTIVE` | MariaDB ativo, SQLite preservado como arquivo histórico | **Sem retorno automático a SQLite** |
| `FAILED_AFTER_CUTOVER` | Manutenção; diagnosticar/restaurar MariaDB | **Nunca** reabrir SQLite antigo como fonte de verdade |

A definição exata de transações, estado persistido, bloqueios e journal de migração virá nas E07–E08. **Uma transação SQL não abrange atomicamente dois bancos distintos**: precisamos de orquestração, idempotência, validação e fronteira clara de ativação. “Cancelar” antes do corte só é seguro se não houver gravações novas perdidas: a manutenção deve permanecer ativa até reencontrar um único banco de verdade.

### 6.3 Integridade a comparar

- **Todas as tabelas:** contagem, PK/unique, FKs, dependências, amostra determinística e hash normalizado por registro/lote; tabelas vazias também fazem parte.
- **Financeiro:** valores e somatórios exatos em centavos, mês/cartão/usuário/pessoa, pagamentos, rateios por destinatário, saldo, recorrência, fatura fechada, vencimento, parcelas e história preservada.
- **Multiusuário:** escopo de `user_id`, permissões, categorias, pessoas, amizades e compartilhamentos isolados.
- **Pluggy:** Item/Account/Card/Transaction/Bill IDs, vínculo local, categorias transacionais, controle de dedup, filas, status, auditoria, credenciais criptografadas e notificações.
- **Mensagens:** templates, histórico, alertas enviados, preferências e idempotência.
- **Autoincremento:** próximos IDs no MariaDB devem ser superiores aos IDs importados, evitando colisões após migração.
- **Arquivos e fotos:** manifest de caminhos e verificação de existência/conteúdo; dados fora do SQLite precisam de estratégia específica.
- **Relatório:** zero divergência financeira; divergências não financeiras somente se justificadas e aprovadas explicitamente.

### 6.4 Falhas e idempotência

Simular interrupção após copiar uma tabela, no meio de um lote, depois do último lote, após reconciliação e antes de ativar; simular perda de rede MariaDB, reinício Node, timeout, banco de destino com dados prévios, duplicidade de chave, usuário concorrente, webhook recebido e mudança de schema entre origem e destino. Cada teste precisa provar **ou** corte completo e válido **ou** retorno seguro ao SQLite **antes do corte**, sem estado misto.

### 6.5 Sem retorno a SQLite depois da ativação

A escolha foi explicitamente aprovada. Portanto, o painel não exibirá “Voltar ao SQLite”. O arquivo da origem deve ficar preservado e protegido contra novas gravações, com identificação da data e checksum. Caso ocorram problemas após migrar e continuar operando em MariaDB, o procedimento correto é **manutenção + recuperação de MariaDB**, nunca reativar uma cópia SQLite defasada. Migração reversa exigiria um projeto novo e autorização separada; está fora deste escopo.

---

## 7. Matriz de regressão obrigatória

| Domínio | Verificações mínimas nas duas engines |
|---|---|
| Autenticação e segurança | Login Google, PIN, lock, passkey, reset/expiração de sessão, acesso admin |
| Usuários e permissões | `user_id` em toda consulta, amizade, compartilhamento, `canAllocate`/`canEdit`/`canMove`/`canDelete` |
| Cartões e faturas | Dias de fechamento/vencimento, mês aberto/fechado, pagamento, limites, cores e status |
| Compras | Manual/parcelada/recorrente, edição individual/lote, exclusão, categoria, importação, duplicidade |
| Rateios e pessoas | Partes iguais, valor definido, centavos ímpares, alterações de participantes, compartilhamento somente da parte permitida |
| Controle Financeiro | Recebimentos, fixa/variável, pausa/reativação, data efetiva, vencimento, 29/30/31, meses fechados, alertas 3 dias/no dia |
| Pluggy | Items, Accounts, Cards, Transactions, Bills, webhooks, sync, classificação, normalização de categorias, idempotência |
| Dados bancários | Extratos, vínculos, multi-conta, período próprio de `/bank-account`, conciliação |
| Exportação/mensagens | CSV/PDF, WhatsApp, `/share`, `/whatsapp`, e-mails, templates, notificações, push e histórico |
| Administração | Backup/restore, migrations, configurações, mensagens, exportação, reautenticação |
| Desktop/Mobile/PWA | 320/360/390 px, paisagem, desktop ≥1366 px, temas, barra, menus, Service Worker, safe-area |
| Concorrência | 2/3 instâncias, mesmo usuário em instâncias distintas, jobs apenas uma vez, webhooks repetidos |
| Falhas | Sem fallback oculto, rollback de transação, timeout, crash, manutenção, restore MariaDB |

**Scripts já existentes a executar e relatar, conforme disponibilidade da branch:** `npm test`, `npm run verify:refactor`, `npm run verify:deployment`, `npm run verify:ui-theme`, `npm run verify:rebrand`, `npm run verify:summary`, `npm run verify:summary-ui` e testes de domínio adicionais. Registrar **total, aprovados, falhas e ignorados** e comparar nominalmente falhas históricas; não reescrever testes para ficarem verdes.

Condição de aceite não se resume a contagem de testes: validar operações reais em base sintética/isolada, acessos concurrentes, UI visual e reconciliação financeira determinística.

---

## 8. Segurança, observabilidade e operação

### 8.1 Segurança

- Privilégios DB mínimos: **uma conexão de aplicação na interface** e, quando necessário, DDL temporário autorizado ou conta técnica opcional para migrations/backup; nunca usuário `root` no app.
- Conexões protegidas por TLS quando trafegarem na rede, certificados validados; segredos somente no servidor/secret store, com mascaramento e rotação planejada.
- Segregação de host/usuário/rede, proteção contra SQL injection (parâmetros), auditoria de ações administrativas e limitação de conexões.
- Acesso `/settings` à configuração DB somente para administrador autorizado; reautenticação para migrar/ativar; validar CSRF/SSRF.
- Nenhum segredo, banco real, sessão, upload, cache ou backup no ZIP ou Git.

### 8.2 Monitoramento

Coletar readiness/health, pool aberto/ocupado, latência por consulta/operação, erros/timeout, deadlocks, idade de job, locks, tentativas de webhook, entregas de notificação, divergência de auditoria e uso de disco. Logs devem usar identificadores e correlação sem expor mensagens completas, senhas, tokens ou dados bancários sensíveis.

### 8.3 Backup e restauração

SQLite: usar backup consistente pela API ou procedimento verificado com WAL, seguido de `integrity_check` e prova de restauração em base descartável. MariaDB: escolher mecanismo compatível e consistente (`mariadb-backup` ou dump transacional, conforme cenário) e **testar recuperação**, inclusive credenciais, schema, blobs e arquivos externos. Ter snapshots *antes* e *depois* de migração no Laboratório. RTO/RPO só serão definidos após ensaios, não inventados antecipadamente.

### 8.4 Custo e desempenho

MariaDB exige serviço, memória, pool de conexões, monitoramento e backups próprios. Não presumir ganho de velocidade; medir comparativamente CPU, IO, latência HTTP e p95 em fluxo real. A motivação principal é **multi-instância e administração centralizada**, não promessa de performance.

---

## 9. Entrega esperada de cada etapa

Cada pacote incremental do Laboratório deverá incluir:

1. **Baseline anterior → versão nova** (SemVer coerente) e branch/commit.
2. ZIP apenas com arquivos novos/modificados; `package.json`/lockfile coerentes; arquivos históricos do app preservados.
3. Diff revisado, testes executados (números reais), falhas herdadas, riscos e limitações.
4. Instrução de instalação em **Laboratório**: `npm ci/install`, migrations apropriadas, `.env` requerido, reinício PM2, cache PWA, smoke test e rollback de código.
5. Relatório de compatibilidade SQLite/MariaDB e de segurança; se houver migração, pré-checks, contagens, somatórios, checksum, objetos copiados e eventos impedidos.
6. Atualização da **seção 2.3 e da tabela de etapas**, com etapa implementada/testada/homologada, próxima pendência e artefatos.
7. Resumo de commit e Pull Request em português.

Não realizar commits/push, criação de branches, migrar banco, excluir dados, trocar engine ou deploy sem autorização para a ação externa específica.

### 9.1 Modelo de registro de etapa (copiar e preencher)

```text
Etapa: E__
Data:
Status: PROPOSTA | APROVADA | IMPLEMENTADA | TESTADA | HOMOLOGADA
Baseline (pacote COMPLETO):
Branch e commit:
Versão anterior -> nova:
Arquivos alterados:
Migrations: NÃO | SIM (nomes, banco-alvo e efeito)
Dados usados: sintéticos | sanitizados autorizados
Implementação / decisões:
Teste SQLite: n aprovados, n falhas, n ignorados
Teste MariaDB: n aprovados, n falhas, n ignorados
Testes de concorrência e recuperação:
Diferenças financeiras (centavos):
Falhas/limitações:
Backups/rollback de código:
Homologação explícita por:
Próximo passo:
Artefatos/links:
```

### 9.2 Texto para iniciar um novo chat

> Estamos no projeto AcerttaPay — migração opcional SQLite → MariaDB, **somente Laboratório**. Leia integralmente `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md`, sobretudo o status da seção 2.3 e as etapas da seção 5. Confirme a baseline pelo **pacote completo consolidado mais recente** da branch `mariadb_implementar`, `package.json` e lockfile. Não presuma que ZIP anterior foi instalado ou homologado. Execute apenas diagnóstico e proposta até minha aprovação explícita da próxima etapa. Preserve SQLite padrão e o corte MariaDB **sem retorno automático**. Nunca acesse nem altere bancos/integrações de Pré-Produção ou Produção. Entregas incrementais devem atualizar este plano e documentar testes, migrations, rollback e Git.

---

## 10. Pendências a decidir na etapa adequada

Estas escolhas **não precisam impedir o início da E00**. Não inventar uma decisão durante a implementação:

| Tema | Hipótese inicial para planejamento | Quando decidir |
|---|---|---|
| Infraestrutura MariaDB | Contêiner/serviço dedicado no Laboratório, com dados em volume isolado | E00 |
| Versão MariaDB/Node/driver | Escolher versões mantidas e compatíveis com o hardware/Node reais | E00/E04 |
| Armazenamento compartilhado de fotos | Volume compartilhado seguro ou armazenamento de objetos | E01/E09 |
| Sessões antigas na ativação | Preferir solicitar novo login ao invés de copiar sessões temporárias; validar UX | E06/E08 |
| Modelo de worker distribuído | Um executor líder + idempotência por evento, ou particionamento com lease | E09 |
| Exposição da UI DB | Admin com reautenticação e registro de auditoria | E06 |
| Cenário de migração com dados reais | **Não autorizado** nesta fase; somente após homologação e nova decisão | Depois de E11 |
| Integração futura em `desenvolvimento` | Pull Request revisado, SQLite ainda padrão | Depois de E11 |

## 11. Referências técnicas oficiais

As URLs são documentação técnica externa, **não** são fontes de regras financeiras do AcerttaPay:

- MariaDB Connector/Node.js (Promises, transações e pool): https://mariadb.com/docs/connectors/mariadb-connector-nodejs/connector-nodejs-promise-api
- MariaDB `GET_LOCK` e semântica por conexão: https://mariadb.com/docs/server/reference/sql-functions/secondary-functions/miscellaneous-functions/get_lock
- MariaDB charset/collations: https://mariadb.com/docs/server/reference/data-types/string-data-types/character-sets/setting-character-sets-and-collations
- MariaDB Backup: https://mariadb.com/docs/server/server-usage/backup-and-restore/mariadb-backup/mariadb-backup-overview
- SQLite WAL: https://www.sqlite.org/wal.html
- SQLite Online Backup API: https://www.sqlite.org/backup.html
- SQLite foreign keys: https://www.sqlite.org/foreignkeys.html

**Nota de interpretação histórica:** os registros anteriores E00–E04-A descrevem o estado de cada época. **Estado vigente:** E02-A/B/C e E03-A/B homologadas no Laboratório; E04-A aprovada estruturalmente e E04-B testada no MariaDB descartável com 3 triggers e 29/29 cenários. Aplicação 8.3.7 ainda usa SQLite; não houve migração de dados para o banco de destino nem merge para Pré-Produção/Produção nesta etapa. Consulte o início do documento e a seção 2.3 para próximos passos.

### Marco 1 — Correção 8.5.3 (24/12/2026)

O ensaio MariaDB real da 8.5.2 passou no gate `--check` e avançou até o passo 28 (`share/contest`) antes de falhar HTTP 500. A reprodução em SQL em memória com `BigInt` do driver apontou erro de serialização do snapshot; a 8.5.3 prepara fix lossless e preservação de histórico individual. Necessário repetir `--check` e `--exercise-temp` somente em scratch após teste e instalação. Nenhum cutover, banco permanente ou dado real foi alterado. Manter planejamento de **3–5 pacotes consolidados futuros**; PATCHs corretivos contam separadamente e precisam ser informados ao operador.


### Controle de qualidade — revisão M1 / 8.5.4

- Falha real 8.5.3: `httpStep:28`, `httpArea:share`, `runtimeErrorKind:type`; reproduzida em teste com todos os inteiros do esquema MariaDB como `BigInt`, originada em `Math.min/Math.max` no repositório de amizades.
- 8.5.4 normaliza IDs seguros e amplia a regressão de ponta a ponta com tipos nativos desde a primeira consulta, preservando centavos. Diagnóstico somente por módulo/linha revisados no Laboratório.
- **Gate antes de novo marco**: MariaDB scratch real completo, consulta somente leitura, 93 tabelas permanentes intactas, limpeza temporária, e revisão do orçamento de conversão de runtime EJS/PWA e integração Pluggy/jobs.
- A estimativa anterior de 3–5 pacotes maiores restantes fica **suspensa para reestimativa**. Quatro marcos conceituais continuam. Evitar sucessão de patches sem evidência de execução real.

> **Estado vigente — 24/12/2026 — 8.16.0 publicada, candidata 8.17.0 M5-D:** commit `61a58c6` em `mariadb_implementar` confirmado pelo operador; 670/670 persistência, 13/13 notificações e ensaio real M5-C SCRATCH (2 TEMPORARY) passaram; PM2 8.16.0 online no HDD `/downloads/acerttapay-recuperado`, SQLite operacional. A candidata 8.17.0 adiciona o núcleo **criptografado e de uso único** para entregar configuração mínima APENAS após solicitação aprovada, com envelope X25519/AES-GCM e janela consumida. **Ainda não há transporte HTTPS entre servidores, segundo nó ativado, runtime MariaDB completo nem cutover.** Staging M4 é histórico, não reusar automaticamente. Dois wizards normativos inalterados e UX visual adiada. Consulte `RELATORIO_M5D.md` e `CONTRATO_WIZARDS_E_PAREAMENTO.md`. Meta provisória após esta candidata: 2–3 macroentregas funcionais, dependente de provas reais.
