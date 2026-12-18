# AcerttaPay 8.0.1 — upgrade de Pré-Produção

Referência de origem: **8.0.0 completa e consolidada**, não 7.16.1 nem 8.0.0 reconstruída.

## Patch incremental 8.0.0 → 8.0.1

1. Guardar backup SQLite consistente do ambiente antes da instalação.
2. Aplicar somente os arquivos modificados/novos do ZIP incremental sobre a 8.0.0.
3. Commit/push no repositório e `git pull` no servidor, segundo o procedimento operacional.
4. Reiniciar Node/PM2.
5. Fechar e reabrir o PWA (ou recarregar o navegador) para carregar `acerttapay-static-v8.0.1-sharing-feedback1` e `acerttapay-runtime-v8.0.1-sharing-feedback1`.

**Este patch não requer `npm run migrate`, `npm install`, `npm ci`, rebuild ou alteração de `.env`.**

**Validar:** envio individual `/month` e `/txn`, lote, reconciliação Pluggy, spinner e OK; bordas de estado dos avatares; logo com competências fechadas; PIN bloqueado sem resposta duplicada. Inspecionar Mobile/PWA e Desktop; `/bank-account` deve continuar visualmente idêntico. Para rollback, restaurar os arquivos 8.0.0 e reiniciar, sem downgrade de banco.

---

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
