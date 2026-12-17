# AcerttaPay 7.14.1 — upgrade de Pré-Produção

Referência atual: AcerttaPay 7.14.1 consolidado em 17/12/2026.

## Upgrade incremental 7.14.0 -> 7.14.1

1. Fazer backup consistente do SQLite, incluindo WAL/SHM quando aplicável.
2. Aplicar o ZIP incremental 7.14.1 sobre a 7.14.0.
3. Não executar `npm install`/`npm ci`; não há dependência nova.
4. Não há migration específica da 7.14.1. O schema bancário continua sendo o introduzido na 7.14.0.
5. Reiniciar Node/PM2.
6. Fechar completamente e reabrir o PWA para ativar `acerttapay-static-v7.14.1-bankui1` e `acerttapay-runtime-v7.14.1-bankui1`.

## Homologação da Conta Bancária 7.14.1

- confirmar que o seletor de competência da topbar/Mobile controla também **Conta Bancária**, sem seletor mensal dentro da página;
- confirmar que a troca de competência preserva a aba atual (**Visão geral**, **Fluxo** ou **Contas bancárias**);
- validar o layout aprovado das três abas em Desktop e Mobile/PWA;
- confirmar que contas, distribuição de saldo, maiores gastos e extrato usam o logo real da instituição, com fallback apenas quando necessário;
- validar que o extrato permanece agrupado por dia e preserva transferências próprias e pagamentos de fatura como movimentos visíveis;
- confirmar que transferências próprias continuam fora das métricas analíticas e que pagamentos de fatura não geram dupla contagem no consolidado com cartões;
- em um Item sem conta `BANK`, confirmar que nenhum card informativo de Conta Bancária é mostrado;
- em um Item com `BANK`, confirmar que o card é compacto e não exibe textos explicativos removidos;
- abrir o modal de ativação, marcar conta(s), usar **Ativar selecionadas** e confirmar que a tela permanece no mesmo Item Pluggy;
- validar claro/escuro e larguras 320/360/390 px e Desktop >=1366 px;
- confirmar que **Contas hoje** em `/detalhamento` permanece separado de **Visão financeira do mês**.

## Rollback

Reaplicar os arquivos da 7.14.0 e reiniciar. A 7.14.1 não altera o schema nem os dados bancários persistidos.
