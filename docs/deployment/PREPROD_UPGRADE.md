# AcerttaPay 7.16.1 — upgrade de Pré-Produção

Referência atual: AcerttaPay 7.16.1, partindo da 7.16.0 consolidada. A 7.14.4 de snapshots e a tentativa 7.15.0 com Pluggy Connect permanecem descartadas.

## Upgrade incremental 7.16.0 → 7.16.1

1. Fazer backup consistente do SQLite, incluindo WAL/SHM quando aplicável.
2. Aplicar o ZIP incremental 7.16.1 somente sobre a 7.16.0.
3. Reiniciar Node/PM2.
4. Não há migration específica da 7.16.1.
5. Não há dependência npm ou variável `.env` nova.
6. Fechar completamente e reabrir o PWA para ativar `acerttapay-static-v7.16.1-bankreference1` e `acerttapay-runtime-v7.16.1-bankreference1`.

## Homologação visual

- `/bank-account` em 320, 360 e 390 px: validar Visão geral, Fluxo e Contas bancárias em retrato e paisagem.
- Confirmar que KPIs, títulos, filtros, gráficos, rankings, extrato e contas recuperaram a geometria aprovada da 7.14.6.
- Desktop ≥1366 px: confirmar que a restauração não alterou o aproveitamento horizontal.
- Claro e escuro: confirmar superfícies, bordas, controles e contraste.
- Fazer passagem amostral em Painel, Compras, Minha Rede, Importação e Configurações para confirmar que a consolidação visual da 7.16.0 permanece ativa.
- Confirmar que cálculos, filtros, autosave, sincronização e ações financeiras não mudaram.

## Rollback

Reaplicar os arquivos da 7.16.0, reiniciar Node/PM2 e fechar/reabrir o PWA. Não há rollback de schema.
