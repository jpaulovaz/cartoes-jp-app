# AcerttaPay 8.0.0 — upgrade de Pré-Produção

Referência de origem: AcerttaPay 7.16.1 consolidada.

## Upgrade incremental 7.16.1 → 8.0.0

1. Fazer backup consistente do SQLite, incluindo WAL/SHM quando aplicável.
2. Aplicar o ZIP incremental 8.0.0 somente sobre a 7.16.1 consolidada.
3. Executar `npm run migrate`.
4. Reiniciar Node/PM2.
5. Não há dependência npm ou variável `.env` nova; não é necessário `npm install`/`npm ci` por causa desta versão.
6. Fechar completamente e reabrir o PWA para ativar `acerttapay-static-v8.0.0-sharing1` e `acerttapay-runtime-v8.0.0-sharing1`.

## Validação funcional

- `/month`: recebimento, envio histórico individual/lote, duplicidade, contestação e reenvio.
- `/pluggy/compartilhamentos`: somente regras por final e reconciliação com dry-run.
- `/cards`: cartão virtual, vencimento por competência e mapeamentos para cartão local.
- mês fechado: nenhuma escrita silenciosa no lado protegido.
- parcelas/recorrências: escopos explícitos sem copiar rateio entre ocorrências.
- amizade: fim desacopla histórico; refazer amizade não reativa regras/mapeamentos antigos.
- cálculos: compras recebidas entram normalmente em `/summary`, `/detalhamento`, cartões e posição bancária.

## Validação visual

- Mobile/PWA em 320, 360 e 390 px, retrato e paisagem.
- Desktop ≥1366 px e tablet/2 em 1 no shell Desktop.
- claro/escuro, menus, modais, dry-run e cartão virtual.
- confirmar que `/bank-account` permanece visualmente igual à referência 7.16.1.

## Rollback

Para rollback exato, restaurar o código 7.16.1 e o backup consistente do SQLite feito antes da migration, reiniciar Node/PM2 e fechar/reabrir o PWA. Não executar remoção manual das novas tabelas.
