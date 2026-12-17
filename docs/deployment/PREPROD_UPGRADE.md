# AcerttaPay 7.13.1 — upgrade consolidado de Pré-Produção

Referência atual: AcerttaPay 7.13.1 consolidado em 17/12/2026.

## Upgrade incremental 7.13.0 -> 7.13.1

1. Fazer backup consistente do SQLite.
2. Aplicar o ZIP incremental 7.13.1 sobre a 7.13.0.
3. Executar `npm run migrate`.
4. Não executar `npm install`/`npm ci`; não há dependência nova.
5. Reiniciar Node/PM2.
6. Fechar/reabrir o PWA para ativar `acerttapay-static-v7.13.1-webhookuser1` e `acerttapay-runtime-v7.13.1-webhookuser1`.
7. Em **Configurações → Pluggy**, configurar os secrets do webhook do usuário. Não existem mais variáveis `PLUGGY_WEBHOOK_*` no `.env`.

## Primeiro webhook do usuário

- URL pública: `https://SEU-DOMINIO/webhooks/pluggy`
- Evento no Dashboard: `all`
- Header customizado: `X-AcerttaPay-Webhook-Secret`
- Valor do header: gere com `openssl rand -hex 32` e salve também no AcerttaPay.
- Signing secret: no Dashboard Pluggy da mesma aplicação, escolha **Gerar secret de assinatura** e copie o `whsec_...` para o AcerttaPay.
- Deixe os campos “anterior” vazios no primeiro cadastro.
- Mantenha o gatilho de sincronização e a notificação temporária ligados durante a fase de observação.

## Rollback

Reaplicar os arquivos da 7.13.0 e reiniciar. `pluggy_webhook_configs` é aditiva e pode permanecer sem uso. Para rollback integral do schema, restaurar o backup anterior ao upgrade.
