# Mapa de navegação verificado — AcerttaPay 8.7.0

**Uso:** oferecer links internos quando o usuário pedir como executar uma ação. A rota é um destino de interface, **não um padrão de pergunta nem uma permissão de acesso**. O backend deverá verificar autenticação e acesso antes da navegação.

| Seção | Rota interna | Visibilidade / finalidade |
|---|---|---|
| Painel | `/` | Página inicial autenticada; pode redirecionar conforme contexto. |
| Visão Mensal | `/geral` | Visão consolidada dos meses/cartões. |
| Meu Detalhamento | `/detalhamento/AAAA/MM` | Indicadores, contas, recebimentos e despesas. |
| Compras | `/month/AAAA/MM` | Compras, filtros, rateios, edição, seleção múltipla e CSV. |
| Resumo | `/summary/AAAA/MM` | Faturas, acertos, pagamentos por pessoa. |
| Cartões e faturas | `/cards-overview/AAAA/MM` | Situação das faturas de cada cartão. |
| Gerenciar cartões | `/cards` | Cadastro/edição de cartões locais. |
| Análises | `/analytics/AAAA/MM` | Gastos, cartões, categorias, tendências e fluxo. |
| Conta Bancária | `/bank-account/AAAA/MM` | Somente se módulo e acesso habilitados. |
| Minha Rede | `/people` | Pessoas, contatos e vínculos. |
| Open Finance | `/pluggy` | Instituições e conexões autorizadas. |
| Instituição Pluggy | `/pluggy/items/:itemId` | ID deve vir de link autorizado, nunca do texto livre. |
| Transações Pluggy | `/pluggy/items/:itemId/transacoes` | Consulta contextual de transações da instituição. |
| Importação Pluggy | `/pluggy/items/:itemId/importacao` | Revisão e decisões de importação. |
| Diagnóstico Pluggy | `/pluggy/items/:itemId/diagnostico` | Tela técnica, não orientar usuário comum sem necessidade. |
| Importar fatura | `/import` | Condicionado ao direito de importar. |
| Compartilhar resumo | `/share/AAAA/MM/:personId` | Gerar por link da própria interface com pessoa autorizada. |
| Resumo por WhatsApp | `/whatsapp/AAAA/MM/:personId` | Gerar por link da própria interface. |
| Notificações | `/notifications` | Central autenticada; abertura contextual de cada aviso. |
| Configurações | `/settings` | Perfil, categorias, alertas e segurança. |
| Configurações de alertas | `/settings#alerts` | Preferências de avisos. |
| Administração | `/admin` | Somente administradores autorizados. |
| Mensagens administrativas | `/admin/messages` | Somente permissão administrativa. |
| Acertta | `/acertta` | Conversas e ajuda financeira da própria conta. |

**Placeholders:** `AAAA` = ano de quatro dígitos; `MM` = mês (1–12); `:personId` e `:itemId` só podem ser utilizados quando o servidor já forneceu um identificador autorizado. Nunca construir um endereço com identificador imaginado pelo modelo.

## Localização dos controles por dispositivo

- **Desktop:** barra lateral, navegação mensal no cabeçalho, ações específicas dentro de cada página.
- **Mobile/PWA:** barra inferior; botão `+` com ações rápidas de compra, recebimento, despesas e Acertta; `Mais` para áreas secundárias; sino para notificações.
- **Funcionalidade indisponível ou bloqueada:** não orientar o usuário a burlar permissões por link direto.

## Fontes de verificação

- `views/partials/header.ejs` — navegação Desktop, links e permissões.
- `views/partials/footer.ejs` — navegação Mobile/PWA e menu Mais.
- `public/finance-quick-add-v820.js` — botão + e ações rápidas.
- `src/routes/summary.routes.js`, `src/routes/cards.routes.js`, `src/routes/people.routes.js`, `src/routes/import.routes.js`, `src/routes/bankAccounts.routes.js`, `src/routes/socialShare.routes.js`, `src/routes/adminCore.routes.js` — rotas e restrições.
- `server.runtime.js` — página inicial, Compras e Detalhamento.
- `src/acertta/routes.js` — assistente.
