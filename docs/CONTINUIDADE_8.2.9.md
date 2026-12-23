# Continuidade - AcerttaPay 8.2.9

**Baseline de saída:** 8.2.9, construída sobre o pacote completo 8.2.8; **instalação e homologação não confirmadas**. Estado: ZIP incremental final e release notes em `docs/releases/8.2.9.md`.

P01 foi implementado: avisos 3 dias antes/no dia, apenas despesas fixas e variáveis pendentes, com tabela/coluna aditivas e scheduler em `server.runtime.js`; exige `npm run migrate`. P03/P04/P05/P06/P07 modificam somente o visual e a navegação acordados. P08 corrige rolagem externa do seletor de rateios no PWA em CSS, não modifica a lógica financeira.

**P02 continua pendente:** o assistente tem aprovação para reescrever as mensagens com linguagem profissional, mas **deve solicitar o CSV/MD A001-A239 preenchido** para as decisões de manter/remover antes de implementar P02. Este PATCH 8.2.9 não incluiu P02 a pedido do usuário.

Fluxo para retomada: verificar pacote completo consolidado instalado e versão, confirmar ambiente, homologar P08 no Android real ao escolher duas ou mais pessoas e alternar Partes iguais/Valor definido, confirmar envio/salvamento e centavos; testar alertas na Central/push e a migration no banco da Pré-Produção. Não presumir sucesso real por testes isolados.

Verificação desta entrega: 10/10 testes novos; Chromium 12/12 para P08, 4/4 Fluxo, 3 tamanhos Ferramentas; suíte geral 926 aprovados/175 falhas/1 ignorado; verificadores históricos ainda falham. Revisar `docs/releases/8.2.9.md` para detalhes.
