# Continuidade - AcerttaPay 8.11.0

**Baseline:** pacote consolidado 8.10.2 reconstruído de ZIP completo 8.8.1 + incrementais 8.9.0/8.10.0/8.10.1/8.10.2, confirmado por versões e bytes. **Instalacao/homologacao 8.11.0:** pendentes na Pré-Produção; não inferir que o Gemini real já foi validado.

## Decisoes aprovadas

- Ampliar substancialmente consultas da Acertta no Gemini, priorizando capacidades reutilizáveis em vez de prompts pré-programados. Rótulos de navegação no Desktop e botão + do Mobile/PWA: **Acertta IA**; a identidade interna/nome do assistente permanece **Acertta**.
- Os módulos novos são somente leitura; SQL fixo e parametrizado em repositories, identidade do usuário autenticado no backend; o Gemini não recebe SQL, userId, chaves, credenciais bancárias ou acesso de escrita.
- Não reintroduzir Ollama. A limpeza do serviço do sistema operacional permanece **separada, opcional, com simulação prévia e confirmação específica**.

## Implementação

- `src/acertta/domainRepository.js`: consultas locais por usuário a transações/rateios, cartões, rede, contas e movimentações bancárias habilitadas, conexões/sincronizações Pluggy, notificações e importações. Não consulta contas pessoais de participantes externos.
- `src/acertta/domainTools.js`: declara e valida oito funções para o Gemini, com suboperações/filtros; reutiliza `financeControlService.monthView()` para recebimentos e despesas fixas/variáveis, respeitando fechamento/pausas e datas reais.
- `src/acertta/query.js`, `routes.js`, `service.js`: mantém as 14 operações financeiras anteriores e busca no manual; adiciona catálogo de domínio, evidências, limites por consulta, até seis chamadas de ferramenta em três rodadas e verificação de resposta antes de confirmar valores.
- `src/acertta/grounding.js` e `conversationContext.js`: herança de pessoa e período em perguntas como "compras dele"; não aceitar compras gerais como prova de compras de participante. "Dessas dez, quais parceladas" deve selecionar dez antes de filtrar por vínculo explícito de parcelamento.
- Mobile/desktop: somente novos rótulos de navegação, sem mudar rotas. Cache PWA atualizado. Não há migrations, novas dependências, alteração `.env`, banco ou configuração Gemini das faturas.

## Limites explícitos

- A ferramenta de pesquisa por participante só visualiza compras **registradas na conta autenticada** com uma atribuição dessa pessoa; não obtém compras privadas da conta do participante.
- Os saldos bancários são snapshots de sincronização, não posições em tempo real. Extratos são filtrados por conta habilitada; sem chaves, IDs remotos, dados de outros usuários ou conciliação nova.
- `somente_parceladas` usa vínculo `parent_txn_id` das transações existentes: parcelas importadas sem vínculo podem não ser reconhecidas. Reconciliar com a UI antes de afirmar ausência definitiva.
- Retornos são limitados; consultas entre vários meses restringem-se a 24. A cobertura depende das ferramentas realmente disponibilizadas: não inclui leitura de documentos completos, novas operações bancárias, execução de ações, acesso privado de terceiros, nem consulta aberta ao SQLite.
- Resposta do Gemini é validada localmente com mocks: não significa precisão garantida em dados reais, desempenho/cotas/privacy homologados ou equivalência com todas as telas existentes.

## Próximas verificações

1. Após instalar, validar perguntas encadeadas sobre acertos de João e compras *relacionadas aos rateios* dele, inclusive anos diferentes; comparar com `/summary` e `/month`.
2. Validar filtro de descrição/categoria/cartão, compra parcelada dentro das dez recentes, recebimentos e despesas no Controle Financeiro, extrato e status de Pluggy, com dois usuários distintos e permissão negada.
3. Verificar PWA 320/360/390 e Desktop >=1366, temas e atualização do cache. A escolha do Gemini, chave e cobrança permanecem sob controle do Admin.
4. Se houver lacunas de cobertura, investigar serviço/repositório real antes de criar novas consultas; não inventar campos, dados ou botões.

O script `scripts/install-preprod-8.11.0.sh` roda testes dirigidos e dois verificadores de Resumo antes de reiniciar o PM2. O rollback é reverter o commit para 8.10.2, reiniciar o PM2 e reabrir o PWA. Não há migração para reverter.
