# AcerttaPay + MariaDB — E02-C / 8.3.3

**Ambiente:** Laboratorio, branch `mariadb_implementar`. **Baseline:** pacote completo 8.3.0 + incrementais 8.3.1 e 8.3.2, pacote 8.3.2 ja instalado e homologado pelo usuario.

## Gate E02-B comprovado

- Testes no Odroid: `node --test tests/persistence/*.test.js` 19/19; notificacoes 13/13, zero falhas, zero ignorados.
- PM2 8.3.2 estavel por 7 minutos (sem restart adicional), Git sem alteracoes, navegacao normal.
- Usuario confirmou abertura de aviso antigo com destino correto e marcacao como lido. E02-B **HOMOLOGADA**.
- `ERR_HTTP_HEADERS_SENT` existente em historico de logs sem timestamp; nao atribuir a E02-B/E02-C sem evidencia nova. `404` de imagens Open Finance e requests lentos podem ser diagnosticados separadamente.

## Mudancas E02-C

1. `notifications.repository`: segunda consulta real por `id` + `user_id` em `queryOne()`, sem abrir banco adicional.
2. `notifications.service`: metodo `openNotificationAsync` opt-in. Valida ID inteiro positivo; preserva destino, flash e chamada sincrona anterior de marcacao como lido. `openNotification` e `readNotification` sincronos permanecem disponiveis.
3. `notifications.controller`: rota GET `/notifications/:id/open` aguarda SELECT async e captura rejeicoes no Express 4, sem duplicar resposta nem revelar destino de outro usuario.
4. `src/persistence/transactionPolicy.js`: valida explicitamente capacidades de transacao e falha fechada quando `asyncTransactions` ou `withTransaction` nao existem. **Nao cria uma transacao** e nao habilita `withTransaction` no SQLite.
5. Testes sintéticos: autorizacao por usuario, comportamento informado sem link, inexistente/invalido, isolamento sem escrita, propagacao de erros, caminho legado, Express 4 e limitacao transacional.
6. Versao/cache alinhados a 8.3.3; README, contrato transacional, plano e notas de release atualizados.

## Limitacoes e criterios de aceite

- O SELECT retornado como Promise ainda usa `better-sqlite3` sincronamente; isto **nao e I/O nao bloqueante**.
- O SELECT e o UPDATE de leitura ainda nao sao uma transacao nova; preserva-se o comportamento anterior, sem mudar as garantias historicas.
- Nenhum repository financeiro, rateio, compartilhamento ou Pluggy foi alterado.
- Nao ha driver, conexao, pool, DDL, dados nem migrations MariaDB. Nao configurar `ACERTTAPAY_DB_ENGINE=mariadb`.
- Homologacao depende de testes direcionados com driver nativo no Odroid, PM2 estavel e abertura de aviso por ID no navegador. Os resultados de teste locais devem constar do documento de instalacao entregue separadamente.

## Proximo marco

Apos homologar E02-C, detalhar E03 — adaptar progressivamente mais services/controllers para contratos async, ainda sem quebrar consumidores sincronicos. O esquema/migrations MariaDB segue previsto para E04, mediante escopo e aprovacao proprios. Nenhum DDL, corte de engine ou copia de dados foi autorizado.

## Evidencias de teste na copia de montagem (23/12/2026)

| Verificacao | Total | Aprovados | Falhas | Ignorados |
|---|---:|---:|---:|---:|
| E02-A/B/C + notificacoes direcionadas | 43 | **40** | **0** | 3 |
| Suite geral E02-C (8.3.3) | 1.140 | 947 | **189** | 4 |
| Suite geral baseline E02-B (8.3.2), relato anterior | 1.129 | 937 | **189** | 3 |

Os 11 casos acrescentados pela E02-C resultaram em 10 aprovacoes e um ignorado (driver nativo indisponivel). O total historico de 189 falhas da suite geral permaneceu igual; a suite nao e considerada verde. Nao foi realizada aqui a comparacao completa de identificadores de falhas com o log bruto da 8.3.2.

`verify:summary` e `verify:summary-ui` aprovados. `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand` falharam com exigencias historicas, incluindo arquivos descontinuados e checks de cache/tema que tambem ocorriam na 8.3.2; nenhuma mudanca foi feita para ocultar falhas. Sintaxe dos arquivos alterados aprovada com `node --check`.

O incremental foi reaplicado sobre a baseline limpa, com **723/723 arquivos comparados por SHA-256** e nenhuma divergencia. Os testes direcionados repetidos apos a reaplicacao confirmaram 43 no total, 40 aprovados, 0 falhas, 3 ignorados. A validacao com driver `better-sqlite3` real e navegador autenticado pertence a homologacao do Odroid N2.
