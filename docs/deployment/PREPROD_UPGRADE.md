# AcerttaPay 7.16.0 — upgrade de Pré-Produção

Referência atual: AcerttaPay 7.16.0, partindo da 7.14.6 consolidada. A 7.14.4 de snapshots e a tentativa 7.15.0 com Pluggy Connect permanecem descartadas.

## Upgrade incremental 7.14.6 → 7.16.0

1. Fazer backup consistente do SQLite, incluindo WAL/SHM quando aplicável.
2. Aplicar o ZIP incremental 7.16.0 sobre a 7.14.6.
3. Reiniciar Node/PM2.
4. Não há migration específica da 7.16.0.
5. Não há dependência npm ou variável `.env` nova.
6. Fechar completamente e reabrir o PWA para ativar `acerttapay-static-v7.16.0-visualsystem1` e `acerttapay-runtime-v7.16.0-visualsystem1`.

## Homologação visual

- Desktop ≥1366 px: validar todas as rotas principais, grids, tabelas, menus e modais.
- Tablets, iPads e Windows 2 em 1: confirmar que continuam usando o shell Desktop, inclusive com tela touch.
- Mobile/PWA em 320, 360 e 390 px: validar retrato e paisagem, safe-area, barra inferior, textos completos e ausência de overflow.
- Claro e escuro: confirmar superfícies, bordas, controles, estados hover/focus/disabled e contraste.
- Validar Painel, Compras, Cartões, Resumo, Análises, Conta Bancária, Minha Rede, Importação, Configurações, Pluggy e Administração.
- Confirmar que dialogs, menus, rich-selects, notificações e toasts continuam elevados sobre o conteúdo.
- Confirmar que cálculos, autosave, filtros, edições, compartilhamentos e ações não mudaram.

## Rollback

Reaplicar os arquivos da 7.14.6, reiniciar Node/PM2 e fechar/reabrir o PWA. Não há rollback de schema.
