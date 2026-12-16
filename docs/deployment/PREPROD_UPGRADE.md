# AcerttaPay 7.12.3 — upgrade consolidado de Pre-Prod

Referência atual: AcerttaPay 7.12.3 consolidado em 16/12/2026.

## Upgrade incremental 7.12.2 -> 7.12.3

1. Fazer o backup habitual do SQLite antes da implantação.
2. Aplicar o ZIP incremental 7.12.3 sobre a 7.12.2.
3. Reiniciar o processo Node/PM2 e fechar/reabrir o PWA para ativar `acerttapay-static-v7.12.3-settingsrefine1` e `acerttapay-runtime-v7.12.3-settingsrefine1`.
4. Não executar `npm run migrate`.
5. Não é necessário `npm install`, `npm ci` nem alteração de `.env`.

## Homologação prioritária

- Perfil em `/settings`: confirmar ausência da faixa verde vazia e de qualquer bloco vazio sob a foto.
- Receber por Pix: validar o layout compacto em Desktop e Mobile/PWA, incluindo ativar/desativar, ajuda de telefone e salvamento.
- Gerenciar categorias: renomear e remover itens em diferentes pontos da lista e confirmar que o modal permanece aberto na mesma posição de rolagem.
- Validar temas claro/escuro.

## Rollback 7.12.3

Reaplicar os arquivos da 7.12.2, reiniciar e reabrir o PWA. Como a 7.12.3 não possui migration, não há rollback de schema específico.
