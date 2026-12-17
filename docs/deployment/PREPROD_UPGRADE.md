# AcerttaPay 7.14.5 — upgrade de Pré-Produção

Referência atual: AcerttaPay 7.14.5, partindo diretamente da baseline consolidada 7.14.3. A 7.14.4 de snapshots foi descartada e não deve ser instalada.

## Upgrade incremental 7.14.3 -> 7.14.5

1. Fazer backup consistente do SQLite, incluindo WAL/SHM quando aplicável.
2. Aplicar o ZIP incremental 7.14.5 sobre a 7.14.3.
3. Não é necessário `npm install` ou `npm ci`.
4. Não há migration específica da 7.14.5.
5. Reiniciar Node/PM2.
6. Fechar completamente e reabrir o PWA para ativar `acerttapay-static-v7.14.5-flowui1` e `acerttapay-runtime-v7.14.5-flowui1`.

## Homologação

- Validar Conta Bancária em mês passado e mês atual; confirmar que o próximo mês não é navegável.
- Confirmar **Saldo atual**, **Entradas**, **Saídas** e **Fluxo líquido**.
- Confirmar que um débito `PENDING` dentro dos próximos 30 dias aparece em **Despesas futuras**, inclusive atravessando a virada do mês, sem alterar os KPIs.
- Confirmar o seletor multiconta em todos os agregados bancários.
- Validar Mobile/PWA em 320, 360 e 390 px, claro/escuro e paisagem.
- Validar títulos externos aos cards em Conta Bancária e `/import`.
- Validar `/people` com quatro contatos por linha no Desktop e ações no menu.
- Em `/month`, abrir a troca de categoria perto do rodapé do modal e confirmar que o listbox não cobre **Guardar categoria / Cancelar**.

## Rollback

Reaplicar os arquivos da 7.14.3 e reiniciar. A 7.14.5 não altera schema nem dados persistidos.
