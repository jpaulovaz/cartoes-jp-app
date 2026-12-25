# Continuidade — AcerttaPay 8.3.6 (Pré-Produção)

**Fonte de verdade:** pacote consolidado reconstruído a partir do ZIP completo 8.3.0 e incrementais 8.3.1 → 8.3.5. Baseline confirmada 8.3.5 em `package.json` + lockfile. SQLite é o motor em uso; MariaDB suspenso. Não presumir que 8.3.6 esteja instalada/homologada na Pré-Produção.

**Decisão visual aprovada:** indicadores semânticos com faixa e ícone em `/detalhamento`, `/geral`, `/summary`, `/month`, `/cards-overview` e `/analytics`; cards verdes originais sem faixa e apenas ícone branco; `/bank-account` só harmoniza superfícies, sem faixa. Card light branco, dark neutro. Preservar regras e valores. Código detalhado em `docs/releases/8.3.6.md`.

**Arquivos centrais:** `public/financial-indicators-v836.css`; `views/partials/financial-indicator-icon.ejs`; vistas KPI das seis páginas; `public/app.js` indicador dinâmico em Analytics; CSS originais de fundos; header condicionado à rota; cache versionado em `public/sw.js`. Teste novo em `tests/ui/v8-3-6-financial-indicators.test.js`.

**Testes comprovados:** 7/7 novo; UI 579 aprovados/164 falhas históricas (743 total), comparação nominal sem falhas novas vs. 8.3.5; outros 143 aprovados/10 falhas históricas (153 total), mesma baseline; Chromium fixture CSS 42/42. `npm test` completo excedeu limite, **não concluído**. Resumo e Resumo UI OK; verify:refactor/deployment/ui-theme/rebrand pendentes, já falhavam anteriormente. Nenhuma renderização EJS autenticada no servidor, homologação física pendente.

**Operação:** somente ZIP incremental 8.3.6 sobre 8.3.5, sem migration/dependências/.env; revisar diff/testar e reiniciar PM2 de Pré-Produção. Reabrir PWA para cache. Rollback restaurar 8.3.5 sem mexer no banco. Jamais aplicar essa linha Pré-Produção sobre o Laboratório MariaDB. Reconfirmar pacote completo consolidado mais atual antes de um novo chat ou novas implementações.
