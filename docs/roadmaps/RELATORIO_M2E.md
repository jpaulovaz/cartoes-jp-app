# M2-E / 8.10.0 — Integração controlada da fila de eventos MariaDB

## Ponto de partida comprovado

- Branch de Laboratório `mariadb_implementar`, commit `08fd19e`, AcerttaPay 8.9.0.
- Rodada real Odroid: 583/583 persistência, 13/13 notificações, 45 etapas HTTP, 40 tabelas `TEMPORARY`, `M2D_OPERATIONAL_SNAPSHOT_INBOX_PASS`, encerramento com limpeza e publicação aprovada pelo operador.
- PM2 8.9.0 online no instante da publicação, **motor SQLite**; ainda não foi verificada aqui a duração da estabilidade no aplicativo/PWA habitual.

## M2-E

- Consumidor de inbox assinado que faz `SELECT ... FOR UPDATE SKIP LOCKED` + `UPDATE` na mesma transação, por evento e conta; sem timer/rotas/credenciais próprias.
- Claim de run MariaDB com tipo `webhook`; coleta completa por cliente confiável injetado e validação de centavos/relacionamentos; COMMIT de snapshot atômico M2-D.
- Reentregas autenticadas mantêm `delivery_count` e não criam novo job depois de `processed`; falhas antes de commit podem agendar nova tentativa de modo controlado. Resultado SQL incerto após commit **não** causa retry automático.
- Eventos `item/deleted` ou `item/created` ficam fora da execução automática até que o ciclo de vida seguro esteja completo.
- Em ensaio MariaDB: 40 sombras temporárias, mesmo validador TLS/93 tabelas vazias, duas identidades artificiais, 45 requests Express/EJS, e um trabalhador executado manualmente entre a criação do inbox e o preview.

## Gates pendentes

1. Validação real no Odroid com `--check`, `--exercise-temp`, `M2E_OPERATIONAL_WEBHOOK_WORKER_PASS`, `TEMP_ONLY_CLEANUP_COMPLETE` e inspeção no navegador; candidato não publicado antes disso.
2. Conectar credenciais e API reais **somente após** auditar semântica Pluggy por tipo de conta, categoria, paginação e competência; testar pelo menos um item Development isolado sem trazer dados de produção para scratch.
3. Contrato de importação de transações bancárias para compras/contas/compartilhamentos: escolha manual, duplicidades, fechado/pago, categoria normalizada, centavos, reversões, autorização; não ampliar compartilhamentos silenciosamente.
4. Worker periódico e webhooks externos com recuperação, retries, auditoria, lock entre instâncias e ciclo de vida de Items; sem execução de jobs no servidor operacional até concluir o gate.
5. Migração de dados existentes das 93 tabelas, com backup WAL, dry-run, lotes, verificação por chave/digest e restauração; depois, integração das rotas restantes ao MariaDB e teste multi-instância PWA.

## Próximas macroentregas (estimativa, não garantia)

Após a 8.10.0, a migração operacional ainda terá uma frente para API/importação/rotinas, outra para transferência/reconciliação e outra para runtime completo/multi-instância/homologação. Agrupar correções dentro da mesma versão e evitar releases para cada erro de ensaio. A expectativa deve ser atualizada pelo escopo e pelos gates, não pelo número de correções.
