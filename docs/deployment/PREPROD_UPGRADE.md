# AcerttaPay 7.15.0 — upgrade de Pré-Produção

Referência atual: AcerttaPay 7.15.0, partindo diretamente da baseline completa 7.14.5.

## Upgrade incremental 7.14.5 -> 7.15.0

1. Fazer backup consistente do SQLite, incluindo WAL/SHM quando aplicável.
2. Aplicar o ZIP incremental 7.15.0 sobre a 7.14.5.
3. Não é necessário `npm install` ou `npm ci`.
4. Não há migration específica da 7.15.0.
5. Não há variável `.env` nova; manter `PLUGGY_ENCRYPTION_KEY` atual.
6. Reiniciar Node/PM2.
7. Fechar completamente e reabrir o PWA para ativar `acerttapay-static-v7.15.0-pluggyconnect1` e `acerttapay-runtime-v7.15.0-pluggyconnect1`.

## Pré-requisitos do Pluggy Connect

- Manter o Client ID e o Client Secret já configurados na conta do usuário.
- Manter o webhook individual ativo, com header secret e signing secret válidos.
- No Dashboard da aplicação Pluggy do usuário, autorizar em **Domínios permitidos do Connect** a origem exata usada para acessar o AcerttaPay em Pré-Produção.
- Para um teste realmente limpo do Passaporte, revogar antes a autorização anterior do ACERTTAPAY no Passport caso ela ainda exista; apagar apenas os Items locais não remove a autorização remota.

## Homologação Pluggy Connect

1. Com zero instituições locais, abrir `/pluggy` e confirmar o botão **Conectar Meu Pluggy**.
2. Autorizar uma ou mais conexões no Passaporte.
3. Confirmar que cada Item autorizado aparece automaticamente no AcerttaPay sem copiar Item ID.
4. Confirmar descoberta de cartões/contas e a sincronização inicial pelo pipeline atual.
5. Fechar a janela logo após autorizar e confirmar que `item/created` pelo webhook ainda registra a conexão.
6. Reabrir o Connect e confirmar que `avoidDuplicates` não cria duplicidade local.
7. Confirmar que um evento `item/created` sem o `clientUserId` da sessão AcerttaPay não cadastra Item automaticamente.
8. Confirmar que Client Secret/API Key nunca aparecem no HTML, logs de navegador ou requisições do frontend.
9. Validar claro/escuro, Desktop e Mobile/PWA.
10. Em `/people`, abrir `•••` em um card da primeira linha e confirmar que o menu fica acima da linha seguinte.

## Rollback

Reaplicar os arquivos da 7.14.5 e reiniciar. A 7.15.0 não altera schema nem exige rollback de banco. As credenciais e a configuração de webhook existentes permanecem compatíveis.
