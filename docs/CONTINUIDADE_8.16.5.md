# Continuidade — AcerttaPay 8.16.5

**Baseline:** 8.16.4 consolidada e verificada (`package.json` e lockfile). **Nova versão:** 8.16.5. **Situação:** implementação/testes de laboratório de elaboração; instalação e homologação ainda dependem de validação do usuário.

## Origem e decisão expressa

Em 01/01/2027, o usuário identificou duas transações `PENDING` de 30/12/2026 com hora bancária artificial `00:00:00Z` e previsão `forecast_month=2026-12`, mas pertencentes à próxima fatura do cartão Carrefour. A regra de data da 8.16.1 (preservar dia de `00:00:00Z`, converter horários reais para São Paulo) está correta e **não é alterada**.

A política ativada em **18/12/2026** tinha `scope='next'`, `mode='auto'`, `reference_month=NULL`, `activated_at` em dezembro e cartão local com `close_day=30`, `due_day=11`. O código antigo usava `currentCalendarMonth(now)` em toda avaliação sem referência manual: em dezembro aceitava janeiro/2027; em janeiro passava a aceitar fevereiro/2027. O usuário confirmou explicitamente: **“Próxima fatura e futuras” fixa a primeira competência na ativação e inclui essa competência e todas as seguintes para sempre**, independentemente de mudança do mês/ano; dezembro/2026 e anteriores permanecem fora quando a política foi ativada em dezembro para começar em janeiro. Compras realizadas em dezembro podem pertencer à competência janeiro e devem ser elegíveis quando conciliadas com segurança. Compras com **data original anterior a dezembro/2026** permanecem fora da importação automática de `next` iniciado em dezembro, ainda que parcela posterior tenha competência janeiro; o usuário pediu usá-las apenas como referência histórica.

Também foi confirmado que a tela de Transações mostrava previsão bancária como “Mês da fatura” e usava `characterize()` sem a competência resolvida, gerando aviso incorreto de fatura não conciliada. No cartão da instituição, o contador “a revisar” representava **finais bancários sem classificação**, não necessariamente compras.

## Alterações delimitadas

1. `src/pluggy/policy-l3.js` expõe `policyReferenceMonth()`: referência manual válida prevalece; política já ativada sem referência manual usa o mês de `activated_at` no fuso `America/Sao_Paulo`; política ainda não ativada usa mês corrente **apenas na prévia**. Nenhuma migration nem gravação corretiva de política; histórico existente preservado. `current` também fica ancorado, de acordo com o conceito de “fatura atual e futuras”. Mudança de escopo continua exigindo novo salvamento/ativação pela regra existente; somente mudança de modo mantém ativação anterior.
2. `src/pluggy/preview-l3.js` (base da importação automática) usa o marco fixo. Não permite que uma transação de competência anterior entre pela política `next`, embora compra realizada em dezembro possa pertencer à competência de janeiro. Também preserva a restrição expressa pelo usuário: a importação automática `next` não resgata compras originais anteriores ao mês da referência inicial, ainda que tenham parcela em competência futura; decisões manuais explícitas anteriores continuam preservadas.
3. `src/pluggy/competence-l79.js`: quando existem **dois ciclos bancários consecutivos consistentes** (mesmo dia de fechamento, vencimento plausível e mês de vencimento avançando um mês), a projeção do próximo fechamento usa esse padrão bancário, não o dia local conflitante. Quando a compra ultrapassa o fechamento apenas projetado e ainda não há bill futuro, mantém a revisão por incerteza. `forecast_month` não vira autoridade da competência; POSTED continua atrelado à fatura `bill_id`/vencimento real. Se os ciclos bancários não confirmam um padrão ou se um único ciclo diverge do cadastro manual, a competência futura permanece indefinida para revisão; o fechamento local não substitui o banco. Um único ciclo coincidente com o local pode corroborar o cálculo, e fechamento recorrente no último dia do mês é reconhecido. Mudanças recentes nas instituições Carrefour e Inter exigem conferir o ciclo atualizado no Open Finance.
4. `src/pluggy/repository.js`: lista de transações chama o **mesmo resolvedor** do motor de importação, usando fechamento/vencimento do cartão vinculado. Motivos de bloqueio distinguem fatura insuficiente, próxima data de fechamento não confirmada, mês fechado, exclusões e fora do período. Reutiliza decisão de importação existente e não grava no banco ao exibir.
5. `views/partials/pluggy/movements-panel.ejs`: exibe competência AcerttaPay e, quando diferente, mês informado pelo banco, em linha compacta. Filtro de mês continua aplicando-se ao **mês enviado pelo banco**, agora indicado no rótulo. `views/pluggy-import.ejs`: mostra limite fixo de ativação e explica semântica. `views/pluggy.ejs`: o contador informa “final a revisar”, não “compra”. Sem segunda central ou fluxo paralelo.
6. `docs/PERFORMANCE_CONCORRENCIA_CONTINUIDADE.md`: registra a investigação 8.16.1–8.16.4 solicitada pelo usuário para retomada futura, sem alterar métricas ou ferramentas.

## Regressões e preservação

- Usar testes novos `tests/pluggy/v8-16-5-policy-competence.test.js`: fronteira 31/12/01/01 no fuso, ativação fixa, referência explícita, mudança de modo/escopo, `PENDING` com forecast divergente, ciclos Carrefour 06/11 + 06/12 e compra em 30/12, dezembro fora, compra original anterior ao mês de ativação fora mesmo se parcelada para janeiro, alteração bancária recente 30→06 com cadastro local desatualizado, fatura explícita futura, projeção do último dia do mês, uma fatura e UI com diagnóstico correto.
- Reexecutar testes prévios de competência (Sam's Club, POSTED, parcelas), políticas L3, datas 8.16.1, importações L4/L5, reconexão e duplicidades.
- **Não alterado:** IDs remotos ou locais, valores, datas originais, regra UTC00, faturas fechadas, categorias, rateios, decisões de duplicidade, pagamentos, desativação de cartões, meses fechados, transações financeiras preexistentes, tabelas, migrations, npm, `.env` e ativos estáticos PWA.

### Resultado local dos testes

Na preparação de 8.16.5: **1.184 testes na suíte geral; 1.057 passaram, 126 falharam (nomes idênticos aos 126 da 8.16.4), 1 ignorado**. `test:performance` 25/25, `test:sharing:reconcile` 14/14 e regressão conjunta de competência 18/18 aprovados. `verify:summary`, `verify:summary-ui` e `verify:import-edit` aprovados; `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:import-edit-route` reprovados pelos contratos legados preexistentes (esta última com `recordTouchedPurchases is not defined`, reproduzido na 8.16.4). Sem homologação visual ou importação de transações reais.

## Precaução operacional muito importante

Ao corrigir uma política **já ativada**, a primeira competência volta a ser a **originalmente autorizada**; portanto uma sincronização automática futura pode encontrar compras elegíveis que a versão com janela móvel deixou de importar. **Não instalar diretamente em Produção.** Em Pré-Produção, revisar quais Item IDs têm `current/next` e `reference_month NULL`, `activated_at` antigo; confrontar datas com faturas, possíveis duplicidades, proteção de meses fechados e exclusões. Os testes novos usam base sintética; **não** houve acesso ao banco real do usuário e as duas compras não foram importadas neste ambiente. A prova funcional em Pré-Produção é obrigatória.

O histórico do Pluggy pode estar incompleto: fechamentos 29/30/31, mudança de cronograma bancário, `bill_id` nulo ou fatura futura não disponibilizada podem exigir revisão. Não desabilitar conservadorismo para importar à força. Caso uma cobrança seja rejeitada, verificar `pluggy_financial_links`, `pluggy_review_decisions`, duplicidade, cartão ativo, status e mês fechado antes de atribuir erro à competência.

## Protocolo de homologação

1. Preprod: confirmar baseline e versão 8.16.5; guardar backup SQLite consistente (WAL), sem mexer no histórico. Usar consulta **somente leitura** das políticas afetadas indicada em release.
2. Validar que uma política `next` ativada em dezembro mostra **janeiro/2027 como primeira fatura** em janeiro e meses seguintes, sem alterar `reference_month`/`activated_at` do banco.
3. Localizar transações reais correspondentes, comparar competência e mês do banco em `/pluggy/items/:itemId/transacoes`; verificar pendências de duplicidade e mês fechado antes de considerar uma compra importada.
4. Confirmar que faturas anteriores à primeira competência (como dezembro/2026), compras de outros usuários e transações com ciclo ambíguo **não** são autoimportadas; conferir ausência de duplicações e preservação dos lançamentos já existentes.
5. Validar Mobile/PWA e Desktop em tema claro/escuro. Se houver mudanças em assets/cache em patch posterior, atualizar SW conforme política do projeto; este patch altera páginas renderizadas pelo servidor, não os assets estáticos.
6. Se houver divergência, não forçar reimportação: recolher JSON bancário de transação/fatura e as linhas do SQLite em modo `-readonly`, sem expor dados reais.

## Rollback

Reverter apenas o commit do PATCH 8.16.5 (código/documentos/versão) e reiniciar PM2. Sem migration. **Atenção:** se uma importação automática já tiver ocorrido após a atualização, reverter código **não desfaz essas compras**; realizar triagem individual, com aprovação específica, preservando histórico e rateios. Jamais apagar faturas e transações em massa como rollback.

## Estado da performance

A investigação de 8.16.4 continua **pausada**, conforme decisão do usuário. Flags podem permanecer ativas no ambiente dele; não foram alteradas pelo PATCH. Para retomada, ler `docs/PERFORMANCE_CONCORRENCIA_CONTINUIDADE.md`.
