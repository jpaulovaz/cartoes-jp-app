# Continuidade — AcerttaPay 8.2.5 / Formulários

## Baseline e situação

- A última versão técnica disponível nesta etapa é **8.2.5**, gerada como PATCH incremental sobre baseline 8.2.4 consolidada. **Ainda não instalada/homologada** na Pré-Produção; verificar com o usuário antes de definir nova baseline.
- A função financeira nova 8.2.1 foi homologada 100% pelo usuário. As migrações visuais de 8.2.2 a 8.2.4 ficaram pendentes de homologação porque a aparência Mobile/PWA divergiu da referência.
- A exigência de continuidade é encontrar o pacote COMPLETO CONSOLIDADO mais recente, conferir `package.json`, lockfile, README, migrations, scripts e testes. Não usar um PATCH isolado como baseline.

## Pedido visual que motivou a 8.2.5

- **Desktop:** modais preenchíveis aprovados devem abrir em painel à direita, como Controle Financeiro e `/cards`.
- **Mobile/PWA:** não basta entrar de baixo para cima; cada formulário deve **parecer e funcionar como o formulário Nova compra exclusivo do PWA**, cuja tela é um painel inferior com cantos arredondados, altura conforme conteúdo, fundo sobreposto, campos e tipografia compactos, cabeçalho único com X e transição suave. O usuário autorizou criar adaptações exclusivas por formulário se necessário, mas sem duplicar regras de negócio.
- As imagens do usuário comparavam Nova compra PWA vs. Editar compra que parecia tela Desktop ampliada com barra extra Voltar e Cancelar.
- **Exceções aprovadas:** não mexer em `/import`, `/admin`, edições inline, pesquisas e filtros. Não reabrir essas decisões sem razão.

## Implementação técnica 8.2.5

- `public/form-sheet-v822.css`: Mobile/PWA bottom-sheet de altura automática e radius 24 px; 320/360/390 px, tema claro/escuro, paisagem, safe-area e teclado/rolagem; Desktop preserva 495–820 px à direita. Campos 43 px e ações 46 px.
- `public/form-sheet-v823.js`: classes `ap-pwa-sheet`, `ap-pwa-heading`, `ap-pwa-close` e `data-ap-pwa-kind`; usa o X **original** e seus handlers; remove barra duplicada Voltar; anima saída e dispara `target.click()` no botão original, sem salvar. `MutationObserver` para formulários dinâmicos de `/month`.
- `views/partials/header.ejs` carrega CSS e JS com `?v=8.2.5`; `public/sw.js` gira cache `v8.2.5-pwa-native-forms1`.
- `package.json` e `package-lock.json`: 8.2.5. Não há migration, npm install ou Tailwind.
- As regras financeiras homologadas, cálculos, contas bancárias, categorias e Pluggy permanecem inalterados.

## Testes e limites honestos

- Novos testes: 13 aprovados. QA Chromium com 24 cenários isolados, 0 erros JS e nenhum overflow horizontal; fechamento original testado em Editar compra. `verify:summary` e `verify:summary-ui` aprovados.
- Suíte geral 8.2.5: 901 aprovados, 158 falhas, 1 ignorado; baseline 8.2.4: 899 aprovados, 147 falhas, 1 ignorado. As 11 falhas novas são testes da UI anterior com expectativas opostas ao novo visual, como a barra Voltar extra, e checagens de versão/cache; sem alteração desses testes.
- `verify:refactor`, `verify:deployment`, `verify:ui-theme` ainda falham por premissas/expectativas históricas. **Não afirmar testes gerais verdes ou homologação do PWA real.**

## Próxima etapa

Instalar PATCH 8.2.5 **apenas sobre 8.2.4 consolidada**, reiniciar PM2 e reabrir o PWA. Homologar Nova compra vs. Editar compra, contatos, Configurações, Pluggy, duplicidade/reconciliação e financeiro/cartões em tema claro/escuro e tamanhos 320/360/390, telefone paisagem, Desktop. Testar fechamento, scroll, teclado, foco, salvamento e retorno de dados. Registrar divergências por rota, confirmar CSS computado; evitar empilhar `!important`.

## Itens separados, não incluídos em 8.2.5

Os arquivos `DELETE_FILES_*.txt` na raiz foram identificados como candidatos a limpeza; `DELETE_FILES_7.0.0.txt` ainda é referenciado por verificadores/scripts. Houve sugestão de remoção planejada, **não aprovada para este pacote**. Não excluir sem aprovação e revisão.
