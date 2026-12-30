# Continuidade 8.14.4

- Baseline: 8.14.3 completa reconstruída e validada por reaplicação incremental; package.json e package-lock.json coincidentes.
- Item ID remoto já substituído na Pré-Produção (operação completa registrada); esta atualização NÃO faz nova substituição, sincronização nem decisões financeiras.
- 8.14.4 adiciona revisão da reconexão em lote com sinalização de possíveis compras manuais; configurações de importação continuam pausadas até revisão e retomada explícita.
- Conferir em homologação as possíveis duplicidades que foram classificadas como “Sem correspondência antiga” na 8.14.3, verificar seleção total e confirmar somente lotes adequados.
- Não associar manualmente IDs de transações Pluggy a compras existentes sem validação de competência, parcelas, rateios e decisões; sinais iguais de valor/data não provam identidade.
- Rollback do código não deve reverter decisões já registradas. Não apagar a tabela de holds ou o histórico de troca.
