# Continuidade 8.4.1 - desempenho /month

Baseline 8.4.0 homologada pelo usuario. Nesta etapa foi feita a primeira otimizacao de backend da /month: KPI dedicada, metadados de compras recebidas em lote e cartoes com visual enxuto. A interface ainda renderiza todas as linhas; nao prometer ganho absoluto de carregamento antes de medicao na Pre-Producao. O parametro `Server-Timing` no cabeçalho mede apenas parte do processamento de backend. Para leitura de contagens e plano de consulta, `scripts/diagnose-month-841.py`.

Proxima fase aprovada, **nao implementada**: paginação/carregamento progressivo em Desktop/Mobile/PWA, com regressões de seleção em lote, autosave, filtros, ordenação, fechamento, rateios, CSV e foco por notificação. Avaliar medições reais antes de alterar estrutura SQL ou adicionar indices. A 8.4.0 (fila background) tinha duas fases entregues; Fase 3 (importações e compartilhamentos em lote) ainda pendente.
