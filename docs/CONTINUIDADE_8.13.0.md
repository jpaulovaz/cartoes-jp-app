# Continuidade — AcerttaPay 8.13.0

Baseline: 8.12.1 completa, `package.json`/lockfile confirmados. Implementação aprovada em `/analytics`:

1. Seletor múltiplo de participantes compacto no cabeçalho. Inicializa em **Você** em abertura normal, combina `allocations.share_cents` dos selecionados, e opção exclusiva **Todas as compras** considera cada compra integral uma única vez. A seleção afeta Visão geral, Gastos e Cartões e usa AJAX com escopo autenticado.
2. Aba Fluxo pessoal, sem seletor visível, preserva a seleção ao retornar. Resultado mensal = recebimentos do Controle Financeiro − despesas efetivamente pagas − pagamento de faturas por competência. Os compromissos não quitados exibem faturas + despesas fixas + despesas variáveis, sem duplicar compras.
3. Fonte e limitações são explicadas na tela: NÃO é saldo bancário e cartões não são distribuídos por data real de pagamento. Meses fechados, cartões sintéticos de compartilhamento, centavos e permissões preservados.

Arquivos principais: `src/services/analyticsSelection.service.js`, `src/services/analyticsFlow.service.js`, `src/services/financeControl.service.js`, `src/repositories/summary.repository.js`, `src/services/summary.service.js`, `src/controllers/summary.controller.js`, `server.runtime.js`, `views/analytics.ejs`, `views/partials/header.ejs`, `public/app.js`, `public/analytics-v813.css`, `public/sw.js`, testes 8.13.

Sem migração, novas dependências ou modificações em .env. Aplicar ZIP incremental sobre 8.12.1; remover instalador anterior via `git rm scripts/install-preprod-8.12.1.sh`, usar `sh scripts/install-preprod-8.13.0.sh [--dry-run]`. Fechar/reabrir o PWA depois. Detalhes e critérios em `docs/releases/8.13.0.md`.

**Pendente de homologação**: comparar Totais de usuário vs. Resumo e Compras para compras com e sem divisão, participantes removidos, múltiplos cartões, parcelas e devoluções; conferir faturas quitadas/abertas em meses fechados, Controle Financeiro datas efetivas e scroll PWA claro/escuro. Não afirmar Produção sem confirmação.
