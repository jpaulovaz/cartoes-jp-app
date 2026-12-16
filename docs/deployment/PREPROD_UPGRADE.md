# AcerttaPay 7.6.3 — upgrade consolidado de Pre-Prod

Referência atual: AcerttaPay 7.6.3 consolidado em 16/12/2026.

## Upgrade incremental 7.6.2 -> 7.6.3

1. Fazer o backup operacional habitual do código e do SQLite.
2. Aplicar o ZIP incremental 7.6.3 na raiz da aplicação. Não há migration, dependência nova ou alteração de `.env`.
3. Confirmar `package.json` e `package-lock.json` em **7.6.3** e reiniciar o processo Node/PM2.
4. Fechar completamente e reabrir o PWA para ativar `acerttapay-static-v7.6.3-summaryname1` e `acerttapay-runtime-v7.6.3-summaryname1`.
5. Homologar `/summary` em Desktop, verificando fonte, alinhamento e colunas; em seguida vincular um cartão Pluggy de teste e confirmar que o novo nome aparece nas áreas que consomem o cartão local.

## Rollback

Não há alteração de schema. Para rollback, reaplicar os arquivos da 7.6.2, reiniciar a aplicação e reabrir o PWA. Nomes de cartões já alterados por vínculos realizados durante a 7.6.3 são dados persistidos e não são revertidos automaticamente pelo rollback de código; se necessário, devem ser restaurados manualmente a partir do backup ou editados na carteira.
