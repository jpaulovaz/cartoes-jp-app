# M3 — 8.12.0: ensaio integral do transporte SQLite → MariaDB TEMPORARY

## Baseline comprovada

- Arquivo completo consolidado recebido: `AcerttaPay_8.11.0_COMPLETO.zip`, `package.json` e lockfile 8.11.0, 1.002 itens versionados. O operador confirmou a publicação do commit `6ef5c2d` e PM2 8.11.0 online sobre `/downloads/acerttapay-recuperado`, com SQLite operacional após restauração do backup consistente.
- No Odroid: 611/611 persistência, 13/13 notificações, 47 etapas HTTP MariaDB scratch e limpeza completa; telas aprovadas.
- A instalação anterior em `/opt/cartoes-jp-app`, hospedada no MMC, mostrou arquivos zerados/objetos Git danificados. **Não usar esse diretório como baseline nem reinstalar nele.**

## Implementação desta candidata

- Reutiliza os três verificadores **E07-B snapshot** (backup SQLite consistente via API e WAL), **E07-A inventário** e **E07-B plano**; mantém documentos agregados em diretório privado e não exporta linhas para texto.
- `scripts/mariadb-m3-full-transfer.js --check` abre o snapshot SQLite em somente leitura, verifica exatamente 93 tabelas, 1.016 colunas de origem, 3 triggers, FKs, integridade, plano e round-trip de todos os valores em memória. Abre o MariaDB **somente no scratch fixo** com TLS, verifica schema, tabelas permanentes vazias. Não cria tabelas, não envia linhas nem grava no banco.
- `--exercise-temp` exige consentimento textual específico para transmitir **registros reais privados** pelo TLS à sessão do MariaDB scratch. Cria duas sessões físicas separadas. Na primeira, monta 93 sombras com nomes exclusivos `m3_shadow_*` usando `CREATE TEMPORARY TABLE ... LIKE`, sem sobrescrever as 93 tabelas permanentes. A segunda verifica as 93 permanentes antes, durante e após a carga.
- Reutiliza `e08bTransfer.js`: colunas e tipos tipados, `BIGINT` sem Number, centavos, Unicode, BLOB, NULL, PK simples/compostas, INSERT parametrizado em batches limitados a 128 linhas / 4 MiB e SELECT por PK para confronto exato de todos os valores. Verifica contagem de cada tabela, total de linhas, rollback obrigatório, todas sombras vazias após rollback e `DROP TEMPORARY` exclusivo. Nunca executa `COMMIT`.
- Conexões e locks têm tratamento fail-closed; em qualquer falha, não se relata sucesso. Falha na limpeza implica bloqueio explícito. Nenhum serviço, endpoint, PM2, cron, API Pluggy real, engine ou migration operacional foi alterado.

## Riscos e bloqueios de ativação definitiva

1. Dados reais **serão transmitidos ao MariaDB scratch** no ensaio opt-in; verificar autorização, identidade e TLS. Embora temporários, são dados sensíveis em memória e no lado MariaDB enquanto a sessão existir. Não executar em Produção nem fazer upload do snapshot.
2. `CREATE TEMPORARY TABLE ... LIKE` não prova FKs e triggers de destinos permanentes. O ensaio valida exatidão do transporte, **não prova ainda o cutover** nem semântica final de índices parciais/rotinas.
3. O snapshot é um ponto no tempo; enquanto o SQLite operacional segue recebendo escritas, a migração definitiva exigirá manutenção, um snapshot FINAL, reconciliação com destino permanente, backups independentes e critérios de rollback/retomada.
4. Faltam fluxos Pluggy de importação financeira histórica, webhook público, job automático sob concorrência real, casos de parcelas/rateios e runtime integral MariaDB (incluindo multi-instância/PWA). Não fingir que a migração está concluída por um PASS do scratch.
5. Mídia MMC suspeita: continuar usando `/downloads/acerttapay-recuperado` no disco separado até verificação/reparo da mídia; não mover a instalação à força para `/opt`.

## Estado de validação

- Local, no ambiente de construção: testes de núcleo e simulações de conexão, rollback, falha parcial, consentimento e limpeza. Reportar contagens efetivamente executadas no guia final.
- Odroid MariaDB real: **PENDENTE**. A prova exigida é `M3_FULL_93_TABLE_PARITY_PASS ... TEMP_ONLY_CLEANUP_COMPLETE` e `M3_READONLY_PASS` antes/depois; valores dos registros nunca serão mostrados no relatório.
- Nenhuma migração real para tabelas permanentes ou troca de motor foi executada.

## Marcos remanescentes

Depois desta candidata validada, estimar **2 macroentregas ainda necessárias**, com possível terceira se a integração restante do runtime/Pluggy exigir divisão para controle de riscos: (i) migração permanente sob manutenção e reconciliação; (ii) runtime MariaDB integral, segurança multi-instância, PWA e homologação. A estimativa não substitui inventário das dependências SQLite remanescentes.

## Primeiro ensaio real, falha e revisão da mesma candidata

- No Odroid: 618/618 testes de persistência e 13/13 notificações; E07-B WAL snapshot, E07-A e plano E07-B de 48.562 linhas em 93 tabelas, sem drift/FK; `M3_READONLY_PASS` com 600.735 valores, TLS e permanentes vazias.
- O teste com consentimento criou 93 `m3_shadow_*`, mas falhou com `M3_UNEXPECTED_FAILURE` antes do marcador final. A saída `M3_PROGRESS 93` era emitida antes de terminar a última tabela. Sem diagnóstico específico de código/causa, **não é possível afirmar que tenha sido apenas timeout**. Não publicar.
- Revisão 8.12.0: proteção contra timeout de socket inativo **apenas** para a transação longa em scratch (`socketTimeout=0`, `queryTimeout=180000` por consulta), com leitura separada de observador, rollback, fail-closed, limpeza e sem COMMIT. O `--check` permanece leitura com timeout padrão. Diagnóstico de erro só revela passo controlado, índice 1–93, categoria e código/errno do conector. `M3_COMPLETED 93` corresponde à comparação e contagem da última tabela; não substitui confirmação de rollback/limpeza.
- Nova prova Odroid **pendente**. Verificar após falha por um novo `--check` que as permanentes continuam vazias. Somente após `M3_FULL_93_TABLE_PARITY_PASS` e `M3_VALIDACAO_8120_APROVADA` pode-se solicitar aprovação de publicação da 8.12.0.
