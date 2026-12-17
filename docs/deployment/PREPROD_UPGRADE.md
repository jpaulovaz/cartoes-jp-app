# AcerttaPay 7.14.3 — upgrade de Pré-Produção

Referência atual: AcerttaPay 7.14.3 consolidado em 17/12/2026.

## Upgrade incremental 7.14.2 -> 7.14.3

1. Fazer backup consistente do SQLite, incluindo WAL/SHM quando aplicável.
2. Aplicar o ZIP incremental 7.14.3 sobre a 7.14.2.
3. Não é necessário `npm install` ou `npm ci`.
4. Não há migration específica da 7.14.3.
5. Reiniciar Node/PM2.
6. Fechar completamente e reabrir o PWA para ativar `acerttapay-static-v7.14.3-bankscope1` e `acerttapay-runtime-v7.14.3-bankscope1`.

## Homologação Conta Bancária 7.14.3

- Confirmar nomes de bancos em capitalização de nome próprio.
- Confirmar **Atualizado até DD/MM às HH:MM** na distribuição e na aba Contas bancárias.
- Confirmar saldo final da posição alinhado à direita.
- Confirmar ícones dos quatro KPIs centralizados em Desktop e Mobile/PWA.
- Abrir o seletor multiconta; verificar logos, nomes e finais das contas.
- Selecionar duas de três contas e validar que saldos, entradas/saídas, distribuição, fluxo, categorias, maiores gastos e extrato refletem somente as duas.
- Trocar entre Visão geral, Fluxo e Contas bancárias e confirmar que a seleção permanece.
- Trocar a competência e confirmar que a seleção permanece.
- Sair do módulo pelo menu e voltar; confirmar retorno ao escopo de todas as contas.
- Confirmar que cartões em aberto e previsão de valores a receber continuam globais à competência.

## Rollback

Reaplicar os arquivos da 7.14.2 e reiniciar. A 7.14.3 não altera schema nem dados persistidos.
