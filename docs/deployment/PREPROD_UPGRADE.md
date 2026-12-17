# AcerttaPay 7.14.0 — upgrade consolidado de Pré-Produção

Referência atual: AcerttaPay 7.14.0 consolidado em 17/12/2026.

## Upgrade incremental 7.13.1 -> 7.14.0

1. Fazer backup consistente do SQLite, incluindo WAL/SHM quando aplicável.
2. Aplicar o ZIP incremental 7.14.0 sobre a 7.13.1.
3. Executar `npm run migrate`.
4. Não executar `npm install`/`npm ci`; não há dependência nova.
5. Reiniciar Node/PM2.
6. Fechar completamente e reabrir o PWA para ativar `acerttapay-static-v7.14.0-bankv1` e `acerttapay-runtime-v7.14.0-bankv1`.
7. Em `/pluggy`, usar **Verificar agora** nos Items existentes. Contas BANK descobertas ficam desativadas até o usuário selecionar **Ativar selecionadas**.

## Homologação da Conta Bancária V1

- confirmar que Items sem BANK não exibem ativação indevida;
- confirmar que Items com BANK mostram cada conta individualmente, nenhuma pré-selecionada;
- ativar uma conta e validar a carga histórica, saldo e extrato;
- validar **Visão geral**, **Fluxo** e **Contas bancárias** em Desktop e Mobile/PWA;
- validar **Contas hoje** em `/detalhamento`, separado de **Visão financeira do mês**;
- confirmar que, no telefone com conta ativa, a barra inferior mostra **Conta Bancária** e move **Resumo** para **Mais**;
- desativar a conta e confirmar que histórico não é apagado;
- validar que transferências próprias continuam no extrato, mas não inflam entradas/saídas analíticas;
- validar pagamento de fatura no extrato sem duplicá-lo no gasto consolidado combinado com cartões;
- manter o webhook em observação; o polling de 6 horas continua como fallback.

## Rollback

Reaplicar os arquivos da 7.13.1 e reiniciar. As tabelas `pluggy_bank_*` são aditivas e podem permanecer sem uso. Para rollback integral do schema e dos dados bancários importados, restaurar o backup SQLite anterior ao upgrade.
