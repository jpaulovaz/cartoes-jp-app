# M2-F — 8.11.0: teste de ponte Pluggy real, tick supervisionado e importação explícita

## Estado comprovado de origem

- AcerttaPay 8.10.0 instalada no Laboratório; branch `mariadb_implementar`, commit `93d0ce9`, 596/596 persistência e 13/13 notificações no Odroid, 45 HTTP com scratch TLS e 40 TEMPORARY, PM2 online, navegação aprovada pelo operador. SQLite é o motor operacional.
- Autorização do operador para prosseguir com migração MariaDB não constitui evidência de que dados já foram transferidos nem dispensa backup/reconciliação/rollback antes do corte.

## Contratos adicionados

- Cliente oficial Pluggy **existente**, carregado sob demanda com credenciais por usuário criptografadas e origem fixa, isolado em serviço MariaDB. Nenhuma chamada externa sem invocação explícita.
- `sweepOnce` e `processOne`: opt-in, no máximo cinco Items em uma chamada, habilitação + política ativada + due-date verificados no banco, bloqueio transacional por Item. Não iniciar por cron/PM2.
- `inspect` e `importOne`: compra bancária única, não compartilhada e não parcelada, categoria da transação, competência pela regra do cartão local, vínculo bancário, rateio integral ao titular e uma única transação MariaDB atômica. A exigência de digest da fonte evita aprovação sobre dados alterados. Ambiguidade bloqueia; não há liberação genérica para fontes Pluggy.
- Metadados de Bills/parcelas/status preservados na coleta e no snapshot; nem o bank final sozinho nem o Item autorizam destinatário.
- Ensaio SQL/HTTP no scratch `acerttapay_e04c_scratch` com 42 tabelas de sessão, 93 tabelas permanentes vazias, dados inventados, duas identidades fictícias, coleta por cliente sintético; resultado definitivo dependerá do Odroid.

## Proteções

- Sem SQL persistente no banco real, sem migração de dados, sem engine switch ou automática. TLS obrigatório no scratch.
- Durante falha após possível COMMIT, manter Item para reconciliação manual, sem retry cego. Falhas durante coleta abandonam apenas o job ainda não gravado.
- Não converter valores financeiros imprecisos; recusar créditos, reembolsos, compras com parcelas ou destinatário não titular.
- Meses fechados e faturas pagas são verificados na competência local, não na data do banco.
- Não alterar escolhas manuais de categoria nem propagar compartilhamento sem autorização prévia e contrato transacional completo.

## Riscos e pendências

1. Testar a candidata 8.11.0 em MariaDB real `--check`, `--exercise-temp` e inspecionar telas por SSH; se falhar, corrigir **a mesma candidata** antes de publicar.
2. Integrar importação em lote e revisões individuais às telas e worker em condições de dados reais; serialização sob concorrência, tombstones, repasses, estornos, notificações, categorias e Pluggy Item lifecycle ainda pendem.
3. Preparar migração consistente das 93 tabelas com backup SQLite WAL, dry-run, conferência por PK/digest e rollback antes de qualquer escrita no destino permanente.
4. Finalizar substituição das rotas/runtime SQLite por serviços MariaDB, multi-instância, jobs recuperáveis e homologação Desktop/Mobile/PWA.

## Expectativa

Após 8.11.0, estimar **duas macroentregas restantes como meta**, mas não classificar como garantidas: (i) migração/reconciliação e fechamento de contratos Pluggy ainda não cobertos; (ii) runtime MariaDB integral/multi-instância, rollback e homologação. A amplitude das operações legacy síncronas pode exigir uma entrega adicional documentada. Correções da candidata não geram novo PATCH.

## Resultados

Preencher somente com saídas realmente obtidas nos testes, sem presumir homologação do Odroid ou aprovação do GitHub.

### Diagnóstico da primeira execução no Odroid recuperado

- Baseline recuperada 8.10.0 (`93d0ce9`) no disco `/downloads`; banco SQLite cópia consistente verificada.
- Candidata inicial: 610/610 testes persistência, 13/13 notificações, `M2_READONLY_PASS` para 93 permanentes vazias.
- HTTP passo 39 (`/pluggy`) retornou 200, porém falhou asserção de data antiga no resumo de agendamentos depois do tick M2-F. Nenhum registro operacional foi migrado.
- Correção **dentro da 8.11.0**: verificação usa o horário efetivamente reagendado e respeita a diferença entre `due` e `not due`; regressão específica adicionada. Revisão pendente de repetição real no scratch do Odroid.
