# Relatório técnico — AcerttaPay 8.3.4 / E03-A

**Ambiente-alvo:** somente Laboratório (`mariadb_implementar`). **Baseline consolidada:** 8.3.0 completa com PATCHes E02-A/B/C aplicados e conferidos (8.3.3, 723/723 arquivos correspondentes). **Motor ativo:** SQLite. **MariaDB:** não habilitado.

## Objetivo e escopo

Preparar progressivamente o caminho `routes → controllers → services → repositories` para operações assíncronas reais no futuro, sem alterar o comportamento atual das notificações ou desativar consumidores síncronos. Nesta etapa apenas a **consulta** de `POST /notifications/:id/read` passa pela nova interface SQLite que retorna Promise. As alterações de estado continuam usando o método síncrono existente.

## Alterações de comportamento técnico

1. `notifications.service.readNotificationAsync(id, userId)`: usa `getNotificationForUserAsync` com `WHERE id=? AND user_id=?` quando disponível, ou cai explicitamente em `readNotification()` síncrono quando não está. ID inválido/inexistente não é marcado como lido.
2. `finishReadNotification` reúne a regra de marcação e resolução do destino para `readNotification`, `readNotificationAsync` e `openNotificationAsync`, preservando flash de erro e a diferença entre aviso informativo (POST não navega) e abertura GET (GET mostra flash informativo).
3. `notifications.controller` usa `sendNotificationRedirect` nos handlers POST `read`, GET `open` e GET `legacy/open`; aguarda a Promise no Express 4, não responde após `headersSent`/`writableEnded` e, em falhas, evita divulgar erro ou destino externo ao usuário. Para o POST, mantém `redirectBackOr`; para GET, usa o destino resolvido pela service.
4. O repository e seu SQL **não foram modificados**. `markNotificationAsRead`, `readNotification`, `openNotification`, `openLegacyNotification` síncronos permanecem disponíveis e os contratos transacionais seguem bloqueados no SQLite.
5. Nenhum endpoint novo, query financeira, tabela, migration, `npm install`, webhook, sessão, backup ou arquivo de banco foi alterado. A chave `ACERTTAPAY_DB_ENGINE=mariadb` continua sendo rejeitada pelo runtime.

## Critérios de aceite no Odroid N2

- `node --test tests/persistence/*.test.js` e os dois arquivos de notificações existentes: **58 testes esperados, todos aprovados**, se o `better-sqlite3` nativo estiver instalado (três skips históricos e um novo skip local somem no host real).
- POST marcar uma notificação antiga como lida, permanecer na página; GET abrir por ID navegar para o destino correto; GET abrir aviso antigo continua marcando e abrindo.
- Validar aviso informativo e isolamento por usuário. Navegação normal de Painel/Compras deve continuar funcionando.
- PM2 estável e Git limpo após instalação, sem crashes novos. O estado de homologação depende de confirmação do usuário.

## Limites e riscos

- `queryOne` continua bloqueando o event loop durante a execução efetiva do `better-sqlite3`; o retorno `Promise` não torna o SQLite não bloqueante.
- SELECT e UPDATE de uma notificação permanecem duas operações sem transação async nova, como no caminho anterior.
- As falhas da suíte geral histórica devem ser reportadas e comparadas com a baseline, não ignoradas nem corrigidas por ajuste artificial de testes.
- E03-B ainda requer escopo; E04 (DDL/migrations MariaDB) e migração de dados permanecem fora desta entrega.

## Testes executados nesta montagem (23/12/2026)

| Verificação | Testes | Aprovados | Falhas | Ignorados |
|---|---:|---:|---:|---:|
| Persistência E02/E03 + 2 regressões de notificações (antes/depois de reaplicar ZIP) | **58** | **54** | **0** | **4** |
| Suíte geral E03-A (8.3.4, `node scripts/run-all-tests.js`) | **1.155** | **961** | **189** | **5** |
| Suíte geral E02-C (8.3.3, baseline) | **1.140** | **947** | **189** | **4** |

Os 15 casos E03-A acrescentaram 14 aprovações e 1 ignorado pela ausência de `better-sqlite3` nativo nesta montagem; o driver existe no Odroid e deverá permitir **58/58** no Laboratório. A suíte geral **não está verde**: os **189 casos com falha são nominalmente os mesmos** da 8.3.3, comparados por identificação normalizada de caminho. Não foram alterados testes históricos para reduzir contagens.

Verificadores de projeto: `verify:summary` e `verify:summary-ui` **aprovados**; `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand` **falharam** com requisitos históricos (arquivos marcados como obsoletos, expectativas de release/tema e assets legados). Sintaxe JS (`node --check`) aprovada. O ZIP incremental foi reaplicado sobre a baseline 8.3.3 limpa: **726 de 726 arquivos idênticos por SHA-256**; testes direcionados novamente 54 aprovados/0 falhas/4 ignorados. Nenhum teste autenticado em navegador real foi executado nesta montagem.

## Instalação e rollback

Aplicar ZIP incremental **somente sobre a versão 8.3.3** na branch `mariadb_implementar`, sem `.env` ou bancos, revisar diff/commit/push, `git pull --ff-only origin mariadb_implementar`, executar testes e reiniciar **somente** o PM2 do Lab. Não executar `npm run migrate`, não mudar `.env`, não instalar dependências novas. Rollback: restaurar 8.3.3 e reiniciar o PM2; não há rollback de dados.

## Continuidade

Plano canônico: `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md`. E02-C homologada com evidência no Odroid 43/43, navegação confirmada e PM2 com paradas controladas. E03-A agora está **implementada**, **a testar no host e homologar**; após aceite, delimitar E03-B.
