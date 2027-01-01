# AcerttaPay — Continuidade da investigação de desempenho e concorrência

**Registro:** 01/01/2027 — investigação retomada com os travamentos Pluggy, otimização aplicada na 8.16.6 e acompanhamento novamente pausado a pedido do usuário.  
**Versão em que o acompanhamento foi pausado:** 8.16.6, após homologação do cenário sem compras bancárias alteradas.  
**Versão deste documento:** 8.16.7 (somente documentação e ajustes de interface; a correção de desempenho é da 8.16.6).  
**Fontes de verdade para retomar:** código da baseline consolidada que estiver instalada, suas migrations, testes, documentos `docs/CONTINUIDADE_8.16.{1,2,3,4}.md`, releases dessas versões e novas medições. Nunca presumir que a versão entregue está instalada/homologada.

## Objetivo e problemas originais

Investigar a sensação de que duas ações financeiras simultâneas travavam o AcerttaPay (Node.js/Express/EJS/SQLite/PM2); encontrar gargalos reais antes de considerar PM2 Cluster, workers, Redis ou migração de banco. Preservar valores em centavos, meses fechados, rateios, histórico, autorizações, decisões individuais de duplicidades, Pluggy e UX Desktop/PWA.

Na auditoria 8.16.1, encontrou-se `better-sqlite3` síncrono no Event Loop e uma reconciliação global de compartilhamentos após respostas HTTP de operações mutáveis. O processo ocupava o Event Loop mesmo com resposta HTTP já concluída, causando percepção de travamento. O objetivo foi reduzir trabalho por alteração e instrumentar as fontes residuais de bloqueio; **não** alterar a arquitetura/banco sem evidências.

## Histórico do trabalho, por versão

| Versão | Trabalho | Estado e limitações |
|---|---|---|
| **8.16.1** | Auditoria estática de gargalos e diretrizes de segurança; sem implementação de performance. | Diagnóstico inicial, não medição de carga real. |
| **8.16.2** | Telemetria opt-in `[ap-perf]`: HTTP, SQL, `postFinishTurnMs`, Event Loop, recorrência, trabalhos de fundo e relatório offline. | Implementada/testada. Primeira coleta real demonstrou custo pós-resposta excessivo. |
| **8.16.3** | `syncForOwner({txnIds})` direcionado nas rotas mapeadas; remoções tratam projeções órfãs; evita `UPDATE`/eventos no-op; fallback global mantido para caminhos sem escopo conhecido. | Implementada/testada; usuário relatou melhora perceptível e logs corroboraram redução grande de SQL nos salvamentos. Sem resolver conflito de gravação simultânea na mesma compra. |
| **8.16.4** | Atribuição por origem de reconciliações (`recurrence.sweep`, Pluggy, HTTP, rateio), spans Pluggy/CPU/GC/PDF/PIN, correlação SQL sem dupla contagem, `perf-report.js` aprimorado. | Instalada e primeira coleta validada pelo usuário; **não** homologada para todos os cenários concorrentes. Nenhuma mudança financeira. |
| **8.16.5** | Adição deste documento e correções financeiras Pluggy posteriormente **homologadas** pelo usuário. | **Nenhuma otimização de desempenho nesta versão**; coleta de 01/01/2027 reproduziu bloqueios de 6 s. |
| **8.16.6** | Escopo Pluggy por IDs locais realmente modificados; descarte seguro do fallback global pós-HTTP sem mutação local; consultas em lote; limpeza de órfãs; vencimento sintético por grupo. | **Instalada e homologada pelo usuário no cenário de sincronização sem alterações**; logs reais confirmam redução de bloqueios/SQL. Cenários com compras modificadas e POST mutável permanecem não comprovados em Produção. |
| **8.16.7** | Incorpora as medições reais posteriores à 8.16.6 neste documento; demais ajustes do pacote são de interface. | Documentação atualizada; nenhuma alteração adicional de desempenho. |

## Evidências da coleta e comparativos

### Antes e depois da 8.16.3

- **8.16.2:** várias execuções globais após salvar compras chegaram a cerca de **68 mil operações SQL por requisição** e à ordem de **10–21 segundos** de duração pós-resposta; leituras `/month` sofreram espera perceptível, sem que as amostras mostrassem `SQLITE_BUSY` relevante. Ver release 8.16.3 para descrição e cautelas.
- **8.16.3:** após a reconciliação direcionada, exemplos reais de salvamentos fizeram **aproximadamente 30–49 SQL por ação** e terminaram o trabalho pós-resposta tipicamente em **0,5–1,7 ms**. Leitura `/month.refresh` registrada em torno de 107–132 ms nessa janela. Não confundir amostras distintas com benchmark controlado.
- **Ainda na 8.16.3:** ocorreram eventos de Event Loop com máximo ~**11,04 s** (pouco SQL de fundo atribuído) e **6,58 s** (cerca de **58.509 SQL de fundo** / ~2,08 s de SQL medido), sem atribuição causal suficiente. Esses eventos motivaram 8.16.4; **não foram corrigidos por suposição**.

### Coleta real 8.16.4 recebida em 01/01/2027

Fontes: arquivos do usuário `acerttapay-8.16.4-perf.log` e `acerttapay-8.16.4-report.json` (não incluídos no Git para evitar material operacional em repositório). Intervalo UTC aproximado **15:19:15–15:23:45**.

| Medição | Resultado observado |
|---|---|
| Requisições HTTP amostradas | 7 |
| Amostras periódicas do Event Loop | 10 |
| Máximo de atraso do Event Loop | **178,52 ms**, não 6–11 s |
| `SQLITE_BUSY` na amostra | **0** |
| 2 × `POST txn` | 13,32–16,07 ms |
| 2 × `POST month` | 13,89–20,46 ms |
| Reconciliações direcionadas | **10 execuções**, 0,23–1,40 ms, 4–7 SQL, sem falhas |
| Reconciliações globais registradas | **2**, ambas `origin=recurrence.sweep`: 18,55 ms/692 SQL/140 fontes e 51,41 ms/1.865 SQL/445 fontes |
| `work recurrence.sweep` | 80,52 ms / 2.840 SQL |
| GC | Maior pausa individual **6,41 ms** na janela |

**Conclusão limitada:** o fluxo comum está rápido nesta amostra, e a nova instrumentação separa a origem das varreduras. O episódio residual de 6–11 s **não foi reproduzido**. Dois `sharing.mode=global` curtos não devem ser apontados como causa de um pico que não ocorreu. A amostra é curta; não estabelece p99 operacional nem comprova ausência de gargalo. Não houve sincronização Pluggy pesada capturada nem alteração realista que materializasse uma projeção de compartilhamento.

## Coleta 8.16.5 de 01/01/2027: causa dos travamentos reproduzida

Arquivos do usuário `acerttapay-8.16.5-pluggy-perf.log`, `acerttapay-8.16.5-pluggy-report.json` e `acerttapay-8.16.5-pluggy-events.log`; não versionar. O relatório combina amostras de vários horários e instrumentações: separar **as duas sincronizações recentes** e os picos anteriores.

| Origem | Ocorrências instrumentadas | Tempo acumulado | Consultas SQL instrumentadas |
|---|---:|---:|---:|
| `sharing.origin=http.fallback` após POST Pluggy | 4 | **24,11 s** | **214.961** |
| `sharing.origin=pluggy.sync` durante jobs | 2 | **11,82 s** | **107.520** |
| **Total** | **6** | **35,93 s** | **322.481** |

Cada varredura avaliou cerca de 3.328–3.330 origens e 617 projeções; `created=updated=removed=0`, com 43 pendências identificadas nos jobs. Etapas Pluggy com medição: snapshot **393–621 ms**, installments **46–159 ms**, reconciliação local **83–275 ms**, reconciliação global de compartilhamentos **5,89–5,93 s** (≈86–90% do handler). Atrasos do Event Loop de ~6 s coincidiram com essas reconciliações, inclusive demora em requisições HTTP cujo `sqlMs` era zero. **Zero** `SQLITE_BUSY` instrumentados. Não atribuir indiscriminadamente todos os máximos de 11–21 s de registros antigos às coletas Pluggy novas.

**Diagnóstico em código:** o middleware pós-resposta tratava enfileiramentos Pluggy como mudanças financeiras sem ID, disparando fallback global. O L5 também reconciliava todos os 3.300 lançamentos independentemente dos modificados. O reconciliador relia allocations/projeções por compra (N+1), e o vencimento de cartão sintético percorria todas as projeções a cada origem (custo quadrático). Isso explica os bloqueios sem imputar o problema à API Pluggy nem ao mecanismo de locks SQLite.

**Proposta aprovada e implementada em 8.16.6:** limitar compartilhamentos aos IDs locais realmente afetados e preservar consultas independentes de orfandade/autorização, suprimir apenas o fallback HTTP que comprovadamente não precisava reconciliar, agrupar leituras e adiar o cálculo repetitivo do vencimento sintético. Em teste SQLite sintético com 60 compras compartilhadas, as chamadas a `db.prepare` na varredura global passaram de aproximadamente **7.802 para 546** (−93%), sem alteração de valores/vencimento. Trata-se de teste de elaboração: ainda **não** comprova melhoria equivalente em Produção.

**Homologação posterior:** coleta da 8.16.6 recebida e analisada em 01/01/2027, com evidência positiva no cenário sem alterações; ver seção seguinte. Os cenários de modificação/remoção real e POST mutável permanecem pendentes de verificação operacional.

## Coleta operacional da 8.16.6 — melhora confirmada em 01/01/2027

**Fontes:** `acerttapay-8.16.6-perf.log`, `acerttapay-8.16.6-report.json` e `acerttapay-8.16.6-pm2.log` enviados pelo usuário; são artefatos de diagnóstico, **não devem entrar no Git/ZIP**. O relatório foi filtrado pelo último início do PM2 `sinceUtc=2027-01-01T17:27:29.535Z` (14h27min29s de Brasília). O log completo do PM2 preserva entradas mais antigas: não atribuir erros históricos à 8.16.6 sem timestamp válido.

| Indicador da janela filtrada | Resultado da 8.16.6 |
|---|---|
| Reconciliações `targeted / pluggy.sync` | **3 execuções, 0 falhas, 0,02–0,04 ms, 0 SQL, 0 escritas**; nenhuma compra exigia alteração de compartilhamento |
| `recurrence.sweep` / compartilhamento global | **2 execuções**, máximo 9,83 ms / 70 SQL, sem escritas |
| `background.handler` | **4 execuções**, máximo 1.326,46 ms, 0 falhas |
| `pluggy.snapshot` | 4 execuções, máximo 1.324,19 ms |
| Event Loop, atraso máximo observado | **464,78 ms** (4 amostras), contra episódios de ~6 s nos logs da 8.16.5 |
| HTTP amostrado | **10 requisições, todas GET**, 102,38–246,64 ms; nenhuma requisição POST na janela filtrada |
| `SQLITE_BUSY` | **zero** |

**Interpretação:** na 8.16.5, seis varreduras globais (quatro fallback HTTP e duas Pluggy) somavam ~35,93 s e ~322.481 SQL, cada uma aproximadamente 6 s. Na 8.16.6, o cenário sem compras novas ou alteradas passou a usar reconciliação vazia direcionada; a navegação testada permaneceu responsiva. O máximo observado no Event Loop caiu de ~6.518 ms nos registros anteriores ao reinício para 464,78 ms, uma redução de ~92,9% **nas amostras comparadas**, sem garantia de equivalência de carga ou p99 sustentado.

Na varredura periódica de ~445 compras, observou-se **1.865 SQL / 68,60 ms antes** e **70 SQL / 9,83 ms depois** (−96,2% de SQL e −85,7% de duração). A proteção global permanece, mas custa menos. Não extrapolar esses resultados para toda sincronização com compras efetivamente alteradas.

O usuário confirmou melhora perceptível e homologou **esse cenário de uso** da 8.16.6. Também executou `sqlite3 -readonly data/app.db "PRAGMA quick_check;"` com resultado `ok` em 01/01/2027. Trata-se de checagem rápida bem-sucedida, não de auditoria forense do banco. Logs antigos incluem `SQLITE_CORRUPT` sem timestamps isolados; não foi possível datá-los na amostra atual, e não há evidência recente de corrupção.

**Próximas evidências necessárias, quando aparecer oportunidade natural:** (1) importação/atualização que realmente altere uma compra com rateio; (2) requisição POST Pluggy mutável após reinício; (3) exclusão remota/projeção órfã ou mês fechado. Revalidar duplicidades, centavos e destinatários antes de declarar homologação abrangente.

**Instrumentação:** a pedido do usuário, deixar as flags de telemetria opcionais desativadas no uso normal e reativá-las apenas se ocorrer nova lentidão; nenhuma alteração de `.env` é parte do PATCH 8.16.7. Não assumir a mudança de ambiente sem confirmação do operador. A investigação fica pausada, não descartada.

## Instrumentação já disponível (8.16.4)

Flags opcionais do `.env` **no próprio ambiente**, não no repositório:

```dotenv
ACERTTAPAY_PERF_ENABLED=1
ACERTTAPAY_PERF_SQL=1
ACERTTAPAY_PERF_WORK_MIN_MS=20
```

Após mudança de flags: `pm2 restart acerttapay --update-env`.

- **Pausar apenas gravação do arquivo de log:** `Ctrl+C` no comando `tee`; telemetria continua ligada no servidor.
- **Desligar a instrumentação:** `ACERTTAPAY_PERF_ENABLED=0` e `ACERTTAPAY_PERF_SQL=0` e reiniciar PM2; `ACERTTAPAY_PERF_WORK_MIN_MS` pode ficar intacta.
- **Decisão mais recente do usuário em 01/01/2027:** desativar temporariamente as variáveis de instrumentação após verificar a melhora da 8.16.6, e reativá-las somente se notar lentidão. A alteração real do `.env` é feita exclusivamente pelo operador, não por este PATCH; não presumir que já foi executada.

Coleta de **novos eventos**, em um terminal:

```bash
date -u +%Y-%m-%dT%H:%M:%SZ
pm2 logs acerttapay --lines 0 | grep --line-buffered '\[ap-perf\]' | tee "$HOME/acerttapay-perf-nova-coleta.log"
```

Encerrar com `Ctrl+C`; gerar resumo:

```bash
cd /opt/cartoes-jp-app
node scripts/perf-report.js "$HOME/acerttapay-perf-nova-coleta.log" > "$HOME/acerttapay-perf-nova-coleta-report.json"
```

Se capturou logs antigos, filtrar com `--since=AAAA-MM-DDTHH:MM:SSZ`. Enviar log filtrado e JSON do relatório ao retomar. **Não confundir** `postFinishTurnMs` (atraso da próxima iteração) com duração exclusiva de reconciliação, nem somar SQL de spans pai e filho. `sqlInstrumented=false` significa não medido, não ausência de SQL. CPU/GC de `eventloop` é do processo inteiro.

## Testes executados e limitações conhecidas (8.16.4)

- `npm run test:performance`: **25/25 aprovados**.
- `npm run test:sharing:reconcile`: **14/14 aprovados**.
- Três grupos específicos Pluggy: **40/40 aprovados**.
- Suíte geral `node --test --test-concurrency=4`: **1.174 total; 1.047 aprovados; 126 reprovados; 1 ignorado**. Na 8.16.3: **1.159 total; 1.032 aprovados; 126 reprovados; 1 ignorado**. Os 126 nomes de falha coincidiram; **não** afirmar 100% de suíte aprovada.
- `verify:summary` e `verify:summary-ui`: aprovados. `verify:refactor`, `verify:deployment` (26 apontamentos) e `verify:ui-theme`: reprovados por contratos legados já falhando na baseline.
- Banco de testes em `node:sqlite` isolado, sem `better-sqlite3` nativo no ambiente da geração; sem ensaio autenticado HTTP/multiusuário no servidor. Teste estático não substitui homologação Desktop/PWA nem fluxo financeiro real.

## Investigações remanescentes **pendentes** (não aprovadas para implementação)

1. Capturar **20–30 min** de uso real ou janela que reproduza pico, com hora UTC e relatório, sem ações financeiras artificiais em contas reais.
2. Correlacionar pico de Event Loop com `sharing.origin`, `work.stage`, SQL, CPU, GC e Pluggy. Observar um `recurrence.sweep` e, se acontecer normalmente, sincronização Pluggy. Não acionar reconexão só por métrica.
3. Ensaiar em Pré-Produção isolada com dados fictícios: rateio com destinatário ativo e projeção real, edição/remoção, competência fechada, duas abas independentes, dois usuários e conflito da **mesma** compra. Validar centavos, notificações, histórico, autonomia das duplicidades e nenhum `SQLITE_BUSY` novo.
4. **Implementado em 8.16.6, homologado para sincronização sem alterações:** escopo por IDs locais com salvaguarda para projeções órfãs/autorização; fallback global preservado onde o escopo não é conhecido. Ainda observar os casos efetivamente mutáveis quando ocorrerem naturalmente.
5. Só depois decidir por cache de logo/rede, desacoplamento de trabalho pesado, outbox durável, controle de versão por compra, workers ou outra arquitetura. SQLite/Redis/MariaDB/PM2 Cluster não foram aprovados como solução de performance.

## Riscos, estado e retomada

- Uma mudança de código que encurte resposta HTTP **não garante** que o Event Loop ficou livre; comparar latência, SQL, GC e projeções.
- `res.finish` com trabalho posterior não é fila durável; interrupção do processo pode deixar efeito secundário pendente. Verificar, não ocultar.
- `better-sqlite3` no Event Loop e WAL com um escritor persistem; otimização por IDs não aumenta automaticamente paralelismo de escrita.
- Tratar falhas `SQLITE_BUSY_SNAPSHOT`, `SYNC_ALREADY_RUNNING`, logos 404 e concorrência real em análises separadas, com evidência específica; não misturar com `recurrence.sweep` sem correlação.
- **Status em 01/01/2027:** 8.16.5 financeira homologada; 8.16.6 de desempenho instalada e **homologada no cenário operacional sem alteração financeira**. `PRAGMA quick_check` retornou `ok`. A investigação está pausada a pedido do usuário, com flags opcionais de diagnóstico normalmente desligadas; isso não equivale a garantia de ausência de travamentos residuais.
- **Para outro chat:** confirmar a baseline completa atual; ler este documento e `docs/CONTINUIDADE_8.16.6.md` / `docs/CONTINUIDADE_8.16.7.md`. Retomar telemetria somente quando houver problema observado, sem inventar causas nem refazer testes financeiros destrutivos. Próximos patches somente com aprovação explícita.
