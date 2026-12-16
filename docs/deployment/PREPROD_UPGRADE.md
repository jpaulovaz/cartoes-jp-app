# AcerttaPay 7.11.0 — upgrade consolidado de Pre-Prod

Referência atual: AcerttaPay 7.11.0 consolidado em 16/12/2026.

## Upgrade incremental 7.10.0 -> 7.11.0

1. Fazer backup consistente do SQLite antes da troca.
2. Aplicar o ZIP incremental 7.11.0 sobre a 7.10.0.
3. Executar `npm run migrate` para criar o cache oficial e os mapeamentos de categorias Pluggy.
4. Reiniciar o processo Node/PM2 e fechar/reabrir o PWA para ativar `acerttapay-static-v7.11.0-categories1` e `acerttapay-runtime-v7.11.0-categories1`.
5. Não executar `npm install`/`npm ci`; não há dependência nova nem mudança de `.env`.
6. Após o reset Pluggy planejado, sincronizar novamente as instituições. A primeira sincronização baixa a taxonomia oficial de categorias da Pluggy e mantém o cache por 24 horas.

## Homologação prioritária

- Confirmar que compras com `categoryId` conhecido entram com categoria em português.
- Confirmar reutilização das categorias padrão: Farmácia, Mercado, Transporte, Combustível, Restaurante, Saúde, Educação, Vestuário, Pets, Casa, Viagem e Lazer quando aplicável.
- Confirmar criação em português de uma categoria sem equivalente padrão (por exemplo, Compras online/Eletrônicos conforme tradução oficial retornada pela Pluggy).
- Editar manualmente a categoria de uma compra e sincronizar novamente: a escolha manual não pode ser sobrescrita.
- Confirmar que transação sem `categoryId`/categoria continua sem categoria automática.
- Em indisponibilidade do endpoint de categorias, confirmar que a sincronização financeira continua e não cria novas categorias inglesas.

## Rollback 7.11.0

Reaplicar os arquivos da 7.10.0, reiniciar e reabrir o PWA. A migration é aditiva; para rollback integral também do schema/mapeamentos, restaurar o backup SQLite anterior ao upgrade.
