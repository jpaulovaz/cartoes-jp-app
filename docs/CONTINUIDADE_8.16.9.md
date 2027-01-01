# Continuidade — AcerttaPay 8.16.9

**Baseline:** 8.16.8 consolidada e conferida (`package.json`/lockfile 8.16.8). **Patch aprovado:** reformulação de e-mails transacionais após aprovação de conceitos visuais de resumo financeiro, boas-vindas e teste. Não confundir implementação e testes locais com instalação/homologação no servidor do usuário.

## Fontes e contratos preservados

- Templates HTML: `src/emailLayout.js` (novo, camada visual reutilizável), `src/emailTemplates.js` (mensagens editáveis), `src/emailMonthlySummaryTemplates.js` (resumo). Conteúdo de boas-vindas/teste resolve `email.admin_access.welcome` e `email.admin_access.test` pelo catálogo e suas personalizações persistidas; campos e assuntos administrativos continuam aplicados. Pré-cabeçalho e versão texto puro mantidos.
- Camada financeira: `src/services/monthlyEmailSummary.service.js` consulta `financeControlService.monthView(userId, year, month)` **sob o usuário autenticado, no mês selecionado**. Recebimentos do mês = `summary.receipts.total`; despesas pendentes = `summary.fixed.pending + summary.variables.pending`, centavos inteiros validados. A apresentação não recalcula regras, compromissos pausados/encerrados/quitados, mês fechado ou valores de cartão. Controles Financeiros são independentes de faturas conforme regra confirmada pelo usuário.
- A perspectiva própria do resumo continua derivada de `analyticsCharts.kpis.totalSpentCents` e `totalRemainingCardsCents`. Totais/pagos de cartões permanecem derivados de `cardsPanel` e **não devem ser somados à parte pessoal** como se fossem despesas adicionais. `personPanel` exibe **distribuição atribuída**, não recebimento.
- Mesma injeção de `financeControlService` em chamadas síncronas de `registerMonthlyEmailSummaryRoutes` e no `registerBackgroundHandlers` (fila `monthly_email`). `src/repositories/monthlyEmailSummary.repository.js`, logs, tentativas, destinatário self-only, auditoria e SMTP existentes preservados.
- `attachments.transactionsCsv` **não é mais implicitamente verdadeiro**. Marcação opt-in explícita no modal e no backend; reabertura do modal restaura os defaults (`defaultChecked`). Download/anexo quando explicitamente marcado preservado.
- O modal de seleção chama “Categorias e histórico”; não inventar a análise de maior estabelecimento. Banco/Open Finance não foram agregados à mensagem. Links de CTA aceitam apenas http/https; texto/atributos dinâmicos HTML escapados.
- Três famílias de e-mails, não significa converter push ou notificação Pluggy em novos e-mails. **Nenhum endpoint, migration, SMTP, segredo, tabela ou dependência npm** mudou.

## Identidade/UX

- Paleta alinhada ao app: verde principal `#066c5d`, destaque `#078c78`, texto `#142128`, fundo `#f3f7f5` e bordas neutras.
- Largura máxima 600 px, tabelas de apresentação, CSS essencial inline, dois painéis na visão Desktop quando suportados; empilhamento no Mobile via media query, hierarquia simples sem JS, gradiente, `flex` nem `grid`. Clientes de e-mail podem ignorar estilos e bloquear imagens; marca ainda aparece via texto alternativo/fallback.
- Logo `public/logo.png` referenciado por HTTPS/HTTP absoluto derivado do domínio do link do app; imagens não são necessárias para entender os números. Revisar visual em Gmail/Outlook/SOGo e modo escuro reais antes de homologar.
- Corpo/assunto personalizado das mensagens de boas-vindas/teste preservado. Texto personalizado não deve ser removido nem reescrito automaticamente. Pré-header oculto e versão texto continuam presentes. Layout não incorpora dados de servidor SMTP na mensagem de teste.

## Instalação, validação, continuidade

- ZIP incremental sobre 8.16.8, Git commit/push, `git pull --ff-only`, confirmar `package.json` + lockfile 8.16.9, `pm2 restart acerttapay --update-env`, fechar/reabrir PWA para atualizar `app.js`/SW.
- Sem migration, npm novo, `.env` ou rebuild. Rollback Git + restart + limpeza de cache antigo se necessário; mensagens já enviadas permanecem entregues.
- Testes novos: `tests/email/v8-16-9-templates.test.js` (conteúdo, finanças, segurança, CSV, paths real/background, catálogo, sem libs externas) e ajuste do contrato legado `tests/finance/v8-1-5-retirement.test.js` para o novo layout sem eliminar a verificação de finanças aposentadas.
- **Homologação pendente:** testar envio real de resumo e boas-vindas/teste após instalar em Pré-Produção, em Gmail/SOGo/Outlook, Desktop/Mobile, temas claro/escuro, imagens habilitadas/bloqueadas; checar as informações nos cartões e no Controle Financeiro com dados reais.
- Mailcow e Brevo foram restaurados externamente e homologados pelo usuário em 01/01/2027; este PATCH não os reconfigura. Investigação de desempenho 8.16.6 permanece arquivada em `docs/PERFORMANCE_CONCORRENCIA_CONTINUIDADE.md`, sem mexer nas flags.

**Testes finais:** baseline 8.16.8 = 1.216/1.091 aprovados/124 falhas/1 ignorado; 8.16.9 = 1.225/1.100 aprovados/124 falhas/1 ignorado; 0 novas falhas por nome. Grupos: 9/9 novos e-mails, 25/25 performance, 23/23 compartilhamentos, 17/17 financeiro. Verificadores `summary`, `summary-ui` e `import-edit` passaram; legados `refactor`, `deployment`, `ui-theme` e `import-edit-route` continuam falhando. Chromium headless não iniciou; sem QA visual automatizada.

**Status:** implementado e testado localmente. Não marcar instalado/homologado antes do teste do usuário.
