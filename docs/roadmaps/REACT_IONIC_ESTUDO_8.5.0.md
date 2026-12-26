# Estudo inicial — React e Ionic no AcerttaPay

**Situação:** estudo arquitetural iniciado após homologação 8.4.5; nenhum framework instalado e nenhuma migração aprovada. Objetivo: reduzir custo futuro de manutenção e melhorar a interação Desktop/PWA/iOS/Android **sem perder as regras financeiras, fluidez atual e rollback simples**.

## Inventário inicial da baseline 8.4.5

- Backend Express, templates EJS, serviços/repositórios JavaScript e SQLite; sem bundler de frontend configurado no `package.json`.
- Cerca de 30 templates de página no topo de `views/`, 22 arquivos JavaScript diretamente em `public/`, 185 arquivos JavaScript em `src/` e testes UI existentes. Estes números são contagem de arquivos, não estimativa de esforço migratório.
- Muitas interfaces têm DOM e eventos manuais: `/month` com lista progressiva, filtros e autosave; formulários e rateios; `app.js` global; Central de Notificações; Pluggy e compartilhamentos. Importante identificar quem é dono de cada estado e cada listener antes de converter componentes.
- Pontos sensíveis: versões/caches Service Worker, cookies de sessão, CSRF, respostas JSON, permissões, seleção múltipla, competência, autosave, rascunhos, atualizações financeiras imediatas.

## Alternativas estudadas

| Opção | Benefícios | Riscos/custos |
| --- | --- | --- |
| Continuar EJS + JS organizado | Sem custo de build/dependências, preserva investimento e desempenho já obtido. | Estado de UI e gestos complexos continuam exigindo infraestrutura própria. |
| React por componente (ilhas) | Gestão de estado/componentes reutilizáveis; migração incremental mantendo servidor EJS. | Duas formas de controlar DOM na transição, bundler Vite, CSS e testes duplicados enquanto coexistirem. |
| Ionic Core Web Components sem React | `ion-modal` com breakpoints e `canDismiss`, controles móveis prontos, evita conversão imediata de páginas. | Precisa adaptar estrutura de modais e `ion-content`, tema e eventos de abertura/fechamento; não é plug-and-play no DOM atual. |
| React + Ionic por rota | Ecossistema de componentes e gesto mais padronizado com estado declarativo. | Refatoração grande de EJS, roteamento, sessão/CSRF, telas financeiras e estilos; maior superfície de regressão. |
| Capacitor posteriormente | App nas lojas, acesso a APIs do dispositivo. | Requer diretório de assets compilados e `index.html`; o EJS dinâmico autenticado de hoje exigiria separar frontend e APIs. Não resolve performance nem gestos por si só. |

Fontes oficiais consultadas em 26/12/2026:
- https://react.dev/learn/add-react-to-an-existing-project
- https://ionicframework.com/docs/intro/cdn
- https://ionicframework.com/docs/api/modal
- https://capacitorjs.com/docs/getting-started

## Estratégia recomendada — antecipar preparação sem migração imediata

**1. Inventário e fronteiras:** mapear rotas, formulários, dependências diretas do DOM, validações, permissões e serviço que persiste cada operação. Definir contratos HTTP/JSON e eventos por domínio; continuar usando Express/services/repositories/SQLite como fonte da verdade. Identificar quem controla título, modal, filtros, estado local e autosave.

**2. Prova de conceito controlada em Laboratório:** escolher uma interface não destrutiva e representativa (ex.: um seletor/filtro com lista). Comparar JS atual, React isolado e Ionic Core (sem React) em relação a tempo de interação, bytes transferidos, memória, acessibilidade, tema, teclado, scroll, PWA offline e testes. Não usar dados reais nem considerar Laboratório como baseline.

**3. Decisão técnica após medições:** se React trouxer benefícios comprovados, montar build Vite de componentes isolados montados em contêineres EJS, com versões nos assets e testes de estados. Se Ionic Core ganhar nos gestos, adotar pontualmente e sem React. React + Ionic só se a migração gradual provar ser sustentável.

**4. Migração por domínio (somente se aprovada):** priorizar páginas independentes; preservar URLs, autenticação, CSRF, API/serviços financeiros e PWA. Não reescrever tudo de uma vez e não eliminar o caminho antigo antes da homologação em Pré-Produção. Manter rollback por página/flag e testes de equivalência.

## Critérios de aprovação antes de migrar

- Comparação com baseline atual **medida**, sem pressupor React mais rápido.
- Equivalência financeira: centavos, parcelas, competência, rateios, permissões e compartilhamentos, importação Pluggy, duplicidades, mês fechado.
- UX: Desktop >= 1366 px, Android 320/360/390 px, tablet retrato/paisagem, iOS PWA, claro/escuro, teclado, leitores de tela, gestos e foco.
- PWA: service worker, cache, offline, deep links, sessão, atualização de versão e assets.
- Segurança/operabilidade: nenhum segredo no frontend; validar no backend; sem migrações destrutivas; build, deploy e rollback automatizáveis.

## Conclusão preliminar

É melhor **iniciar o estudo e organizar os limites entre frontend e backend desde já** do que esperar uma eventual complexidade maior; isso não significa que seja melhor executar imediatamente uma reescrita total. Recomenda-se uma POC limitada, com métricas e um novo ponto de aprovação, enquanto o AcerttaPay atual continua evoluindo de forma compatível.
