# AcerttaPay 7.12.5 — upgrade consolidado de Pre-Prod

Referência atual: AcerttaPay 7.12.5 consolidado em 16/12/2026.

## Upgrade incremental 7.12.4 -> 7.12.5

1. Fazer o backup operacional habitual.
2. Aplicar o ZIP incremental 7.12.5 sobre a 7.12.4.
3. Reiniciar o processo Node/PM2 e fechar/reabrir o PWA para ativar `acerttapay-static-v7.12.5-pluggyleft1` e `acerttapay-runtime-v7.12.5-pluggyleft1`.
4. Não executar `npm run migrate`, `npm install` ou `npm ci`; não há alteração de `.env`.
5. Homologar em Mobile/PWA o alinhamento à esquerda do status Pluggy/Fatura nos cards de compras.

## Rollback 7.12.5

Reaplicar os arquivos da 7.12.4, reiniciar e reabrir o PWA. Como a 7.12.5 não possui migration, não há rollback de schema específico.
