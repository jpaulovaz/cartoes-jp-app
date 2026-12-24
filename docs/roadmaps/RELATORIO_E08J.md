# E08-J — Compartilhamentos parcelados, escopo explícito e atomicidade (MariaDB isolado)

**Baseline:** AcerttaPay 8.4.17 consolidada (package e lock coerentes, 13/13 entradas do incremento E08-I comparadas). **Candidato:** 8.4.18, somente branch `mariadb_implementar`, sem migração de dados reais.

## Evidência recebida e escopo

- O operador executou no Odroid 465/465 testes de persistência, 13/13 de notificações, iniciou AcerttaPay 8.4.17 no PM2 e obteve `git status --short` sem alterações. E08-I tecnicamente instalada/testada; os ensaios E08-E/F/G/H/I **não** constam do log.
- E08-J adiciona `syncInstallments(owner, root, recipient, {scope, startTxnId})` ao serviço E08-I **somente injetado por MariaDB**. Não modifica as rotas, o bootstrap, o SQLite operacional, o agendador, o frontend nem a seleção de motor.
- `scope=one`: só a ocorrência com `startTxnId`; `following`: daquela ocorrência até o final; `all`: todas as ocorrências (sem start implícito). Não há ampliação silenciosa de autorização, efeitos em parcelas fora do escopo nem envio histórico antes do marco de compartilhamento.
- Faz preflight antes de qualquer DML na mesma transação: 2 a 120 parcelas de uma família, raiz e filhos diretos, competências mensais consecutivas inclusive cruzamento de ano, mesma data/cartão/descrição-base, rótulos corretos, valores inteiros exatos, rateios totais, contato vinculado idêntico em todas as parcelas, amizade, meses abertos do titular, Pluggy/importações e recorrências proibidos.
- Como E08-I, cada parcela pode ter `active`, `duplicate_pending` ou `projection_pending_closed_month`; destinatário decide a **própria** duplicidade e contesta cada parcela de modo independente. Uma falha de escrita ou estado obsoleto aborta o lote. As notificações e eventos participam da transação.
- O método antigo `syncOne` continua recusando famílias. Nada nesta versão habilita `purchaseSharingAsync` na operação SQLite; essa mudança exige integração e homologação futuras.

## Limites e pontos de atenção

- O serviço **não** gera uma família relacional no destinatário (campos `parent_txn_id` dos recebimentos não são ligados). Cada ocorrência fica independente por competência, inclusive quando enviada no mesmo lote. Essa limitação deve ser resolvida antes de afirmar paridade funcional completa com o legado.
- Não integra recorrências/agendamento, importação Pluggy, compras bancárias, reenvio, atualização de projeções existentes alteradas, autorizações históricas novas, decisões por grupo, push distribuído ou múltiplas instâncias. Fluxos não suportados continuam `fail closed`.
- Uma transação de duas contas não coordena outros processos SQLite ou jobs do aplicativo. Os locks de usuário MariaDB são um requisito local, não substituem manutenção global/cutover.
- Ensaio com `--exercise-temp` usa `CREATE TEMPORARY TABLE ... LIKE`; clones não reproduzem FKs e triggers reais (já avaliadas separadamente nas etapas E07). **Não é prova de produção**.

## Testes e comprovantes

- Testes E08-J de domínio: escopos explícitos, centavos positivos e negativos, idempotência, fechamento, cruzamento de ano, alterações de titular, dados/contatos de outras contas, vínculo de pessoa, família incompleta, Pluggy, projeções existentes, duplicidade e contestação individuais, falha de SQL com rollback integral, isolamento do runtime.
- Testes do ensaio E08-J: flags limitadas, scratch fixo, execução simulada em duas conexões/22 temporárias, cleanup em falha. **No MariaDB real:** ainda não executado.
- **E08-J: 28/28 testes novos aprovados** (24 de domínio + quatro do ensaio temporário simulado). Persistência da candidata: **493 casos, 488 aprovados, cinco ignorados, zero falhas**; notificações **13/13 aprovadas**.
- Suíte geral com concorrência controlada (`--test-concurrency=4`): **1.603 casos, 1.408 aprovados, 189 falhas, seis ignorados**. As **189 falhas têm exatamente os mesmos nomes** da 8.4.17, zero novas identificadas. **Suíte geral não aprovada.**
- `verify:summary` e `verify:summary-ui` aprovados. `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand` falham por verificações legadas já existentes. Nenhum teste foi alterado para forçar aprovação.
- No Odroid, com módulos nativos instalados, espera-se **493/493 persistência** + **13/13 notificações**, sujeito à execução real. A validação MariaDB real permanece pendente.

## Continuidade

1. Instalar 8.4.18 na branch de Laboratório, repetir testes e validar telas SQLite. Não ligar MariaDB, modo de manutenção nem migrar dados reais.
2. Rodar `--check` dos E08-E/F/G/H/I/J no scratch verdadeiro; `--exercise-temp` somente após autorização específica e PASS prévio, um teste de cada vez.
3. Integrar trilhas completas de compartilhamento, recorrência, Pluggy e sincronização futura. Depois, conectar rotas/serviços ao MariaDB, coordenar manutenção/backup WAL/migrador real reconciliado, wizard de três modos, pareamento administrativo e multi-instância.

**Resumo GitHub:** `AcerttaPay 8.4.18 — E08-J: compartilhamentos parcelados com escopo explícito e transação MariaDB única, decisões por ocorrência e rollback (Laboratório).`
