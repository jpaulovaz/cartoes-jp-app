# LEIA PRIMEIRO — Continuidade do Novo Controle Financeiro

**Em 22/12/2026, versão de desenvolvimento preparada: AcerttaPay 8.2.0 incremental, baseada em 8.1.5.** O usuário **aprovou o protótipo visual e autorizou preparar o pacote**, mas não confirmou instalação/homologação da 8.2.0. Não confundir **entregue, instalada, testada, homologada e Produção**.

## 1. Contexto

- 8.1.4 substituiu Tailwind CDN por CSS estático, desempenho de `/month` melhorou. A investigação adicional de layout foi encerrada, sem 8.1.5 de performance.
- 8.1.5 retirou controle antigo Entradas e Saídas, preservando anotações e fechamento mensal. Limpeza de dados antiga ficou **separada e sem execução confirmada**.
- Após análise de vídeo/imagens do Finest Financeiro, definiu-se novo controle de **Recebimentos, Despesas Fixas e Despesas Variáveis**. O usuário aprovou o protótipo navegável, depois pediu enxugar a linguagem sem termos técnicos ou tutoriais nos formulários.
- 8.2.0 introduz nova implementação **sem reintroduzir** o módulo antigo e **sem tocar em `/bank-account`**.

## 2. Decisões aprovadas (não reabrir sem razão)

- Três cards lado a lado com mesma altura no Desktop (15 registros/página por card); Mobile empilhados, sem `+ Novo` neles. Botão global `+` escolhe Compra / Recebimento / Despesa Fixa / Despesa Variável.
- Drawer de edição como `/cards`. Textos breves, termos do usuário (nunca “competência” na UI). Botão para cadastro no canto superior direito dos cards Desktop. Status verde Ativa/vermelho Pausada, sem blocos informativos longos.
- Recebimentos individuais: valor e data efetiva; repetir nomes permitido, sem fonte fixa ou previsão. Campo banco só se usuário tiver conta Pluggy disponível, referência sem impacto em saldos ou extratos.
- Despesas Variáveis: pontuais, não se repetem; valor, vencimento completo, categoria, Pendente/Paga e data real ao pagar.
- Despesas Fixas: recorrentes (mesmo com reajustes mensais), dia do mês, duração até encerrar ou por X meses corridos; mês curto usa último dia, pausa suspende cobranças sem ampliar o prazo; pagamento realizado conserva o mês. Reativação no mês escolhido. Encerramento preserva meses anteriores. Sem lançamento isolado zero ou exclusão de um único mês da recorrência.
- Editar valor só mês ou mês + seguintes; demais dados do mês em diante; não alterar histórico anterior nem pagamentos. Quando pausa/encerramento for solicitado em mês pago, efetivar no seguinte.
- Mês fechado **não recebe alterações financeiras**. Em pagamento com data em mês diferente, ambos os meses precisam estar abertos. Pagamento é integral, sem parcelamento parcial.
- Todos usam catálogo existente de categorias das compras. Outras áreas, cálculos de cartão, Pluggy e `/bank-account` preservados.

## 3. Arquivos e instruções

- **Fonte principal:** pacote CONSOLIDADO 8.1.5 + PATCH 8.2.0 para análise da implementação; não desenvolver exclusivamente com docs ou ZIP do protótipo.
- Detalhes completos: `docs/features/novo-controle-financeiro.md`.
- Instalação, testes e rollback: `docs/releases/8.2.0.md`.
- Componentes: `src/db/financeControlV820.js`, repository/service/controller/routes próprios, `views/partials/finance-control-v820.ejs`, `public/finance-control-v820.{js,css}`, `public/finance-quick-add-v820.{js,css}`.
- Migration precisa ser executada `npm run migrate` na Pré-Produção, depois reiniciar Node/PM2 e reabrir PWA.

## 4. Confirmações e pendências

- Não assumir que PATCH 8.2.0 foi instalado ou que banco antigo foi limpo; confirmar com logs, versão do pacote consolidado e decisão de operação destrutiva separada.
- O pacote foi validado por testes dirigidos e interface isolada; não houve suíte completa com dependências nem homologação de operações reais. Verificadores históricos desatualizados seguem com falhas; relatórios descrevem isso.
- Aguardam discussão específica: integrar novos dados a indicadores globais Saldo Previsto / Total Comprometido, gráficos da aba Fluxo de `/analytics`, e vínculo analítico com contas Pluggy. Não alterar esses cálculos por conta própria.
- Futuro refinamento visual de todo aplicativo inspirado no Finest é um objetivo **separado**, não implícito nesta versão.
- Segurança: operações destrutivas sempre dry-run inicial, backup SQLite WAL consistente, confirmação e relatório. Sem `.env`, dados reais ou uploads no ZIP incremental.
