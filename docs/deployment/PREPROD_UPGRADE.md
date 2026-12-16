# AcerttaPay 7.12.0 — upgrade consolidado de Pre-Prod

Referência atual: AcerttaPay 7.12.0 consolidado em 16/12/2026.

## Upgrade incremental 7.11.0 -> 7.12.0

1. Fazer backup consistente do SQLite antes da troca.
2. Aplicar o ZIP incremental 7.12.0 sobre a 7.11.0.
3. Executar `npm run migrate` para adicionar a identidade interna `seed_key` às categorias de compra.
4. Reiniciar o processo Node/PM2 e fechar/reabrir o PWA para ativar `acerttapay-static-v7.12.0-categoriesux1` e `acerttapay-runtime-v7.12.0-categoriesux1`.
5. Não executar `npm install`/`npm ci`; não há dependência nova nem mudança de `.env`.

## Homologação prioritária

- Confirmar que `/month` não exibe mais o cadastro administrativo de categorias.
- Em `/settings#categories`, criar, renomear e remover uma categoria.
- Remover uma categoria já usada e confirmar que ela desaparece dos seletores, mas continua visível nas compras históricas.
- Se a categoria removida for usada por recorrência, confirmar que a recorrência mantém a categoria existente.
- Criar novamente uma categoria removida com o mesmo nome e confirmar a reativação da mesma identidade.
- Renomear uma categoria padrão e confirmar que o nome antigo não reaparece após novo acesso/sincronização.
- Confirmar que o mapeamento Pluggy de uma categoria removida é liberado para nova resolução, sem alterar compras antigas.
- Em Nova compra, edição e ações em lote, validar os rich-selects de cartão/categoria em Desktop e Mobile/PWA, claro/escuro.
- Confirmar miniatura da bandeira e final do cartão quando disponíveis, busca de categoria e `+ Nova categoria`.
- Trocar o cartão no modal e validar que o cálculo existente da primeira fatura/competência permanece inalterado.

## Rollback 7.12.0

Reaplicar os arquivos da 7.11.0, reiniciar e reabrir o PWA. A migration `seed_key` é aditiva e pode permanecer sem uso. Para rollback integral também do schema, restaurar o backup SQLite anterior ao upgrade.
