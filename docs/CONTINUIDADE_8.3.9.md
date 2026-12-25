# Continuidade — AcerttaPay 8.3.9, Pre-Producao

- Baseline exata: `cartoes-jp-app-correct-baseline.zip`, 8.3.8 (mudancas de sharing ja existentes).
- Mudanca 8.3.9: fila SQLite somente para primeira consulta e verificacao manual Pluggy; monitor na tela; `pdftotext` nao bloqueante; versao/cache PWA. A reconciliacao financeira L5 continua intacta.
- Respeitar estado Pluggy pausado e demais restricoes do documento `docs/CONTINUIDADE_8.3.8.md`. Nenhuma intervencao na projecao 168, compras 3349/3351/3779 ou rateios.
- Diferenca da tentativa anterior: reconhecer `PluggyApiError.safeCode` no erro de concorrencia. Teste regressivo incluso.
- Instalacao nao confirmada. Testar primeiro em Pre-Producao; nao empurrar a Producao sem homologacao.
- Proxima onda: instrumentar custos da reconciliacao em SQLite, avaliar divisao segura em worker ou otimizacao de consultas e outbox para avisos sem mover gravacoes financeiras criticas para fire-and-forget.
