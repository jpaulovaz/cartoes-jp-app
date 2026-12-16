# AcerttaPay 7.12.1 — upgrade consolidado de Pre-Prod

Referência atual: AcerttaPay 7.12.1 consolidado em 16/12/2026.

## Upgrade incremental 7.12.0 -> 7.12.1

1. Fazer backup consistente do SQLite antes da troca.
2. Aplicar o ZIP incremental 7.12.1 sobre a 7.12.0.
3. Reiniciar o processo Node/PM2 e fechar/reabrir o PWA para ativar `acerttapay-static-v7.12.1-settingsmodal1` e `acerttapay-runtime-v7.12.1-settingsmodal1`.
4. Não executar `npm run migrate`, `npm install` ou `npm ci`; não há schema, dependência ou `.env` novo nesta versão.

## Homologação prioritária

- No Desktop, abrir **Nova compra** e confirmar que Data, Valor e Parcelas usam menos largura e que nomes longos de cartão ficam mais legíveis.
- Abrir o picklist de cartão e o de categoria perto do final do modal; a lista deve flutuar sem aumentar a altura do formulário nem esconder o rodapé.
- Repetir os picklists no Mobile/PWA e confirmar que a lista respeita o viewport.
- Conferir os rótulos de campos dos modais em caixa de sentença, preservando siglas como PIN.
- Em `/settings`, confirmar que cada seção tem título/descrição fora da superfície de opções e que não existe um grande fundo agrupando toda a página.
- Em **Categorias**, confirmar que a página mostra apenas o resumo e o botão **Gerenciar categorias**, e que o modal dedicado suporta lista longa com rolagem interna.
- Validar claro/escuro, Desktop e Mobile/PWA, sem alterar criação, renomeação ou remoção lógica de categorias.

## Rollback 7.12.1

Reaplicar os arquivos da 7.12.0, reiniciar e reabrir o PWA. Como a 7.12.1 não possui migration, não há rollback de schema específico.
