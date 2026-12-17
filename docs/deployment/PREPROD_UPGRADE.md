# AcerttaPay 7.14.2 — upgrade de Pré-Produção

Referência atual: AcerttaPay 7.14.2 consolidado em 17/12/2026.

## Upgrade incremental 7.14.1 -> 7.14.2

1. Fazer backup consistente do SQLite, incluindo WAL/SHM quando aplicável.
2. Aplicar o ZIP incremental 7.14.2 sobre a 7.14.1.
3. Não executar `npm install`/`npm ci`; não há dependência nova.
4. Não há migration específica da 7.14.2.
5. Reiniciar Node/PM2.
6. Fechar completamente e reabrir o PWA para ativar `acerttapay-static-v7.14.2-bankfinance1` e `acerttapay-runtime-v7.14.2-bankfinance1`.

## Homologação da Conta Bancária 7.14.2

- confirmar que **Posição após cartões** = saldo atual das contas − cartões ainda em aberto + **Previsão de valores a receber**;
- confirmar que o aberto dos cartões respeita o `paid_cents` já registrado no `/summary`;
- confirmar que a previsão de recebimentos exclui o perfil `self` e desconta `paid_cents` já registrado por pessoa;
- validar que pagamento acima do total não produz aberto negativo;
- confirmar que **Cartões x entradas** considera o total geral dos cartões da competência;
- validar o horário `Atualizado DD/MM às HH:MM` ao lado do banco, proveniente da última atualização Pluggy da instituição;
- validar o picklist de contas no extrato com o componente padrão, logo institucional e final da conta;
- validar claro/escuro, 320/360/390 px e Desktop >=1366 px;
- confirmar que os fluxos 7.14.1 de competência global, logos, modal Pluggy e opt-in BANK permanecem inalterados.

## Rollback

Reaplicar os arquivos da 7.14.1 e reiniciar. A 7.14.2 não altera schema nem dados bancários persistidos.
