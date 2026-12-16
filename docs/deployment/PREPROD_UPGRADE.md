# AcerttaPay 7.10.0 — upgrade consolidado de Pre-Prod

Referência atual: AcerttaPay 7.10.0 consolidado em 16/12/2026.

## Upgrade incremental 7.9.0 -> 7.10.0

1. Fazer backup consistente do SQLite e manter Produção intocada até homologação.
2. Aplicar o ZIP incremental 7.10.0 sobre a 7.9.0.
3. Executar **`npm run migrate`** para adicionar as preferências e o estado mínimo dos lembretes persistentes.
4. Reiniciar o processo Node/PM2 e fechar/reabrir o PWA para ativar `acerttapay-static-v7.10.0-attention1` e `acerttapay-runtime-v7.10.0-attention1`.
5. Validar `/detalhamento`: metadados de Entradas/Saídas e âncora de Pontos de atenção.
6. No Mobile/PWA, abrir **Mais → Aparência** e confirmar que o sheet Mais fecha antes do modal de tema.
7. Criar/manter uma possível duplicidade Pluggy aberta e confirmar aviso inicial + no máximo um lembrete diário no horário base.
8. Criar/importar uma compra sem pessoa e confirmar aviso inicial + no máximo um lembrete diário enquanto permanecer sem rateio.
9. Confirmar na Central de Mensagens que os seis novos textos podem ser personalizados sem deploy.

Sem `npm install`/`npm ci`, sem alteração de `.env` e sem rebuild de dependências.

## Rollback 7.10.0

A migration é aditiva e os novos campos/tabela podem permanecer sem uso. Para rollback do código, reaplicar os arquivos da **7.9.0**, reiniciar a aplicação e fechar/reabrir o PWA. Para rollback integral de banco, restaurar o backup feito antes da instalação.

---

# Histórico — AcerttaPay 7.9.0

Referência histórica: AcerttaPay 7.9.0 consolidado em 16/12/2026.

## Upgrade incremental 7.8.0 -> 7.9.0

1. Fazer backup consistente do SQLite e manter Produção intocada até homologação.
2. Aplicar o ZIP incremental 7.9.0 sobre a 7.8.0.
3. Não há migration nova na 7.9.0; se a origem já é 7.8.0, não é necessário executar `npm run migrate` por causa deste pacote.
4. Reiniciar o processo Node/PM2 e fechar/reabrir o PWA para ativar `acerttapay-static-v7.9.0-competence1` e `acerttapay-runtime-v7.9.0-competence1`.
5. Na reimportação limpa autorizada pelo usuário, validar primeiro Sam’s Club após fechamento, uma compra `POSTED` com `bill_id`, uma família parcelada e um `PAGAMENTO_FATURA`.
6. Confirmar que divergências/ambiguidades ficam para revisão e que `forecast_month` permanece apenas como evidência auditável.

Sem `npm install`/`npm ci`, sem alteração de `.env` e sem rebuild de dependências. O reset/zeramento Pluggy é uma operação separada deste ZIP e não é executado automaticamente.

## Histórico — Upgrade incremental 7.7.0 -> 7.8.0


1. Fazer backup consistente do SQLite e manter Produção intocada até homologação.
2. Aplicar o ZIP incremental 7.8.0 sobre a 7.7.0.
3. Executar `npm run migrate` para adicionar os campos de identidade das famílias parceladas.
4. Reiniciar o processo Node/PM2 e fechar/reabrir o PWA para ativar `acerttapay-static-v7.8.0-installments1` e `acerttapay-runtime-v7.8.0-installments1`.
5. Sincronizar/reconciliar os Items Pluggy em Pré-Produção e validar uma família `01/N … N/N`, uma família com diferença de centavos e um caso ambíguo.
6. Confirmar que rateios já existentes permanecem intactos e que a última parcela não abre a pergunta de propagação.

Sem `npm install`/`npm ci`, sem alteração de `.env` e sem rebuild de dependências.
## Histórico — Upgrade incremental 7.6.3 -> 7.7.0

1. Fazer o backup operacional habitual do código e do SQLite.
2. Aplicar o ZIP incremental 7.7.0 na raiz da aplicação. Não há migration, dependência nova ou alteração de `.env`.
3. Confirmar `package.json` e `package-lock.json` em **7.7.0** e reiniciar o processo Node/PM2.
4. Fechar completamente e reabrir o PWA para ativar `acerttapay-static-v7.7.0-monthnav1` e `acerttapay-runtime-v7.7.0-monthnav1`.
5. Homologar a navegação mensal em Desktop e Mobile/PWA: trocar o mês em uma tela mensal, navegar por outras seções e confirmar que o item Painel e os atalhos mensais preservam a competência.
6. Confirmar que somente a marca AcerttaPay redefine para o mês corrente e que Fechar/Abrir mês + Nova compra aparecem lado a lado no celular em retrato e paisagem.

## Rollback

A 7.9.0 não adiciona schema. Para rollback do código, reaplicar os arquivos da **7.8.0**, reiniciar a aplicação e fechar/reabrir o PWA. Se a homologação tiver sido feita após um reset/zeramento de dados Pluggy, restaurar dados somente pelo procedimento de backup/restauração escolhido para esse reset; o ZIP 7.9.0 não apaga dados por conta própria.
