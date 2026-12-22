# Continuidade — Novo Controle Financeiro 8.2.1

Leitura inicial para retomada do projeto AcerttaPay: localizar e confirmar **o pacote COMPLETO CONSOLIDADO mais recente** antes de qualquer modificação. A entrega 8.2.1 deste chat é **incremental sobre a 8.2.0 consolidada**, não substitui o pacote completo. Não desenvolver apenas com este documento.

## Estado e homologações

- **8.1.5:** retirada do módulo antigo de Entradas e Saídas, preservação de componentes compartilhados e procedimento separado de limpeza do SQLite.
- **8.2.0:** novo controle financeiro em `/detalhamento`, com Recebimentos, Despesas Fixas e Variáveis. Usuário confirmou **100% homologação funcional** em Pré-Produção, após lançar antigos valores.
- **8.2.1:** PATCH de correções de interface, reconexão dos indicadores e Fluxo de `/analytics`, implementado e parcialmente testado. **Ainda NÃO homologado** pelo usuário no servidor instalado.

## Regras aprovadas que não devem mudar

- Recebimentos: valores e datas reais, lançamentos independentes, sem previsão/recorrência, categorias das compras, conta Pluggy apenas opcional e informativa.
- Despesas Variáveis: avulsas; valor e vencimento específicos; pagamento integral com data efetiva; excluir somente se mês aberto.
- Despesas Fixas: compromissos mensais, dia do mês 1–31 (se necessário usar último dia real), duração por X meses corridos ou até encerrar, pausa/reativação sem extensão do prazo, preservar meses já pagos e histórico, edição somente mês selecionado ou a partir do mês selecionado conforme o campo. Mês fechado bloqueia alteração financeira; se pagamento cai em outro mês, ambos precisam estar abertos.
- Pagar não admite parcial; pagamento real tem data independente do vencimento. Valor zero não substitui pausa.
- Não usar a palavra técnica “competência” na UI. Linguagem curta, clean, sem mensagens didáticas.
- Três cards em uma única linha no Desktop, **mesma altura do maior card**, cada um com lista e paginação própria (15 por página), subtítulo curto, botão `+ Novo` no cabeçalho; Mobile empilhados, criação via `+` global com escolha entre compra/recebimento/despesa fixa/despesa variável; formulários laterais como `/cards`.
- `/bank-account`, serviços de bancos e Pluggy não devem ser modificados neste trabalho.

## 8.2.1 — Escopo

- Moeda com máscara, datas digitáveis/coláveis/calendário, `op-rich-select`, Cancelar funcionando e spinner/contexto de processamento.
- Corrigir coluna Ações de Despesas Variáveis e espaço do valor, inclusive `R$ 99.999,99`, sem quebra de linha. Mudar as cores dos cards, drawer e menu `+` para os tokens visuais normais, tema escuro em Desktop e Mobile.
- `/detalhamento`: saldo previsto e total comprometido calculados com recebimentos, despesas e a parte nos cartões.
- `/analytics` Fluxo: recebidos/pagos pela data real e pendências à parte. Não incluir obrigações pendentes no dinheiro efetivamente pago.
- Nenhuma alteração no esquema financeiro nem recálculo de cartões/Pluggy.

## Verificações feitas

- 8 testes 8.2.1 e 11 de regressão 8.2.0 passaram.
- Suíte geral 873/1016 aprovados, 142 falhas antigas, 1 ignorado. Nenhuma falha nova comparada à 8.2.0, duas antigas resolvidas.
- Chromium isolado: 1366, 390, 320 px; cores, colunas e interações verificadas, mas **sem servidor real**. Ver documentação `docs/releases/8.2.1.md`.

## Pendências antes da próxima evolução

1. Aplicar o ZIP incremental 8.2.1 sobre a **8.2.0 consolidada**, verificar versão e Git, testar em Pré-Produção e obter homologação explícita do usuário.
2. Validar especialmente tema escuro dos novos cards/drawer/menu, botão Cancelar, moeda, datas por colagem, rich selects, botões Processando, saldos e Fluxo de 12 meses.
3. Caso qualquer resultado financeiro divirja, investigar registros, consultas e centavos, sem alterar regras por estética.
4. Não promover a Produção sem homologação. A limpeza destrutiva do modelo anterior exige procedimento próprio e autorização específica se ainda pendente.
