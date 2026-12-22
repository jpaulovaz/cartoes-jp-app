# Continuidade — AcerttaPay 8.2.4

## Status e baseline

- Funcionalidade financeira Recebimentos/Despesas Fixas/Despesas Variáveis: **100% homologada pelo usuário na 8.2.1**.
- 8.2.2 e 8.2.3: migração global de modais, com defeitos visuais relatados pelo usuário; **não assumir homologação integral**.
- 8.2.3 tinha Desktop drawers à direita e Mobile/PWA menus de escolha que sobem, mas **formulários completos ainda entravam da direita**, inclusive financeiros. Usuário relatou que migração vertical não surtira efeito.
- **8.2.4:** PATCH incremental entregue, **não confirmado instalado nem homologado**. Baseline para futuros patches: exigir o pacote COMPLETO CONSOLIDADO mais recente, comparar package.json/lockfile, README, migrations e testes. Não usar laboratório/incremental sozinho como baseline.

## Decisão aprovada

- **Desktop**: formulários preenchíveis aprovados como drawers sobrepostos à direita.
- **Mobile/PWA**: todos esses formulários, incluindo Recebimentos/Despesas/Cartões, passam a entrar **verticalmente de baixo para cima**, como Nova compra e a referência `finest-mobile-demo-v2.mp4`. O retorno sai para baixo. Menus de escolha também são bottom sheets.
- Preservar `/import`, `/admin`, edições inline, pesquisa e filtros; não modificar negócio, bancário, SQLite ou Pluggy por mudança visual.
- O usuário aprovou implantar patches após aprovar o escopo, sem pedir outra autorização para apenas gerar o pacote. Operações destrutivas continuam exigindo autorização específica.

## Implementação técnica 8.2.4

- `public/form-sheet-v822.css`: keyframes `ap-form-sheet-mobile-enter` e `ap-form-sheet-mobile-exit` agora usam eixo Y. Desktop continua com `ap-form-sheet-enter` (X).
- Seletores Mobile específicos para `#ac-finance-drawer .ac-finance-drawer` e `[data-wallet-overlay] .ap-wallet-drawer` prevalecem sobre CSS de módulo carregado depois. Abrange `body.op-device-phone` em paisagem, `prefers-reduced-motion` e `op-global-purchase__sheet`.
- `views/partials/header.ejs` atualiza URLs versionadas; `public/sw.js` incrementa cache `v8.2.4-mobile-vertical1`.
- `package.json` / lockfile atualizados; README/ release/teste de regressão adicionados.

## Validação e limitações

Novos testes 9/9, navegador Chromium 178 verificações no total com fixtures isoladas, sem erros JS. Suíte geral 899 aprovados, 147 falhas, 1 ignorado (baseline 8.2.3: 892 aprovados, 145 falhas, 1 ignorado). Duas falhas adicionais devem-se a expectativas literais da versão anterior em testes de 8.2.3; verificar testes individualmente, sem alterar para ficar verde. `verify:refactor`, `verify:deployment`, `verify:ui-theme` falham por expectativas antigas. Não afirmar homologação em instalação real.

## Próxima atividade

Instalar 8.2.4 na Pré-Produção, reiniciar PM2, fechar e reabrir PWA, homologar **animação na abertura de TODOS os formulários** em claro/escuro, Desktop/Mobile/PWA, paisagem, teclado, rolagem, botão Voltar/Cancelar, especialmente financeiros e contatos. Se houver divergências, investigar CSS computado e a rota na baseline consolidada, não presumir somente problema de cache.
