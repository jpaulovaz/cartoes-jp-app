# AcerttaPay 7.12.2 — upgrade consolidado de Pre-Prod

Referência atual: AcerttaPay 7.12.2 consolidado em 16/12/2026.

## Upgrade incremental 7.12.1 -> 7.12.2

1. Fazer backup consistente do SQLite antes da troca, conforme o procedimento operacional habitual.
2. Aplicar o ZIP incremental 7.12.2 sobre a 7.12.1.
3. Reiniciar o processo Node/PM2 e fechar/reabrir o PWA para ativar `acerttapay-static-v7.12.2-settingsstack1` e `acerttapay-runtime-v7.12.2-settingsstack1`.
4. Não executar `npm run migrate`, `npm install` ou `npm ci`; não há schema, dependência ou `.env` novo nesta versão.

## Homologação prioritária

- Em `/settings`, confirmar que Perfil, Alertas, Categorias, Receber por Pix, Segurança e Pluggy aparecem como seções independentes, sem um grande fundo/card envolvendo todo o conteúdo.
- Abrir **Gerenciar categorias**, escolher **Remover** em uma categoria e confirmar que o diálogo de confirmação aparece acima do gerenciador com os botões acessíveis.
- Com a confirmação aberta, pressionar `Esc`: somente a confirmação deve fechar; o gerenciador de categorias deve permanecer aberto.
- Comparar **Nova compra** em `/month`, `/detalhamento` e `/home`: rótulos e textos auxiliares devem ser equivalentes, preservando apenas o mês/estado contextual de cada tela.
- Validar os três cenários em claro/escuro e Desktop/Mobile/PWA.

## Rollback 7.12.2

Reaplicar os arquivos da 7.12.1, reiniciar e reabrir o PWA. Como a 7.12.2 não possui migration, não há rollback de schema específico.
