# Continuidade AcerttaPay 8.4.4

Baseline: 8.4.3. Regressão identificada pelo usuário na seleção de participantes: cartões da 8.4.3 ficaram grandes (2 colunas) e o modal saltava após marcar pessoas. Correção de grade e rolagem, sem alterações de rateio.

Cadastro de compra usa confirmação do backend em `/txn/manual`; Desktop passou a usar POST JSON como o PWA. Após confirmação de compra na `/month`, atualiza primeira janela progressiva e três KPIs por GET `/month/:year/:month/refresh`. IDs de parcelas e competências retornados pelo backend. Sem tarefas em fila para a gravação financeira. Preserva filtros, assinatura de cursor e contexto do usuário.

Etapa 3 de ações em lote assíncronas permanece pendente e não foi incluída. A homologação visual e de fluxo autenticado continua dependente de Pré-Produção.
