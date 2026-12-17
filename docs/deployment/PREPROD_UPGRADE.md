# AcerttaPay 7.12.4 — upgrade consolidado de Pre-Prod

Referência atual: AcerttaPay 7.12.4 consolidado em 16/12/2026.

## Upgrade incremental 7.12.3 -> 7.12.4

1. Fazer o backup habitual do SQLite antes da implantação.
2. Aplicar o ZIP incremental 7.12.4 sobre a 7.12.3.
3. Reiniciar o processo Node/PM2 e fechar/reabrir o PWA para ativar `acerttapay-static-v7.12.4-mobilefilters1` e `acerttapay-runtime-v7.12.4-mobilefilters1`.
4. Não executar `npm run migrate`.
5. Não é necessário `npm install`, `npm ci` nem alteração de `.env`.

## Homologação prioritária

- Mobile/PWA `/month`: confirmar que os chips Todas/Participante/Categoria/Data e o aviso de revisão não aparecem.
- Abrir filtros somente pelo botão da busca e validar abrir/fechar o painel.
- Aplicar filtros avançados e confirmar botão destacado + faixa `Filtros aplicados` com ação `Limpar`.
- Confirmar que `Limpar` remove os filtros avançados sem apagar a busca textual em andamento.
- Validar nos cards nome do cartão à esquerda e final mascarado à direita, incluindo nomes longos.
- Conferir compras Pluggy, categorias, data e participantes sem perda de informação.
- Validar claro/escuro, 320/360/390 px e orientação paisagem de celular.

## Rollback 7.12.4

Reaplicar os arquivos da 7.12.3, reiniciar e reabrir o PWA. Como a 7.12.4 não possui migration, não há rollback de schema específico.
