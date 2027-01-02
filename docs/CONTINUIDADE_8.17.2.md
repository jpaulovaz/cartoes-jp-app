# CONTINUIDADE — AcerttaPay 8.17.2

**Fonte de verdade:** pacote consolidado 8.17.1 recebido neste chat. **8.17.2 PATCH implementado, com ZIP incremental**, testes isolados e comparação de regressões. **Não declarar instalada/homologada** até confirmação do usuário. **8.18.0 descartada** (identificação física/virtual/adicional não implementada nesta linha de continuidade).

## Decisão autorizada

Aplicar animações discretas do vídeo de referência mantendo padrão global, em vez de alterar apenas um botão/tela. O usuário quer consistência transversal, UX clean, Mobile/PWA/Desktop, segurança e rollback simples. O efeito deve ser limitado, funcional e respeitar a ação real; sem artificializar carregamentos ou ampliar escopo financeiro.

## Mudanças de interface

- `public/ac-microinteractions-v8172.css` e `.js`: camada transversal dos botões, feedback e seleção com indicador deslizante. Inclui links `.btn` da administração e ações compactas. Mesmo estilo em botões criados via JS.
- Controles integrados com seletores **cards, bank-account, analytics e abas da instituição Pluggy**, cada qual preservando sua lógica ativa. Os botões não selecionados preservam os estilos originais; os indicadores não interceptam o toque.
- `settings-prototype.js`: somente após `response.ok && result.ok` mostra confirmação breve no botão; restaura o botão mesmo em erro/timeout.
- `pluggy-tabs.js`: placeholder após atraso real de 120ms, removido na resolução/cancelamento; não altera parâmetros, redirects ou conteúdo financeiro.
- `finance-quick-add-v820.js`: abertura e foco do PWA continuam. Sem nova ação e sem mudança de roteamento.
- `views/partials/header.ejs` e páginas standalones carregam assets novos. `sw.js` faz revisão de cache `8.17.2-interface`, e os assets correlatos app/analytics/cards/month têm revisões sincronizadas.

## Instalação e homologação

Sobre 8.17.1: aplicar incremental 8.17.2, revisar diff, commit/push, `git pull --ff-only`, `pm2 restart acerttapay --update-env`, fechar/reabrir o PWA. Sem `npm install`, `npm ci`, `npm run migrate`, `.env` ou banco; nenhum dado persistido alterado. Rollback: reverter o commit, reiniciar PM2, reabrir PWA.

Validar botões criados dinamicamente, modais e menus em todas as páginas, especialmente `/cards`, `/month`, `/summary`, `/analytics`, `/bank-account`, `/settings`, `/pluggy`, `/admin` e login; contrastes nos temas, foco por teclado, desabilitado, toque e viewport 320/360/390/1366, acessibilidade redução de movimento, requests lentos/cancelados Pluggy. A sincronização bancária real e formulários de alteração de dinheiro não foram testados no servidor.

## Testes executados

Testes novos **7/7**. UI geral **420 aprovados de 524 (104 falhas antigas, 0 ignorados)**; baseline 8.17.1 no mesmo ambiente **413 aprovados de 517 (104 falhas, 0 ignorados)**; nenhuma falha nominal nova. `verify:summary`, `verify:summary-ui`, `verify:import-edit` passaram; `verify:refactor`, `verify:deployment`, `verify:ui-theme` falharam por motivos idênticos na baseline. Chromium headless passou em 320/360/390/1366 para seletores e feedback e smoke de menu PWA em light/dark + reduced-motion. Instalação de dependências interrompida pelo limite do ambiente, logo suíte integral e renderização HTTP real não executadas. Não editar testes antigos para forçar verde.

## Pendências

1. Instalar 8.17.2 em Pré-Produção e homologar o comportamento nas rotas reais e PWA instalado, com os seis grupos de indicadores e retorno visual de botões semelhantes.
2. Conferir não sobreposição com animações próprias de modais/Sheets preexistentes, teclado, leitores de tela e comportamento em Galaxy/Android real.
3. Permanecem outras decisões prévias enfileiradas. **Não retomar identificação de cartão Pluggy 8.18.0 sem nova autorização explícita.**
