# AcerttaPay — Continuidade da investigação de desempenho e concorrência

**Registro:** 01/01/2027 — pesquisa deliberadamente **pausada pelo usuário** para observar uso real.  
**Versão em que o diagnóstico foi pausado:** 8.16.4.  
**Versão deste documento:** 8.16.5 (documentação adicionada no PATCH Pluggy, sem reabrir ou alterar o trabalho de desempenho).  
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
| **8.16.5** | Adição deste documento de continuidade no contexto de outro PATCH de Pluggy. | **Nenhuma otimização de desempenho nem alteração da instrumentação nesta versão**. |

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
- **Decisão do usuário em 01/01/2027:** manter flags ativas temporariamente para observação de uso real, pausando a investigação. Isso não autoriza prolongar indefinidamente a coleta nem ampliar logs com dados pessoais.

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

## Investigações futuras **pendentes** (não aprovadas para implementação)

1. Capturar **20–30 min** de uso real ou janela que reproduza pico, com hora UTC e relatório, sem ações financeiras artificiais em contas reais.
2. Correlacionar pico de Event Loop com `sharing.origin`, `work.stage`, SQL, CPU, GC e Pluggy. Observar um `recurrence.sweep` e, se acontecer normalmente, sincronização Pluggy. Não acionar reconexão só por métrica.
3. Ensaiar em Pré-Produção isolada com dados fictícios: rateio com destinatário ativo e projeção real, edição/remoção, competência fechada, duas abas independentes, dois usuários e conflito da **mesma** compra. Validar centavos, notificações, histórico, autonomia das duplicidades e nenhum `SQLITE_BUSY` novo.
4. Se evidência apontar a varredura global, investigar `syncRecipientProjectionsForOwner` (orphan cleanup intencional), caminhos Pluggy e jobs. **Não remover global sem substituto que trate projeções órfãs.**
5. Só depois decidir por cache de logo/rede, desacoplamento de trabalho pesado, outbox durável, controle de versão por compra, workers ou outra arquitetura. SQLite/Redis/MariaDB/PM2 Cluster não foram aprovados como solução de performance.

## Riscos, estado e retomada

- Uma mudança de código que encurte resposta HTTP **não garante** que o Event Loop ficou livre; comparar latência, SQL, GC e projeções.
- `res.finish` com trabalho posterior não é fila durável; interrupção do processo pode deixar efeito secundário pendente. Verificar, não ocultar.
- `better-sqlite3` no Event Loop e WAL com um escritor persistem; otimização por IDs não aumenta automaticamente paralelismo de escrita.
- Tratar falhas `SQLITE_BUSY_SNAPSHOT`, `SYNC_ALREADY_RUNNING`, logos 404 e concorrência real em análises separadas, com evidência específica; não misturar com `recurrence.sweep` sem correlação.
- **Status em 01/01/2027:** 8.16.4 instalada, primeira medição real validada, melhoria pós-8.16.3 corroborada, investigação residual pausada pelo usuário. **Não** declarar homologação geral nem correção de todos os travamentos.
- **Para outro chat:** confirmar a baseline consolidada mais recente antes de qualquer proposta; ler este documento, `docs/CONTINUIDADE_8.16.4.md` e release 8.16.4; pedir novos logs e relatório se ainda não estiverem disponíveis. Registrar nova decisão e só implementar com nova aprovação explícita.
