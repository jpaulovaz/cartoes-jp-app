# AcerttaPay 5.1.0 — Edição de compras importadas

### Novidades
- Compras importadas por CSV ou PDF agora podem ser editadas pelo editor existente.
- Para compras importadas, valor, data, descrição, cartão, categoria e competência afetam apenas o lançamento selecionado, sem propagar para outras parcelas.
- A origem original é preservada para reconhecer reimportações da mesma fatura e manter correções feitas manualmente.
- Parcelas futuras projetadas com diferenças de centavos passam a aparecer como possíveis coincidências na revisão da importação, sem sobrescrita automática.

### Preservado
- Pergunta sobre atribuir a compra por pessoa apenas no mês ou também nos próximos.
- Comportamento das compras manuais, pagamentos por pessoa e bloqueio de competências fechadas.
- Layout original de Resumo, Detalhamento e controles de compras.
- PIX, WhatsApp, amizades e todas as funções não envolvidas nesta mudança.

### Técnico
- Nova versão: 5.1.0 (minor).
- Sem migração de banco e sem novas dependências.
- Verificadores de identidade de importação, edição mensal e regressão da interface incluídos.
