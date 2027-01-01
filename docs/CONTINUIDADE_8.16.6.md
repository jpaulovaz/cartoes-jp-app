# Continuidade — AcerttaPay 8.16.6 (desempenho e concorrência Pluggy)

**Baseline:** AcerttaPay **8.16.5 instalada e homologada** para as compras Carrefour e Sam's Club (30/12/2026, competência janeiro/2027). `package.json` e lockfile da baseline conferidos. **Nova versão:** 8.16.6. **Estado deste pacote:** implementado e testado em SQLite sintético; **não instalado nem homologado pelo usuário**. Decisão aprovada em 01/01/2027 depois da coleta de logs 8.16.5. Não misturar com melhorias financeiras já homologadas.

## Evidência operacional que motivou a mudança

- Arquivos originais enviados pelo usuário (não incluir no Git): `acerttapay-8.16.5-pluggy-perf.log`, `acerttapay-8.16.5-pluggy-report.json`, `acerttapay-8.16.5-pluggy-events.log`.
- Quatro `POST pluggy` chegaram a 6,0–6,15 s de `sharing.postResponse.global` **depois de resposta HTTP**; SQL por passagem ~53.739. Outras duas execuções `origin=pluggy.sync` levaram 5,89–5,93 s, com ~53.744–53.776 SQL. Total de 6 reconciliações: **35,93 s somados e ~322.481 SQL**, não uma espera única e contínua. Criações/atualizações/remoções de projeções: zero nessas passagens, mas 43 pendências examinadas.
- Fases Pluggy instrumentadas: snapshot 393–621 ms; installments 46–159 ms; reconcile 83–275 ms. Reconciliação global representou ~86–90% do job. `SQLITE_BUSY`: 0. Event Loop teve atrasos ~6 s sobrepostos a POST Pluggy. O relatório misturava amostras antigas com recentes: os máximos históricos de 11–21 s **não** devem ser atribuídos às duas coletas atuais.
- Causa no código: POST de enfileiramento/ação sem compras acabava no fallback `global` do `server.runtime.js`; o job Pluggy também chamava global após commit. `syncForOwner` consultava allocations/projections por origem; cada atualização de cartão sintético recalculava seu vencimento varrendo novamente todas as projeções do período, produzindo crescimento quadrático.

## Correção implementada

1. `src/sharing/requestReconciliation.js` / `src/pluggy/routes.js`: `recordNoPurchaseMutation(req)` é um marcador **somente do backend** para ações que não criam/mudam/apagam transações locais ou já executaram a reconciliação adequada (ex.: enfileirar e verificar). Requisições não classificadas, falhas ou rotas não mapeadas **mantêm fallback global**. Importação manual e decisão de inclusão propagam IDs locais criados; não se confia em IDs do cliente.
2. `src/pluggy/finance-l4.js` / `src/pluggy/sync-l5.js`: rastrear IDs locais das compras importadas, alteradas e excluídas bancariamente; passar `txnIds` ao compartilhamento **após commit**, preservando mês fechado, ausência remota confirmada duas vezes, decisões financeiras e transações antigas. Escopo `[]` significa nenhuma compra modificada. Ativação/alteração de política Pluggy, que pode afetar histórico inteiro, conserva a reconciliação **global**.
3. `src/sharing/repository.js`: leituras `listReconcileInputs()` em lotes de até 200 compras, mantendo ordenação por ID; `listOutstandingProjectionOwnerTxnIds()` identifica projetadas sem compra de origem ou destino, rateio removido, pessoa desvinculada ou amizade revogada, mesmo quando não há compras novas. Falha de destino ausente continua bloqueante (`SHARE_RECIPIENT_TXN_MISSING`), sem ignorar integridade nem apagar histórico arbitrariamente.
4. `src/sharing/service.js`: consulta dados de rateio/projeção em lote, sem N+1 por compra. `refreshSyntheticStatement` é adiado e deduplicado por destinatário/cartão/competência **apenas durante um lote**; ao final (inclusive no `finally` de erro) recalcula com todas as projeções no estado final. Chamadas externas individuais continuam imediatas. Sem alterações em fórmula de competência, centavos, decisão do destinatário, notificações, dias bancários nem SQL schema.

## Proteções e cenários cobertos

- Sincronização sem alterações: não varrer compras locais; fallback global só quando não é possível provar escopo.
- Alteração bancária de valor: apenas o ID local correspondente, mantendo rateio e centavos.
- Exclusão bancária confirmada: localizar projeção órfã mesmo com origem já apagada; competência fechada permanece pendente até autorização/reabertura.
- Compra recebida inexistente: falha de integridade, sem recriar nem marcar sucesso indevido.
- Amizade revogada ou pessoa desvinculada: não manter projeção `active` por falta de varredura global; tratar vínculo conforme regras prévias.
- Cartões sintéticos: vencimento do extrato final correto; no-op não cria eventos; lote com falha atualiza vencimentos das mudanças já efetuadas.
- Operações de política e decisões de duplicidade continuam nos fluxos originais; não criar central paralela; importação das compras homologadas da 8.16.5 não foi alterada.

## Medição sintética antes/depois

- Banco SQLite **em memória**, 60 compras do titular compartilhadas com destinatário, uma competência e cartão sintético.
- Global sem agrupamento de atualização de vencimentos da baseline 8.16.5: ~**7.802 chamadas de `db.prepare`**. Na 8.16.6: ~**546** (**redução ~93%**). Direcionada: ~**132** chamadas. Trata-se de contagem de preparações em caso sintético; **não** de prova de latência/CPU no servidor real.
- Custo remanescente: laços de domínio, verificação de destinatários, dados bancários, gravações SQLite síncronas. Otimizar a thread principal reduz bloqueio, mas não oferece paralelismo mágico nem solução para conflito de dois salvamentos simultâneos na mesma compra.

## Testes e verificação

- Ver release `docs/releases/8.16.6.md` para execução, resultados completos e comparação com a 8.16.5. Testes novos: `tests/performance/v8-16-6-pluggy-requests.test.js`, extensões de `tests/pluggy/l5-sync.test.js` e `tests/sharing/v8-16-3-incremental.test.js`.
- Concluído: `test:performance` **25/25**, `test:sharing:reconcile` **23/23**, regressão Pluggy/rotas **41/41**. Suíte completa **1.200 testes: 1.073 aprovados, 126 falharam, 1 ignorado**, com os 126 nomes idênticos aos da 8.16.5 (1.184 total). Verificadores `verify:summary`, `verify:summary-ui` e `verify:import-edit` aprovaram; `verify:refactor`, `verify:deployment`, `verify:ui-theme`, `verify:import-edit-route` seguem falhando por pendências preexistentes. Não ocultar falhas nem alterar asserts de regras financeiras para forçar verde.
- Não houve banco real, sessão de navegador autenticada ou homologação de comportamento visual/concorrência neste container. Instrumentação do servidor (`ACERTTAPAY_PERF_ENABLED=1`, `ACERTTAPAY_PERF_SQL=1`) segue ativa **somente se o operador já a tiver configurado**. Sem novos dados sensíveis nos logs.

## Instalação e reversão

- ZIP **incremental** sobre **8.16.5** somente. Sem `npm install`, `npm ci`, `npm run migrate`, alteração `.env`, cache SW, assets ou build. Verificar `package.json` e lockfile 8.16.6, revisar `git diff`, commit/push, `git pull --ff-only` no servidor correto e `pm2 restart acerttapay --update-env`.
- **Pré-Produção primeiro**, medir uma coleta normal e uso concorrente com a mesma telemetria, conferir projeções/rateios, dias, parcelas e duplicidades. Produção somente com homologação.
- Rollback: reverter o commit do PATCH 8.16.6 e reiniciar PM2. Nenhuma migration. Alterações financeiras feitas enquanto o PATCH rodou não são revertidas por Git; não executar scripts destrutivos para 'voltar' sem autorização específica.
- Continuar a investigação do código e dos logs reais com `docs/PERFORMANCE_CONCORRENCIA_CONTINUIDADE.md`. A melhora observada em testes **não** implica que todo bloqueio existente esteja resolvido.
