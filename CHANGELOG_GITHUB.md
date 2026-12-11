## AcerttaPay 5.0.3 - Correcao da interface e dos pagamentos locais

### Corrigido
- Restaurada a disposicao original do **Resumo mensal**: cartoes, fechamento, caixa das faturas, pagamentos por pessoa e matriz de distribuicao.
- Restaurada a estrutura original do **Detalhamento**, retirando apenas os blocos exclusivos dos Acertos entre usuarios.
- Recuperado o cadastro e a edicao automatica dos **pagamentos manuais por pessoa**, sem aprovacao ou confirmacao de outros usuarios.
- Corrigidos os totais de pagamentos, saldos pendentes e indicadores locais, preservando o controle de meses fechados.
- Restaurada a tabela `person_payments` e criado recuperador opcional, seguro e idempotente para pagamentos historicos do backup pre-5.0.0.
- Adicionados testes de regressao para o resumo visual e o calculo de pagamentos manuais.

### Preservado
Amizades, convites, rateios, faturas, compras, PIX e resumo por WhatsApp. Acertos e cobrancas sociais continuam descontinuados.

**Atualizacao incremental sobre 5.0.2.** A restauracao historica exige o backup anterior a 5.0.0; o ZIP nao contem dados pessoais. Homologar em pre-producao.
