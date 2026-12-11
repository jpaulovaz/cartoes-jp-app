## AcerttaPay 5.1.1 - Modal de edição simplificado

### Alterado
- Removidos os quadros informativos de cima e de baixo dos modais de edição de compras.
- Retirados os textos redundantes sobre tipo de compra, valor, mês, cartão e alcance da edição.
- Cabeçalho do editor simplificado para **Editar compra**.
- Mantidos os campos de compra, botões, validações e mensagens de erro.

### Preservado
- Edição individual de parcelas importadas e reconhecimento na reimportação.
- Confirmação do alcance para edição de compras manuais parceladas.
- Escolha de alcance da distribuição por pessoa.
- Bloqueio de competências fechadas.
- Resumo, detalhamento, amizades, PIX, WhatsApp e demais funções existentes.

### Verificado
- Verificação estrutural do aplicativo e da interface.
- Testes de edição de importadas e gravação isolada em SQLite.
- Testes de resumo, pagamentos e tema visual.

Sem novas dependências ou migração de banco. Atualização incremental da versão 5.1.0.
