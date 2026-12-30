# Continuidade AcerttaPay 8.14.0 — Reconexão Pluggy

## Referência
- Baseline validada: 8.13.2 completa reconstruída da base 8.11.1 + PATCHes 8.12.0, 8.12.1, 8.13.0, 8.13.1, 8.13.2; package e lock congruentes.
- Versão implementada: 8.14.0, migration aditiva em `src/pluggy/schema-v814.js` acionada por `src/pluggy/migrations.js` e `npm run migrate`.
- SQLite único motor ativo; arquitetura Express/EJS. NÃO restaurar MariaDB nem React/Ionic.
- Implementada e testada localmente; **instalação na Pré-Produção e homologação real não confirmadas**.

## Escopo
- Reconexão de mesmo conector/titular e contas únicas via novos IDs com histórico local imutável; mapeamentos em tabelas de aliases, histórico legado e pendências. Conservação de faturas antigas e compras, parcelas, rateios e compartilhamentos. Não forçar correspondências ambíguas.
- Hold por registros não reconhecidos e backfill histórico tardio; sincronização financeira pausada inclusive no “Verificar agora” após substituição até revisão e reativação explícita.
- Revisão no modal do lápis com confirmação individual e CSRF; reutilizável para próximas reconexões e lançamentos futuros. Novo Item ID não cadastrado como segunda instituição.

## Pontos de revisão
- `src/pluggy/item-id-replacement.js`, `item-reconciliation-v814.js`, `remote-id-bridge.js`, `item-id-review-v814.js`, `collector.js`, `repository.js`, `sync-l5.js`, `finance-l4.js`.
- `src/services/pluggyItemLifecycle.service.js` impede Item antigo ressuscitar com webhook tardio; `src/services/bankAccounts.service.js` e `src/repositories/bankAccounts.repository.js` traduzem contas bancárias e protegem histórico.
- `src/pluggy/routes.js`, `views/partials/pluggy/institution-edit-modal.ejs`, `public/pluggy-institution-edit.js`, cache PWA.
- `scripts/install-preprod-8.14.0.sh --dry-run`/`--execute`, backup WAL pré-migration em `scripts/backup-sqlite-before-pluggy814.js`.

## Regras preservadas
- Não alterar compras locais nem vínculos em caso de Item recriado, não excluir transações antigas ausentes, não redistribuir centavos, não mexer em fechamento/vencimento por estética.
- `close_day`/`due_day` continuam dias do mês; contas bancárias previamente desativadas continuam exigindo reativação própria.
- Não ativar sincronização automática sem resolver pendências e revisão específica, não usar script destrutivo, não ampliar autorização.

## Homologação exigida
1. Snapshot/backup íntegro, rollback testado em **cópia** do SQLite; migration aditiva idempotente.
2. Simular conexão excluída e recriada com novas IDs de banco/cartão/transação/fatura e validar ownership, aliases e reconciliações unívocas.
3. Conferir as exceções históricas dos relatórios Fases 1–3, inclusive 8 vínculos ambíguos, fatura antiga ausente; **não são dados hardcoded**.
4. Revisar PENDING/POSTED, competência, parcelas, pagamentos, compartilhamentos, meses fechados, importações manuais/automáticas e webhooks tardios.
5. Após **revisão e aprovação do usuário**, reativar agendamento e conta bancária separadamente, validar novos lançamentos pós-troca sem duplicidade, Desktop/PWA 320/360/390/1366 e claro/escuro.

Mais detalhes: `docs/releases/8.14.0.md`.
