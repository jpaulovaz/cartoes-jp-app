# AcerttaPay — Novo Controle Financeiro

**Contrato funcional aprovado em 22/12/2026.** Versão proposta de implementação: **8.2.0**, a partir da baseline consolidada **8.1.5**. A versão ainda necessita homologação em Pré-Produção. Estas regras NÃO substituem compras, cartões ou o banco Pluggy.

## 1. Interface e linguagem

- `/detalhamento` mantém suas demais áreas. Na área do controle financeiro entram **três cards**: **Recebimentos**, **Despesas Fixas** e **Despesas Variáveis**.
- Desktop (largura suficiente): cards **lado a lado, mesma altura**, determinada pelo maior conteúdo visível. Cada card possui indicadores e lista próprios, botão **+ Novo** no cabeçalho, e paginação **15 registros por página**. Indicadores sempre somam o mês inteiro, não apenas a página visível.
- Mobile/PWA: cards empilhados, sem botão Novo individual. Botão `+` global apresenta **Nova compra**, **Novo recebimento**, **Nova despesa fixa**, **Nova despesa variável**. Nova compra preserva o fluxo preexistente.
- Formulários abrem no **painel lateral direito** no padrão de edição de `/cards` (tela adaptada no celular). Não criar novas páginas no menu.
- Linguagem **clean**: apenas rótulos, estados e mensagens necessários; não inserir tutoriais nos formulários. Não usar a palavra técnica **“competência”** na interface; usar **mês**, **este mês**, **próximos meses**, **mês fechado**.
- Estado da recorrência no formulário: apenas **Status** verde **Ativa** ou vermelho **Pausada**, além dos botões **Pausar / Reativar / Encerrar**.
- Tema claro/escuro; fundo limpo, divisões discretas, inspiração visual Finest sem copiar a identidade do concorrente.

## 2. Recebimentos

- Cada recebimento é um lançamento **individual** com descrição, valor positivo e **data efetiva** (nunca futura). Pode haver vários com a mesma descrição e datas diferentes no mesmo mês.
- **Sem previsão nem recorrência ou fonte permanente**. Só existe após cadastro.
- Categoria utiliza o mesmo catálogo de categorias das compras, escopo do usuário.
- Banco opcional aparece somente quando o usuário tem **conta bancária Pluggy ativa**. É uma referência informativa; **não cria transação nem altera saldo**, histórico ou `/bank-account`. Poderá alimentar gráficos futuros mediante nova aprovação.
- Permitir editar e excluir com confirmação quando os meses envolvidos estiverem abertos.

## 3. Despesas Variáveis

- **Avulsas/esporádicas**, sem recorrência. Não confundir com conta mensal de valor variável (ex.: luz continua como **Despesa Fixa**).
- Descrição, valor positivo, **data completa de vencimento**, categoria do catálogo de compras e observação opcional.
- Estado **Pendente/Paga**, pagamento integral, **data efetiva de pagamento** distinta do vencimento; sem pagamento parcial.
- Permitir desfazer pagamento, editar e excluir com confirmação quando os meses afetados estiverem abertos.

## 4. Despesas Fixas

- Compromissos repetidos mensalmente, ainda que seu **valor possa mudar** em determinado mês.
- Cadastro: descrição, valor inicial, **dia do mês** (1–31), categoria, observação, mês inicial e duração **por X meses de calendário** ou **até encerrar**. Não apresentar a alternativa redundante “parcelas”.
- Dia 29/30/31 inexistente em mês curto é ajustado **somente naquela ocorrência** para o último dia real; a configuração original fica preservada (inclui fevereiro de anos bissextos).
- Reajuste de valor: **Só este mês** ou **Este mês e os próximos**. Nome, categoria, dia e prazo editados deste mês em diante, preservando passado. Pagamento anterior não deve ser reescrito; caso conflite, bloquear com mensagem clara.
- Início em mês passado: permitido apenas se todos os meses afetados e encerrados na operação estiverem abertos; informar quais meses estão fechados.
- **Pausar** no mês selecionado impede cobranças nesse mês e nos seguintes até reativar. Se o mês já está **Pago**, iniciar a pausa no mês seguinte. **Reativar** retorna cobrança no mês selecionado. Pausas não ampliam X meses de calendário.
- **Encerrar** definitivamente: se mês selecionado estiver pago, conservar esse mês e encerrar a partir do próximo; caso contrário encerrar a partir do selecionado; sempre preservar pagamentos e histórico anterior.
- Não excluir somente uma ocorrência mensal nem usar valor zero como substituição da pausa.
- Pagamento integral: marcar Paga/Pendente, registrar data efetiva (sugerir **hoje**, editável), manter vencimento e mês da despesa. Histórico da despesa permanece no mês original; gráfico de caixa futuro poderá agrupar pela data real de pagamento.

## 5. Fechamento mensal e integridade

- **Mês fechado não sofre alteração financeira**, inclusive valores, datas, situação de pagamento, criação/exclusão e projeções afetadas por recorrências.
- Se despesa pertence a um mês e pagamento aconteceu em outro, **ambos devem estar abertos** para inclusão ou correção, mesmo se o mês da despesa for anterior.
- Pagamento/desfazimento não modifica valor ou vencimento de forma implícita; competências antigas (termo técnico apenas em código) preservadas.
- Persistir valores em **centavos inteiros**, escopo por `user_id`, transações SQLite e validação no backend (não apenas JavaScript).
- Não repetir gravação financeira automaticamente após perda de resposta. Desativar botão durante a operação, mostrar erro e permitir correção.

## 6. Indicadores

- Card **Recebimentos**: soma recebida no mês, quantidade e maior recebimento.
- Card **Despesas Fixas**: total de cobranças não pausadas no mês, total pago e pendente.
- Card **Despesas Variáveis**: total das despesas cadastradas no mês, total pago e pendente.
- Totais dos cards incluem **todos** os registros do mês, independentemente de paginação. Despesa Pausada permanece visível para gestão, mas não gera cobrança nem soma pendência.
- Não inventar saldos globais: indicadores de “Saldo previsto” / “Total comprometido” ainda sem contrato aprovado seguem indisponíveis (`—`), sem zeros falsos.
- `/analytics` continua com indicadores antigos de Fluxo indisponíveis até especificação própria. `/bank-account` não deve ser alterado.

## 7. Estrutura da versão 8.2.0 (implementada para teste, não homologada)

- Migration idempotente: `src/db/financeControlV820.js` cria **novas tabelas `fin_v2_*`** e não limpa tabelas legadas.
- `src/services/financeControl.service.js`: validação e regras. `src/repositories/financeControl.repository.js`: SQL; rotas/controladores próprios `/finance-control` com autenticação e token CSRF da sessão.
- `views/partials/finance-control-v820.ejs` e `public/finance-control-v820.{css,js}`: cards, listas e formulário lateral.
- `public/finance-quick-add-v820.{css,js}`: seleção do `+` Mobile, mantendo Nova compra.
- `npm run migrate` **necessário**. Nenhuma dependência de npm nova. Reabrir PWA para atualizar Service Worker.
- Os campos financeiro-bancários são opcionais e **somente leitura** para contas Pluggy.

## 8. Pendências que NÃO devem ser inventadas

- Homologação funcional em Pré-Produção, operações reais, temas/dispositivos físicos e análise de logs.
- Regra de utilização dos novos dados no saldo global, futuros gráficos de `/analytics` ou conciliação com extratos Pluggy.
- Limpeza efetiva das tabelas antigas em Pré-Produção: procedimento da **8.1.5**, dry-run/backup e confirmação própria; **não acontece neste pacote**.
- A migration impõe limite operacional provisório de **240 meses** para duração; avaliar produto se houver necessidade maior.

## 9. Alertas de vencimento (PATCH 8.2.9)

- Despesas Fixas e Variáveis **pendentes**: notificar 3 dias antes e no vencimento, respeitando as preferências do usuário.
- Ignorar pagas, pausadas, encerradas e meses fechados; não gerar alertas retroativos. Dedup por despesa, ocorrência, vencimento e etapa.
- Central de Notificações usa link com mês/ID; push depende da infraestrutura já configurada. O sistema não muda os valores, datas ou status do controle financeiro.
- Migration aditiva idempotente `src/db/financeDueAlertV829.js`; requer `npm run migrate` antes de iniciar 8.2.9. Homologação real em Pré-Produção pendente.
