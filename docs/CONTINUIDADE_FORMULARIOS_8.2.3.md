# Continuidade AcerttaPay — 8.2.3

## Versões e homologação

- A **8.2.1** foi confirmada pelo usuário como 100% homologada para a nova função de Recebimentos / Despesas Fixas / Despesas Variáveis.
- A **8.2.2** migrou modais escolhidos para drawers Desktop e telas cheias Mobile, mas **não foi homologada integralmente**. Problemas identificados: contato abaixo da navegação, ações de reconciliação coladas, animações Mobile insuficientes.
- A **8.2.3** é o PATCH incremental que trata esses três pontos e precisa ser instalada e homologada. Não dizer que foi instalada ou homologada sem confirmação do usuário.
- Baseline para novos patches: localizar o **pacote COMPLETO CONSOLIDADO** mais recente e comparar `package.json`/lockfile. Este PATCH incremental não é baseline suficiente isoladamente.

## Escopo decidido pelo usuário

**Migrar no Desktop:** Nova compra em `/detalhamento`, `/geral` e `/month`; compra/participantes/rateio/categoria/mover/excluir em `/month`; contato/foto em `/people`; foto/recado/categorias/PIN/credenciais/webhook em `/settings`; instituições/contas em `/pluggy`; duplicidades em `/pluggy/import`; reconciliação em `/pluggy/compartilhamentos`; resumo por e-mail em `/geral`.

**Não migrar:** `/import`, `/admin` e edições inline, pesquisas e filtros. Preservar as regras e os dados financeiros já homologados.

**Mobile/PWA:** menus de seleção em bottom sheet de baixo para cima (referência vídeo `finest-mobile-demo-v2.mp4`); formulários completos em tela cheia com transição lateral, botão Voltar e mesmas ações do Desktop. Inclui novos formulários financeiros e editor de cartões. Mobile paisagem deve continuar Mobile quando `op-device-phone`.

## Implementação 8.2.3

- `public/form-sheet-v822.css` corrigiu z-index `#contactModal=10090`, `#profilePhotoCropModal=10095`; layout de ações no `[data-reconcile-modal]`, bottom-sheet do diálogo de opções e navegação mobile.
- `public/form-sheet-v823.js` é enhancement de interface: insere botão Voltar em formulários aprovados, preservando seus handlers originais. Nenhuma regra ou acesso a banco aqui.
- `public/finance-quick-add-v820.js/css` melhorou cabeçalho `+` e animação de fechamento sem alterar os quatro destinos.
- Cache PWA: `v8.2.3-mobile-sheets1`. Não há migration, npm install, alteração de `.env` ou rebuild de Tailwind.

## Testes e limites

Consulte `docs/releases/8.2.3.md`: 11 testes dirigidos passaram, QA de navegador fixture passou, suíte geral teve 892 aprovados, 145 falhas, 1 ignorado (3 falhas adicionais por testes da versão anterior fixados em 8.2.2). Sem teste autenticado real. Não interpretar static tests como homologação visual real.

## Próximos passos

1. Instalar PATCH 8.2.3 em Pré-Produção.
2. Homologar na aplicação real em claro/escuro, Mobile/PWA, Desktop e landscape, incluindo arquivos/fotos, menus, edições e segurança.
3. Se houver bugs, investigar na baseline completa instalada, preservar os componentes e evitar ajustes globais sem regressão.
4. Não alterar backend e dados por estética; para scripts destrutivos, aplicar dry-run e autorização específica.
