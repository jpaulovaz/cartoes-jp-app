# AcerttaPay 7.13.0 — upgrade consolidado de Pre-Prod

Referência atual: AcerttaPay 7.13.0 consolidado em 17/12/2026.

## Upgrade incremental 7.12.5 -> 7.13.0

1. Fazer backup consistente do SQLite antes da alteração de schema.
2. Aplicar o ZIP incremental 7.13.0 sobre a 7.12.5.
3. Executar `npm run migrate`.
4. Em **Admin → Webhook Pluggy**, cadastrar o secret do header e o signing secret `whsec_...`; manter `Atualizar automaticamente a partir do webhook` ligado e `Notificar admins` ligado durante a observação.
5. Reiniciar Node/PM2 e fechar/reabrir o PWA para ativar `acerttapay-static-v7.13.0-pluggywebhook1` e `acerttapay-runtime-v7.13.0-pluggywebhook1`.
6. No Dashboard Pluggy/Passaporte, cadastrar `https://SEU-DOMINIO/webhooks/pluggy`, selecionar todos os eventos e adicionar o header `X-AcerttaPay-Webhook-Secret` com o mesmo valor configurado no AcerttaPay.
7. Copiar o signing secret do webhook para **Admin → Webhook Pluggy** e só então ligar `Receber webhooks Pluggy`.
8. Confirmar o primeiro evento pela notificação de admin e pela trilha `data/pluggy-webhooks/YYYY-MM-DD.jsonl`.
9. Confirmar que eventos financeiros relevantes geram execução Pluggy com gatilho `webhook`, sem desativar o scheduler de 6 horas.

Não executar `npm install` ou `npm ci`: não há dependência nova. As variáveis do `.env` são opcionais como semente/fallback operacional porque a configuração também está disponível no Admin.

## Segurança

- Nunca coloque secret na URL.
- O endpoint valida header secreto, assinatura HMAC, timestamp e `clientId` conhecido.
- Os secrets salvos no Admin não são renderizados de volta no HTML.
- Use os campos `*_PREVIOUS` apenas durante rotação e limpe-os depois de concluir a troca.

## Rollback 7.13.0

Reaplicar os arquivos da 7.12.5 e reiniciar. A migration é aditiva; `pluggy_webhook_events` pode permanecer sem uso. Para rollback integral do schema, restaurar o backup SQLite anterior ao upgrade.
