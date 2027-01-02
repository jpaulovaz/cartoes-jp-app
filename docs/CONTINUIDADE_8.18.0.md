# Continuidade — AcerttaPay 8.18.0

**Baseline anterior:** 8.17.1, instalada e homologada pelo usuário. A 8.18.0 implementa a decisão aprovada de exibir identidade principal/adicional do cartão bancário nos vínculos da instituição e indicar adicional confirmado no final da compra em `/month`. Nenhuma classificação automática física/virtual é oferecida.

## Contrato implementado

- Somente o banco (`creditData.holderType`) determina se uma **conta Pluggy** é `MAIN` ou `ADDITIONAL`; valores `null`/desconhecidos ficam sem classificação. A conta Pluggy, não o cartão local ou a pessoa, é o sujeito dessa informação.
- `creditData.additionalCards` fornece adicionais da conta, com apenas quatro dígitos persistidos em `additional_cards_json`. O cartão da conta e adicionais são distinguidos pelo **Item ID + Account ID**, não pelo número final globalmente.
- Uma compra só recebe `Adicional` quando existe `pluggy_financial_links` ativo no usuário logado, com mesma transação remota, final remoto `creditCardMetadata.cardNumber` igual ao final local e associação comprovada à conta/adicionais bancários. Não classificar compras manuais, recebidas por compartilhamento, finais desconhecidos, caso ambíguo ou virtual/físico.
- Informações de identidade não alteram fatura, competência de cálculo, parcelas, pessoa, distribuição ou direitos. `close_day`/`due_day` permanecem dias do mês.
- `/month` usa o mesmo campo `pluggy_card_role` na linha inicial, na paginação `/rows`, no refresh `/refresh` e no detalhe de mês fechado.
- `holder_type` é uma coluna nullable adicionada por `migratePluggyV818`, preenchida na próxima sincronização normal. Não introduzir falsas afirmações nas contas antigas.

## Homologação pendente

Conferir dados reais das instituições e disposição em Desktop/PWA 320, 360, 390 px e Desktop ≥1366, claro/escuro, inclusive compras antigas e sem metadados. Nenhuma interação ou link novo deve existir. A integração atual do Pluggy e a fatura local seguem intocadas.

## Instalação

ZIP incremental sobre **8.17.1**; no Termux repositório `/data/data/com.termux/files/home/cartoes-jp-app`, downloads `/sdcard/download`. No Ubuntu `/opt/cartoes-jp-app`: backup SQLite consistente, `git pull --ff-only`, `npm run migrate`, `pm2 restart acerttapay --update-env`, reabrir PWA. Não requer `npm install`, `.env` ou rebuild. Rollback de código sem remoção da coluna.
