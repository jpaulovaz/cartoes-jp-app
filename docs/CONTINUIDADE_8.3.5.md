# Continuidade — AcerttaPay 8.3.5, Pré-Produção

**Fontes:** ZIP completo 8.3.0 disponibilizado neste chat + incrementais 8.3.1, 8.3.2, 8.3.3 e 8.3.4, `package.json`/lock conferidos. Baseline 8.3.4. SQLite continua o único motor operacional; migração MariaDB suspensa.

**Escopo aprovado e implementado:** nove ajustes de recorrências, permanência da página ao cadastrar compra, radio/UX clean da exclusão de parcela, grid de participantes, modal de Nova Compra Desktop compartilhado nas três páginas, bandeiras também no PWA, editor no mesmo visual, fundo claro global e textos removidos na exclusão. Detalhes em `docs/releases/8.3.5.md`.

**Arquitetura:** `views/partials/manual-purchase-desktop.ejs` substitui duplicatas em `/month`, `/detalhamento`, `home`. O modal PWA em `views/partials/mobile-global-purchase.ejs` permanece exclusivo. CSS apenas de apresentação em `public/purchase-unified-v835.css`; cores base em `public/rebrand.css`. `server.runtime.js` apenas amplia metadados autorizados de cartões no endpoint `/txn/manual/options` e aplica retorno interno seguro no POST. O fluxo de salvar JSON no Mobile/PWA é intocado. `views/month.ejs` contém modal de exclusão clean, opção nativa de parcela e editor com estilo compartilhado, sem alterar `submitDelete` nem mecanismos financeiros.

**Atenção:** risco principal é CSS global do fundo e condições de modal/drawer; inspecionar Desktop ≥1366, telas 320/360/390 e tablets, além de claro/escuro. Validar renderização autenticada após instalação. Reabrir PWA depois de atualizar SW. Sem migration e sem novas dependências. Entregar incremental sem `.env`, bases de dados, sessões, caches, uploads, node_modules, segredos.

**Status esperado:** entregue localmente, Pré-Produção ainda precisa instalação e homologação do usuário. Se novo chat, pedir o pacote COMPLETO CONSOLIDADO mais recente para baseline. Nunca tomar Laboratório/MariaDB como origem.

## Testes, limites e validacao

Candidata 8.3.5: `npm test` 1.141 (960 aprovados, 180 falhas historicas, 1 ignorado). Baseline 8.3.4: 1.134 (953 aprovados, 180 falhas historicas, 1 ignorado). Nenhuma falha nominal adicional. Testes novos 7/7. Verificadores de Summary/Summary UI aprovados; deployment/refactor/theme/rebrand mantem pendencias de baseline (incluindo introspeccao antiga que procura campos inline nas views).

QA visual em fixture sintetica Chromium com Desktop claro/escuro, tablet paisagem e PWA 320/360/390. Ainda precisa inspecionar EJS autenticado e navegacao/edicao/exclusao em Pre-Producao. Instalada/homologada: NAO comprovadas. Nao executar MariaDB; SQLite preservado, sem migration neste PATCH.
