## AcerttaPay 8.15.1 — Feedback e reativacao de consultas Pluggy (Pre-Producao)

PATCH de UX sobre **8.15.0**: a Importacao da instituicao reconectada informa quando as consultas estiverem pausadas e oferece **Reativar consultas**, com confirmacao explicita pelo endpoint existente; configuracoes bloqueadas nao sao gravadas parcialmente. O botao de pausar/retomar exibira somente spinner dentro do controle de 40 px (sem a palavra Processando invadir cards vizinhos). O link **Ver lancamentos para conferir** mostra estado Consultando... e resultado visivel mesmo quando a lista estiver vazia. Nenhuma nova fila de reconexao, nenhuma importacao automatica forcada, nenhuma alteracao de compras, competencias, parcelas, rateios ou dados Pluggy. Sem migration ou nova dependencia. Atualiza cache PWA. Instalacao: `sh scripts/install-preprod-8.15.1.sh --dry-run` seguido de `--execute` apos conferencia; ver `docs/releases/8.15.1.md`.


## AcerttaPay 8.14.3 — Modal de substituição Pluggy

PATCH de interface que separa o histórico de operações anteriores da nova validação de Item ID, corrige respostas fora de ordem, respeita a expiração de cinco minutos do token e impede uma segunda confirmação em caso de conexão perdida. Operações pendentes continuam bloqueando mudanças concorrentes. Cache do JS/CSS e Service Worker atualizado. **Não altera SQLite, migrations ou regras financeiras** nesta versão. Detalhes e homologação: `docs/releases/8.14.3.md` e `docs/CONTINUIDADE_8.14.3.md`.

## AcerttaPay 8.14.2 - Correcao SQLITE_BUSY_SNAPSHOT na troca Pluggy (Pre-Producao)

- Corrige o erro real de 30/12/2026: a operacao da 8.14.1 validou a nova conexao, concluiu o backup, mas falhou na etapa `committing` com `SQLITE_BUSY_SNAPSHOT`. O Item remoto antigo foi mantido e nao houve historico de substituicao.
- Causa confirmada por teste com duas conexoes SQLite em WAL: `db.transaction()` da 8.14.1 usa transacao DEFERRED e le o snapshot antes da primeira escrita; uma escrita concorrente invalida a promocao para escritor. `commit()` agora usa `BEGIN IMMEDIATE` via `transaction.immediate()`, reservando a escrita antes das leituras, com validacao do hash e rollback inalterados. A conexao dedicada do worker usa `busy_timeout=15000` para concorrencia transitoria; conflitos prolongados continuam falhando com seguranca.
- Teste de concorrencia regressivo: falha sobre 8.14.1 e passa na 8.14.2. Sem mudancas de regras financeiras, migration, EJS, JS/CSS visual, cache PWA, dependencia npm ou `.env`. O worker e a UI de progresso da 8.14.1 foram mantidos.
- Instalacao: `sh scripts/install-preprod-8.14.2.sh --dry-run` e, apos revisar, `--execute`. Instalador gera backup SQLite consistente, verifica a integridade e reinicia o PM2. A instalacao nao troca o Item ID; usuario faz nova validacao e confirmacao manual, mantendo o auto-sync pausado para revisao.
- Ver `docs/releases/8.14.2.md` e `docs/CONTINUIDADE_8.14.2.md`. Implementado e testado localmente; homologacao com Pluggy real pendente.

## AcerttaPay 8.14.1 - Substituicao de Item ID controlada (Pre-Producao)

- Corrige o fluxo da 8.14.0: o POST de confirmacao apenas registra uma operacao autenticada com CSRF/token em SQLite e responde HTTP 202; uma Worker Thread independente executa a revalidacao Pluggy, backup SQLite consistente e commit atomico.
- Acompanhar o andamento pelo modal do lapis (consultas GET somente para o proprietario). A operacao persiste no servidor mesmo apos fechar a pagina ou perder a resposta do SWAG. Uma reinicializacao marca a operacao nao concluida como interrompida; sucesso apos commit e recuperado pelo ponteiro remoto e historico auditavel.
- Nova migration aditiva `src/pluggy/schema-v8141.js`, tabela de operacoes, trava de simultaneidade por Item e impedimento de snapshot enquanto substitui. Nova marcacao obrigatoria mais visivel, responsiva e acessivel.
- Compras, parcelas, rateios, projecoes, IDs locais e regras financeiras permanecem como na 8.14.0. Nenhuma substituicao de Item e executada ao instalar o pacote.
- Instalar apenas apos validar o diff e executar `sh scripts/install-preprod-8.14.1.sh --dry-run`; `--execute` cria backup WAL, executa `npm run migrate`, confere integridade e reinicia PM2. Node 20 e suportado; nenhuma nova dependencia ou `.env`.
- Pre-Producao e homologacao obrigatorias; estado implementado/testado localmente nao equivale a homologado. Ver `docs/releases/8.14.1.md`.

## AcerttaPay 8.14.0 — Reconexão segura de Item ID Pluggy (Pré-Produção)

MINOR sobre a baseline **8.13.2**: ao recriar um Item na mesma instituição, o AcerttaPay aceita mudanças de IDs remotos de contas/cartões, transações e faturas mediante conferência de identidade e correspondências únicas. **Item e IDs locais permanecem imutáveis**; a migration aditiva guarda aliases, registros históricos, exceções sob revisão e auditoria. Compras, parcelas, rateios, meses fechados e compartilhamentos não são regravados pela substituição. Lançamentos ambíguos e históricos reaparecidos são isolados antes da importação; novos lançamentos posteriores à troca continuam elegíveis após revisão e reativação explícita. Eventos atrasados de Items desativados não recriam conexões antigas. A conta bancária desativada não é reativada silenciosamente.

**A sincronização/importação financeira fica pausada após a troca**, inclusive em “Verificar agora”; o usuário revisa as pendências no modal do lápis e só depois reativa o agendamento. É obrigatório `npm run migrate` após **backup SQLite consistente**, reiniciar o PM2 e reabrir o PWA. Nenhuma troca real é executada durante a instalação. Requer `package.json`/lockfile `8.14.0`; sem nova dependência e sem `.env` novo. Instalação: `sh scripts/install-preprod-8.14.0.sh --dry-run` e, após revisão, `sh scripts/install-preprod-8.14.0.sh`. Documentação: `docs/releases/8.14.0.md`, `docs/CONTINUIDADE_8.14.0.md`. **Pendente de instalação/homologação na Pré-Produção.**

## AcerttaPay 8.13.2 — Fluxo compacto e evolução mensal legível (Pré-Produção)

PATCH exclusivamente na aba **Análises → Fluxo**. A tela usa uma faixa compacta com **Diferença estimada do mês**, Recebido, **Cartões · meus gastos** e **Despesas previstas**. A evolução passa a ocupar a largura da seção com alternância entre 6 e 12 meses, e as despesas pendentes (fixas/variáveis) ficam em uma linha compacta. Histórico completo preservado em detalhes recolhidos. A soma integral das faturas de terceiros não aparece na visão pessoal; mantém-se disponível nas áreas próprias de Cartões e Resumo.

A diferença estimada considera recebimentos do Controle Financeiro por data efetiva menos gastos do titular nas faturas por competência menos despesas pagas por data efetiva e despesas ainda pendentes do mês. É uma **estimativa de planejamento**, não saldo bancário ou fluxo de caixa realizado. Cálculo anterior da 8.13.1 preservado internamente para regressão; não há alteração em compras, valores, pagamentos, dados ou schema. Detalhes: `docs/releases/8.13.2.md` e `docs/CONTINUIDADE_8.13.2.md`. **Instalação e homologação na Pré-Produção pendentes.**

## AcerttaPay 8.13.1 — Fluxo pessoal corrigido (Pré-Produção)

PATCH de `/analytics` sobre 8.13.0: **Resultado pessoal** = recebimentos do Controle Financeiro (datas efetivas) − despesas pagas do Controle Financeiro (datas efetivas) − valores das compras atribuídos a **Você** pela competência da fatura. Não subtrai mais as faturas integrais. Pagamentos integrais ao banco e acertos registrados de pessoas aparecem separadamente como informativos, sem duplicação. Compromissos em aberto mantêm o total de faturas a pagar (devido ao banco), despesas fixas e variáveis; a tela identifica esses escopos. Gráfico/áreas ajustados para aproximar o conceito aprovado. Sem mudanças no banco ou nas transações e pagamentos. Arquivos e instruções: `docs/releases/8.13.1.md` e `docs/CONTINUIDADE_8.13.1.md`. **Instalação e homologação pendentes.**

## AcerttaPay 8.13.0 — Análises por participantes e Fluxo consolidado (Pré-Produção)

MINOR da rota `/analytics`, sobre baseline **8.12.1**: seletor múltiplo compacto no cabeçalho; abre sempre em **Você**, pode combinar pessoas ou mostrar **Todas as compras** (valor integral de cada compra uma vez). Seletor oculto somente na aba Fluxo, reaparecendo com a seleção anterior nas demais abas. Alteração por `fetch` atualiza exclusivamente as análises afetadas, preservando a aba, a posição da página e os filtros de categoria. O servidor valida cada participante contra os registros da conta autenticada. O filtro é exclusivo para Análises; ao abrir Compras, somente o filtro individual pode ser transportado à tela `/month` (que não possui filtro múltiplo).

Fluxo pessoal: resultado = recebimentos efetivamente registrados no Controle Financeiro − despesas pagas por data efetiva − pagamentos de faturas por competência, sem somar novamente as compras. Compromissos em aberto = faturas de cartões locais ainda não quitadas + despesas fixas/variáveis pendentes no mês selecionado. Os gráficos mensais mostram resultado positivo/negativo; a tabela preserva valores e explicita a origem. **Não é saldo bancário nem fluxo de caixa por data estrita**, pois os pagamentos de cartão são contabilizados na competência da fatura. Não entram automaticamente pagamentos entre pessoas; cartões sintéticos recebidos por compartilhamento são excluídos do pagamento consolidado.

Sem migração, novas dependências, mudanças nos contratos de pagamentos ou dados. Assets e service worker versionados. Testes dirigidos: `node --test tests/finance/v8-13-analytics-participants-flow.test.js tests/finance/v8-2-1-flow.test.js` (a segunda exige as dependências da aplicação). Homologação visual e com dados financeiros reais pendente na Pré-Produção. Documentação: `docs/releases/8.13.0.md` e `docs/CONTINUIDADE_8.13.0.md`.

## AcerttaPay 8.12.1 — Compras do mês sem recarga completa (Pré-Produção)

PATCH de interface da rota `/month` sobre a versão **8.12.0**. Operações individuais e em lote de categoria, participantes, edição, movimentação e exclusão, além de envio, contestação, reenvio e gerenciamento das recorrências, passam a atualizar as compras e os indicadores financeiros em segundo plano na página, preservando filtros, rolagem e compras já carregadas. O servidor confirma cada gravação antes de atualizar a lista; não há cálculo financeiro no navegador. A funcionalidade de cadastro manual já assíncrona reutiliza a mesma reconciliação.

A rota autenticada `/month/:year/:month/refresh` aceita `visible_count` entre 1 e 2000 (normalizado para no mínimo 40), retorna linhas HTML com as mesmas regras de filtro, assinatura e KPIs originais. Se houver falha no refresh depois de um POST confirmado, a compra continua salva e a interface informa que a lista precisa de atualização manual, sem refazer o POST. Formulários tradicionais mantêm fallback para recarga quando JavaScript não está disponível. Nenhuma migration, `.env` ou nova dependência npm é necessária. Feche e reabra o PWA para atualizar o cache.

Documentação: `docs/releases/8.12.1.md` e `docs/CONTINUIDADE_8.12.1.md`. Testes dirigidos: `node --test tests/ui/v8-12-1-month-live-actions.test.js tests/performance/v8-4-4-month-live-refresh.test.js tests/performance/v8-4-2-month-progressive.test.js`. Homologação visual e de operações financeiras com dados reais permanecem pendentes na Pré-Produção.

---

# AcerttaPay

## Atualização 8.12.0 — Substituição protegida de Item ID Pluggy (Pré-Produção)

- Em **Open Finance → instituição → lápis → Editar instituição**, foi acrescentada a operação **Substituir Item ID**. As edições de instituição oficial e nome personalizado continuam independentes.
- A troca separa o `item_id` interno/estável do `remote_item_id` utilizado na API da Pluggy; todas as compras, parcelas, contas, associações, decisões de compartilhamento e históricos existentes mantêm seus IDs locais. Novos eventos do webhook são associados ao Item interno correto.
- **Fail-closed:** a prévia, somente leitura, exige conexão atualizada, conector/proprietário compatíveis, e identidades remotas idênticas de contas, transações e faturas referenciadas. Se a Pluggy gerar novos IDs, bloqueia a substituição: esta versão não remapeia contas ou transações por nome ou final do cartão.
- Confirmação manual independente: token de sessão, validade de 5 minutos, revalidação completa, confirmação textual `SUBSTITUIR`, backup SQLite consistente, transação com rollback e auditoria da troca. **Nenhum Item é excluído na Pluggy.**
- Instalação **exige migration aditiva** (`npm run migrate`) e backup consistente prévio. O instalador `scripts/install-preprod-8.12.0.sh` executa esses passos com confirmação operacional no servidor de Pré-Produção. Sem novas dependências npm, mudanças de `.env` ou alteração da Acertta/Gemini.
- Antes de habilitar sincronização automática no novo Item, validar a conexão e os resultados no ambiente real, comparando os registros antigos e novos. Um rollback que envolva schema deve ser planejado com restauração do backup anterior, não apenas revertendo o Git.
- Detalhes e limitações em `docs/releases/8.12.0.md` e `docs/CONTINUIDADE_8.12.0.md`.

## Atualização 8.11.1 — rolagem do chat e linguagem do manual Gemini (Pré-Produção)

- A área de mensagens da Acertta recalcula a rolagem após montar a animação e receber uma resposta. Respostas curtas ficam inteiras visíveis e respostas longas abrem pelo início, sem mover a página inteira. Se o usuário rolou manualmente enquanto aguardava, sua posição é preservada. Teclado do aplicativo no celular continua tratado pelo ajuste de altura existente.
- O manual **ativo** foi versionado como `MANUAL_FUNCIONAL_8.11.1.md` / `trechos_conhecimento_8.11.1.jsonl`. Cadastrar uma compra parcelada exige informar **o valor total da compra**: R$ 1.000,00 em 10 parcelas gera dez lançamentos de R$ 100,00; nunca digitar somente R$ 100,00 como valor total no exemplo. A divisão entre pessoas é independente do parcelamento.
- O Gemini passa a explicar o uso no **aplicativo no celular** ou **no computador, pelo navegador** e prefere **divisão da compra entre pessoas** em vez do termo técnico "rateio". O backend e os nomes dos campos financeiros não mudaram.
- Não há alterações de banco, Gemini das faturas, segredos, dependências ou migrações. Instalação na Pré-Produção: `sh scripts/install-preprod-8.11.1.sh`, após aplicar o pacote na 8.11.0. Fechar e reabrir o PWA. Homologação com dispositivo real continua necessária.
- Ver `docs/releases/8.11.1.md` e `docs/CONTINUIDADE_8.11.1.md`.

## Atualização 8.11.0 — ferramentas de domínio do Gemini e rótulo Acertta IA (Pré-Produção)

- Acertta agora oferece consultas de compras por participante dos seus próprios rateios, com filtros por descrição, cartão, categoria, período e identificação de parcelas vinculadas. Continua somente leitura e sem acesso à conta privada do participante.
- Novas consultas para Controle Financeiro, metadados dos cartões, Minha Rede, contas bancárias habilitadas, instituições Pluggy, notificações e importações. Serviço/repositório do app permanecem responsáveis pela autorização, centavos e regras de negócio.
- Aumentado o catálogo de duas para dez funções Gemini (oito domínios novos). Não disponibiliza SQL livre, chaves nem user_id ao modelo. Limites de consulta, validação de evidências e continuidade de contexto foram reforçados.
- Menu lateral e ação rápida Mobile/PWA exibem **Acertta IA**; nome interno do assistente continua **Acertta**. Cache PWA atualizado.
- Sem mudança do motor Gemini, das faturas PDF, de migrations, pacotes npm ou `.env`. **Instalação e homologação na Pré-Produção ainda pendentes**: `sh scripts/install-preprod-8.11.0.sh` após aplicar o ZIP e publicar. Reabrir o PWA.
- Ver `docs/releases/8.11.0.md` e `docs/CONTINUIDADE_8.11.0.md`. Não presumir que todas as funções do AcerttaPay estejam integralmente disponíveis à IA.


## Atualizacao 8.10.2 - personagem Acertta e respostas Gemini (Pre-Producao)

- Personagem masculino aprovado no chat, inspirado apenas livremente na referencia fotografica enviada, aplicado a recepcao e acessos da Acertta (Desktop e PWA). Imagens PNG transparentes, sem substituir a marca geral AcerttaPay.
- Consulta animada com apenas o rosto do mascote e as frases "Acertta esta consultando" / "Preparando sua resposta". GIF de nove quadros, sem barra de progresso falsa. `prefers-reduced-motion` apresenta o rosto estatico.
- Prompt do Gemini reformulado para portugues brasileiro natural, assistente masculino e emojis contextuais moderados, sem substituir evidencias por estilo.
- Validacao mais conservadora de perguntas relacionadas a acertos de duas pessoas, ultimas compras, gastos filtrados, comparativos e continuidade de periodo. Nenhuma ampliacao de acesso a terceiros, SQL livre ou escrita financeira.
- Manual ativo de IA atualizado com o caminho correto de Administracao -> Integracoes de IA, preservando os indexes historicos.
- Cache PWA atualizado. Instalacao: `sh scripts/install-preprod-8.10.2.sh`, sem novas dependencias, sem migration, sem alteracao `.env`. Reabrir PWA. A operacao destrutiva de desinstalacao do Ollama continua separada, somente com autorizacao e confirmacao.
- Ver `docs/releases/8.10.2.md` e `docs/acertta/HOMOLOGACAO_GEMINI_8.10.2.md`.

## Atualização 8.10.1 — Integrações de IA (Pré-Produção)

- A administração concentra as funcionalidades em **Admin → Operação avançada → Integrações de IA** (`/admin?section=ai`). Links antigos de fatura ou Acertta redirecionam para esta seção; formulários antigos de gravação são recusados sem alterar dados.
- **Chave Gemini API compartilhada** com duas funções independentes: **assistente Acertta** e **leitura de faturas em PDF**. Cada uma tem seu próprio controle de ativação, modelo e limites. O uso da OpenAI na leitura de faturas continua independente.
- A Acertta utiliza **Gemini via HTTPS**, acessa apenas consultas autorizadas e mantém a interface Desktop/Mobile/PWA e histórico por usuário. Não tem motor local nem executor de SQL ou operações financeiras de escrita. A integração permanece desligada até o Admin ativá-la.
- Os dados necessários para as respostas podem ser enviados ao Google. Confirmar faturamento pago, privacidade, avisos aos usuários e cotas antes de habilitar.
- O manual **ativo** foi atualizado para refletir a integração e a navegação atuais; versões anteriores permanecem como histórico em `docs/releases` e `docs/CONTINUIDADE_*`.
- Corrigido fundo de `/admin` para utilizar `--ap-bg` (paleta padrão), em claro e escuro. Inclui regressões e roteiro de avaliação do Gemini em `docs/acertta/HOMOLOGACAO_GEMINI_8.10.1.md`.
- Instalação: `sh scripts/install-preprod-8.10.1.sh`. Sem migration, novas dependências nem mudança no `.env`. Reabrir o PWA após atualizar o cache.
- A **desinstalação do Ollama do computador é separada e destrutiva**, somente após homologação Gemini e confirmação de que outros serviços não o utilizam: `--plan-ollama-removal` (somente leitura) seguido de `--remove-ollama` (solicita confirmação). O instalador não executa a exclusão automaticamente.

**Histórico da implantação:** consultar as notas por versão em `docs/releases/8.6.0.md` a `8.10.0.md`. Os relatórios antigos descrevem a arquitetura da época e não o comportamento atual.

Aplicação de controle financeiro pessoal e compartilhado para **cartões, compras, faturas, rateios, pessoas, contas bancárias e Pluggy/Open Finance**, com interfaces Desktop e Mobile/PWA.

**Versão de código documentada:** `8.14.0` (`package.json` e `package-lock.json`). **Banco suportado atualmente:** SQLite. **MariaDB:** desenvolvimento suspenso, não disponível para seleção, migração ou execução do aplicativo. A instalação/homologação de cada PATCH na Pré-Produção depende de confirmação no ambiente do usuário.

<a id="branches-e-laboratorio-mariadb"></a>
## Branches, ambientes e Laboratório MariaDB

| Branch | Finalidade | Regra de uso |
|---|---|---|
| **`main`** | Linha estável destinada à Produção | Recebe somente conteúdo validado e autorizado. Não usar para experimentar banco. |
| **`desenvolvimento`** | Desenvolvimento habitual e integração para Pré-Produção | Base para melhorias usuais; não receber o MariaDB incompleto. |
| **`laboratorio/mariadb`** *(a criar)* | Desenvolvimento experimental do suporte SQLite + MariaDB | Criada a partir de `desenvolvimento`, com ambiente, dados e serviços exclusivamente de Laboratório. |

**Fluxo previsto:** conferir a `desenvolvimento` atual → promovê-la à `main` por Pull Request/merge revisado → criar `laboratorio/mariadb` a partir de `desenvolvimento` → implementar e testar **uma etapa por vez no Laboratório** → integrar por Pull Request a `desenvolvimento` somente após homologação do Laboratório → avaliar separadamente a promoção posterior à `main`.

> **Importante:** uma branch Git isola **código, não dados**. O Laboratório deverá ter banco SQLite e MariaDB próprios, `.env`, sessões, uploads, porta/domínio, diretórios, chaves e jobs isolados, sem conexão com Produção ou Pré-Produção. Não habilitar integrações reais durante os ensaios. Nunca atualizar `main` por `reset --hard` ou `push --force` apenas para alinhá-la à `desenvolvimento`.

### Plano mestre e continuidade entre chats

**[Abrir o plano completo de migração SQLite → MariaDB, por etapas](docs/roadmaps/PLANO_MARIADB_LABORATORIO.md)**

O documento cobre arquitetura e contratos financeiros, inventário SQL, persistência dual, migration, manutenção, cópia e reconciliação integral, corte **definitivo** para MariaDB, multi-instância, sessões, arquivos compartilhados, Pluggy/jobs, testes, segurança, backup/restore, aprovação e estado atualizado para continuidade.

**Decisões aprovadas:** instalação nova continua usando **SQLite**; MariaDB será opcional; a migração ocorrerá apenas por comando administrativo, com manutenção global e validação; **não haverá retorno automático a SQLite após a ativação do MariaDB**. Nesta fase **nenhum banco foi migrado e nenhuma etapa de implementação MariaDB começou**.

**Estado das branches no GitHub:** o conteúdo deste README documenta o **fluxo pretendido**, mas **não confirma** que a `main` já foi sincronizada, que a branch Laboratório existe ou que houve push/merge. Essas ações dependem de execução e revisão no repositório do usuário.

---


## Acertta — assistente com Gemini

A Acertta opera com a API Gemini, se ativada em `Admin → Integrações de IA`. Conversas são separadas por usuário, com consultas financeiras de leitura, cálculos no backend e busca no manual verificado. O modelo **não** possui acesso direto ao SQLite. As perguntas e resultados autorizados enviados ao provedor externo estão sujeitos às configurações e termos de privacidade do Google. A chave é gerenciada pelo Admin e nunca é incluída nas páginas do chat. A versão atual não requer novas migrations para a Acertta.

## Pré-Produção 8.5.1 — continuidade dos modais PWA e correção de fechamento

A saída por arraste preserva a altura e a posição até o controlador original concluir o fechamento, corrigindo o salto visto na Central de Notificações na 8.5.0. A mesma camada de gestos passou a atender, além dos formulários padrão, o menu Mais, detalhes dos cartões, gerenciador de categorias, PIN, revisão de importação e prévia de mensagens. Regras de negócio e SQLite não mudaram. Modais de confirmação destrutiva, prompts nativos, seleção interna e telas de autenticação continuam fora do gesto para preservar suas proteções. A homologação visual Android/iOS/PWA é necessária antes de declarar a UX concluída. **React/Ionic continuam somente como estudo**, sem dependência ou migração nesta versão. Ver `docs/releases/8.5.1.md`.

## Pré-Produção 8.5.0 — gestos de bottom sheet no Mobile/PWA (piloto)

Nova camada reutilizável de gestos nos modais padronizados, na Nova compra global e na Central de Notificações. A alça permite expandir, recolher e fechar com movimento intencional, respeitando o controlador original, a segurança dos rascunhos e operações em curso; Desktop não é alterado. Não instala React/Ionic nem modifica os dados financeiros. A validação visual em dispositivos é pendente; a proposta de estudo de frontend está em `docs/roadmaps/REACT_IONIC_ESTUDO_8.5.0.md`. Consultar `docs/releases/8.5.0.md`.

## Pré-Produção 8.4.5 — seleção múltipla, notificações e versão PWA

PATCH sobre 8.4.4: corrige a seleção nativa de texto e a sobreposição da barra
nas últimas compras da `/month`, preservando carregamento progressivo e rateios.
A Central de Notificações mantém o painel aberto após marcar, limpar ou excluir
avisos, sem confirmações flutuantes. No PWA, a ação alterna de **Marcar todas
como lidas** para **Limpar todos** quando não há avisos pendentes, com confirmação
de limpeza dentro do painel. O menu **Mais** mostra a versão real do servidor
no rodapé. Não há alterações financeiras, migrações ou dependências novas.
Consultar `docs/releases/8.4.5.md` para contratos, limites e validação.

## Pré-Produção 8.4.4 — seletor de participantes e salvamento sem redirecionamento

PATCH corretivo sobre 8.4.3. Corrige regressão do seletor de participantes:
grade compacta com 3/4/5 colunas conforme a tela; só o conteúdo central do
modal rola, e o foco não desloca a página ao selecionar pessoas. Mantém apenas
o primeiro nome em uma linha, com identificação completa acessível.

O cadastro de compra do formulário Desktop usa a mesma confirmação JSON já
empregada pelo PWA, sem redirecionar após gravar. O servidor continua salvando
atomicamente em SQLite antes de informar sucesso e retorna os IDs/competências
criadas. Quando uma parcela nova pertence à competência aberta em `/month`,
a página atualiza a primeira janela de 40 compras e os três indicadores por
uma resposta autenticada, sem recarregar a página inteira. Os demais lotes
continuam pela rolagem com assinatura de integridade renovada. Filtros e
ordenação são reaplicados no servidor; compras de outro período não aparecem
no mês errado. Um link discreto **Ver compra** fica disponível quando é
necessário navegar para outra competência ou contornar filtros.

Apenas operações de cadastro e interface são modificadas, preservando a regra
de competência, parcelas, alocações, validação de períodos fechados e
contratos financeiros. Não exige migration, `.env` ou novas dependências.
Ver `docs/releases/8.4.4.md`.

## Pré-Produção 8.4.3 — refinamentos do carregamento /month e seletor de participantes

PATCH sobre a 8.4.2, sem migrations ou alterações financeiras. A lista mensal
continua trazendo 40 compras inicialmente e as seguintes pela rolagem. O botão
"Mostrar mais compras" só aparece se o navegador não suportar a observação de
rolagem, se houver erro de rede ("Tentar novamente") ou se a lista tiver
mudado ("Atualizar página"). O overlay de tela inteira com spinner que era
exibido após operações financeiras foi removido; a confirmação permanece
condicionada ao sucesso HTTP e o feedback no botão durante o salvamento foi
preservado. Após salvar um rateio, a atualização da /month mantém o carregamento
progressivo. No seletor de participantes, os cartões têm largura mínima
adaptável, o mesmo tamanho e nomes visíveis apenas pelo primeiro nome,
sempre em uma linha. O nome integral continua acessível e os IDs/valores
usados na gravação não são alterados.

**Remoção no Git:** `git rm public/month-action-continuity.css` ao aplicar
esta release; o ZIP incremental não remove arquivos existentes.
Detalhes: `docs/releases/8.4.3.md`.

## Pre-Producao 8.4.2 - compras da pagina /month em carregamento progressivo

PATCH sobre 8.4.1. A tabela de compras exibe primeiro 40 itens e carrega as linhas
seguintes na medida em que o usuario se aproxima do fim da lista, com botao
"Mostrar mais compras" como alternativa. O HTML inicial e significativamente menor;
o servidor continua usando as mesmas regras financeiras, filtros e ordenacao,
sem alterar as compras nem restringir os totais/KPIs da competencia. As acoes
de selecao, edicao e rateio continuam sobre os registros existentes; compras
carregadas depois recebem os mesmos eventos. A posicao anterior do usuario
volta a ser localizada mesmo quando a compra estava num lote posterior. Links de notificacao que focam
uma compra mantem a renderizacao integral para garantir o acesso ao destino.

As chamadas de continuacao sao autenticadas, sem cache, com verificacao de
consistencia da lista; se outra operacao modificar a lista durante o carregamento,
o usuario recebe aviso para atualizar, sem misturar paginas. A imagem externa
Pluggy passa a ter carga preguicosa e o feedback de salvar nao espera mais
as imagens para liberar a tela. Nao exige migration, npm install ou .env.
Ver `docs/releases/8.4.2.md`.

## Pre-Producao 8.4.1 - otimização inicial da página /month

PATCH sobre 8.4.0 homologada. Sem alterar valores financeiros, filtros ou ordem, o backend da
página /month calcula os KPIs com 3 consultas dedicadas, busca metadados de compras recebidas
em lotes e evita montar visualizações completas de cartões sintéticos. `Server-Timing` informa
as durações de `monthSql`, `monthSharing`, `monthLookup`, `monthKpis` (visível no DevTools).
Ainda carrega a tabela inteira: paginação/virtualização e concorrência do navegador serão
trabalhadas apenas depois de medições reais e regressões de seleção múltipla.

Diagnóstico de leitura: `python3 scripts/diagnose-month-841.py --db /caminho/app.db --user ID --month 12 --year 2026`.
Sem nova migration, pacote de dependências ou alteração em `.env`. Ver `docs/releases/8.4.1.md`.

## Pre-Producao 8.4.0 - operacoes em segundo plano (etapas 1 e 2)

Nova capacidade compativel: fila persistente `background_jobs` no SQLite para WhatsApp (resumo),
resumo mensal por email, backup administrativo manual e `Verificar agora` / primeira consulta Pluggy.
Os pedidos retornam sem aguardar servicos externos; a conclusao e gravada e gera notificacao.
A fila possui escopo por usuario, impede duplicacao durante processamento, criptografa o conteudo
pendente com chave local `data/.background-jobs.key` (arquivo confidencial, fora do Git),
limpa o conteudo dos trabalhos finalizados, verifica permissoes antes de executar e nao repete
automaticamente operacoes interrompidas apos reinicio do PM2. Uma falha continua com status de erro,
sem ser apresentada como envio concluido. `GET /background-jobs/:id` permite consultar apenas os proprios resultados.

**Instalacao:** migration aditiva obrigatoria (`npm run migrate`); nao exige novas dependencias nem novos
segredos no `.env`. Backup do SQLite consistente antes de atualizar, `git pull`, migration e restart do
PM2 da Pre-Producao; reabrir PWA para renovar `app.js`/Service Worker.
A chave de criptografia local precisa ser preservada em backups privados do servidor se houver trabalhos
pendentes; nunca coloca-la no ZIP ou no Git. Interrupcoes podem significar envio externo concluido sem
confirmacao local: conferir antes de reenviar. A rotina automatica Pluggy existente permanece independente. O bootstrap L5 deixa de recriar datas de agendamento para conexoes pausadas.

**Fase 3 nao implementada:** importacao de CSV/Pluggy em lote, compartilhamentos historicos,
reconciliacao massiva, emails de boas-vindas e manutencao SQLite permanecem com comportamento anterior
ate receberem tratamentos especificos de consistencia e testes. Nenhuma regra financeira, rateio, fechamento
ou migracao MariaDB foi alterada. Ver `docs/releases/8.4.0.md`.

## Pre-Producao 8.3.8 - desligamento seguro de projecao orfa e mapeamentos

PATCH **8.3.7 -> 8.3.8**. Mapeamento de cartao de compartilhamentos validado antes de alterar registros, com transacao e verificacao de compras ausentes. Previas de envio historico nao prometem reenviar projecoes `detached_legacy`. Novo script **somente leitura** `scripts/preview-detach-share-838.py` inspeciona exclusivamente a projecao 168 (origem 3779, destinatario 10, compra 3351 ausente), os rateios, o cartao mapeado e a pausa Pluggy, descrevendo o desligamento administrativo proposto. **O pacote nao executa a limpeza, nao escreve no SQLite e nao cria automaticamente a compra 3351**. Nao remover ou alterar compras 3349/3779, rateios, mapeamentos, parcelas ou outras 18 projecoes. O desligamento real exige outro procedimento aprovado apos revisar o dry-run e backup WAL consistente. Sem migration, novas dependencias ou configuracoes. Ver `docs/releases/8.3.8.md`.

## Pre-Producao 8.3.7 - integridade de compartilhamentos, Pluggy e refinamentos visuais

PATCH **8.3.6 -> 8.3.7** sobre baseline SQLite consolidada. Protege compras recebidas contra exclusao, edicao e movimentacao indiretas por escopo de parcelas/recorrencias; impede atualizacao de compra de destino inexistente; torna materializacao, remocao e decisao `replace_manual` transacionais; e restaura os vinculos financeiros do snapshot da compra manual. Pluggy so confirma `SUCCESS` depois dos processamentos locais; falha de integridade local pausa novas consultas automaticas e preserva o erro para revisao, sem apagar contas. Inclui `scripts/diagnose-share-projections-837.py` para verificacao read-only e simulacao de elegibilidade de reparo, **sem reparo automatico**.

Dois refinamentos visuais aprovados: mover o botao Olho para as acoes do cabecalho de `/detalhamento` e inserir circulo branco com 15% de opacidade nos icones de todos os cards verdes, sem faixa. Preserva tema escuro, mobile, PWA e desktop. Nao modifica regras de competencia, centavos, meses fechados ou rateios. Nao inclui SQL de reparo nem altera esquema; sem migration ou dependencias adicionais. **A compra 3351 e as 18 projecoes em parcelas permanecem intactas.** Uso em Pre-Producao somente apos revisao; Producao exige homologacao separada. Consulte `docs/releases/8.3.7.md` e `docs/CONTINUIDADE_8.3.7.md`.

## Pré-Produção 8.3.6 — indicadores financeiros e superfícies padronizadas

PATCH exclusivamente visual sobre 8.3.5: faixa superior fina e ícone correspondente ao significado dos indicadores de `/detalhamento`, `/geral`, `/summary`, `/month`, `/cards-overview` e `/analytics`. KPIs com fundo verde preexistente preservam esse fundo, sem faixa, recebendo apenas ícone branco. `/bank-account` não recebe faixas e tem superfícies brancas no tema claro. Cards e painéis de gráficos coloridos anteriormente recebem superfícies neutras brancas no tema claro e neutras escuras no tema escuro. Estilos compartilhados em `public/financial-indicators-v836.css` e ícones EJS em `views/partials/financial-indicator-icon.ejs`; `public/sw.js` e URLs de cache atualizados.

Não há mudança de valores, cálculos, componentes financeiros interativos, bancos, migrations ou dependências. Testes de interface: 743 casos (579 aprovados e 164 falhas históricas idênticas à baseline); testes financeiros e serviços dirigidos: 153 (143 aprovados e mesmas 10 falhas históricas); testes novos 7/7; QA sintético Chromium: 42 cenários (7 páginas x 3 resoluções x 2 temas). `npm test` completo não terminou no limite do ambiente; não foi homologado no servidor. Ver `docs/releases/8.3.6.md` e `docs/CONTINUIDADE_8.3.6.md`.

## Pré-Produção 8.3.5 — compras e modais unificados

PATCH consolidado (9 ajustes aprovados), sem banco/migration: seção de recorrências exibida somente com regras ativas/pausadas; cadastro mantém a página de origem; exclusão parcelada recebe radio nativo e resumo curto; participantes têm cartões uniformes; Nova Compra Desktop compartilha um formulário em `/month`, `/detalhamento` e `home.ejs`; bandeira de cartão passa ao modal PWA; editor da compra harmonizado; fundo geral claro usa a superfície branca da interface. `docs/releases/8.3.5.md` e `docs/CONTINUIDADE_8.3.5.md`. A interface Mobile/PWA conserva seu modal independente e a regra de competência permanece intacta. **Homologação física em Pré-Produção pendente.**

## Pré-Produção 8.3.4 — correção da troca de interface ao girar o tablet

Corrige o relato em hardware real de que a troca retrato Mobile/PWA ↔ paisagem Desktop na 8.3.3 só ocorria após reabrir a página. O detector agora observa a orientação **ao vivo**, atualiza as classes em `html` e `body` e mantém os campos de formulário intactos, sem navegação. Rechecagens curtas lidam com navegadores que atualizam a orientação com atraso. Celular continua Mobile nas duas posições e desktop convencional continua Desktop. Sem SQL, migrations, instalação de dependências ou alteração de regras financeiras. Ver `docs/releases/8.3.4.md` e `docs/CONTINUIDADE_8.3.4.md`. A homologação em tablets físicos ainda é pendente.

## Pré-Produção 8.3.3 — interface PWA no tablet em retrato

PATCH **8.3.2 → 8.3.3**. Os **dois shells existentes** são mantidos: celulares continuam em Mobile/PWA mesmo na horizontal; tablets Android, iPad e dispositivos Windows com toque no formato tablet usam **Mobile/PWA em retrato** e **Desktop em paisagem**, com troca automática ao girar, sem recarregar ou alterar dados. Desktops convencionais, inclusive monitores em retrato, permanecem Desktop. O detector considera família do dispositivo e orientação física (quando disponível), não apenas largura da janela. Tablets permanecem livres para girar; o bloqueio de retrato dos PWAs de celular não é estendido a eles.

O layout do modal Mobile/PWA foi adaptado para tablets em retrato com viewport acima de 767 px, preservando formulários, ações, validação, rich selects, Desktop e Mobile já existentes. Cache do Service Worker e URLs de `app.js`, `app.css`, `rebrand.css` e `form-sheet-v822.css` foram atualizados. **Sem migrations, alterações financeiras, dependências, `.env` ou banco.** Veja `docs/releases/8.3.3.md` e `docs/CONTINUIDADE_8.3.3.md`. Não foi executada homologação em tablets físicos da Pré-Produção.

## Pré-Produção 8.3.2 — seletor Banco/Categoria no formulário financeiro

PATCH **8.3.1 → 8.3.2**: corrige a camada (stacking) das listas flutuantes de Banco e Categoria no modal de recebimentos e nas demais edições de controle financeiro. O seletor global continua portando as listas para `body`; no modal financeiro ele utiliza o `z-index` computado do próprio overlay (`10110`), acima da gaveta e abaixo da confirmação (`10111`). Outros popovers preservam seus níveis anteriores. **Sem alteração de serviços, banco, regras financeiras, migrations, dependências ou credenciais.** Atualização do recurso `/app.js?v=8.3.2` e do cache PWA; fechar e reabrir o PWA após instalar. Continuam válidas a migration e as regras de recebimentos e Pluggy da **8.3.1**. Homologação visual Desktop/Mobile/PWA ainda depende de teste na Pré-Produção. Consulte `docs/releases/8.3.2.md` e `docs/CONTINUIDADE_8.3.2.md`.

## Pré-Produção 8.3.1 — recebimentos futuros e pausa Open Finance

- **Recebimentos futuros:** aceitar data futura no Controle Financeiro; considerar o valor **normalmente** em todos os totais do mês ao qual pertence, sem criar estado pendente ou exigir confirmação posterior. Um marcador técnico `remind_on_date` (default 0) identifica apenas o recebimento lançado antecipadamente.
- **Aviso no dia:** o agendador financeiro já existente envia no dia cadastrado uma notificação interna e push (se configurado), sem alertar três dias antes para recebimentos, com registro transacional de deduplicação em `fin_v2_receipt_reminder_logs`. Editar a data futura reagenda o aviso; cadastro histórico não dispara notificação retroativa.
- **Central de Mensagens:** novo catálogo `NTF-079` (`notification.finance.receipt.today`) com título e corpo personalizáveis, usando `{descricao}`, `{valor}` e `{data}`. A personalização é preservada durante migrações subsequentes.
- **Open Finance:** cartões das instituições mostram “Consultas pausadas” quando `auto_sync_enabled=0`, sem confundir pausa com `DELETED` ou falha; filtro “Pausadas” adicionado. Nenhuma mudança no sincronizador Pluggy.
- **Migração aditiva exigida** `src/db/financeReceiptReminderV831.js`; `npm run migrate` no ambiente autorizado depois de backup SQLite consistente. Sem novos pacotes de dependência ou alterações em `.env`. Cache PWA `v8.3.1` atualizado.
- **Testes locais:** 25/25 direcionados, 1.117 gerais (928 aprovados, 188 falhas históricas idênticas à baseline 8.3.0, 1 ignorado); Resumo e Resumo UI aprovados; verificadores de refactor/deployment/theme/rebrand ainda falham por pendências anteriores. Sem homologação autenticada ou visual no servidor.
- **Instalação e rollback:** `docs/releases/8.3.1.md`; **continuidade:** `docs/CONTINUIDADE_8.3.1.md`. Esta versão não inclui nem reativa o Laboratório MariaDB.

## Histórico recente: atualização 8.3.0 — Linguagem, seleção de mês em imagens e drawers Desktop (Pré-Produção)

- **P02:** revisados os avisos temporários e textos visíveis com linguagem breve e profissional; os 239 identificadores do inventário continuam nos seus fluxos originais, sem excluir mensagens, mudar validações, modo de exibição ou contratos. Textos públicos que tratavam o período como "competência" passaram a usar "mês", "mês da fatura" etc., conforme o contexto; chaves, campos e placeholders técnicos foram preservados.
- **P09:** o seletor global de mês aparece também em `/share/:year/:month/:personId` e `/whatsapp/:year/:month/:personId`. Preserva pessoa, ordenação e contexto mensal; o logotipo continua reiniciando a seleção. A regra própria de `/bank-account` não muda.
- **P10:** padroniza a entrada/saída dos painéis laterais Desktop (360/230 ms) com transição de fundo, incluindo painéis antigos de cartões e novos do Controle Financeiro. Respeita a redução de movimento. Mobile/PWA não muda.
- **Sem alteração de dados, cálculos, permissões financeiras, migrations ou dependências.** Novo cache PWA; reinicie o Node/PM2 e reabra o PWA. O teste autenticado em Pré-Produção é obrigatório antes de homologar.
- **Instalação, regressões, limitações e rollback:** `docs/releases/8.3.0.md`. **Estado:** implementado e testado parcialmente, aguardando instalação/homologação.

## Atualização 8.2.9 - Alertas financeiros, rateios PWA e refinamentos (Pré-Produção)

- **P01:** lembretes de Despesas Fixas e Variáveis pendentes 3 dias antes e no vencimento, com dedup persistente e nova preferência de notificação. **Exige `npm run migrate`** (tabela/coluna aditivas).
- **P03-P07:** ferramentas multiline modernizadas sem mudar cálculos; Fluxo do mês sem overflow; menu Mais sem Resumo/Visão Mensal duplicados; botões de ação PWA centralizados; ícone hambúrguer.
- **P08:** contêiner do editor de rateios `/month` fixo no PWA; rolagem somente no conteúdo ao alternar Partes iguais/Valor definido. Necessária homologação no Android real.
- **P02 fica fora:** textos/toasts aguardam inventário A001-A239 preenchido pelo usuário. **Não há alteração desses avisos neste PATCH.**
- **Estado:** implementado e testado parcialmente, não instalado/homologado. Veja `docs/releases/8.2.9.md` e `docs/CONTINUIDADE_8.2.9.md`. Sem novas dependências npm; reiniciar processo e reabrir PWA após migration.

## Atualização 8.2.8 — Notificações e menu Mais no PWA

A Central de Notificações Mobile/PWA passa ao painel inferior arredondado, com tracinho, rolagem interna, título e botão fechar, preservando filtros, push, leitura e gesto de exclusão. O menu Mais agora entra de baixo e sai para baixo, sem movimento lateral; a alternância claro/escuro mostra apenas sol ou lua. Desktop, formulários inline, banco e regras financeiras permanecem inalterados. Sem migration ou mudança de dependências; reiniciar o aplicativo e reabrir o PWA após instalação. Ver `docs/releases/8.2.8.md`.

## Atualização 8.2.7 — Campo de data nativo e sobreposição financeira (Pré-Produção)

- **Baseline:** 8.2.6 consolidada. **Estado:** patch implementado/testado parcialmente; instalação e homologação dependem de validação do usuário.
- **Recebimentos e Despesas Variáveis:** restaurado o calendário nativo de data (`type=date`), no Desktop e no Mobile/PWA, substituindo o controle de texto/ícone sobreposto. O registro da data de pagamento usa a mesma aparência nativa.
- **Sobreposição:** os três formulários financeiros são montados diretamente no `body` e possuem camada acima da navegação Desktop, sem alterar o drawer Desktop nem o bottom-sheet Mobile/PWA.
- Sem alterações financeiras, migração, dados, categorias ou Pluggy. Reiniciar Node/PM2 e reabrir o PWA para atualizar cache.
- Testes, limitações e rollback: `docs/releases/8.2.7.md`.

## Atualização 8.2.6 — Formulários suaves e barra PWA com 7 atalhos (Pré-Produção)

- **Mobile/PWA:** corrige o salto dos formulários causado pelo teclado automático durante a abertura; os campos só recebem foco quando o usuário toca ou navega por teclado. A entrada vertical usa movimento curto e suave, com indicador superior visual, no padrão dos menus `+` e `Mais`.
- **Barra inferior:** `Painel · Compras · Cartões · + · Resumo · Visão Mensal · Mais`. Três atalhos de cada lado, com labels completos em 320/360/390 px, página ativa correta, safe-area e temas claro/escuro.
- **Desktop:** preserva painéis à direita e seus formulários. Sem mudança em regras financeiras, banco, Pluggy backend, migrations, dependências npm, `/import`, `/admin` ou edições inline.
- **Estado:** 8.2.6 implementada e testada parcialmente em cenário isolado; pendente instalação e homologação Mobile/PWA real. Consulte `docs/releases/8.2.6.md` e `docs/CONTINUIDADE_FORMULARIOS_8.2.6.md`.

## Atualização 8.2.5 — Formulários Mobile/PWA no padrão Nova compra (Pré-Produção)

- Corrige a diferença visual ainda presente na 8.2.4: formulários que apenas deslizavam para cima, mas continuavam como páginas Desktop de altura fixa e com barra "Voltar" redundante, passam a usar o **painel inferior do PWA** como referência: cantos superiores arredondados (24 px), altura adaptável, cabeçalho único, controles compactos, superfícies da paleta e entrada/saída suave.
- Abrange os formulários previamente aprovados em compras, contatos, Configurações, Pluggy, reconciliação, Financeiro e Cartões. Mantém handlers e validações originais; não altera a função Nova compra PWA de referência.
- Desktop mantém painéis à direita; `/import`, `/admin` e edições inline não entram na migração. Sem mudanças no banco, dependências ou serviços financeiros.
- **8.2.5 implementada e testada parcialmente; aguardando instalação/homologação.** Testes novos 13/13; suíte geral contém 158 falhas, incluindo 11 testes antigos que exigem a antiga apresentação/versão. Consulte `docs/releases/8.2.5.md` e `docs/CONTINUIDADE_FORMULARIOS_8.2.5.md`.

## Atualização 8.2.4 — Transição vertical dos formulários no Mobile/PWA (Pré-Produção)

- Corrige a falha da 8.2.3: formulários preenchíveis ainda entravam pela direita. No Mobile/PWA, agora sobem de baixo para cima como o formulário Nova compra; o botão **Voltar** encerra a transição para baixo.
- Abrange formulários aprovados de compras, contatos, Configurações, Pluggy, Controle Financeiro e Cartões, inclusive telefone em paisagem. Desktop continua com painéis laterais à direita.
- Corrige precedência CSS para Recebimentos/Despesas, cujo CSS posterior antes anulava a animação. Atualiza a versão do cache PWA.
- Mantidos `/import`, `/admin`, edições inline, fluxo bancário, rotas, regras financeiras, banco e migrations.
- **8.2.4 entregue para homologação, NÃO instalada/homologada por confirmação do usuário.** Consulte `docs/releases/8.2.4.md` e `docs/CONTINUIDADE_FORMULARIOS_8.2.4.md`.

## Atualização 8.2.3 — Formulários Mobile/PWA e correções de sobreposição (Pré-Produção)

- Corrigidos o editor de contato em `/people` e o espaçamento dos botões em `/pluggy/compartilhamentos`.
- Mobile/PWA: menus de escolha como bottom sheets animados e formulários como páginas animadas com Voltar, incluindo Controle Financeiro e Cartões.
- Preservados `/import`, `/admin`, edições inline e todas as regras de negócio. Sem migrations, dependências novas ou alterações no banco.
- Instruções completas, limites de testes e rollback em `docs/releases/8.2.3.md`; contexto para novo chat em `docs/CONTINUIDADE_FORMULARIOS_8.2.3.md`.
- **8.2.3 ainda depende de homologação em Pré-Produção**; a 8.2.1 foi a última versão com homologação explicitamente confirmada.

## Atualizacao 8.2.2 - Formularios laterais e temas claros/escuros (Pre-Producao)

Migracao dos formularios modais aprovados para painel lateral no Desktop e tela cheia animada no Mobile/PWA. Inclui Nova compra, edicao de compra/rateios, contatos e fotos, configuracoes de seguranca/Pluggy, vinculos, duplicidades/reconciliacao e resumo por e-mail. Corrige cores dos novos cards e formularios no tema claro **e** escuro, e padroniza o menu `+` do Mobile.

- Permanecem intactos os modais administrativos e de importacao, alem dos filtros e edicoes inline.
- Nao muda rotas, banco, valores, competencias, recorrencias, Pluggy e `/bank-account`.
- Nao requer migration, `npm install` ou rebuild Tailwind. Requer reinicio do processo e reabertura do PWA.
- **Estado:** preparado para homologacao em Pre-Producao, sem validacao funcional em instalacao real.
- Continuacao e instalacao: `docs/releases/8.2.2.md` e `docs/CONTINUIDADE_FORMULARIOS_8.2.2.md`.

## Atualização 8.2.0 — Novo Controle Financeiro (Pré-Produção)

**Baseline:** 8.1.5 consolidada. Implementa **Recebimentos, Despesas Fixas e Despesas Variáveis** em `/detalhamento`, com três cards de mesma altura no Desktop, formulários laterais, listagens próprias e botão `+` global no Mobile. Linguagem clean, sem textos explicativos ou termos técnicos desnecessários.

- Recebimentos e despesas eventuais individuais; despesas fixas com recorrência mensal, duração, pausas, reajustes e pagamento integral. Meses fechados permanecem protegidos.
- Categorias compartilhadas com compras; conta Pluggy nos recebimentos apenas como referência informativa.
- **Nova migration aditiva obrigatória:** `npm run migrate` (tabelas `fin_v2_*`). Nenhuma tabela antiga é apagada nem dependência npm adicionada.
- **`/bank-account` não foi modificado.** Restante de cartões, compras e compartilhamentos preservado.
- **Estado:** pacote preparado para avaliação, NÃO homologado em Pré-Produção. A execução full-stack e a suíte geral dependerão de ambiente com dependências instaladas.

**Leia:** [Regras funcionais](docs/features/novo-controle-financeiro.md) · [Instalação/testes/rollback](docs/releases/8.2.0.md) · [Continuidade para próximo chat](docs/CONTINUIDADE_NOVO_CONTROLE_FINANCEIRO_8.2.0.md).

## Atualização 8.1.5 — Descontinuação de Entradas e Saídas (Pré-Produção)

**Baseline:** 8.1.4 consolidada. Este PATCH encerra o módulo antigo de Entradas e
Saídas em `/detalhamento` e prepara a implantação do novo conceito de
**Recebimentos, Despesas Fixas e Despesas Variáveis** (ainda NÃO implementado).

- Remove os formulários, listagens, rotas de gravação e propagação do modelo antigo;
  a rotina automática de alerta financeiro mensal também é desativada.
- Mantém **todos os componentes de `/detalhamento`** necessários ao novo controle,
  mas exibe `—` quando o saldo ou total depende de lançamentos ainda inexistentes.
  O indicador **Cartões · sua parte** continua usando os valores reais dos cartões.
- As abas de gastos, cartões e categorias de `/analytics` ficam intactas.
  A aba **Fluxo** mostra um aviso de indisponibilidade em vez de totais falsos.
- O resumo mensal por e-mail conserva cartões, compras, categorias, pessoas e CSV;
  a seção antiga de fluxo e o saldo previsto deixam de ser exibidos.
- Anotações e fechamento/reabertura de competências seguem funcionando através
  de `/month-tools/notes/:year/:month` e `/month-tools/toggle-close`.
- **`/bank-account`, Pluggy e suas operações NÃO são modificados.**
- A estrutura das tabelas antigas permanece por compatibilidade. A limpeza de
  seus registros em Pré-Produção é **separada e exclusivamente por comando
  explícito**, com dry-run padrão, backup WAL consistente, transação e rollback.

Consulte [o procedimento e as limitações](docs/releases/8.1.5.md). Nenhuma limpeza
é iniciada por `git pull`, `npm run migrate` ou restart.

## Atualização 8.1.4 — Tailwind pré-compilado (sem CDN)

Substitui a execução de `cdn.tailwindcss.com` nas páginas do AcerttaPay por
`/tailwind-utilities-v3.css`, compilado antecipadamente com Tailwind 3.4.19.
A paleta é compartilhada com `views/partials/theme-palette.ejs`, preservando os
temas e os estilos das páginas homologadas. A tela `/setup` perde somente um
bloco de configuração Tailwind que nunca executava. O CSS compilado acompanha
este pacote e **não exige Tailwind instalado no servidor**; recompile apenas
se classes utilitárias ou paleta forem modificadas, seguindo
`docs/releases/8.1.4.md`.

Não altera serviços, competências, transações, banco ou regras financeiras.

## Atualização 8.1.3 — Continuidade visual das ações em Compras

Em `/month`, após a confirmação de uma gravação assíncrona, a interface apresenta
**"Alterações salvas · Atualizando compras…"** até a nova página estar pronta.
Nos formulários POST tradicionais, a mensagem permanece neutra até o servidor
responder: não declara sucesso com base somente em um redirecionamento.
Abrange mudanças individuais, em lote, rateios, categorias, movimentação,
exclusões, recorrências e decisões de compartilhamento executadas em Compras.
Mantém os filtros/competência, evita envios duplicados, permite recuperar o
indicador no retorno pelo histórico e não faz novas operações financeiras.
Sem migration ou dependências novas. [Notas de instalação](docs/releases/8.1.3.md).

## Atualização 8.1.2 — Progresso em ações sobre compras

Padroniza o estado visual de processamento em criação, edição, rateios, categorias,
movimentações, exclusões, decisões de duplicidade, compartilhamentos e importações.
Os botões mostram um indicador e rótulo contextual **somente após validação e confirmação**.
As rotas POST, valores de decisões, controles financeiros e respostas do servidor não mudam.
Sem novas dependências ou migrations; [detalhes da versão](docs/releases/8.1.2.md).

## Atualização 8.1.1 — Feedback de salvamento de cartões

Botão **Salvar alterações** em `/cards` apresenta indicador de processamento e bloqueia submissões duplicadas; utiliza o POST/redirect atual. Sem migration, novas dependências ou mudanças financeiras. Para detalhes: `docs/releases/8.1.1.md`.

## AcerttaPay 8.1.0 — Carteira de cartões

Interface de `/cards` reconstruída conforme o protótipo aprovado: cartões físicos com chip metálico, busca, filtros, ordenação e editor lateral/tela PWA. Bandeira e seletores reutilizam os listboxes nativos do design system. Cores continuam automáticas na criação e podem ser personalizadas depois, por cartão e usuário.

**Base:** 8.0.86 consolidada. [Notas e instalação 8.1.0](docs/releases/8.1.0.md). **Migration obrigatória**: `npm run migrate` cria a coluna opcional `cards.visual_color`. O valor NULL preserva a paleta automática histórica. Nenhuma compra, rateio, competência ou regra de Pluggy é modificada.

Correções adicionais: isolamento do campo de busca por categoria em `/analytics`; revisão da ordem de prévia das faturas em `/detalhamento` (abertas por vencimento, seguidas das quitadas).

# AcerttaPay 8.0.86 — Refinamento visual de Análises

**Base de instalação:** 8.0.85 consolidada. **Destino:** Pré-Produção; homologação pendente. [Notas da versão](docs/releases/8.0.86.md).

- As quatro abas de `/analytics` continuam completas; os títulos dos oito painéis agora ficam dentro dos próprios cards.
- Fundos e espaços harmonizados com Conta Bancária, sem retirar gráficos, filtros, histórico, comparações ou funcionalidades.
- Sem migrations, alterações financeiras ou novas dependências; reiniciar Node/PM2 e reabrir o PWA após aplicar.

---

# AcerttaPay 8.0.85 — Ajuste visual conservador de Conta Bancária

**Base de instalação:** 8.0.83 consolidada (a 8.0.84 deve ser revertida antes). **Destino:** Pré-Produção; homologação pendente. [Notas de instalação e validação](docs/releases/8.0.85.md). [Notas de instalação e validação](docs/releases/8.0.85.md).

- Mantida a composição original das três abas de `/bank-account`, incluindo ícones, disposição, métricas, gráficos, extrato, logos e operações.
- Títulos das seções com painéis individuais foram colocados **dentro dos próprios cards**, sem criar superfícies adicionais.
- Superfícies dos cards recebem tonalidade discreta harmonizada com as demais páginas, em tema claro/escuro.
- Espaçamentos entre cards de no mínimo 16 px no Desktop e 14 px no PWA; controles e cálculos preservados.
- Sem migration, dependência nova ou mudança financeira. Reiniciar Node/PM2 e reabrir PWA após aplicar.

---

# AcerttaPay 8.0.83 — Cartões e faturas

- Nova visão `/cards-overview` conforme o protótipo aprovado: resumo, progresso, filtros, ordenação e detalhes por cartão, com bandeira/final reais.
- Títulos atualizados em Compras (`Compras do mês`) e Visão Mensal (`Panorama mensal`); cartões do mês no radar.
- Sem migrations ou mudanças nos cálculos financeiros.



**Base:** 8.0.81 consolidada. **Estado:** implementação preparada para Pré-Produção, homologação pendente.

- `/summary`: novo bloco superior com seis indicadores, progresso de cartões, identificação da competência e alerta compacto de compras sem responsável, conforme recorte aprovado do protótipo.
- Permanecem intactas as tabelas de Faturas do período e Acertos por pessoa, lado a lado no Desktop, bem como distribuição, compartilhamentos, permissões e edições inline de pagamentos/vencimentos (Somar/Substituir/Zerar/Cancelar).
- Não foram introduzidos atalhos internos para Faturas/Acertos nem modais de edição.
- A contagem de compras sem distribuição agora utiliza `COUNT(t.id)` na mesma consulta agrupada, sem alterar valores, competência ou filtros.
- Sem migrations ou novas dependências. Reiniciar Node/PM2 e reabrir o PWA para atualizar o CSS e cache.

---

# AcerttaPay 8.0.81 — Visão Mensal atualizada

**Base:** 8.0.80 consolidada. **Estado:** implementação disponível para avaliação em Pré-Produção, homologação pendente.

- `/geral`: apresentação reconstruída conforme protótipo aprovado, com mês vigente em destaque, resumo financeiro completo, competências compactas e cartões expansíveis por competência.
- Mantidos: compras, resumo, análises, envio de resumo por e-mail, cartões, consulta filtrada por cartão, exclusão condicionada a competência aberta, confirmação destrutiva e paginação em lotes de cinco.
- Removida a informação redundante “XX competências no radar”. Os grupos ainda apresentam a própria quantidade para navegação.
- `/detalhamento`: a indicação “Mês em edição” não aparece mais; “Mês fechado” permanece quando aplicável.
- Sem migration e sem novas dependências. Reiniciar Node/PM2 e reabrir o PWA após instalar.

---

## Sobre o AcerttaPay

**Versão de código:** 8.3.0 · **Banco em uso no código-base:** SQLite · **Estado:** 8.3.0 entregue para validação; instalação e homologação ainda não verificadas aqui.

Aplicação Node.js/Express, SQLite e PWA para cartões, compras, competências, rateios, compartilhamentos e Pluggy/Open Finance. **O código e as migrations são a referência técnica; o histórico de versões fica ao final deste documento.**

**Comece aqui:** [executar localmente](#como-rodar-localmente) · [variáveis de ambiente](#variaveis-de-ambiente) · [instalação completa](docs/deployment/FULL_INSTALL.md) · [segurança](#boas-praticas-de-seguranca) · [notas da versão 8.3.0](docs/releases/8.3.0.md) · [plano MariaDB](docs/roadmaps/PLANO_MARIADB_LABORATORIO.md).

**Operação:** nunca incluir `.env`, bancos reais, sessões ou credenciais nos pacotes. Backup consistente do SQLite e testes precedem qualquer ação destrutiva. Esta atualização documental não modifica operações, banco, cálculos ou integrações do aplicativo.

A evolução funcional até 8.3.0 está registrada nas notas de release; o projeto MariaDB está documentado e será construído exclusivamente na branch de Laboratório.

---

<div align="center">
  <img src="public/logo.png" alt="Logo do AcerttaPay" width="96" />
  <h1>💳 AcerttaPay</h1>
  <p><strong>Controle de cartões, contas bancárias, faturas e gastos distribuídos por pessoa.</strong></p>
  <p>
    Um app web/PWA pensado para a vida real: importa fatura, organiza mês, divide gastos por pessoa,
    mantém o controle local de cada pessoa e funciona no bolso ou no desktop.
  </p>
  <p>
    <img alt="Node.js" src="https://img.shields.io/badge/Node.js-App-339933?logo=node.js&logoColor=white">
    <img alt="Express" src="https://img.shields.io/badge/Express-Backend-111827?logo=express&logoColor=white">
    <img alt="SQLite" src="https://img.shields.io/badge/SQLite-Banco-0f6db7?logo=sqlite&logoColor=white">
    <img alt="PWA" src="https://img.shields.io/badge/PWA-Instal%C3%A1vel-5A0FC8?logo=pwa&logoColor=white">
    <img alt="Google OAuth" src="https://img.shields.io/badge/Google-OAuth%202.0-EA4335?logo=google&logoColor=white">
    <img alt="Web Push" src="https://img.shields.io/badge/Web%20Push-Notifica%C3%A7%C3%B5es-2563eb?logo=googlechrome&logoColor=white">
    <img alt="Versão" src="https://img.shields.io/badge/Vers%C3%A3o-8.3.0-087e6c">
    <img alt="Licença MIT" src="https://img.shields.io/badge/Licen%C3%A7a-MIT-0f172a">
  </p>
</div>

---

## ✨ Visão rápida

O **AcerttaPay** é uma aplicação web com experiência de **PWA** focada em controle financeiro com ênfase em:

- **cartões de crédito** com vencimento e fechamento por dia do mês;
- **competência mensal** como regra de organização;
- **lançamentos à vista, parcelados e recorrentes**, com ações individuais e em lote;
- **rateio por pessoa** com divisão igual ou valor definido;
- **convites de amizade**, contatos locais e fotos personalizadas por contato;
- **central administrativa** por seção para Google, envio por WhatsApp, push, segurança, backup, banco e manutenção;
- **integração Pluggy/Open Finance** com importação, conciliação, duplicidades, transações auditáveis, compartilhamento unificado por compra/final e webhooks autenticados como gatilho adicional da sincronização.
- **Conta Bancária opt-in** em módulo separado dos cartões, com saldo disponível, fluxo mensal, extrato e descoberta por Item sem ativação automática.

> O aplicativo organiza movimentações, cartões e responsabilidades financeiras em um único lugar.

### Atualização 8.0.24 — Reformulação de Análises

- `/analytics/:year/:month` recebe o conceito visual aprovado nas quatro visões: **Visão geral**, **Gastos**, **Cartões** e **Fluxo**. Abas discretas, gráficos responsivos, tabelas com busca/ordenação e seleção por cartão. O conceito foi incorporado ao tema real (`--ap-*`, tipografia e navegação Desktop e Mobile/PWA), sem adotar o cabeçalho fictício do protótipo.
- O backend e as fontes de cálculo (`analyticsCharts`, `financeAnalytics`, `getPersonShareMonthlyTrend`, `getCardMonthlyTrend`) são **inalterados**. Compras, categorias e séries mensais continuam usando os mesmos centavos, competência e isolamento por usuário; links de categorias/cartões continuam levando a `/month`.
- Regressões cobrem preservação de dados, abas, períodos, filtros, gráficos, tabelas, tema e navegação. PATCH **8.0.23 → 8.0.24**, sem migration, nova dependência ou `.env`; reiniciar Node/PM2 e reabrir PWA após atualização do cache `v8.0.24-analytics-redesign1`.
- A interface `/analytics` depende da validação visual e funcional em Pré-Produção antes de considerar homologada.

### Atualização 8.0.23 — Detalhes de compras em /month

- A interface visual isolada `/txn/:id` foi removida. A rota GET continua **autenticada** apenas para redirecionar links antigos, limitando a consulta ao proprietário da compra e à competência efetiva (`/month/AAAA/MM?focus_txn=ID`).
- Compras recentes em `/detalhamento` e novas notificações individuais direcionam para `/month`, que localiza o item e destaca a linha. Em períodos fechados, abre um painel compacto de **somente leitura** com total, cartão, categoria e participantes/rateios.
- Os endpoints financeiros POST `/txn/...` **permanecem** para compatibilidade e não são alterados. Todas as compras da competência continuam carregadas; filtros, seleção múltipla e históricos são preservados.
- Os botões **Gerenciar Cartões** de `/cards-overview` e **Importar/Exportar** de `/month` adotam o mesmo tratamento visual neutro dos atalhos vizinhos, sem alterar destinos ou Mobile/PWA.
- PATCH **8.0.22 → 8.0.23**, sem migration, novas dependências ou mudanças financeiras; **remover `views/txn.ejs` após extrair o incremental** (lista `DELETE_FILES_8.0.23.txt`), reiniciar Node/PM2 e reabrir PWA (`v8.0.23-txn-month-focus1`). Compatibilidade de rollback: restaurar os arquivos da 8.0.22 e reiniciar.

### Referência consolidada

Este repositório corresponde à versão **8.0.81**; os contratos financeiros e a trilha de migrations permanecem inalterados nesta revisão. As notas detalhadas de cada versão estão em `docs/releases/` e no histórico abaixo.

---

## 🧭 Navegação rápida

- [📌 O que o app resolve](#o-que-o-app-resolve)
- [🧩 Funcionalidades](#funcionalidades-principais)
- [🧠 Diferenciais](#diferenciais-do-produto)
- [🏗️ Stack](#stack)
- [🗂️ Estrutura do projeto](#estrutura-do-projeto)
- [🚀 Como rodar localmente](#como-rodar-localmente)
- [⚙️ Variáveis de ambiente](#variaveis-de-ambiente)
- [👑 Primeiro acesso e admin](#primeiro-acesso-e-admin)
- [🛠️ Central Admin](#central-admin)
- [📱 PWA e offline](#pwa-e-offline)
- [🧭 Rotas principais](#rotas-principais)
- [🌱 Branches e Laboratório MariaDB](#branches-e-laboratorio-mariadb)
- [📦 Deploy](#deploy)
- [🛡️ Boas práticas de segurança](#boas-praticas-de-seguranca)
- [📄 Licença](#licenca)

---

<a id="o-que-o-app-resolve"></a>
## 📌 O que o app resolve

O AcerttaPay nasceu para lidar com situações que aplicativos genéricos normalmente tratam mal:

- compras que caem em **competências diferentes** por causa do fechamento do cartão;
- gastos que precisam ser **divididos entre 2, 3 ou 20 pessoas**;
- parcelas que precisam manter **histórico e rastreabilidade**;
- distribuição de valores por pessoa sem necessidade de enviar cobranças;
- necessidade de usar o sistema tanto no **mobile/PWA** quanto no **desktop**;
- administração centralizada de integrações e da “memória do app”, incluindo **backup e restauração**.

---

<a id="funcionalidades-principais"></a>
## 🧩 Funcionalidades principais

### 💳 Cartões e competência mensal
- cadastro de cartões com vencimento, fechamento e status ativo/inativo;
- fechamento e vencimento tratados como **dia do mês**, inclusive nos cartões vinculados ao Pluggy;
- cálculo orientado por **competência**, não só por data bruta de compra;
- visão mensal com filtros, seleção em lote e ações compatíveis com a origem do lançamento.

### 🧾 Lançamentos flexíveis
- importação de fatura por **CSV/PDF**;
- lançamento manual à vista;
- compras parceladas com vínculo entre parcelas;
- recorrências mensais com controle de exceções.

### 👥 Rateio por pessoa
- distribuição de um gasto entre uma ou várias pessoas;
- **divisão em partes iguais**;
- **divisão por valor definido**;
- edição individual e também em fluxo de lote na visão mensal;
- participantes selecionados aparecem somente com avatar e primeiro nome na listagem mensal, sem chips auxiliares nessa área.

### 🤝 Amizades e contatos
- convites e vínculos de amizade entre usuários;
- cadastro independente de pessoas para distribuição local;
- foto personalizada por contato, com fallback para foto da rede ou iniciais; o recorte é preparado em JPEG 512×512 no navegador antes do upload;
- nenhuma cobrança ou confirmação de pagamento é enviada entre usuários.

### 📲 Comunicação
- notificações, e-mail e push;
- envio manual de resumos e imagens pelo WhatsApp via Evolution API;
- imagem de resumo com situação do pagamento, já pago, falta pagar, total, Pix e compras do período;
- a antiga automação conversacional via N8N/WhatsApp foi removida na 7.0.0.

### 🛠️ Central administrativa
A rota `/admin` concentra as configurações do sistema em uma central organizada por assunto:

- **Login com Google**;
- **Envio por WhatsApp / Evolution API**;
- **alertas e push**;
- **sessão e segurança**;
- **backup e restauração**;
- **webhook Pluggy / Passaporte**;
- **banco e manutenção**;
- **ajustes estruturais do sistema**.

### ☁️ Backup e restauração
- backup manual e programado;
- retenção configurável;
- cópia em mais de um local do servidor;
- upload opcional para Google Drive;
- restauração a partir de pacote `.zip` gerado pelo próprio app.

### ⚡ Performance e manutenção do banco
- `PRAGMA optimize` executado no bootstrap e na manutenção periódica para manter o planner do SQLite eficiente;
- a 7.0.0 remove as tabelas e configurações técnicas da antiga automação N8N/WhatsApp, eliminando a principal fonte de crescimento inútil do banco;
- a seção **Banco e manutenção** do Admin mostra tamanho do arquivo, espaço reutilizável e datas das últimas operações;
- `VACUUM` permanece manual para evitar bloqueio periódico do banco em runtime;
- requisições dinâmicas acima do limite configurado (300 ms por padrão) são sinalizadas como `[slow-request]` no log do servidor.

### 🏦 Pluggy / Open Finance
- conexões por instituição e vínculo de contas/cartões;
- importação automática, em revisão ou manual conforme a política configurada;
- detecção e decisão humana para possíveis duplicidades;
- tela de **Transações Pluggy** com filtros, origem da sincronização e situação de importação;
- notificações de novas transações apontam para o conjunto exato encontrado naquele `run`, incluindo alterações relevantes e projeções de cartões compartilhados;
- diagnóstico técnico com filtros ampliados para conferência;
- compartilhamento controlado de cartões por final e pessoa;
- categoria da transação Pluggy aplicada automaticamente na criação da compra local, reutilizando a categoria do usuário ou criando-a quando necessário; a categoria continua editável localmente e não é sobrescrita por sincronizações futuras.

### 📊 Análises
- visão geral enxuta de gastos do mês, comparação com o mês anterior e média recente;
- evolução de gastos em 3, 6 ou 12 meses;
- distribuição por categoria com comparação mensal e acesso direto às compras filtradas;
- evolução das faturas por cartão e visão consolidada;
- fluxo de entradas x saídas com acesso ao painel do mês;
- sem ranking ou administração de estabelecimentos na experiência analítica.

---

<a id="diferenciais-do-produto"></a>
## 🧠 Diferenciais do produto

- **Foco em competência mensal**: o mês financeiro manda na experiência.
- **Histórico preservado**: o sistema prefere proteger rastreabilidade a “sumir com o passado”.
- **Experiência híbrida**: funciona bem no celular, no navegador e como PWA instalável.
- **Operação real do dia a dia**: feito para uso contínuo, não só para demo bonita.
- **Tom humano**: o produto conversa de forma leve sem perder clareza.

---

<a id="stack"></a>
## 🏗️ Stack

### Backend
- **Node.js**
- **Express**
- **Express Session**
- **Passport + Google OAuth 2.0**

### Frontend
- **EJS**
- HTML/CSS/JS vanilla
- **html2canvas** para geração visual de compartilhamento

### Dados e processamento
- **SQLite** com `better-sqlite3` (único backend disponível na 8.3.0)
- **MariaDB** opcional: projeto de suporte dual planejado, ainda **não implementado**; consulte o [plano de Laboratório](docs/roadmaps/PLANO_MARIADB_LABORATORIO.md)
- importação com `csv-parse`
- tratamento de datas com `dayjs`
- regras de vencimento úteis com `date-holidays`

### Comunicação e app shell
- **Web Push** com `web-push`
- **PWA** com `manifest.json` + `service worker`
- integração opcional com **Evolution API** para WhatsApp

---

<a id="estrutura-do-projeto"></a>
## 🗂️ Estrutura do projeto

```text
.
├── public/                     # CSS, JS do cliente, ícones, manifest, service worker e docs públicos
├── scripts/                    # migrações, seed e verificações leves da refatoração
├── src/
│   ├── app/                    # createApp, startServer, schedulers e store de sessão
│   ├── bootstrap/              # runtime config e bootstrap explícito do banco
│   ├── controllers/            # handlers HTTP finos por domínio
│   ├── repositories/           # acesso a SQLite por domínio
│   ├── routes/                 # composição express.Router() por área
│   ├── services/               # orquestração de regra de negócio por domínio
│   ├── importers/              # importadores CSV e integrações auxiliares
│   └── *.js                    # módulos de suporte (backup, segurança, utilitários)
├── tests/                      # regressão funcional, Pluggy, UI e contratos de deploy
├── views/                      # páginas EJS
│   └── partials/               # partials reutilizáveis e componentes de tela
├── docs/deployment/            # instalação completa e upgrade de Pre-Prod
├── docs/roadmaps/              # planos de evolução e continuidade (MariaDB)
├── data/                       # banco SQLite local e arquivos auxiliares
├── server.js                   # bootstrap fino: config, migração oficial e start
├── server.runtime.js           # runtime legado já modularizado por routers
├── .env.example                # bootstrap inicial de variáveis
├── ecosystem.config.js         # deploy com PM2
├── generate-vapid.js           # geração de chaves push
└── README.md                   # visão funcional + guia técnico de manutenção
```

### Arquitetura atual da aplicação

A base termina a trilha de refatoração como um **monólito modular enxuto**:

- `server.js` ficou responsável por **bootstrap**, **configuração de runtime** e **start explícito**;
- `server.runtime.js` virou o lugar de **composição do runtime**, sem evoluir esquema no boot;
- `src/routes/` concentra o **registro de rotas por domínio**;
- `src/controllers/` segura o contrato HTTP;
- `src/services/` concentra a orquestração;
- `src/repositories/` encapsula o acesso ao SQLite;
- `scripts/migrate.js` é a **trilha oficial** de migração.

Esse desenho preserva a stack atual, mas deixa a manutenção previsível sem depender de memória oral do `server.js` antigo.

---

<a id="como-rodar-localmente"></a>
## 🚀 Como rodar localmente

### Pré-requisitos
- Node.js
- npm
- credenciais do Google OAuth 2.0

### Instalação

```bash
npm ci
cp .env.example .env
# preencha os segredos do ambiente
npm run migrate
npm test
npm run verify:deployment
npm start
```

Para uma instalação nova, também existe o fluxo automatizado:

```bash
bash scripts/install-fresh.sh
```

A aplicação sobe por padrão em:

```text
http://localhost:3001
```

### Primeira instalação
Em uma instalação nova, o fluxo mais seguro é:

1. preparar o `.env` com o básico;
2. rodar as migrações;
3. executar `npm test` e `npm run verify:refactor` para validar a casca estrutural;
4. subir o servidor;
5. acessar `/setup` ou preparar o primeiro usuário administrador no banco;
6. finalizar o restante das configurações pela rota `/admin`.

### Comandos úteis de manutenção

```bash
npm start                  # sobe o app normalmente
npm run migrate            # executa a trilha oficial completa, inclusive Pluggy
npm test                   # executa toda a suíte empacotada (Pluggy + UI + deploy)
npm run verify:refactor    # confere wiring estrutural e partials críticos
npm run verify:deployment  # confere pacote, lockfile e schema final
npm run pluggy:backfill-categories           # simula categorização histórica Pluggy (dry-run)
npm run pluggy:backfill-categories -- --apply # aplica o backfill após revisão
npm run db:maintenance      # executa PRAGMA optimize e atualiza o estado de manutenção
npm run db:vacuum           # manutenção manual para devolver espaço físico do SQLite ao sistema
```

A pasta `tests/` faz parte da referência do repositório e deve permanecer no GitHub. Ela não é necessária para servir requisições em runtime, mas é usada para homologar upgrades e instalações novas.

### Como manter sem reabrir o caos do entrypoint

- novas rotas entram por `src/routes/<dominio>.routes.js`;
- handlers HTTP novos entram por `src/controllers/`;
- regra de negócio nova ou extraída entra por `src/services/`;
- SQL novo entra por `src/repositories/` ou `scripts/migrate.js`, nunca no bootstrap do runtime;
- views grandes devem preferir `views/partials/**` quando o trecho já tiver vida própria de manutenção.

---

<a id="variaveis-de-ambiente"></a>
## ⚙️ Variáveis de ambiente

O `.env.example` já traz o ponto de partida. Os blocos mais importantes são:

```env
PORT=3001
SESSION_SECRET=uma_chave_longa_e_aleatoria

GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
GOOGLE_CALLBACK_URL=http://localhost:3001/auth/google/callback

EVOLUTION_API_URL=https://sua-instancia.com
EVOLUTION_API_KEY=sua-chave
EVOLUTION_INSTANCE_NAME=sua-instancia

VAPID_PUBLIC_KEY=...
VAPID_PRIVATE_KEY=...
VAPID_SUBJECT=mailto:voce@dominio.com

INACTIVITY_TIMEOUT_MINUTES=0

CARD_DUE_PUSH_TIMEZONE=America/Sao_Paulo
CARD_DUE_PUSH_HOUR=10
CARD_DUE_PUSH_MINUTE=0
CARD_DUE_PUSH_CHECK_INTERVAL_MINUTES=10

CARD_DUE_PUSH_ENABLED=1
CARD_DUE_PUSH_MAX_SENDS_PER_DAY=1
CARD_DUE_PUSH_REPEAT_INTERVAL_MINUTES=0

# Gere uma vez por ambiente: openssl rand -base64 32
PLUGGY_ENCRYPTION_KEY=...

```

<details>
  <summary><strong>O que cada bloco faz</strong></summary>

- `SESSION_SECRET` → protege a sessão do usuário;
- `GOOGLE_*` → autenticação com Google;
- `EVOLUTION_*` → envio manual de resumos/imagens pelo WhatsApp via Evolution API;
- `VAPID_*` → infraestrutura do push web;
- `INACTIVITY_TIMEOUT_MINUTES` → expiração da sessão por inatividade;
- `CARD_DUE_PUSH_TIMEZONE`, `CARD_DUE_PUSH_HOUR`, `CARD_DUE_PUSH_MINUTE` e `CARD_DUE_PUSH_CHECK_INTERVAL_MINUTES` → agenda compartilhada das rotinas automáticas;
- `CARD_DUE_PUSH_ENABLED`, `CARD_DUE_PUSH_MAX_SENDS_PER_DAY` e `CARD_DUE_PUSH_REPEAT_INTERVAL_MINUTES` → rotina de vencimento da fatura;
- `PLUGGY_ENCRYPTION_KEY` → chave local de 32 bytes em Base64 usada para proteger Client Secret e secrets pessoais de webhook Pluggy salvos no banco. Não deve ser trocada após cadastrar credenciais;

</details>

---

<a id="primeiro-acesso-e-admin"></a>
## 👑 Primeiro acesso e admin

Como o login depende de e-mail autorizado, você precisa ter pelo menos um usuário válido na tabela `users` antes do primeiro acesso com Google.

Exemplo com `sqlite3`:

```bash
sqlite3 data/app.db
```

```sql
INSERT INTO users (email, name, role, created_at)
VALUES ('voce@seudominio.com', 'Seu Nome', 'admin', datetime('now'));
```

Depois disso, faça login com esse mesmo e-mail via Google OAuth.

---

<a id="central-admin"></a>
## 🛠️ Central Admin

A área `/admin` concentra as configurações e operações técnicas do aplicativo. A navegação é separada por seção e cada página carrega apenas os dados necessários para aquela área.

### O que dá para configurar por lá
- acesso com Google;
- envio por WhatsApp / Evolution API;
- push web, agenda automática e rotinas de alerta;
- sessão e segurança;
- rotina de backup e restauração;
- banco e manutenção do SQLite;
- ajustes estruturais do sistema.

### Documentação já disponível no projeto
- [Guia de Backup](public/docs/guia-backup-acerttapay.pdf)

O antigo PDF da Central Admin foi removido na 7.0.0 porque descrevia a estrutura anterior da tela e o WhatsApp automático descontinuado.

---

<a id="pwa-e-offline"></a>
## 📱 PWA e offline


### AcerttaPay 8.0.21 — Compras: navegação compacta e desempenho conservador

**Upgrade 8.0.20 → 8.0.21:** os quatro atalhos Desktop de `/month` (**Resumo, Análises, Importar, Exportar**) seguem as dimensões e grade 2×2 de `/geral`, com **Nova compra** separado. No Mobile/PWA, a seção de recorrências aparece logo abaixo do título **Compras**, antes da busca, e os quatro atalhos estão disponíveis em menu discreto, sem alterar a navegação inferior nem as ações dos lançamentos.

**Etapa A de desempenho:** `getSendCapabilities` reutiliza leituras SQLite em lotes para compras, rateios, projeções, amizades e famílias de parcelas/recorrências. Mantém as regras de permissão, isolamento por usuário, seleção em lote, filtros, ordenação, CSV e listagem integral. **Não foi implementado carregamento progressivo/paginação (Etapa B)**. Não há migration, novas dependências nem alterações de dados. Reabrir o PWA após reiniciar o Node/PM2 para carregar `v8.0.21-month-compact-batch1`. Consulte `docs/releases/8.0.21.md`.

### AcerttaPay 8.0.20 — Refinamento de Compras (/month)

**Upgrade 8.0.19 → 8.0.20:** corrige a faixa de fundo não preenchido na última coluna do cabeçalho Desktop de **Lançamentos do período**, preservando a rolagem quando necessária; remove apenas o chip **Busca e filtros**; reutiliza os botões compactos com ícones de `/geral` nos atalhos **Resumo**, **Análises**, **Importar** e **Exportar** da visão Desktop, mantendo **Nova compra** e todas as ações dos lançamentos. A interface principal Mobile/PWA foi preservada.

O antigo painel sanfonado de **Lançamentos recorrentes** foi substituído por um resumo compacto com **Gerenciar**, que abre um modal responsivo com as mesmas informações e os mesmos formulários de **Pausar, Retomar e Encerrar**, inclusive confirmações existentes. Nenhuma regra de recorrência, competência, pagamento, rateio ou integração foi alterada. Sem migration, nova dependência ou mudança no `.env`. Reiniciar Node/PM2 e reabrir o PWA para atualizar o cache (`v8.0.20-month-ux-recurring1`). Ver `docs/releases/8.0.20.md`.

### AcerttaPay 8.0.19 — Paridade financeira de /geral com /summary

**Upgrade 8.0.18 → 8.0.19:** a Visão Mensal `/geral` passa a incluir os rateios históricos de contatos excluídos e também recebimentos registrados para contatos sem rateio na competência, conforme os critérios da tabela de `/summary`. Os indicadores **Já reunido**, **Falta receber** e **Saldo em caixa** usam valores em centavos, respeitando a titularidade dos contatos, a competência e os cartões com total positivo. Na homologação, as duas telas devem exibir os mesmos totais para a mesma competência, inclusive pagamentos históricos de contatos excluídos; nenhum registro é alterado pela instalação.

O ajuste é restrito ao repositório e serviço de consolidação mensal, preservando o carregamento progressivo (cinco competências por lote), seções de meses abertos/fechados, ações dos cards, integrações e regras de compartilhamento. **Sem migrations, novas dependências nem alteração de `.env`.** Atualizar arquivos, reiniciar Node/PM2 e fechar/reabrir o PWA (cache `v8.0.19-geral-historic-finance1`). Testes novos cobrem histórico excluído, pagamento sem rateio, meses fechados, isolamento entre usuários e paginação. Ver `docs/releases/8.0.19.md`.

### AcerttaPay 8.0.18 — Histórico de contatos excluídos e integridade de rateios

**Upgrade 8.0.17 → 8.0.18:** contatos excluídos continuam fora de novos rateios e compartilhamentos, mas reaparecem nos históricos das competências onde houver valores atribuídos ou recebimentos (inclusive quando houver só recebimento). Seus valores voltam a integrar `/summary` e `/geral`. A identificação visual é discreta (**Excluído**). Excluir um contato agora preserva o nome original com sufixo técnico exclusivo por ID, liberando um novo cadastro com o mesmo nome sem alterar `UNIQUE(user_id,name)` nem reativar o contato antigo. Contatos já excluídos (ex.: **Contato removido 40**) permanecem com a identificação atual; não são restaurados automaticamente. O histórico excluído é somente leitura, e novas distribuições para excluídos permanecem bloqueadas.

Também corrige a classificação dos rateios **antes** da edição de valor e salva compra + divisão em uma transação SQLite, com validação em centavos e rollback. Importações com sobrescrita passam por verificação atômica. **Nenhum registro financeiro histórico é alterado pela instalação**, inclusive divergências antigas das compras 3012 e 97, que exigem regularização separada com aprovação. Sem migrations estruturais, novas dependências ou alterações de `.env`. Reinicie Node/PM2 e feche/reabra o PWA após atualizar (cache `v8.0.18-historical-contacts-finance1`). Ver `docs/releases/8.0.18.md`.

### AcerttaPay 8.0.17 — Cards compactos na Visão Mensal (/geral)

**Upgrade 8.0.16 → 8.0.17:** o card consolidado de cada competência ficou mais compacto, com **Total nas faturas** em destaque moderado, cinco indicadores e progresso preservados. Em Desktop, os quatro botões **Compras, Resumo, Análises e Resumo no e-mail** voltaram à lateral direita, com ícones padronizados; em Mobile/PWA ficam abaixo para não comprimir os valores. A quantidade de cartões, estado do mês, expansão de detalhes, ações de exclusão protegidas e carregamento de cinco em cinco continuam iguais. Sem mudanças de cálculos, serviços financeiros, Pluggy, banco, migrations, dependências ou `.env`. Reiniciar Node/PM2 e reabrir PWA após instalar (cache `v8.0.17-geral-compact1`). Documento: `docs/releases/8.0.17.md`.

### AcerttaPay 8.0.16 — Cards consolidados na Visão Mensal (/geral)

**Upgrade 8.0.15 → 8.0.16:** cada card mensal exibe mês, estado e contagem de cartões, com a visão financeira de `/summary`: Total nas faturas, Pago, Restante, Já reunido, Falta receber, Saldo em caixa e progresso dos pagamentos; não inclui a etiqueta “Visão consolidada”. Os valores de parcerias usam as mesmas tabelas de rateios e recebimentos da tela Resumo, consultados somente para meses carregados. Mantidos todos os botões de cada competência, expansão de cartões, bloqueio dos meses fechados e Carregar mais de cinco em cinco. Sem alterações nos serviços financeiros centrais, banco, migrations, `.env` ou dependências. Cache PWA: `v8.0.16-geral-summary-cards1`. Documento: `docs/releases/8.0.16.md`.

### AcerttaPay 8.0.15 — Visão Mensal progressiva (/geral)

**Upgrade 8.0.14 → 8.0.15:** `/geral` preserva o mês vigente (primeiro aberto disponível) e divide competências em três seções com carga independente: **Meses anteriores em aberto** (decrescente, só aparece quando houver), **Próximos meses em aberto** (crescente) e **Meses fechados** (decrescente). As seções iniciam com até cinco competências, e **Carregar mais** adiciona cinco por solicitação autenticada ao servidor; a última posição exibe **FIM**. O índice de meses é lido separadamente; as somas de cartões e pagamentos são consultadas somente para os meses efetivamente renderizados. O total no topo conta todas as competências reais. Os cabeçalhos adotam o conceito centralizado com ícones e linhas laterais sutis; indicadores: **Total nas faturas, Pago, Restante**. Chips/status recebem linguagem atualizada.

**Compatibilidade:** preservados integralmente os botões e links **Nova compra, Importar fatura, Compras, Resumo, Análises, Resumo no e-mail, Ver compras desse cartão e Apagar compras desse cartão**, incluindo confirmação protegida e bloqueio de exclusão para competência fechada; o modal de e-mail agora usa delegação de evento para os meses adicionados dinamicamente. Sem alterações em cálculos, banco, migrations, Pluggy, compartilhamentos ou `.env`. Sem `npm install`/`npm ci`; reiniciar Node/PM2 e reabrir PWA para atualizar o cache `v8.0.15-geral-progressive1`. Rollback de arquivos para 8.0.14 sem migration, mantendo o banco inalterado. Validar Desktop/Mobile/PWA, temas e controles após implantação em Pré-Produção.

### AcerttaPay 8.0.14 — Continuidade de Entradas e Saídas e regularização sem perdas

**Upgrade 8.0.13 → 8.0.14:** os dois fluxos de edição de nome principal (✓ na lista e **Salvar lançamentos** no modal, em Entradas e Saídas) passam a gravar a descrição do mês atual e de todas as competências futuras **da mesma recorrência**, sem atingir meses anteriores, outras pessoas ou lançamentos individuais de múltiplos itens. O ✓ interno ao modal continua sendo apenas confirmação local; o salvamento geral permanece o único comando que persiste as alterações do modal. Nomes futuros personalizados exigem confirmação explícita com assinatura que impede sobrescrita concorrente. Competências fechadas impedem toda a alteração, sem gravação parcial.

A rotina legada `ensureMonthlyFinanceScaffold()` não clona mais lançamentos sem `carry_key`; a rotina canônica só replica recorrências identificadas. Os valores futuros continuam começando em **R$ 0,00** e a interrupção prospectiva pela interface continua preservando valores anteriores.

**Regularização de dados existentes (etapa separada, aprovada):** o script `scripts/repair-finance-carry-keys-v8-0-14.py` e o manifesto `scripts/repair-finance-carry-keys-v8-0-14-manifest.json` reconhecem os **49 registros** dos usuários 1 e 3 do relatório fornecido. O script **não executa automaticamente ao iniciar ou migrar**: o padrão é apenas leitura, com validação por ID, usuário, descrição e competência, identificação de colisões/interrupções, e assinatura do estado financeiro. Com `--apply` exige aprovação da prévia, backup consistente SQLite/WAL, integridade, assinatura idêntica e transação. **Nenhuma compra, pagamento, valor, data ou descrição é alterada e não existe DELETE.**

**Academia, usuário 3, abril/2026:** o usuário confirmou que é um lançamento histórico, que não deve continuar. Para regularizar, execute a prévia com `--academy-mode historical`; o script preserva abril/2026 e cria uma exceção para interromper a propagação desde maio/2026. O modo `review` bloqueia a aplicação; `continue` foi removido para impedir erro operacional.

**Retificacao do reparo (19/12/2026):** Academia (usuario 3) e historica (`--academy-mode historical`, interrupcao de 05/2026 em diante). Conta Tim foi separada em uma chave historica de 10/2026 (com interrupcao a partir de 11/2026) e outra para a serie 08/2027 em diante. O manifesto e a assinatura foram atualizados; nao utilize o hash da previa anterior. A regularizacao nao gera automaticamente competencias ausentes.

**Procedimento:** instale a atualização sobre a 8.0.13 e reinicie Node/PM2; para o reparo dos dados, faça primeiro `python3 scripts/repair-finance-carry-keys-v8-0-14.py --db /opt/cartoes-jp-app/data/app.db --academy-mode review` e confira a prévia. A aplicação no banco real usa parâmetros de confirmação descritos em `docs/releases/8.0.14.md`, após backup e autorização do relatório específico. **Sem `npm install`, `npm run migrate`, alteração `.env` ou rebuild.** PWA: fechar/reabrir após instalar (cache `v8.0.14-finance-carry1`). Rollback de arquivos para 8.0.13 não reverte chaves aplicadas; use o backup SQLite anterior se for necessário reverter também os dados (com serviço parado). Homologar em Pré-Produção antes de Produção.

### AcerttaPay 8.0.13 — Descrições com lápis em Entradas e Saídas

**Upgrade 8.0.12 → 8.0.13:** os nomes das entradas e saídas em `/detalhamento` passam a ser exibidos como texto com lápis e ações ✓ (confirmar) / X (cancelar). Fora do modal, a confirmação atualiza imediatamente a descrição via endpoint existente `/finances/update/:id`, sujeito à autorização, validação e bloqueio de competência fechada. O nome principal de valor único ou múltiplo é editável também dentro do modal (quando este está em modo de edição); a descrição de cada lançamento individual usa o mesmo padrão. Dentro do modal, a confirmação é somente local: **Salvar lançamentos** permanece responsável pela gravação de todos os dados. Uma descrição em edição não confirmada bloqueia o salvamento, e novos lançamentos continuam nascendo diretamente editáveis. Os controles seguem o design system, temas claro/escuro e responsividade. Nenhum campo de banco, migration, cálculo, rotina Pluggy ou compartilhamento foi alterado. Cache PWA `v8.0.13-detail-text-pencil1`.

### AcerttaPay 8.0.12 — Cinco cartões e cinco compras em `/detalhamento`

**Upgrade 8.0.11 → 8.0.12:** `Meus cartões` mostra até 5 cartões com movimentação na competência: primeiro as faturas com saldo em aberto e, se necessário, as pagas para completar cinco. Cada grupo segue vencimento efetivo crescente. `Compras recentes` mostra até 5 compras, mais recentes primeiro. Nenhum favorito, alteração financeira ou novo campo de banco. Cache PWA `v8.0.12-detail-preview5`.

**Instalação:** aplicar exclusivamente sobre 8.0.11, reiniciar Node/PM2 e reabrir o PWA. Sem migration, dependência ou `.env`. **Rollback:** restaurar os arquivos 8.0.11 e reiniciar.

### AcerttaPay 8.0.11 — Modal de lançamentos múltiplos

**Upgrade 8.0.10 → 8.0.11:** em `/detalhamento`, os campos de data e valor de lançamentos existentes alternam corretamente entre texto com lápis e edição com confirmar/cancelar, eliminando a duplicação visual causada por CSS. Adicionar linha cria um rascunho na própria lista, com data padrão, valor R$ 0,00 e descrição vazia; o foco vai direto para a descrição. Um rascunho incompleto impede que outro seja criado antes de sua conclusão ou descarte. Somente **Salvar lançamentos** grava os dados. Linhas incompletas/zeradas não são persistidas. O mesmo comportamento se aplica a Entradas e Saídas em Desktop/Mobile/PWA e respeita meses fechados. Sem migration, novas dependências ou alteração de `.env`. Cache: `v8.0.11-detail-modal1`.

**Instalação:** somente sobre 8.0.10. Reiniciar Node/PM2 e fechar/reabrir o PWA. **Rollback:** restaurar arquivos 8.0.10, reiniciar e reabrir PWA; nenhuma migration para reverter. Dados financeiros previamente editados permanecem no banco.

### AcerttaPay 8.0.10 — Polimento de `/detalhamento`

**Upgrade 8.0.9 → 8.0.10:** refinamento visual dos campos de descrição de Entradas/Saídas, alinhamento vertical e tipografia dos inputs, ícones SVG idênticos aos de `/summary` nos editores de valor fixo e nos editores de data/valor do modal, comandos de data com espaço próprio, respiro antes de Pontos de atenção e logos um pouco maiores em Contas hoje. Nenhum cálculo, endpoint ou regra de continuidade/exclusão foi alterado. Cache: `v8.0.10-detail-polish1`.

**Instalação:** somente sobre 8.0.9, sem nova dependência, migration ou `.env`; restart Node/PM2 e reabertura do PWA. **Rollback:** voltar os arquivos à 8.0.9, reiniciar e reabrir o PWA; o rollback de código não restaura lançamentos que usuários já tenham excluído.

### AcerttaPay 8.0.9 — Detalhamento: lançamentos e continuidade

**Upgrade 8.0.8 → 8.0.9:** aplicar incremental apenas sobre a 8.0.8 consolidada, reiniciar Node/PM2, fechar e reabrir PWA (`v8.0.9-detail-finance1`). Sem nova migration, dependência ou alteração de `.env`.

- Miniaturas autenticadas de instituições por Item/Account Pluggy nas áreas Meus cartões, Compras recentes e Contas hoje; fallback para o símbolo AcerttaPay sem associação bancária.
- Pontos de atenção movido para o fim, preservando `#op-dashboard-alerts` e os links existentes.
- Entradas e Saídas de valor único com edição por lápis (Somar, Substituir, Zerar, Cancelar), campo inicialmente vazio e validação transacional do valor/fórmula anterior; fórmulas matemáticas continuam permitidas.
- Lançamentos variáveis mantêm modal, detalhe, data e marcação de pagamento; datas e valores existentes são exibidos como texto até clicar no lápis. Gravação do conjunto continua no botão Salvar.
- UI do modal modernizada com tipografia, campos e bordas do design system (Desktop/Mobile/PWA).
- Exclusão interrompe o mesmo `carry_key` desde o mês escolhido, inclusive meses futuros já inicializados. Exige prévia, confirmação adicional para competências futuras preenchidas/pagas e recusa com status 423 quando qualquer competência afetada estiver fechada. O corte persistente é consultado na inicialização mensal para impedir recriação. O banco existente já contém `monthly_finance_carry_exceptions`; não há nova estrutura.
- Linhas históricas sem `carry_key` não podem ser associadas com segurança a outras competências; a exclusão dessas linhas segue individual (sem inferência por nome).

### AcerttaPay 8.0.8 — Pagamentos parciais em `/summary`

A edição inline do **Valor pago** em Faturas e **Valor recebido** em Acertos inicia com a caixa vazia e mantém visível o montante já registrado. As ações são **Somar (+)**, **Substituir (=)**, **Zerar (borracha)** e **Cancelar (X)**. O servidor recebe valores em centavos inteiros, verifica a competência aberta e confirma atomicamente o valor anterior antes de gravar para impedir lançamentos aditivos duplicados e alterações silenciosas de outra aba. A tela recalcula os indicadores somente após resposta confirmada. A edição de vencimento permanece inalterada; nenhum cálculo de competência, rateio ou pagamento automático foi modificado.

**Upgrade 8.0.7 → 8.0.8:** aplicar o incremental sobre 8.0.7 completa, reiniciar o processo Node/PM2 e reabrir o PWA para carregar `v8.0.8-summary-payment-actions1`. Sem migration, `npm install`, rebuild ou mudança de `.env`.


### AcerttaPay 8.0.7 — Alinhamento vertical de Já reunido no Mobile/PWA

PATCH visual restrito ao card consolidado de `/summary` no celular: **Já reunido** permanece à esquerda, porém alinhado verticalmente ao centro entre **Falta receber** e **Saldo em caixa**. Os dois indicadores da direita, seus divisores, cores, valores e cálculos permanecem inalterados; o Desktop não é afetado.

**Upgrade 8.0.6 → 8.0.7:** aplicar apenas sobre a 8.0.6 consolidada; reiniciar Node/PM2, fechar e reabrir PWA para o cache `v8.0.7-summary-cash-align1`. Sem dependências, migrations, mudanças de `.env` ou rebuild.

### AcerttaPay 8.0.6 — Ajustes visuais do resumo Mobile/PWA

PATCH de apresentação sobre a 8.0.5: no resumo Mobile/PWA, **Restante negativo** passa a usar vermelho com contraste nos temas claro/escuro; **Saldo em caixa** é alinhado logo abaixo de **Falta receber**, na segunda coluna, preservando o recuo e o divisor existentes. A visualização Desktop, os cálculos, as edições e os dados permanecem intactos.

**Upgrade 8.0.5 → 8.0.6:** incremental somente sobre a 8.0.5 consolidada; reiniciar Node/PM2 e fechar/reabrir PWA para carregar o cache `v8.0.6-summary-mobile1`. Sem migration, dependência, mudança de `.env` ou rebuild.

### AcerttaPay 8.0.5 — Falta receber no resumo financeiro

O resumo consolidado de `/summary` passa a exibir **Falta receber** ao lado de **Já reunido** e **Saldo em caixa**, usando exatamente a soma dos saldos pendentes positivos por pessoa da tabela **Acertos por pessoa**. Pagamentos excedentes não abatem dívidas de outras pessoas. O valor atualiza depois de salvar alterações em **Valor recebido**, e o cabeçalho **Saldo pendente** é renomeado para **Falta receber** no Desktop e Mobile/PWA. No Desktop, o resumo apresenta cinco indicadores (2 de faturas + 3 de recebimentos/caixa) com divisor entre os grupos. No Mobile/PWA, Já reunido e Falta receber permanecem lado a lado e Saldo em caixa ocupa a linha seguinte no mesmo card, preservando os estilos e a legibilidade nos dois temas.

**Upgrade 8.0.4 → 8.0.5:** incremental somente sobre a árvore completa 8.0.4; reiniciar Node/PM2 e reabrir PWA para o cache `v8.0.5-summary-pending1`. Sem migration, nova dependência, mudança de `.env` ou rebuild.

### AcerttaPay 8.0.4 — polimento da apresentação de `/summary`

O resumo consolidado no Desktop assume a hierarquia visual de `/detalhamento`: título principal, linha de quatro indicadores, divisor central entre **Pago / Restante** e **Já reunido / Saldo em caixa**, e acompanhamento financeiro com valores atualizados após salvamento. O Mobile/PWA mantém sua estrutura homologada.

Nos três painéis do Desktop, a área de scroll deixa de reservar uma faixa vazia nos cabeçalhos. **Valor pago** tem mais espaço; tanto ele quanto **Valor recebido** ficam em uma única linha, alinhados aos cabeçalhos com área independente para o lápis. Em *Acertos por pessoa*, **Já entrou** passa a **Valor recebido** e **Ainda falta** passa a **Saldo pendente**, inclusive nos rótulos mobile. A coluna **Próximo passo** passa a **Compartilhar**, com ícone compacto WhatsApp apenas para administradores com telefone no cadastro, e compartilhamento geral para usuários sem essa possibilidade. **Pessoa** permanece; as duas tabelas por pessoa passam a mostrar miniatura da foto do cadastro (ou da conta vinculada com amizade ativa) e iniciais quando não houver foto. Na distribuição, os dois primeiros nomes ficam na mesma linha, com rolagem horizontal disponível. Nenhuma alteração de regras financeiras, rotas, permissões, banco ou dependências.

**Upgrade 8.0.3 → 8.0.4:** incremental exclusivamente sobre 8.0.3 completa; reiniciar Node/PM2 e reabrir PWA, cache `v8.0.4-summary-polish1`. Sem `npm ci`, migration, `.env` ou rebuild.

### AcerttaPay 8.0.3 — resumo financeiro consolidado em `/summary`

O resumo já utilizado no Mobile/PWA agora é exibido também no Desktop e acrescenta **Já reunido** e **Saldo em caixa**, dispensando o antigo painel separado. Em *Acertos por pessoa*, elimina-se a coluna duplicada **Pagamento**, mantendo **Já entrou** como valor editável por lápis. Em *Faturas do período*, **Valor pago** e **Vencimento** também são apresentados como texto com edição inline. As operações salvam via os endpoints assíncronos existentes; erros de gravação mantêm a edição aberta, e competência fechada permanece protegida. Vencimento pode retornar à data automática. Valores negativos e saldos pendentes mantêm contraste vermelho nos temas claro/escuro. O nome de cartão usa o logo Pluggy autenticado quando vinculado a uma instituição e o símbolo AcerttaPay nos cartões locais/sintéticos. Nenhuma alteração de cálculos, schema ou dependências.

**Upgrade 8.0.2 → 8.0.3:** aplicar incremental somente sobre a baseline completa 8.0.2; reiniciar Node/PM2 e fechar/reabrir o PWA. Não é necessária migration, instalação npm ou mudança de `.env`. Cache `v8.0.3-summary1`. Ver `docs/releases/8.0.3.md`.

### AcerttaPay 8.0.2 — bordas de entrega mais visíveis em `/month`

- Os avatares de participantes com status de entrega vermelho, amarelo, verde ou roxo agora exibem borda circular de **4 px** (antes 2 px); o neutro permanece com 2 px.
- Nenhuma regra de compartilhamento, cálculo, permissão, estrutura de dados, dependência ou `.env` mudou.

**Upgrade 8.0.1 → 8.0.2:** aplicar o incremental somente sobre a instalação consolidada 8.0.1; reiniciar Node/PM2 e fechar/reabrir o PWA. **Não requer** `npm run migrate`, `npm install`, `npm ci` ou rebuild. Cache `v8.0.2-avatar-ring1`. Ver `docs/releases/8.0.2.md`.

### AcerttaPay 8.0.1 — acabamento do envio, avatares e segurança do PIN

- Confirmações de envio em `/month` e `/txn` permanecem abertas com indicador de execução, resultado e **OK**; a reconciliação Pluggy usa o mesmo padrão, com relatório ao final.
- Em `/month`, uma borda discreta nos avatares informa **não enviada** (vermelha), **aguardando** (amarela), **efetivamente recebida** (verde), **contestada/bloqueada** (roxa) ou condição local/neutra.
- O logo passa a levar ao primeiro mês aberto a partir do mês atual; o gate de PIN não deixa a requisição prosseguir depois de responder.
- Sem alteração financeira, migrations, dependências, `.env` ou modificações em `/bank-account`; a investigação do push não gerou alteração neste patch.

**Upgrade 8.0.0 → 8.0.1:** aplicar incremental somente sobre a baseline completa 8.0.0, reiniciar Node/PM2 e fechar/reabrir o PWA. **Não executar `npm run migrate` por causa deste patch**, nem `npm install`/`npm ci`. Novos caches `v8.0.1-sharing-feedback1`.

### AcerttaPay 8.0.0 — compartilhamento unificado de compras

- Amizade ativa passa a autorizar novos recebimentos; compras compartilhadas usam um único vínculo por compra, remetente e destinatário.
- Remove o compartilhamento de cartão local inteiro e mantém a Central Pluggy somente para regras prospectivas por final e reconciliação explícita.
- Adiciona cartão virtual por remetente, mapeamento opcional para cartões locais, contestação/reenvio, duplicidade por destinatário e envio histórico explícito com dry-run em lote.
- Compras recebidas continuam sendo transações financeiras normais, preservando faturas, pagamentos, resumo, detalhamento e posição bancária.
- O histórico anterior não é compartilhado automaticamente; a Pré-Produção foi diagnosticada sem compartilhamentos materializados nos modelos antigos.
- Adiciona migration aditiva do novo domínio; não remove tabelas antigas, não altera `.env` e não adiciona dependências npm.
- `/bank-account` permanece byte a byte na referência visual protegida da 7.16.1.

**Upgrade 7.16.1 → 8.0.0:** fazer backup consistente do SQLite, aplicar o incremental, executar `npm run migrate`, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v8.0.0-sharing1`. Não é necessário `npm install` nem `npm ci`.

### AcerttaPay 7.16.1 — proteção da referência visual da Conta Bancária

- Restaura `/bank-account` exatamente ao template visual aprovado da 7.14.6, removendo somente dessa rota o escopo global introduzido na 7.16.0.
- Mantém a consolidação visual, tipografia, cards e componentes da 7.16.0 em todas as demais rotas.
- Adiciona regressão específica para impedir que a página usada como referência volte a receber `ap-ui-screen` ou `ap-ui-card` sem decisão explícita.
- Não altera cálculos, banco, Pluggy, permissões, compartilhamentos, importação ou regras financeiras.
- Não adiciona migration, dependência npm ou variável `.env`.

**Upgrade 7.16.0 → 7.16.1:** aplicar o incremental sobre a 7.16.0, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v7.16.1-bankreference1`. Não é necessário `npm install`, `npm ci` ou `npm run migrate`.

### AcerttaPay 7.16.0 — consolidação visual completa

- Usa `/bank-account` como referência para uma escala única de tipografia, superfícies, listas, KPIs, controles e estados vazios.
- Adiciona `public/design-system.css` como contrato visual canônico e aplica o escopo `ap-ui-screen` a todas as rotas renderizadas.
- Remove tamanhos arbitrários, raios excessivos e sombras decorativas das superfícies funcionais, preservando elevação apenas em overlays, menus, picklists, notificações e toasts.
- Mantém Desktop e Mobile/PWA como experiências distintas, com a mesma linguagem visual e densidades próprias para celular, paisagem, tablet e desktop.
- Não altera cálculos, banco, Pluggy, permissões, compartilhamentos, importação ou regras financeiras.
- Não adiciona migration, dependência npm ou variável `.env`.

**Upgrade 7.14.6 → 7.16.0:** aplicar o incremental sobre a 7.14.6, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v7.16.0-visualsystem1`. Não é necessário `npm install`, `npm ci` ou `npm run migrate`.

### AcerttaPay 7.14.6 — ciclo de vida Pluggy e notificações funcionais

- Trata `item/created` do webhook como criação automática de uma nova instituição: valida o Item com as credenciais do proprietário, registra a conexão, descobre contas/cartões e, quando o gatilho automático do webhook está habilitado, tenta a primeira `syncAndReconcile`.
- Trata `item/deleted` de forma não destrutiva: a instituição permanece no AcerttaPay como **desativada na Pluggy**, consultas automáticas/manuais são bloqueadas, contas BANK deixam a posição atual e histórico, vínculos, transações e rastreabilidade permanecem preservados.
- Mantém Item IDs distintos como conexões distintas; uma nova autorização no Passport não reaproveita silenciosamente vínculos da conexão antiga.
- Substitui as notificações genéricas de teste para `item/created` e `item/deleted` por mensagens funcionais cadastradas na **Central de Mensagens** (`NTF-069` e `NTF-070`), permitindo customização posterior de título e texto.
- Reaplica a correção do menu `•••` em `/people`, mantendo o menu do contato ativo acima das linhas seguintes no grid compacto de quatro perfis por linha.
- Não adiciona migration, dependência npm ou variável `.env`.

**Upgrade 7.14.5 → 7.14.6:** aplicar o incremental sobre a 7.14.5, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v7.14.6-webhooklife1`. Não é necessário `npm install`, `npm ci` ou `npm run migrate`.

### AcerttaPay 7.14.5 — fluxo bancário e hierarquia visual consolidada

- Renomeia o antigo conceito de saldo mensal para **Fluxo líquido**, calculado diretamente como Entradas `POSTED` menos Saídas `POSTED`, mantendo **Saldo atual** como a posição real informada pela Pluggy.
- Impede navegação da Conta Bancária para competências futuras, sem alterar a navegação futura de cartões.
- Limita **Despesas futuras** a débitos `PENDING` reais dos próximos 30 dias, respeitando o seletor multiconta e sem contaminar os indicadores financeiros.
- Reorganiza os KPIs Mobile da Conta Bancária em duas colunas e move títulos de seção para fora das superfícies de dados, seguindo o padrão de `/detalhamento`.
- Aplica a mesma hierarquia visual em `/import`, compacta **Meu Perfil /people** e usa quatro contatos por linha no Desktop, com ações recolhidas em menu.
- Corrige o rich-select de categorias em modais Mobile para respeitar o rodapé fixo, abrir para cima quando necessário e limitar sua altura ao espaço realmente disponível.
- Não adiciona migration, dependência npm ou variável `.env`.

**Upgrade 7.14.3 → 7.14.5:** aplicar o incremental diretamente sobre a 7.14.3, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v7.14.5-flowui1`. Não é necessário `npm install`, `npm ci` ou `npm run migrate`. A 7.14.4 de snapshots permanece descartada e não faz parte desta linha.

### AcerttaPay 7.14.3 — refinamento multiconta e alinhamento da Conta Bancária

- Normaliza os nomes das instituições somente na apresentação, preservando acrônimos curtos e o valor armazenado.
- Mostra **Atualizado até DD/MM às HH:MM** tanto na distribuição do saldo quanto na aba **Contas bancárias**, usando o `remote_updated_at` do Item Pluggy.
- Corrige o alinhamento à direita do resultado de **Posição após cartões** e centraliza os ícones dos KPIs na origem do CSS.
- Adiciona seletor multiconta global ao módulo: sem filtro, todas as contas participam; com subconjunto, saldo, fluxo, distribuição, categorias, maiores gastos, despesas futuras e extrato são calculados apenas para as contas marcadas.
- A seleção é preservada entre **Visão geral / Fluxo / Contas bancárias** e na troca de competência por query string; ao sair do módulo e entrar novamente pelo menu, o escopo volta para todas as contas.
- As obrigações e previsões de cartões continuam globais, pois pertencem à competência e não a uma conta bancária específica.

**Upgrade 7.14.2 → 7.14.3:** aplicar o incremental, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v7.14.3-bankscope1`. Não é necessário `npm install`, `npm ci` ou migration específica desta versão.

### AcerttaPay 7.14.2 — posição financeira da Conta Bancária

- corrige **Posição após cartões** para usar o mesmo estado financeiro do `/summary`: saldo atual das contas − cartões ainda em aberto + previsão de valores a receber de outras pessoas;
- considera pagamentos já registrados das faturas e recebimentos já registrados por pessoa, evitando dupla contagem;
- muda **Cartões x entradas** para o total geral dos cartões da competência, mantendo o mesmo universo financeiro do módulo bancário;
- detalha no card os três componentes do saldo final previsto sem transformar a tela em painel explicativo;
- mostra ao lado do banco a última atualização da instituição informada pela Pluggy (`remote_updated_at` / `lastUpdatedAt`);
- padroniza o filtro de conta do extrato com o `data-op-rich-select` do design system, incluindo logo e final da conta;
- não altera schema, dependências npm ou variáveis de ambiente.

**Upgrade 7.14.1 → 7.14.2:** aplicar o incremental, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v7.14.2-bankfinance1`. Não é necessário `npm install`, `npm ci` ou migration específica desta versão.

### AcerttaPay 7.14.1 — refinamento UI/UX da Conta Bancária

- aproxima **Visão geral**, **Fluxo** e **Contas bancárias** do layout financeiro aprovado, usando exclusivamente a paleta e os componentes reais do AcerttaPay;
- integra **Conta Bancária** ao seletor global de competência da topbar, removendo o seletor de mês interno e preservando a aba ativa ao navegar entre meses;
- usa os logos institucionais já resolvidos pelo Pluggy nas contas, distribuição de saldo, maiores gastos e extrato, com o fallback institucional existente;
- compacta a tela do Item Pluggy: o bloco bancário só aparece quando há conta `BANK` descoberta e os textos explicativos não essenciais foram removidos;
- corrige o modal de ativação para retornar ao mesmo Item Pluggy após **Ativar selecionadas**, sem interromper a configuração em andamento;
- preserva as regras financeiras da V1: transferências próprias continuam no extrato e fora das métricas analíticas; pagamentos de fatura continuam visíveis e sem dupla contagem no consolidado;
- não altera schema, dependências npm ou variáveis de ambiente.

**Upgrade 7.14.0 → 7.14.1:** aplicar o incremental, reiniciar Node/PM2 e fechar/reabrir o PWA para ativar o cache `v7.14.1-bankui1`. Não é necessário `npm install`, `npm ci` ou migration específica desta versão.

### AcerttaPay 7.14.0 — Conta Bancária V1

- adiciona o módulo **Conta Bancária** separado do pipeline de cartões de crédito;
- descobre contas `BANK` por Item, sempre desativadas até opt-in individual do usuário;
- importa o histórico disponibilizado pela Pluggy na primeira ativação e preserva-o após desativação;
- cria **Visão geral**, **Fluxo** e **Contas bancárias**, com saldo, extrato, categorias bancárias e insights read-only com cartões;
- exclui transferências entre contas próprias e pagamentos de fatura das métricas consolidadas apropriadas, mantendo ambos visíveis no extrato;
- adiciona **Contas hoje** em `/detalhamento` fora da **Visão financeira do mês**;
- ajusta a navegação condicional: no celular, **Conta Bancária** ocupa a quarta posição quando o módulo está ativo e **Resumo** vai para **Mais**; no Desktop, **Conta Bancária** aparece na lateral;
- mantém scheduler de 6 horas e webhook 7.13.1 como gatilhos do mesmo pipeline, sem novo endpoint público;
- adiciona migration aditiva para `pluggy_bank_item_state`, `pluggy_bank_accounts` e `pluggy_bank_transactions`; sem dependência nova ou alteração de `.env`.

**Upgrade 7.13.1 → 7.14.0:** backup do SQLite, aplicar o incremental, executar `npm run migrate`, reiniciar Node/PM2 e fechar/reabrir o PWA. Depois, usar **Verificar agora** nos Items existentes para descobrir contas BANK; nenhuma será ativada automaticamente. Cache `v7.14.0-bankv1`.

### AcerttaPay 7.13.1 — webhook Pluggy isolado por usuário

- move a configuração de webhook de Admin/.env para **Configurações → Pluggy** de cada usuário;
- adiciona `pluggy_webhook_configs`, com secrets criptografados por usuário usando `PLUGGY_ENCRYPTION_KEY`;
- permite header secret e signing secret atuais + anteriores para rotação segura;
- usa `clientId` apenas para localizar candidatos e só aceita a entrega após validar o header secreto e `X-Pluggy-Signature` daquele usuário;
- separa journals em `data/pluggy-webhooks/user-<id>/AAAA-MM-DD.jsonl`;
- notifica somente o proprietário da integração, nunca todos os admins;
- remove completamente `PLUGGY_WEBHOOK_*` do `.env`, mantendo apenas `PLUGGY_ENCRYPTION_KEY` como chave-mestra local;
- preserva o polling de 6 horas e o webhook como gatilho adicional do mesmo pipeline L5.

**Upgrade 7.13.0 → 7.13.1:** backup do SQLite, aplicar o incremental, executar `npm run migrate`, reiniciar Node/PM2 e configurar o webhook em **Configurações → Pluggy**. Cache `v7.13.1-webhookuser1`.

### AcerttaPay 7.13.0 — webhooks Pluggy/Passaporte com fila persistente

> **Histórico:** a configuração global em Admin/.env descrita nesta seção pertence somente à 7.13.0 e foi substituída na 7.13.1 pela configuração isolada por usuário em **Configurações → Pluggy**.

- adiciona a rota pública autenticada `POST /webhooks/pluggy`, protegida por header secreto e `X-Pluggy-Signature` HMAC sobre o corpo bruto;
- persiste cada `eventId` em `pluggy_webhook_events` para idempotência, retry e recuperação após restart;
- grava cada entrega autenticada em JSONL diário dentro de `data/pluggy-webhooks/` para a fase de observação, sem incluir secrets/cabeçalhos;
- envia uma notificação temporária aos administradores para cada `eventId` novo, controlável em **Admin → Webhook Pluggy**;
- eventos `item/updated` e `transactions/created|updated|deleted` apenas acionam o pipeline financeiro L5 existente, com `trigger_kind=webhook`;
- múltiplos eventos do mesmo Item são agrupados antes da sincronização; itens pausados, credenciais pausadas e políticas manuais continuam respeitados;
- eventos desconhecidos, de erro, login, espera ou exclusão são observados e armazenados, sem mutação financeira automática;
- o scheduler de 6 horas permanece ativo como fallback e a ação manual continua disponível;
- os secrets podem ser semeados pelo `.env` ou gerenciados no Admin; campos sensíveis ficam mascarados e aceitam rotação por valor anterior;
- migration aditiva, sem dependência nova.

**Upgrade 7.12.5 → 7.13.0:** fazer backup do SQLite, aplicar o ZIP incremental, executar `npm run migrate`, configurar **Admin → Webhook Pluggy**, reiniciar e fechar/reabrir o PWA. Cache `v7.13.0-pluggywebhook1`. O polling de 6 horas não deve ser removido nesta fase de observação.

### AcerttaPay 7.12.5 — alinhamento do status Pluggy no Mobile/PWA

- alinha `Pluggy / Fatura Aberta|Fechada` à esquerda nos cards de compra Mobile/PWA, seguindo a mesma coluna visual das demais informações;
- preserva conteúdo, status, cartão, categoria, participantes e comportamento Desktop;
- sem migration, dependência nova, `.env` ou alteração financeira.

**Upgrade 7.12.4 → 7.12.5:** aplicar o ZIP incremental, reiniciar e fechar/reabrir o PWA. Cache `v7.12.5-pluggyleft1`.

### AcerttaPay 7.12.4 — filtros Mobile/PWA e identificação do cartão

- simplifica os filtros de Compras no Mobile/PWA: o botão da busca passa a ser a única entrada para o painel avançado;
- remove os chips redundantes e o aviso de revisão da tela de Compras;
- mostra uma faixa compacta **Filtros aplicados + Limpar** somente quando filtros avançados estiverem ativos, preservando a busca textual ao limpar;
- destaca discretamente o botão de filtros enquanto houver filtros avançados aplicados;
- exibe nos cards Mobile/PWA o nome do cartão e o final mascarado `•••• 1234`, entre descrição/valor e categoria/data;
- preserva status Pluggy, participantes, layout Desktop e regras financeiras.

**Upgrade 7.12.3 → 7.12.4:** aplicar o ZIP incremental, reiniciar e fechar/reabrir o PWA. Não requer `npm run migrate`, `npm install`, `npm ci` nem alteração de `.env`. Cache `v7.12.4-mobilefilters1`.

### AcerttaPay 7.12.3 — refinamentos de Settings e categorias

- remove placeholders vazios do Perfil que podiam renderizar faixas decorativas sem conteúdo;
- compacta **Receber por Pix**, reduzindo espaço ocioso sem remover campos, resumo ou validações;
- mantém o gerenciador de categorias aberto após renomear/remover, preservando a posição de rolagem da lista;
- mantém POST + redirect como fallback sem JavaScript, com resposta JSON apenas para as mutações em-place;
- não altera banco, regras financeiras, dependências ou `.env`.

**Upgrade 7.12.2 → 7.12.3:** aplicar o ZIP incremental, reiniciar e fechar/reabrir o PWA. Não requer `npm run migrate`, `npm install`, `npm ci` nem alteração de `.env`. Cache `v7.12.3-settingsrefine1`.

### AcerttaPay 7.12.2 — Settings, pilha de modais e paridade de Nova compra

- remove na origem o estilo global que ainda transformava `.op-settings-content` em um grande card, deixando cada seção de Configurações visualmente independente como previsto pelo design system;
- posiciona confirmações globais acima do modal de gerenciamento de categorias e impede que `Esc` feche o gerenciador ao mesmo tempo que a confirmação;
- adota o conteúdo do modal **Nova compra** de `/month` como referência também em `/detalhamento` e `/home`, incluindo textos de ajuda, nomes de campos e descrições de categoria, lançamento individual e recorrência;
- adiciona regressões específicas para a ordem efetiva das camadas, para o wrapper de Settings e para a paridade textual dos três fluxos de Nova compra.

**Upgrade 7.12.1 → 7.12.2:** aplicar o ZIP incremental, reiniciar e fechar/reabrir o PWA. Não requer `npm run migrate`, `npm install`, `npm ci` nem alteração de `.env`. Cache `v7.12.2-settingsstack1`.

### AcerttaPay 7.12.1 — Polimento de modais e Configurações

- redistribui no Desktop a primeira linha do modal **Nova compra**, dando mais espaço ao cartão e reduzindo Data, Valor e Parcelas sem alterar o layout Mobile/PWA;
- faz os rich-selects abertos dentro de modais flutuarem sobre a área rolável, com altura limitada ao viewport, evitando que listas longas empurrem ou escondam o rodapé;
- normaliza os rótulos de campos de modais para caixa de sentença, preservando siglas escritas no template;
- deixa `/settings` alinhado ao design system atual: cabeçalho e explicação no fluxo da página, seguidos por uma superfície dedicada, sem um grande card envolvendo todas as seções;
- reduz **Categorias** em Configurações a um resumo com botão **Gerenciar categorias**; o cadastro completo abre em modal dedicado com rolagem interna;
- adiciona títulos coerentes a Perfil, Alertas, Receber por Pix, Segurança e Pluggy, mantendo todas as regras e persistências existentes.

**Upgrade 7.12.0 → 7.12.1:** aplicar o ZIP incremental, reiniciar e fechar/reabrir o PWA. Não requer `npm run migrate`, `npm install`, `npm ci` nem alteração de `.env`. Cache `v7.12.1-settingsmodal1`.

### AcerttaPay 7.12.0 — Categorias em Configurações e picklists de compras

- remove o gerenciamento administrativo de categorias de `/month` e leva a função para uma seção permanente em `/settings`;
- permite criar, renomear e remover categorias em uma lista limpa, sem o antigo card expansível;
- `Remover` apenas desativa a categoria para novos lançamentos: compras e recorrências antigas preservam a identidade e o nome histórico;
- invalida somente os mapeamentos automáticos Pluggy ligados à categoria removida, sem alterar compras existentes;
- adiciona `seed_key` estável às categorias padrão, permitindo renomeá-las sem que o seed recrie o nome original;
- padroniza os picklists de cartão e categoria em criação/edição/ações relacionadas com o rich-select do design system;
- o cartão mostra bandeira e final quando disponíveis e o seletor de categoria oferece busca e criação rápida;
- mantém o `<select>` nativo oculto como contrato interno, preservando drafts, validação backend, cálculo da primeira fatura e regras financeiras.

**Upgrade 7.11.0 → 7.12.0:** aplicar o ZIP incremental, executar `npm run migrate`, reiniciar e fechar/reabrir o PWA. Sem `npm install`, `npm ci` ou alteração de `.env`. Cache `v7.12.0-categoriesux1`.

### AcerttaPay 7.11.0 — Categorias Pluggy oficiais em português

- passa a usar `categoryId` como identidade estável da categoria bancária, em vez de criar a categoria local diretamente a partir do texto inglês da transação;
- sincroniza `GET /categories` da Pluggy em cache local de 24 horas e usa `descriptionTranslated` como tradução oficial em português;
- reaproveita categorias padrão inequívocas do AcerttaPay (por exemplo: Farmácia, Mercado, Transporte, Combustível, Restaurante, Saúde, Educação, Vestuário, Pets, Casa, Viagem e Lazer);
- quando não há equivalente padrão, cria a categoria com a tradução oficial da Pluggy;
- mantém um mapeamento por usuário entre `categoryId` Pluggy e `purchase_category_id`, preservando renomes/organização local posteriores;
- se a taxonomia oficial estiver temporariamente indisponível, não cria uma categoria nova em inglês: a compra permanece sem categoria automática até uma sincronização futura;
- escolhas manuais já continuam preservadas e não são sobrescritas;
- o reset controlado de Pré-Produção remove os mapeamentos do usuário, mas preserva o catálogo global em cache.

**Upgrade 7.10.0 → 7.11.0:** aplicar o ZIP incremental, executar `npm run migrate`, reiniciar a aplicação e fechar/reabrir o PWA. Não requer `npm install`, `npm ci` ou alteração de `.env`. Cache `v7.11.0-categories1`.

### AcerttaPay 7.10.0 — Atenção persistente e refinamentos de interface

- substitui em `/detalhamento` os chips legados de `Pago`, datas e `Adicionar dia` por metadados financeiros compactos, separando visualmente estado, informação e ação;
- corrige a âncora de **Pontos de atenção** para respeitar a topbar sticky e revelar o card completo ao navegar pelo atalho;
- no Mobile/PWA, **Mais → Aparência** fecha o menu Mais antes de abrir o seletor claro/escuro, evitando overlays concorrentes;
- possíveis duplicidades Pluggy mantêm o aviso imediato existente e passam a receber **no máximo 1 lembrete por dia** enquanto a revisão continuar aberta;
- compras sem pessoas definidas ganham aviso imediato na detecção e **no máximo 1 lembrete diário** até receberem distribuição;
- os lembretes reutilizam o mesmo horário/fuso configurado para a agenda automática do servidor e possuem preferências independentes por usuário;
- as seis novas mensagens ficam na **Central de Mensagens**, permitindo editar título/corpo sem novo pacote;
- a migration aditiva cria apenas o estado mínimo dos avisos persistentes e as duas preferências, sem alterar compras, rateios ou dados Pluggy;
- PWA: caches `v7.10.0-attention1`.

**Upgrade 7.9.0 → 7.10.0:** aplicar o ZIP incremental, executar `npm run migrate`, reiniciar a aplicação e fechar/reabrir o PWA. Não há dependência nova nem alteração de `.env`.

### AcerttaPay 7.9.0 — Competência Pluggy pelo ciclo financeiro real

- trata `operation_type=PAGAMENTO_FATURA` como pagamento antes de avaliar `DEBIT/CREDIT`, impedindo pagamento de fatura de virar compra local;
- para transações `POSTED`, usa a fatura concreta (`bill_id → due_date`) como fonte definitiva da competência;
- para transações `PENDING` comuns, confronta `transaction_date` com os fechamentos reais conhecidos e projeta o próximo ciclo pelo contrato `close_day`/`due_day`;
- para parcelas `PENDING`, usa a família parcelada e âncoras confiáveis para avançar uma competência por parcela, sem confiar no `forecast_month` quando ele contradiz o ciclo;
- famílias com número de parcela duplicado, âncoras conflitantes ou snapshots históricos sem ciclo confiável permanecem para revisão em vez de serem deslocadas silenciosamente;
- `forecast_month` continua armazenado para auditoria, junto com a competência resolvida, sua fonte e confiança;
- a simulação multi-instituição com 3.363 transações reproduziu exatamente seis correções de alta confiança: cinco compras Sam’s Club após o fechamento e a parcela `NOGUEIRA AUTO PEC 08/10` do Carrefour;
- PWA: caches `v7.9.0-competence1`.

**Upgrade 7.8.0 → 7.9.0:** aplicar o ZIP incremental, reiniciar a aplicação e fechar/reabrir o PWA. Não há migration nova, dependência nova ou alteração de `.env`. Para uma reimportação limpa, o reset/limpeza dos dados Pluggy continua sendo uma operação separada e explicitamente autorizada.

### AcerttaPay 7.8.0 — Famílias de parcelas Pluggy e quitação visual

- corrige a identidade persistida das famílias parceladas Pluggy usando conta, final do cartão, total de parcelas, timestamp original da compra e descrição/estabelecimento normalizados;
- consolida, durante a reconciliação do Item, grupos fragmentados apenas quando a família é inequívoca; ocorrências ambíguas ou regras conflitantes permanecem separadas;
- preserva rateios já existentes e reaplica uma regra compatível somente às parcelas da mesma família que ainda não tenham decisão local;
- mantém a regra para parcelas futuras e não pergunta por profundidade quando a parcela atual já é a última (`N/N`);
- adiciona `card_last4` e `purchase_datetime` às tabelas de grupos/membros por migration aditiva;
- em Saídas fixas já marcadas como **Pago**, mantém o dia de vencimento editável, mas remove o tom visual de pendência/alerta do botão;
- PWA: caches `v7.8.0-installments1`.

**Upgrade 7.7.0 → 7.8.0:** aplicar o ZIP incremental, executar `npm run migrate`, reiniciar a aplicação e fechar/reabrir o PWA. Não há dependências novas nem alteração de `.env`. A consolidação das famílias existentes ocorre de forma conservadora na próxima reconciliação/sincronização de cada Item Pluggy.

### AcerttaPay 7.7.0 — Navegação mensal persistente

- move o controle mensal do Desktop para a barra superior nas telas `/detalhamento`, `/month`, `/summary`, `/cards-overview` e `/analytics`;
- usa **Anterior**, **Compras · MM/AAAA** e **Próximo** na mesma rota mensal, removendo controles duplicados dos Heroes;
- replica no Mobile/PWA um seletor mensal compartilhado no topo das mesmas telas, inclusive em paisagem;
- mantém a competência escolhida ao navegar pelo aplicativo: Painel, Compras, Resumo, Cartões e Análises continuam no mesmo mês;
- somente clicar na marca **AcerttaPay** redefine a navegação para o mês corrente;
- exibe **Fechar/Abrir mês** e **Nova compra** lado a lado em celulares tanto em retrato quanto em paisagem;
- inclui `/cards-overview` no contexto mensal persistente e atualiza os caches PWA para `v7.7.0-monthnav1`.

**Instalação:** aplicar o ZIP incremental sobre **7.6.3**, reiniciar a aplicação e fechar/reabrir o PWA. Sem migration, novas dependências ou alteração de `.env`.

### AcerttaPay 7.6.3 — Tipografia do Resumo e nome Pluggy persistente

- padroniza em Desktop a escala tipográfica de **Faturas do período**, **Acertos por pessoa** e **Distribuição por pessoa e cartão**, preservando a composição Mobile/PWA;
- rebalanceia somente as colunas de **Faturas do período** para acomodar a fonte maior sem desfazer o alinhamento entre os dois painéis superiores;
- remove a escala exagerada da coluna **Pessoa** em Distribuição por pessoa e cartão;
- ao vincular uma conta/cartão Pluggy a um cartão local, persiste o nome normalizado da Pluggy em `cards.name`, fazendo o novo nome chegar naturalmente a Resumo, Visão Mensal, detalhamentos, WhatsApp, imagens e demais fluxos que consultam o cartão local;
- a renomeação é atômica com o vínculo e respeita a unicidade de nomes por usuário; desvincular não restaura automaticamente o nome anterior;
- atualiza os caches PWA para `v7.6.3-summaryname1`.

### AcerttaPay 7.6.2 — Refinamentos finais de homologação

- separa estruturalmente em `/month` o título **Lançamentos do período** e a ação **Selecionar em lote** da superfície da tabela;
- usa em `/pluggy/items/:itemId/accounts/:accountId` a mesma grade responsiva de cartões físicos de `/cards`, preservando Tipo, Pessoa, compartilhamento e Detalhes abaixo de cada final;
- simplifica o rodapé de **Possíveis transações repetidas**, removendo o texto auxiliar e mantendo as três ações em uma única linha no Desktop, na ordem: manter, importar/mostrar e sobrescrever;
- atualiza os caches PWA para `v7.6.2-polish2`.

**Instalação:** aplicar o ZIP incremental sobre **7.6.1**, reiniciar a aplicação e fechar/reabrir o PWA. Sem migration, novas dependências ou alteração de `.env`.

### AcerttaPay 7.6.1 — Homologação visual e cartões Pluggy

- remove as últimas faixas de fundo legadas em `/detalhamento` e `/month`;
- ajusta a barra de atalhos de `/people` ao conteúdo em Desktop/tablet;
- amplia `/settings` para a largura útil com reorganização interna dos campos no Desktop, preservando o layout Mobile;
- reutiliza a mesma frente física de cartão de `/cards` nos finais identificados em `/pluggy/items/:itemId/accounts/:accountId`, mantendo Tipo, Pessoa, compartilhamento e Detalhes logo abaixo;
- atualiza os caches PWA para `v7.6.1-polish1`.

**Instalação:** aplicar o ZIP incremental sobre **7.6.0**, reiniciar a aplicação e fechar/reabrir o PWA. Sem migration, novas dependências ou alteração de `.env`.

### AcerttaPay 7.6.0 — Design system unificado

**MINOR visual compatível sobre 7.5.0, sem migration, dependências ou alteração de regras financeiras.** A linguagem visual limpa da interface atual passa a ser o padrão global: títulos de página deixam de funcionar como banners decorativos, seções operacionais usam título/ação fora da superfície de dados quando isso melhora a hierarquia, sombras decorativas são removidas e bordas, raios, espaçamentos, controles e tipografia passam a consumir uma escala comum. Dashboard, Resumo, Compras, Cartões, Analytics, Minha Rede, Configurações, Pluggy/Open Finance, Importação, Compartilhamentos, WhatsApp e Administração compartilham os mesmos primitives visuais; modais, alertas semânticos e o desenho dos cartões bancários preservam tratamento próprio porque comunicam função diferente.

Mobile/PWA/iOS e Desktop continuam sendo interfaces distintas quando o espaço e a navegação exigem isso. Celulares mantêm shell, barra inferior e densidade própria em retrato/paisagem; tablets/2 em 1 e Desktop mantêm o shell Desktop, com mais respiro. A identidade de cores, tipografia, superfícies e controles é comum aos dois modos sem reintroduzir uma interface híbrida.

**Instalação:** aplicar o ZIP incremental sobre **7.5.0**, confirmar `package.json` **7.6.0**, reiniciar a aplicação e fechar/reabrir o PWA para renovar os caches `v7.6.0-design1`. Não requer `npm install`, `npm ci`, `npm run migrate`, alteração de `.env` ou rebuild de frontend. Homologar temas claro/escuro, celular retrato/paisagem, tablet touch e Desktop antes de promover para Produção.

### AcerttaPay 7.5.0 — Duas interfaces e sobrescrita Pluggy em lote

**MINOR compatível sobre 7.4.2, sem migration ou dependências novas.** A seleção de interface deixa de usar `hover` ou ponteiro touch como sinônimo de tipo de aparelho. Celulares permanecem na interface Mobile/PWA ao girar para paisagem, com barra inferior e os componentes atuais; `/detalhamento` e `/cards-overview` recebem composições horizontais próprias. Tablets, iPads e Windows 2 em 1 usam a interface Desktop completa mesmo quando possuem tela touch, com variante compacta para larguras menores. A topbar desktop antiga, o seletor `?desktop=legacy` e os blocos legados de hero/KPIs de `/detalhamento` foram removidos do HTML.

Na revisão de possíveis duplicidades Pluggy, o seletor **Compra existente** deixa de aparecer quando existe apenas um alvo manual compatível. Casos realmente ambíguos continuam exigindo escolha explícita. As ações não destrutivas usam o padrão secundário; **Importar e sobrescrever** e **Importar e sobrescrever todas** usam o padrão destrutivo vermelho e exigem confirmação pelo modal do design system. A ação em lote atua somente em casos do titular com um único alvo manual inequívoco e continua passando por todas as proteções financeiras, auditoria e transação SQLite existentes. Casos compartilhados, ambíguos ou bloqueados permanecem na fila.

**Instalação:** aplicar o ZIP incremental sobre **7.4.2**, confirmar `package.json` **7.5.0**, reiniciar a aplicação e fechar/reabrir o PWA para renovar os caches `v7.5.0-layout1`. Não requer `npm install`, `npm ci`, `npm run migrate`, alteração de `.env` ou rebuild de dependências. Homologar celulares em retrato e paisagem, tablet touch em ambas as orientações, desktop, temas claro/escuro e o fluxo real de duplicidades Pluggy antes de promover para Produção.

### AcerttaPay 7.4.2 — Ações de compartilhamento visíveis no PWA

PATCH de apresentação sobre **7.4.1**, sem migration, dependências ou alterações financeiras. Em `/whatsapp/:year/:month/:personId`, os botões **Resumo**, **Baixar imagem** e **Enviar no WhatsApp** (quando a pessoa possui telefone) aparecem em linhas completas no modo retrato, sem rolagem horizontal oculta. A experiência desktop é preservada. Os atalhos do menu desktop e do menu Mais mobile continuam apontando para a distribuição do Resumo, mas utilizam a descrição neutra **“Imagem e resumo por pessoa”**. O envio automático pelo WhatsApp permanece restrito aos administradores no backend; usuários comuns acessam o resumo e a geração de imagem.

**Instalação:** aplicar ZIP incremental sobre **7.4.1**, reiniciar a aplicação e fechar/reabrir o PWA (cache `v7.4.2-whatsapp1`). Não requer `npm install`, `npm ci`, `npm run migrate`, alteração de `.env` ou rebuild de dependências. Validar em Pre-Prod o envio no PWA vertical, a ausência do botão para pessoa sem telefone e as permissões de usuários comuns.

### AcerttaPay 7.4.1 — Resumo mobile com campos alinhados

PATCH visual sobre a 7.4.0. No Resumo Mobile/PWA, **Faturas do período** apresenta Fatura e Restante lado a lado, seguidos de Vencimento e Pago em duas colunas, com **inputs de mesma altura (44 px)**. A data calculada aparece abaixo do input sem deslocar seu alinhamento; em larguras inferiores a 360 px, os campos editáveis ocupam linhas inteiras para evitar cortes do seletor de data. Em **Acertos por pessoa**, Já entrou e Restante ficam alinhados à direita do card. A composição desktop, os cálculos, o autosave e os dados financeiros permanecem inalterados.

**Instalação:** aplicar ZIP incremental sobre **7.4.0**, reiniciar o processo e fechar/reabrir o PWA (cache `v7.4.1-summary1`). **Não requer** `npm install`, `npm ci`, `npm run migrate`, alterações de `.env` ou rebuild de dependências. Validar em Pre-Prod os inputs e autosave em telas 320/360/390 px e nos temas claro/escuro.

### AcerttaPay 7.4.0 — Compartilhamento por cartão local e sobrescrita segura

**MINOR sobre 7.3.4, com migration aditiva obrigatória.** A central `/pluggy/compartilhamentos` permite convidar um contato vinculado à Minha Rede para compartilhar um **cartão local** específico. A autorização independe do final bancário e da origem da compra: manual, PDF/CSV ou Pluggy. Apenas as compras com rateio positivo para a pessoa são projetadas; o destinatário vê o valor da própria participação, não o valor integral. A autorização de outros cartões da mesma instituição não é presumida.

Ao aceitar o convite, o destinatário escolhe ou cria seu cartão local. Compras cuja **data original** é anterior ou igual ao dia do aceite ficam para revisão, com decisões individuais ou em lote; compras posteriores são projetadas automaticamente. Parcelas de uma mesma compra histórica são tratadas como um grupo: a decisão de importar/ignorar alcança as parcelas presentes e orienta as parcelas futuras. Decisões são independentes do titular. O destinatário pode ignorar, importar mantendo ambas ou importar e sobrescrever uma compra manual compatível. Na sobrescrita, preservam-se o ID local, categoria manual e rateios; em caso de revogação, uma compra manual independente não é apagada. Competências fechadas, vínculos bancários já ativos e casos ambíguos são protegidos.

A revisão de duplicidades Pluggy do titular também oferece **Importar e sobrescrever**, vinculando a transação bancária à compra manual selecionada, sem excluir a compra nem seus rateios. A ação registra auditoria (`pluggy_overwrite_audit`). Não é oferecida para alvos importados de PDF, parcelamentos locais, compras já vinculadas ou períodos fechados.

**Categorias Pluggy:** o fluxo `/pluggy` agora recebe o mesmo resolvedor de categorias da sincronização agendada; reutiliza categorias existentes ou cria novas no pool do usuário. Categorias manuais nunca são sobrescritas. A nova projeção compartilhada usa o pool do destinatário.

**Resumo:** removido definitivamente o bloco redundante “Enviar resumo por pessoa” em Desktop e Mobile/PWA. A geração de imagem e o WhatsApp permanecem na tabela **Distribuição por pessoa e cartão** e nos atalhos de navegação.

**Instalação:** aplicar o ZIP incremental sobre **7.3.4**, executar `npm run migrate`, reiniciar a aplicação e fechar/reabrir o PWA (cache `v7.4.0-share1`). Sem novas dependências, `npm ci`, alterações de `.env` ou rebuild de frontend. O script `reset-pluggy-preprod.js` continua separado; executar seu dry-run e confirmar backup antes de qualquer limpeza. O reset não remove cartões locais ou credenciais e recusa exclusão quando há compartilhamentos locais ativos dependentes das compras Pluggy.

**Homologação prioritária:** convite/aceite em duas contas, compra manual/PDF/Pluggy, alteração e retirada de rateio, histórico parcelado, três decisões de duplicidade, categoria Pluggy e PWA claro/escuro. Não promover para Produção antes de validar com dados reais em Pré-Produção.

### Correção Pluggy 7.3.4 — migração entre Items e reset controlado de Pré-Produção

PATCH sobre a 7.3.3, com migration aditiva de índices (`idx_pluggy_financial_bank_identity` e `idx_txn_duplicate_lookup`) e sem dependências novas. Quando uma conexão do Dashboard é substituída por outra do Passaporte, a identidade bancária é verificada por **usuário + Account ID + Transaction ID**, inclusive entre Items diferentes. Se o Item antigo já foi removido e os dados financeiros locais coincidem, o vínculo é transferido atomicamente para a nova conexão, preservando a compra original, os rateios, a categoria e o histórico; um evento `item_migrated` registra a operação. Quando o Item antigo ainda está cadastrado, os dados divergem ou há dependências de compartilhamento/parcelamento, a importação fica retida para revisão, sem criar outra compra. Exclusões manuais anteriores permanecem suprimidas.

**Reset de Pré-Produção (independente da aplicação):** `scripts/reset-pluggy-preprod.js` executa apenas simulação por padrão e exige backup SQLite consistente e confirmação explícita para aplicar. Apaga os registros e compras **originados no Pluggy** do usuário, incluindo snapshots, vínculos, políticas, grupos de parcelamento, duplicidades e projeções derivadas. Preserva **Client ID/Secret criptografado, cartões locais/manuais, compras manuais/PDF/CSV, pessoas, categorias e configurações**. Não exclui automaticamente nenhum cartão da tabela `cards`, pois esses cartões são cadastrados localmente e podem ser compartilhados por compras manuais. Para compartilhamentos com outros usuários exige `--include-shared` após inspeção.

```bash
# Pare a aplicação/worker antes de executar. Dry-run (não altera nada):
node scripts/reset-pluggy-preprod.js --db /opt/cartoes-jp-app/data/app.db --user-id 1

# Depois de conferir as contagens e ter certeza de que é Pre-Prod:
node scripts/reset-pluggy-preprod.js --db /opt/cartoes-jp-app/data/app.db --user-id 1 \
  --apply --preprod --confirm RESET-PLUGGY-1 \
  --backup /opt/cartoes-jp-app/data/app-backup-pre-reset-734.db
```

O backup indicado deve ter um nome novo, em diretório existente. A execução aborta se houver sincronização ativa, guardas financeiras, referências desconhecidas ou compartilhamentos com outros usuários sem confirmação específica. Após o reset, reinicie a aplicação, confirme as credenciais e refaça os vínculos dos Items e contas com os cartões locais antes de reimportar.

**Upgrade 7.3.3 → 7.3.4:** aplicar ZIP incremental, executar **`npm run migrate`**, reiniciar o processo e validar importação/duplicidades Pluggy. Cache PWA `v7.3.4-pluggy1`. Sem `npm install`, `npm ci` ou alteração de `.env` por esta atualização.

### Refinamentos 7.3.3 — Resumo, Compras, Pluggy e Passkey no PWA

PATCH sobre 7.3.2, sem migrations ou mudanças financeiras. No Resumo, os títulos das planilhas passam a ser **Faturas do período** e **Acertos por pessoa**, com cabeçalhos de tabelas em caixa normal. As larguras do desktop permanecem intactas; os cartões editáveis do Resumo mobile agora têm uma grade explícita para evitar cortes em vencimento, fatura, pagamento e restante. Em Compras (`/month`), os cabeçalhos da tabela seguem a mesma tipografia, e a tabela ocupa toda a superfície sem a moldura/gradiente antigo. Os filtros rich-select e `select` no tema escuro usam os tokens do rebrand. Na lista Pluggy, o card inteiro permanece clicável, com uma seta fixa à direita em vez do botão redundante "Gerenciar".

No PWA instalado, quando há Passkey cadastrada e o bloqueio por PIN está disponível, o aplicativo tenta **uma única vez** iniciar a autenticação WebAuthn ao abrir a tela de bloqueio. Navegadores podem exigir gesto do usuário e recusar a abertura automática; nesse caso, o botão Passkey e o PIN permanecem disponíveis. A tentativa automática não roda em aba comum, em recuperação, com cooldown ou se o usuário já iniciou o PIN. Nenhum fluxo de validação no servidor foi alterado. Homologar em Android PWA com Passkey real e confirmar os fallbacks.

**Upgrade 7.3.2 → 7.3.3:** aplicar ZIP incremental, reiniciar o processo e fechar/reabrir o PWA para renovar o cache `v7.3.3-polish1`. Sem `npm install`, `npm ci`, migration, alteração de `.env` ou rebuild de dependências.

### Unificação visual 7.3.2 — superfícies e tema escuro

A versão 7.3.2 é um PATCH visual sobre a 7.3.1. A linguagem Executivo Claro/Escuro passa a ser usada em todos os templates e nos componentes criados pelo JavaScript, por meio de três famílias de tokens (`ap-neutral`, `ap-accent`, `ap-positive`) definidas em `views/partials/theme-palette.ejs`. As páginas independentes de login, setup, PIN e privacidade compartilham a mesma paleta.

O CSS original recebeu migração direta de superfícies e fundos azul-marinho para neutros verde-petróleo. A camada `public/rebrand.css` passou a definir os componentes semânticos de **Pontos de atenção, Entradas, Saídas, Conta rápida e Anotações do mês**, com cabeçalhos claros, ações consistentes, campos editáveis e layout responsivo. Permanecem as cores de alerta/erro e as cores identificadoras dos cartões/bancos quando necessárias.

**Upgrade 7.3.1 → 7.3.2:** aplicar o ZIP incremental, reiniciar a aplicação e fechar/reabrir o PWA para atualizar o cache `v7.3.2-theme1`. Sem `npm install`, `npm ci`, migration, mudança de `.env` ou rebuild de dependências. Homologar tema claro/escuro, formulários e modais nas telas `/detalhamento`, `/geral`, `/summary`, `/month`, importação, configurações e Pluggy.

### Refinamentos 7.3.1 — Home, Resumo, marca e responsividade

A versão 7.3.1 é um PATCH visual sobre a 7.3.0. Na Home (Desktop/Mobile/PWA), **Compras recentes** lista apenas transações com `allocations.share_cents > 0` para a pessoa titular logada e mostra **o valor da sua parte**, não o valor integral da compra. A seleção continua obedecendo à competência efetiva e à ordem cronológica já existentes.

No Desktop, o painel "Painel do mês / Painel financeiro" foi retirado da composição e os controles de Fechar/Abrir mês, Nova compra e navegação mensal foram integrados à **Visão financeira do mês**. A partir da 7.4.0, o bloco redundante "Enviar resumo por pessoa" foi removido de Desktop e Mobile/PWA; as ações de imagem/WhatsApp permanecem na tabela **Distribuição por pessoa e cartão**.

No Resumo mobile, os campos de vencimento, pagamento e totais agora cabem na tela, e a distribuição detalhada por pessoa/cartão permite rolagem horizontal com indicação visual e primeira coluna fixa. Em Análises, **Evolução — Gastos mês a mês** inicia em **12 meses**, mantendo as opções 3/6/12 e sem alterar a média de 6 meses.

A carteira original do AcerttaPay foi recuperada e adaptada ao verde-petróleo, preservando coroa e moeda douradas. `brand-mark.svg`, `logo.png`, favicons, ícones PWA e Apple foram atualizados. Botões principais legados azuis/ciano/verde foram harmonizados com a paleta do aplicativo, preservando ações destrutivas, alertas e secundárias.

**Upgrade 7.3.0 → 7.3.1:** aplicar o ZIP incremental sobre 7.3.0, reiniciar a aplicação e fechar/reabrir o PWA para ativar o cache `v7.3.1-polish1`. Não há migration, alteração de `.env` ou dependências novas. Homologar as telas de Resumo, distribuição horizontal e ações financeiras em Desktop/Mobile.

### Rebrand Executivo Claro 7.3.0 - Desktop e Mobile/PWA

A versao 7.3.0 amplia a identidade Executivo Claro para toda a interface, sem alterar regras financeiras, schema ou integracoes. O shell desktop passa a utilizar barra lateral clara com navegacao agrupada e barra superior contextual; as telas reutilizam um design system de superficies, botoes, campos, tabelas e alertas em `public/rebrand.css`. O painel desktop exibe a mesma visao financeira completa da Home mobile e mantem os controles existentes de receitas, despesas, notas, competencias e fechamento. A tela de faturas mensais (`/cards-overview/:year/:month`) tambem ganha apresentacao desktop.

O compartilhamento de imagem e WhatsApp permanece em `/whatsapp/:year/:month/:personId` e fica acessível em **Resumo > Distribuição por pessoa e cartão**, pela barra lateral desktop e pelo menu **Mais** do Mobile/PWA. As permissoes originais de envio continuam valendo. O modo offline foi redesenhado, preservando a ultima pagina visitada e a indicacao de rascunhos locais. Login, configuracao inicial, bloqueio por PIN e politica de privacidade tambem recebem a nova identidade. Tablets/telas touch usam a navegacao compacta. Os icones PWA passam a usar a nova marca geometrica em verde-petroleo. O `manifest.json` inicia na Home (`/`).

**Upgrade incremental 7.2.1 -> 7.3.0:** aplicar os arquivos do ZIP sobre a 7.2.1, reiniciar a aplicacao e fechar/reabrir o PWA para renovar o cache `v7.3.0-rebrand1`. Nao ha `npm install`, `npm ci`, migration, alteracao de `.env` ou rebuild de dependencias por causa desta versao. Validar Desktop e Mobile/PWA em Pre-Producao antes de promover para Producao.

### Refinamento da Home Mobile/PWA 7.2.1

A Home móvel agora começa por **Visão financeira do mês**: o valor principal é o **saldo previsto** (`entradas - despesas fora dos cartões - sua parte nos cartões`), acompanhado por **Entradas**, **Despesas do mês**, **Cartões · sua parte** e **Total comprometido**. O progresso **Pago/Restante** continua disponível, mas explicitamente identificado como acompanhamento dos cartões, sem ser confundido com o saldo financeiro. Os cálculos existentes do desktop foram reutilizados, sem novas regras, migrations ou alteração no banco. O botão de privacidade do novo bloco permite ocultar os valores financeiros na Home.

### Experiência Mobile/PWA 7.2.0

A camada móvel foi reorganizada para priorizar acompanhamento diário e reduzir a sensação de “desktop comprimido”. No PWA, a navegação principal passa a ser **Início · Compras · Cartões · Resumo · Mais**. O destino **Cartões** apresenta a visão mensal das faturas; o cadastro técnico dos cartões permanece em **Mais → Gerenciar cartões**. Visão Mensal, Minha Rede, Análises, Pluggy, Importar e Configurações ficam concentrados em **Mais**, sem remover funcionalidades.

A Home móvel prioriza o saldo previsto, as entradas, as despesas do mês, a parte do usuário nos cartões, o total comprometido e o progresso pago/restante dos cartões, seguidos pelas faturas e compras recentes. Compras e Resumo mantêm as mesmas regras e ações do backend, mas usam hierarquia e densidade próprias para telas pequenas. O desktop preserva sua navegação lateral e sua organização atual.

O AcerttaPay pode ser instalado como app em dispositivos compatíveis e já conta com:

- `manifest.json`;
- ícones para instalação;
- `service worker`;
- modo `standalone`;
- página offline amigável para quando a conexão dá uma escapada.

> A proposta do offline aqui é de **modo sobrevivência inteligente**: manter o app elegante e informativo quando a internet cair, sem fingir que fluxos críticos online continuam funcionando normalmente.

---

<a id="rotas-principais"></a>
## 🧭 Rotas principais

| Área | Rota | Função |
|---|---|---|
| Home | `/` | redireciona para a experiência autenticada |
| Visão Mensal | `/geral` | competências, cartões e navegação mensal principal |
| Gestão mensal | `/month/:year/:month` | lançamentos da competência |
| Resumo | `/summary/:year/:month` | fechamento consolidado por pessoa e cartão |
| Cartões do período | `/cards-overview/:year/:month` | visão móvel mensal de faturas e progresso dos cartões |
| Detalhamento | `/detalhamento/:year/:month` | visão ampliada do mês |
| Análises | `/analytics/:year/:month` | evolução de gastos, categorias, cartões e fluxo |
| Pessoas | `/people` | cadastro e vínculos |
| Cartões | `/cards` | cadastro e manutenção dos cartões |
| Pluggy | `/pluggy` | instituições, cartões, importação bancária, revisão e compartilhamentos |
| Conta Bancária | `/bank-account` | saldos, fluxo, extrato e contas BANK ativadas pelo usuário |
| Transações Pluggy | `/pluggy/items/:itemId/transacoes` | transações da instituição, filtros e estado de importação |
| Diagnóstico Pluggy | `/pluggy/items/:itemId/diagnostico` | conferência técnica de sincronizações e transações |
| Webhook Pluggy | `POST /webhooks/pluggy` | recebimento autenticado de eventos do Passaporte Pluggy |
| Importação | `/import` | upload e processamento de CSV/PDF |
| Administração | `/admin` | central de configurações e manutenção |

---

## 🔔 Push notifications

Se as chaves VAPID estiverem configuradas, o projeto já suporta notificações push web.

Além disso, a central `/admin` separa o tema em três camadas para evitar confusão:
- **infraestrutura push web** (`VAPID_*`);
- **agenda compartilhada** dos alertas automáticos (`CARD_DUE_PUSH_TIMEZONE`, `CARD_DUE_PUSH_HOUR`, `CARD_DUE_PUSH_MINUTE`, `CARD_DUE_PUSH_CHECK_INTERVAL_MINUTES`);
- **rotinas automáticas com toggle próprio** para fatura, datas do mês e datas combinadas.

### Gerar chaves

```bash
node generate-vapid.js
```

### Requisitos práticos
- HTTPS em produção;
- permissão de notificação concedida;
- VAPID configurado corretamente.

---

## 💬 Compartilhamento e WhatsApp

### `/share`
- usa a Web Share API quando disponível;
- faz fallback para download da imagem;
- gera imagem completa com situação do pagamento, valores pago/pendente, total, Pix e compras do período;
- funciona bem como ponto de compartilhamento rápido no celular.

### `/whatsapp`
- disponível apenas para administradores;
- envia imagem + mensagem pelo backend;
- depende da configuração correta da Evolution API.

---

<a id="deploy"></a>
## 📦 Deploy

O projeto já possui um `ecosystem.config.js` pronto para uso com PM2.

```bash
pm2 start ecosystem.config.js
```

### Scripts úteis

```bash
npm start
npm run migrate
npm test
npm run verify:deployment
npm run seed
```

### Categorização histórica da Pluggy (7.1.0)

Após aplicar `npm run migrate`, sincronize novamente as conexões Pluggy para preencher `category`/`categoryId` no snapshot local. Para compras Pluggy antigas que ainda estejam sem categoria, revise primeiro o backfill em modo seguro:

```bash
npm run pluggy:backfill-categories
npm run pluggy:backfill-categories -- --apply
```

O script só preenche compras cujo `purchase_category_id` ainda seja `NULL`; categorias escolhidas manualmente não são substituídas. Transações sem categoria na própria Pluggy permanecem sem categoria.

Guias de implantação consolidados:

- `docs/deployment/FULL_INSTALL.md` — instalação do zero / nova referência GitHub;
- `docs/deployment/PREPROD_UPGRADE.md` — atualização do Pre-Prod para a referência consolidada 7.12.1.

---

<a id="boas-praticas-de-seguranca"></a>
## 🛡️ Boas práticas de segurança

- não versione `.env`, banco real, backups exportados ou arquivos com credenciais;
- use um `SESSION_SECRET` longo e realmente aleatório;
- mantenha Google OAuth, push e integrações administrativas restritos ao que for necessário;
- prefira HTTPS em qualquer ambiente acessível externamente;
- antes de atualizar em produção, faça backup do banco e valide migrações em ambiente de desenvolvimento.

---

## 🗺️ Roadmap natural do produto

Evoluções que combinam com o AcerttaPay:

- auditoria de ações sensíveis;
- regras automáticas por estabelecimento/descrição;
- orçamento vs realizado;
- autenticação reforçada com passkeys ou biometria quando fizer sentido;
- relatórios visuais mais executivos para compartilhamento.

---

## 🤝 Contribuição

Se este repositório for mantido em equipe, vale ouro seguir uma linha simples:

- PRs pequenos e focados;
- descrição clara de impacto em banco, rotas e UI;
- atenção redobrada com histórico financeiro e integridade dos dados;
- qualquer mudança em fluxo crítico deve ser validada em mobile e desktop.

---

<a id="licenca"></a>
## 📄 Licença

Este projeto está sob a licença **MIT**. Veja o arquivo [LICENSE](LICENSE).

---

<div align="center">
  Controle financeiro com clareza, segurança e respeito às responsabilidades de cada pessoa.
</div>


### AcerttaPay 8.0.22 — Cartões e atalho Nova compra no Desktop

**Upgrade 8.0.21 → 8.0.22:** a página `/cards-overview` remove apenas o card redundante **Resumo do período** e recebe quatro atalhos na ordem **Gerenciar Cartões**, **Compras**, **Resumo** e **Análises**, com dimensões compactas do padrão de `/geral`. Permanecem o total de faturas, pagamentos e a listagem de cartões. Na página `/month`, **Nova compra** passa para a esquerda de **Selecionar em lote**, sobre a tabela, exclusivamente no Desktop. O Mobile/PWA de Compras permanece inalterado. Não houve mudança financeira nem migration. Reabrir o PWA após reiniciar o Node/PM2 para carregar `v8.0.22-cards-overview1`. Consulte `docs/releases/8.0.22.md`.


## v8.0.69 — Compras (`/month`)

Reorganiza a apresentacao de Compras por competencia com indicadores financeiros no topo, recorrencias com acesso ao gerenciamento existente, filtros completos e tabela integral compacta, no Desktop e Mobile/PWA. Nao modifica endpoints, regras de competencia, autorizacoes, rateios ou persistencia.

Indicadores reutilizam os totais de `/summary` (periodo integral, sem depender dos filtros da tabela): Fatura do periodo, Minha parte = total dos cartoes menos rateios de terceiros, A receber = rateios de terceiros ainda nao pagos. Os valores sao calculados em centavos no service `src/services/monthPageKpis.service.js`.

Novo CSS em `public/month-concept.css`, mantido isolado a pagina. Recorrencias, edicao, selecao em lote, novo lancamento, importacao e exportacao seguem as mesmas rotas e controles.

---

## Histórico cronológico detalhado de atualizações (arquivo de referência)

<details>
<summary>Expandir histórico técnico e notas de versões anteriores</summary>

## Atualizacao 8.0.78 - Filtros temporarios de Compras e refinamentos Desktop

PATCH **8.0.77 -> 8.0.78**. Em `/month`, os filtros e a ordenacao acompanham as trocas de competencia via barra superior Desktop e Mobile/PWA. A busca rapida preserva os filtros nao editados; sair de Compras encerra o contexto, inclusive ao retornar pelo historico do navegador, sem afetar links explicitos que chegam filtrados de outras areas. Remove a contagem duplicada junto ao titulo e aplica espacamento discreto entre Valor, Status e Distribuicao no Desktop. Contagem da area de filtros, funcoes financeiras, UI Mobile e validacoes anteriores preservadas. Sem migration, dependencias ou mudancas em banco/`.env`. Cache `v8.0.78-month-filter-context1`. Reiniciar Node/PM2 e reabrir PWA. Ver `docs/releases/8.0.78.md`.

## Atualizacao 8.0.77 - Animacao de verificacao e acesso confirmado no bloqueio

PATCH **8.0.76 -> 8.0.77**. A tela `/lock` exibe uma animacao discreta enquanto verifica PIN/Passkey e so anuncia `Acesso liberado` apos resposta positiva do servidor. Navega sem atraso fixo para o destino anterior. Preserva PIN configuravel (4 a 6 digitos), bloqueio/cooldown, recuperacao Google, erros e sessao expirada; no envio de PIN sem suporte a `fetch` mantem a rota tradicional. Transicao responsiva com temas claro/escuro e movimento reduzido. Sem migrations, banco, dependencias ou alteracoes financeiras. Cache `v8.0.77-pin-unlock-transition1`; reiniciar Node/PM2, reabrir PWA e validar em Pre-Producao. Detalhes em `docs/releases/8.0.77.md`.

## Atualizacao 8.0.76 - Central de Alertas PWA em tela inteira e switch compacto

PATCH **8.0.75 -> 8.0.76**. Corrige a Central de Alertas PWA para ocupar o viewport desde o topo, cobrindo a pagina e a navegacao inferiores. Remove os offsets calculados a partir da barra superior e do menu, que deixavam a pagina antiga visivel. O switch permanece no cabecalho com geometria fixa de 39 x 23 px, sem empurrar o titulo. Preserva safe-area, filtros, exclusao por gesto, controle push por navegador e fluxo de fechamento. Desktop intacto; sem migrations, novas dependencias ou alteracoes financeiras. Cache `v8.0.76-notification-pwa-fullscreen1`.

## Atualizacao 8.0.75 - Push direto, filtros PWA e exclusao individual

PATCH **8.0.74 -> 8.0.75**. Corrige a regressao do controle push na Central de Alertas: Desktop e Mobile/PWA exibem o mesmo interruptor de Configuracoes no cabecalho, substituindo a engrenagem. O PWA tem apenas **Todas**, **Nao lidas** e **Marcar todas como lidas**; o Desktop preserva **Acoes** e **Limpar lidas**. No PWA, deslizar um aviso para a esquerda revela **Excluir**; o gesto sozinho nao apaga nada. A exclusao individual exige toque, sessao autenticada e token CSRF e remove exclusivamente a notificacao pertencente ao usuario, sem alterar a compra ou a pendencia relacionada. A preferencia push permanece por aparelho e notificacoes internas seguem independentes. Sem migrations, dependencias ou mudancas financeiras. Cache `v8.0.75-notification-swipe1`; reiniciar Node/PM2 e reabrir o PWA. Testes automatizados nao substituem homologacao em dispositivo real. Documentacao: `docs/releases/8.0.75.md`.

## Atualizacao 8.0.74 - Central de Alertas Desktop e Mobile/PWA

PATCH **8.0.73 -> 8.0.74**. A Central de Alertas usa o conceito aprovado: painel lateral compacto no Desktop e apresentacao de tela na area util Mobile/PWA, preservando cabecalho e navegacao reais. As notificacoes sao agrupadas por data, diferenciam lidas/nao lidas, exibem icones por categoria e oferecem os filtros **Todas**, **Nao lidas** e **Acoes**. O Desktop tem interruptor de push para este navegador; no PWA as preferencias ficam em `/settings#alerts`. Permanecem as acoes de marcar como lidas, limpar lidas e resolver a navegacao contextual no servidor antes de abrir uma notificacao. Nao altera regras financeiras, Pluggy, banco, migracoes, autenticacao ou dependencias. Cache `v8.0.74-notifications-redesign1`; reiniciar Node/PM2 e reabrir PWA. Homologacao funcional pendente em Pre-Producao. Documentacao em `docs/releases/8.0.74.md`.

## Atualizacao 8.0.73 - Centralizacao da selecao em lote em Compras

PATCH **8.0.72 -> 8.0.73**, exclusivo de UI no Desktop de `/month`. A barra flutuante **Selecao em lote** passa a se centralizar na area de trabalho a direita da barra lateral, respeitando tambem a largura menor do shell em tablets/2-em-1. Os indicadores de selecao em cada compra ficam verticalmente centralizados na propria linha, inclusive em compras sem participantes. Permanecem as acoes de Participantes, Categoria, Mover Fatura, Enviar compras, Excluir e Cancelar, sem modificar regras de permissoes, selecao, rateios ou dados. No Mobile/PWA, disposicao e interacoes preservadas. Sem migrations, novas dependencias ou mudanca de `.env`. Cache `v8.0.73-month-batch-alignment1`; reiniciar Node/PM2 e reabrir o PWA. Homologacao visual pendente em Pre-Producao. Veja `docs/releases/8.0.73.md`.

## Atualizacao 8.0.72 - Correcoes do tema Mobile, alertas sem pessoa e retorno apos PIN

PATCH **8.0.71 -> 8.0.72**. O menu **Mais** do Mobile/PWA alterna diretamente entre modo claro e escuro com icones de sol/lua e sem painel flutuante. Compras sem pessoa passam a aguardar pelo menos **24h desde a criacao** para o primeiro alerta, com no minimo 24h entre avisos e novo prazo se a pendencia for encerrada e reaberta. No bloqueio por PIN/Passkey, o navegador preserva a URL, os filtros e a ancora da aba; chamadas assincronas nao substituem o retorno por rotas tecnicas ou paginas de outras abas. Sem migrations, novas dependencias ou mudanca financeira. Cache `v8.0.72-pin-theme-attention1`; reiniciar Node/PM2 e fechar/reabrir PWA. Avaliacao em Pre-Producao pendente. Detalhes em `docs/releases/8.0.72.md`.

## Atualizacao 8.0.71 - Compras compactas no Mobile/PWA

PATCH **8.0.70 -> 8.0.71**. A pagina `/month` apresenta os tres valores financeiros em uma unica linha no Mobile/PWA, com titulos legiveis e centavos preservados. O atalho de recorrencias passa a exibir somente titulo, contagens e Gerenciar (modal e acoes intactos); o seletor de competencia duplicado foi removido, mantendo o controle global. A experiencia Desktop e os contratos financeiros nao mudaram. Sem migration, nova dependencia, banco real ou `.env`. Cache `v8.0.71-month-mobile-compact1`; reiniciar Node/PM2 e fechar/reabrir PWA. Homologacao pendente. Detalhes em `docs/releases/8.0.71.md`.

## Atualizacao 8.0.70 - Refinamentos de Compras no Desktop

PATCH **8.0.69 -> 8.0.70**. A pagina `/month` deixa de duplicar o seletor de mes da barra superior, remove o icone do carrinho no titulo e abre com os nove filtros recolhidos no Desktop. A tabela exibe as bandeiras reais da tela `/cards` pelo ID do cartao (inclusive vinculacoes Pluggy e historicos), alinha nomes longos e nomeia a ultima coluna **Distribuicao**. O Mobile/PWA conserva o seu seletor de competencia e seu fluxo de filtros. Sem mudancas financeiras, no banco, em migrations, `.env` ou dependencias. Cache PWA `v8.0.70-month-desktop-polish1`, reiniciar Node/PM2 e reabrir PWA. Homologacao em Pre-Producao pendente. Detalhes em `docs/releases/8.0.70.md`.

## Atualizacao 8.0.69 - Conceito de Compras

PATCH **8.0.68 -> 8.0.69**. Compras recebeu tres indicadores financeiros, resumo compacto de recorrencias, nove filtros e oito colunas preservadas, com adaptacao Mobile/PWA e regras financeiras existentes. Cache `v8.0.69-month-concept1`. Detalhes em `docs/releases/8.0.69.md`.

## Atualizacao 8.0.68 - Telas auxiliares de Setup, Diagnostico, Offline e Erro

PATCH **8.0.67 -> 8.0.68**. Renovadas quatro interfaces ainda pendentes no inventario UI/UX, preservando todas as funcoes e contratos reais:

- `/setup`: Google OAuth (Client ID, Client Secret e callback) e primeiro administrador (nome e email) em duas secoes compactas com explicacao curta sobre callback. Formulario continua enviando via POST `/setup`; o Client Secret salvo nao volta ao navegador e um campo vazio preserva a credencial preexistente no servidor. Nao muda autenticacao nem permissoes.
- `/pluggy/items/:itemId/diagnostico`: resumo da fonte, datas, consentimento, verificacao manual, contas, finais de cartoes, status, tabela completa de transacoes/filtros, faturas e consultas em uma estrutura mais compacta. Mesmo CSRF e endpoint de verificacao. Rota tecnica, nao fluxo comum.
- `/offline.html`: estado sem internet, tentar novamente, ultima pagina e ultimo acesso quando disponiveis, rascunho local em leitura e aviso de que nenhuma operacao financeira offline e confirmada. Preserva cache/service worker e dados locais.
- `error.ejs`: visual coeso com alerta, mensagem dinamica e retorno seguro ao app, sem alterar fluxo de erros e tratamento da resposta.

Os estilos estao isolados em `public/final-screens.css` e na propria pagina offline autocontida, sem empilhar estilos antigos. Atualizacao de cache PWA: `v8.0.68-final-aux-views1`. Sem migrations, mudanca de banco, novas dependencias ou alteracoes de `.env`. O PATCH deve ser aplicado apenas sobre a 8.0.67 consolidada; reiniciar Node/PM2 e reabrir PWA. Testes e limites em `docs/releases/8.0.68.md`.

## Atualizacao 8.0.67 - Acesso e desbloqueio fiéis aos conceitos aprovados

PATCH **8.0.66 -> 8.0.67**. `/login` e `/lock` ganharam apresentações próprias e consistentes com o conceito aprovado: painel com ondas discretas, logo original, contraste claro/escuro e adaptação Desktop/Mobile/PWA. O Login conserva exclusivamente a autenticação Google e o link da Política de Privacidade. O Bloqueio mostra foto/nome do usuário, PIN conforme configuração (4 a 6 dígitos), Passkey quando disponível, detalhes de cooldown, opção de revelar PIN, recuperação por Google e saída da conta em **Outras opções**. A etapa de recuperação de PIN também recebeu a mesma identidade visual. Nenhum endpoint, regra de sessão, passkey, PIN, finanças, banco ou `.env` foi alterado. Sem nova dependência ou migration. Novo CSS isolado `public/auth-access.css`, cache PWA `v8.0.67-access-gate1`; reiniciar Node/PM2 e reabrir PWA. A homologação real de OAuth, PIN, passkeys, recuperação e PWA deve ocorrer em Pré-Produção. Detalhes em `docs/releases/8.0.67.md`.

## Atualizacao 8.0.66 - Notificacoes contextuais e links seguros

PATCH **8.0.65 -> 8.0.66**. A Central de Alertas valida em tempo de abertura as permissoes, a existencia e o estado atual de cada recurso, evitando links expirados para duplicidades, contestacoes e reenvios resolvidos. Avisos informativos (compra retirada, reenvio respondido) ficam sem seta/acao, mas permanecem legiveis e podem ser marcados como lidos. O Service Worker passa a abrir o ID persistido da notificacao em vez do href historico, com compatibilidade para pushes antigos. Casos de Pluggy, PDF, amizade e compra sem pessoa tambem possuem validacao contextual. Alguns retornos antigos para `/month` foram substituidos por destinos validos. Nenhuma notificacao existente foi excluida, nem foram alterados banco, decisoes financeiras ou credenciais. Cache PWA `v8.0.66-contextual-notifications1`. Detalhes em `docs/releases/8.0.66.md`.

## Atualizacao 8.0.65 - Contestacao e reenvio em Pontos de atencao e retorno seguro

PATCH **8.0.64 -> 8.0.65**. Em `/detalhamento`, a secao existente **Pontos de atencao** passa a mostrar contestações para o titular e reenvios para o destinatario, contando **grupos** pendentes em todas as competencias, com botao Revisar para as sanfonas ja existentes. Alerta de duplicidades e demais avisos preservados. Nas tres telas de decisao, **Voltar** retorna a origem interna validada; ao avancar entre pendencias a origem e preservada, e o fallback usa Detalhamento ou `/` em vez de `/month` inexistente. Nao houve alteracoes nas decisoes financeiras, permissoes, CSRF ou banco. Cache PWA `v8.0.65-sharing-attention-return1`, reiniciar PM2 e reabrir PWA. Detalhes em `docs/releases/8.0.65.md`.

## Atualizacao 8.0.64 - Contestacao e reenvio em grupos compactos

PATCH **8.0.63 -> 8.0.64**. As telas `/sharing/contests/:groupId` e `/sharing/resends/:groupId` reproduzem a experiencia aprovada em cards de revisao por **GRUPO**, com foto do contato (foto local, perfil vinculado quando autorizado, iniciais), resumo de competencia/cartao e linhas de compras. Quando existirem varios grupos pendentes do usuario, sao exibidos em **duas colunas no Desktop >=1180px e uma no Mobile/PWA**, com sanfonas individuais. A URL da notificacao abre o grupo selecionado primeiro. As decisoes continuam por grupo, sempre por POST protegido por CSRF e autorizado pelo service existente; fechar a sanfona nao toma nenhuma decisao. Apos responder com sucesso, abre a proxima pendencia; erros mantem o grupo visivel. Nenhuma regra financeira, migration, nova dependencia ou `.env` foi alterada. Cache PWA `v8.0.64-sharing-group-decisions1`; reiniciar Node/PM2 e reabrir PWA apos instalar. Ver `docs/releases/8.0.64.md`.

## Atualizacao 8.0.63 - Duplicidades compactas e escolha explicita

PATCH **8.0.62 -> 8.0.63**. Em `/sharing/duplicates/:id`, mostra **dois cards por linha no Desktop** (um por linha no Mobile/PWA) mantendo as sanfonas e a decisao individual. A area **Possivel compra existente** e somente leitura enquanto nenhuma substituicao estiver sendo realizada: nao existe bolinha verde pre-marcada. Ao escolher **Substituir manual**, uma unica candidata elegivel e identificada por texto e exige confirmacao; se houver varias candidatas manuais elegiveis, o usuario precisa selecionar explicitamente qual substituir antes de confirmar. `Manter existente` e `Mostrar ambas` mantem os contratos financeiros. Sem mudancas de servico, banco, migrations, permissoes ou dependencias. Cache `v8.0.63-sharing-duplicates-grid1`. Documentacao: `docs/releases/8.0.63.md`.

## Atualizacao 8.0.62 - Duplicidades em Pontos de atencao

PATCH **8.0.61 -> 8.0.62**. Adiciona um aviso condicional em **Pontos de atencao** de `/detalhamento` para compras recebidas com possivel duplicidade pendente. O indicador conta exclusivamente projecoes `duplicate_pending` do destinatario autenticado, em **todas as competencias**, e o botao **Revisar** abre a primeira pendencia em `/sharing/duplicates/:id`, onde a pagina de sanfonas da 8.0.61 permite revisar todas as demais individualmente. O aviso desaparece apos as decisoes e aparece tambem no indicador mobile de pontos de atencao. Mantidas a aparencia atual da pagina, os demais alertas e a separacao em relacao a duplicidades Pluggy. As telas `/sharing/contests` e `/sharing/resends` nao foram alteradas porque a decisao delas e por grupo, nao por compra. Nenhuma regra financeira, migration, dependencia ou configuracao mudou. Cache PWA `v8.0.62-dashboard-share-duplicate-attention1`. Detalhes e testes em `docs/releases/8.0.62.md`.

## Atualizacao 8.0.61 - Revisao de compras duplicadas por sanfonas

PATCH **8.0.60 -> 8.0.61**. Moderniza exclusivamente `/sharing/duplicates/:id` conforme o conceito aprovado para uma ou varias compras pendentes: lista compacta de sanfonas, comparacao contextual, foto do contato remetente (foto local -> conta vinculada em amizade ativa -> iniciais) e tres decisoes preservadas por compra. A URL da notificacao abre primeiro a duplicidade correspondente, e cada resposta retorna a proxima pendente sem mudar as regras de negocio. Substituir manual e oferecido somente quando existir candidata manual elegivel, exige selecao e confirmacao. Backend preserva verificacao de destinatario e CSRF, centavos e integridade dos rateios. Layout claro/escuro, Desktop/Mobile/PWA; sem novas dependencias, migration, configuracao de ambiente ou alteracao de dados. Cache PWA `v8.0.61-sharing-duplicates-accordion1`. Testes adicionais e limitacoes em `docs/releases/8.0.61.md`.

## Atualizacao 8.0.60 - Captura fiel do recibo compartilhado

PATCH **8.0.59 -> 8.0.60**. As paginas `/share` e `/whatsapp` agora tentam primeiro a captura do recibo usando a renderizacao HTML nativa do navegador em SVG `foreignObject` autocontido, preservando layout, selo de pagamento, detalhes Pix, QR e extrato. Diferentemente do `html2canvas`, o caminho nativo utiliza o mesmo motor de layout do navegador. Se o navegador nao suportar a tecnica ou recusar o PNG, a implementacao anterior com `html2canvas` permanece como fallback automatico. A paleta clara nao segue o tema, e a exportacao continua em PNG de alta resolucao: largura-base 860 px, 2x nas listas habituais; listas longas seguem a politica de escala/limite de pixels existente. Sem novas dependencias, migrations, ajustes financeiros ou mudancas nos endpoints. Testes reais de renderizacao nativa executados no Chromium, incluindo PNGs de 7, 74 e 0 compras e comparacao entre temas. Em Pre-Producao, homologar o download e envio reais pelo WhatsApp, principalmente no iOS/Safari. Cache PWA `v8.0.60-share-native-capture1`. Detalhes em `docs/releases/8.0.60.md`.

## Atualização 8.0.59 — Fidelidade da imagem compartilhada

PATCH **8.0.58 → 8.0.59**. Corrige a estabilidade do texto e dos ícones pequenos durante a geração de imagens PNG do resumo em `/share` e `/whatsapp`, principalmente selo de pagamento, dados de Pix e extrato. Fixa caixas tipográficas e alinhamentos, elimina animações da cópia usada por `html2canvas` e captura com contexto de viewport Desktop para evitar influência da largura do celular. **Mantém resolução alta**: base de 860 px, escala 2× nas listas habituais (PNG de 1720 px de largura); apenas imagens excepcionalmente extensas podem ter escala reduzida pelo limite de segurança de pixels que já existia. Preservados centavos, valores, Pix/QR, contratos de compartilhamento e cores claras fixas em qualquer tema. Sem migrations, dependências, alterações financeiras ou `.env`. Reiniciar Node/PM2 e reabrir PWA para cache `v8.0.59-share-whatsapp-capture1`. Homologação com PNG real de `html2canvas` e WhatsApp em Pré-Produção pendente. Detalhes em `docs/releases/8.0.59.md`.

## Atualização 8.0.58 — Resumo compartilhado / WhatsApp

PATCH **8.0.57 → 8.0.58**. Reproduz no recibo compartilhado de `/share` e `/whatsapp` a imagem financeira aprovada: marca, destinatário, competência, destaque de Falta pagar, Total do período, Já pago, status, Pix com QR e chave quando configurados, e compras em extrato. O **mesmo componente** alimenta a prévia e o PNG; cores claras são fixas, independentemente do tema do aplicativo. O seletor de ordenação e a organização das ações externas foram padronizados. Preservados centavos, ordem, parcelas, rateios, pagamentos, chamadas WhatsApp, QR e todos os contratos existentes. Sem migration, dependência, `.env` ou alteração financeira. Reiniciar Node/PM2, reabrir PWA para cache `v8.0.58-share-whatsapp-receipt1`. **Validação com dados reais em Pré-Produção pendente.** Detalhes em `docs/releases/8.0.58.md`.

## Atualização 8.0.57 — Central de Mensagens no padrão de UI/UX

PATCH **8.0.56 → 8.0.57**. Aplica os refinamentos aprovados em `/admin/messages` sem reconstruir o fluxo funcional: botões superiores compactos (Exportar CSV / Limpar filtros), remoção do retorno redundante, filtros com listboxes do design system, eliminação de chips decorativos, separação da importação CSV e apresentação discreta dos status. Preservados todos os endpoints, permissões, edições, placeholders, prévias, push e importação em lote. Sem migration, nova dependência, alteração financeira, `.env` ou rebuild. Cache `v8.0.57-admin-messages-polish1`; reiniciar Node/PM2 e reabrir PWA. **Não homologado em Pré-Produção.** Ver `docs/releases/8.0.57.md`.

## Atualização 8.0.56 — Exportação de mensagens visível no Desktop

PATCH **8.0.55 → 8.0.56**. Corrige o compartilhamento indevido de regras Desktop de `/admin` com a Central de Mensagens `/admin/messages`, restaurando o grupo de ações que inclui **Exportar CSV**, **Limpar filtros** e **Voltar para administração**. Os cards estatísticos continuam compactados no Desktop como antes. O botão **Ver prévia do lote** passa a se chamar **Conferir importação**, sem executar a gravação; **Aplicar lote** permanece como confirmação posterior. Rotas, permissões, dados e regras financeiras inalterados. Sem migration, dependências novas, `.env` ou rebuild. Cache PWA `v8.0.56-admin-messages-export1`; reiniciar Node/PM2 e fechar/reabrir PWA. Homologação em Pré-Produção pendente. Ver `docs/releases/8.0.56.md`.

## Atualização 8.0.55 — Administração integralmente redesenhada (homologação pendente)

PATCH **8.0.54 → 8.0.55**, baseado no protótipo navegável de `/admin` aprovado. A nova apresentação substitui integralmente os componentes visuais legados da área administrativa: visão geral, acessos, oito grupos de configurações (55 campos), painel SMTP, rotinas push, backup/restauração, Google Drive e manutenção SQLite; `/admin/messages` permanece independente e acessível. Preservados endpoints, autorizações, dados e regras financeiras. Os secrets são mascarados no HTML e mantidos ao salvar com campo vazio. Incluídos os cinco refinamentos de Pix enfileirados (listas, dicas por tipo, Cidade sem seletor e alinhamento de Nome). Sem migration, nova dependência ou `.env`. Cache PWA `v8.0.55-admin-prototype1`; reiniciar Node/PM2 e reabrir o PWA. **Entrega para Pré-Produção, ainda não homologada.** Detalhes em `docs/releases/8.0.55.md`.

## Atualização 8.0.54 — Receber por Pix compacto e alinhado ao tema (pendente de homologação)

PATCH **8.0.53 → 8.0.54**. Em `/settings#pix`, os cinco valores são exibidos como linhas informativas, **sem aparência de textbox fora da edição**. Lápis individuais abrem os campos no próprio lugar, e os seletores Tipo de chave/Estado utilizam o rich-select já existente com menu flutuante adaptado a telas estreitas. O painel foi compactado em duas colunas no Desktop e uma coluna no Mobile, reunindo resumo da configuração salva e botão **Salvar Pix** no rodapé. Mantidos `POST /settings/pix`, salvamento conjunto, validações e máscara da chave no resumo. Sem migration, dependências ou mudança de `.env`. Cache PWA: `v8.0.54-settings-pix-compact1`. Reiniciar Node/PM2 e reabrir o PWA. **Homologação em Pré-Produção pendente.** Detalhes em `docs/releases/8.0.54.md`.

## Atualização 8.0.53 — Alinhamento inline e edição por lápis no Pix (pendente de homologação)

PATCH **8.0.52 → 8.0.53** para `/settings`: editores de Perfil/Categorias mantidos na posição original do valor/nome (sem quebrar para a linha seguinte), vermelho mais escuro para push desativado, edição contextual dos cinco campos do Pix por lápis com Confirmar/Cancelar e listboxes Tipo de chave/Estado iguais ao rich-select de Segurança. O Pix continua sendo salvo integralmente pelo botão **Salvar Pix**, após confirmação local de cada campo, preservando validação backend. Sem migrations, dependências novas ou `.env`. Cache `v8.0.53-settings-final-alignment1`. Reiniciar Node/PM2 e reabrir PWA. Homologação pendente. Detalhes em `docs/releases/8.0.53.md`.

## Atualização 8.0.52 — Edições inline, controles padronizados e tutorial Pluggy (pendente de homologação)

PATCH **8.0.51 → 8.0.52** exclusivo para `/settings`. Edição inline de nome, e-mail, País/Telefone (DDI), renomeação de categorias sem modal, prévia circular de foto fiel ao protótipo, interruptores corrigidos em Alertas/Pix/Pluggy, status real Ativado/Desativado de push, tempo de PIN com listbox padrão `/import` e limpeza confirmada/desfazível de secrets. O modal Pluggy inclui tutorial curto sobre criação de secret do header, obtenção de `whsec_` e rotação. Backend preserva as validações e passa a suportar a atualização assíncrona de um único campo de identidade sem sobrescrever os demais. Sem migrations, dependências novas, alteração financeira ou `.env`. Cache `v8.0.52-settings-inline1`; reiniciar Node/PM2 e reabrir PWA. Homologação com dados reais ainda pendente; detalhes em `docs/releases/8.0.52.md`.

## Atualização 8.0.51 — /settings fiel ao protótipo aprovado (pendente de homologação)

A versão 8.0.50 não foi homologada. Este PATCH substitui **a apresentação de todas as seções e modais de `/settings`** pelo conceito aprovado (`AcerttaPay_Settings_Prototipo_Navegavel(2).zip`): Visão geral, Perfil, Minha Rede, Alertas, Categorias, Pix, Segurança e Pluggy. A capa e os fluxos internos usam a mesma geometria, controles, títulos e hierarquia visual, com integração ao tema e à navegação reais do AcerttaPay. A exceção do Perfil usa lápis individual para editar nome, e-mail e telefone.

- Os parciais e modais visuais antigos não são mais renderizados em `/settings`; os endpoints e validações do backend são preservados.
- Edição contextual real de perfil, recorte/foto, alertas, categorias, Pix, PIN, passkeys, credenciais e webhook Pluggy. Secrets e PIN não são injetados no HTML.
- PATCH **8.0.50 → 8.0.51**; **sem migration, alteração financeira, `.env` ou nova dependência**. Cache PWA `v8.0.51-settings-fidelity1`.
- Reiniciar Node/PM2 e fechar/reabrir o PWA após aplicar o incremental. **Pré-Produção pendente de homologação real**; ver `docs/releases/8.0.51.md` para testes, limitações e rollback.

## Atualização 8.0.50 — Configurações alinhadas integralmente ao protótipo aprovado

- **Correção da entrega 8.0.49:** `/settings` agora aplica o conceito compacto em **todas as seções**, não apenas na tela inicial: Perfil, Minha Rede, Alertas, Categorias, Pix, Segurança e Pluggy.
- **Perfil:** lápis individual para nome, e-mail e telefone. O formulário original continua responsável pela validação/salvamento; os demais valores são preservados durante a edição.
- **Alertas:** preferências em linhas com interruptores; botão de permissão push e salvamento existentes preservados.
- **Categorias:** lista compacta e operações abrir, editar, remover no gerenciador existente, com atualização em-place e histórico preservado.
- **Pix:** formulário compacto com todos os campos, estado, ativação e valores ocultos originais mantidos.
- **Segurança:** PIN, bloqueio automático e passkeys em painéis compactos; operações e confirmações originais preservadas.
- **Pluggy:** credenciais e webhook em painéis compactos; rotação de segredos sob demanda, confirmação explícita para remoção e permissões intactas.
- **Escopo:** somente UI/UX e testes da apresentação. Nenhum cálculo financeiro, migration, API ou novo armazenamento.
- **Implantação:** PATCH incremental **8.0.49 → 8.0.50**, cache `v8.0.50-settings-prototype-complete1`; reiniciar Node/PM2 e reabrir PWA. Requer validação real em Pré-Produção.

## Atualização 8.0.49 — Configurações sociais e ajustes finais de Pluggy

- **/settings:** nova central compacta aprovada, com identidade da conta, busca por configuração, grupos temáticos e navegação contextual. Cada seção só é exibida ao ser aberta. Perfil, foto/recorte, alertas, categorias, Pix, PIN, passkeys, credenciais e webhooks continuam usando os formulários e as validações existentes.
- **Mobile/PWA:** mesma experiência adaptada à largura disponível, com barra inferior existente e proteção de área segura. Temas claro/escuro preservados.
- **Pluggy:** seletor de seção sem texto redundante "Seção"; ações Gerenciar vínculos e Salvar configuração alinhadas à direita, inclusive no Mobile/PWA.
- Não altera o modelo financeiro, migrations, autenticação, permissões, CSRF, contratos Pluggy, dependências nem `.env`. PATCH 8.0.48 → 8.0.49. Cache `v8.0.49-settings-social1`. Reiniciar Node/PM2 e fechar/reabrir o PWA após atualização. Homologação com dados reais permanece necessária.

## Atualização 8.0.48 — Botões compactos em Pluggy

Corrige a 8.0.47 no card **Atualização da conexão**: ações Verificar agora e Remover instituição compactas e alinhadas à direita no Desktop, lado a lado no Mobile/PWA. O controle Pausar/Retomar por ícone, a navegação contextual e as operações Pluggy permanecem inalterados. PATCH 8.0.47 → 8.0.48, sem migração ou dependências novas. Cache `v8.0.48-pluggy-sync-actions1`.

## Atualização 8.0.47 — Navegação de instituições no Mobile/PWA

- Nas páginas internas de instituição Pluggy, a navegação horizontal de abas foi substituída, em telas estreitas, por um seletor de seção que apresenta todas as cinco áreas sem rolagem lateral.
- A navegação Desktop permanece inalterada. Todas as URLs diretas, troca de conteúdo via GET, fallback e funções financeiras foram preservadas.
- No card Atualização da conexão, Pausar/Retomar passa a ser um controle de ícone no cabeçalho, e Verificar agora/Remover instituição ficam alinhados, sem modificar suas operações.
- PATCH incremental **8.0.46 → 8.0.47**. Reiniciar Node/PM2 e reabrir o PWA. Cache `v8.0.47-pluggy-mobile-section1`.

## Atualização 8.0.46 — Busca e filtros alinhados no Open Finance

- **/pluggy:** busca e filtros de instituições passam a compartilhar a mesma largura, sem desalinhamento entre os controles.
- Desktop: quatro filtros em uma única linha, com larguras uniformes. Smartphones/PWA: grade simétrica de duas colunas, inclusive em 320 px, com alvos de toque de 44 px.
- Buscas, estados, rótulos, acessibilidade, ações e cards das instituições preservados. Sem alteração financeira, migration, novas dependências ou modificação de endpoints.
- PATCH incremental **8.0.45 → 8.0.46**, aplicar exclusivamente sobre a 8.0.45 consolidada; reiniciar Node/PM2 e reabrir PWA. Cache `v8.0.46-pluggy-filter-grid1`.

---

## Atualização 8.0.45 — Picklists de Importação e reconciliação Pluggy

- **/import:** removidos os quatro chips informativos do cabeçalho. Cartão, Mês e Ano dos formulários CSV/PDF e o seletor de quantidade de linhas na revisão de duplicidades passaram a usar `op-rich-select` sem alterar os valores dos formulários.
- **/pluggy/compartilhamentos:** o seletor Período do modal Reconciliar compras passou ao mesmo componente. Foco e estado desabilitado seguem o modal, mantendo a prévia, confirmação, regras e requisições de negócio.
- Só apresentação: sem alterações financeiras, novas migrations, integrações, campos ou dependências. Cache `v8.0.45-import-picklists1`; reiniciar Node/PM2 e reabrir o PWA. Aplicar exclusivamente sobre a 8.0.44 consolidada.

---

## Atualização 8.0.44 - Importação automática sem prévia manual

- Na aba Importação do Pluggy, a política Automático exibe apenas a configuração e as demais pendências/operações pertinentes. Os cards **Resumo encontrado** e **Revisar transações** ficam exclusivos dos modos **Manual** e **Com revisão**.
- Quando Automático está configurado, a rota não calcula `previewer.preview()` nem `finance.summary()` para montar esses dois cards. A execução automática e a reconciliação de duplicidades permanecem nos serviços existentes, sem alterar cálculos, persistência ou regras de negócio.
- A aba Transações continua disponível para conferência; alertas de duplicidades, pendências de reconciliação e restauração de exclusões permanecem acessíveis em seus controles originais.
- Cache PWA `v8.0.44-pluggy-auto-review1`. Sem migration, `.env` ou dependências novas. Reiniciar Node e reabrir PWA após aplicar.

## Atualização 8.0.43 — Pluggy: navegação responsiva e textos essenciais

A área Pluggy teve removidas três explicações redundantes na gestão de finais de cartões (mantendo um rótulo funcional para Adicionar novo cartão) e o contador “X instituições exibidas” da lista principal, preservando as escolhas, filtros e regras financeiras. A navegação por abas da instituição agora solicita somente o conteúdo necessário por GET autenticado: Importação, Transações e Visão geral possuem respostas HTML parciais. Links diretos continuam servindo a página inteira.

Em consultas mais longas, aparece uma indicação discreta junto à aba. Se uma resposta falhar ou exceder o limite de espera, a navegação tradicional é usada. As consultas permanecem sem cache para evitar dados financeiros desatualizados. O cabeçalho `Server-Timing` informa apenas a duração do processamento de dados da rota, sem conteúdo financeiro. Não há alteração de SQL, integrações, formulários POST, permissões, migrations ou persistência.

**PATCH 8.0.42 → 8.0.43**, aplicável exclusivamente sobre a 8.0.42 consolidada. Sem dependências novas, alteração de `.env` ou migration; reiniciar Node/PM2 e reabrir o PWA. Cache `v8.0.43-pluggy-tab-fragments1`. Homologação com dados Pluggy em Pré-Produção continua necessária. Ver `docs/releases/8.0.43.md`.

---

## Atualização 8.0.42 — Cartões Pluggy sem sobreposição na gestão de finais

Corrige a distribuição visual dos cartões em `/pluggy/items/:itemId/accounts/:accountId`: chip centralizado, numeração completa abaixo dele, titular e bandeira separados no rodapé, inclusive quando a grade é compacta. Usa o mesmo componente de `/cards`, adaptando proporcionalmente o conteúdo somente nas prévias de Pluggy e evitando colunas estreitas demais. Não altera `/cards`, `/geral`, decisões de Tipo/Pessoa, CSRF, regras de vínculo ou qualquer dado financeiro.

**PATCH 8.0.41 → 8.0.42**, aplicar somente sobre 8.0.41 consolidada. Sem migration, dependências novas ou `.env`; reiniciar Node/PM2 e fechar/reabrir PWA. Cache `v8.0.42-pluggy-card-layout1`. Validação em Pré-Produção ainda necessária. Veja `docs/releases/8.0.42.md`.

---

## Atualização 8.0.41 — Abas reais no Pluggy e cartões compactos

A barra de navegação da instituição agora troca o conteúdo da mesma tela entre **Visão geral**, **Cartões e vínculos**, **Importação**, **Transações** e **Histórico**. A Visão geral permanece apenas com Atualização da conexão e Conta bancária. As rotas diretas, formulários POST e operações Pluggy continuam funcionando; a troca de abas usa GET e possui fallback por navegação tradicional. O editor da instituição permanece acessível em todas as abas.

O hub mostra **três cards de instituições por linha no Desktop amplo** e reduz a quantidade nas telas menores. Os cartões de gestão de vínculos usam dimensões compactas, alinhadas a `/cards`, sem perder logotipos e controles. Foram removidos o bloco redundante Proteções mantidas em Compartilhamentos e os três chips do cabeçalho de instituição, **sem modificar as proteções reais**.

**PATCH 8.0.40 → 8.0.41**, para aplicar somente sobre a 8.0.40 consolidada. Sem migrações, novas dependências, mudanças em `.env` ou alterações das regras financeiras. Reiniciar Node/PM2 e reabrir PWA após o deploy; novo cache `v8.0.41-pluggy-tabs-compact1`. Fluxos reais e compatibilidade Mobile/Tablet/Desktop exigem homologação na Pré-Produção. Ver `docs/releases/8.0.41.md`.

---

## Atualização 8.0.40 — Integração fiel do protótipo Open Finance (todas as rotas `/pluggy`)

Corrige as lacunas de fidelidade da versão 8.0.39: a experiência aprovada foi aplicada em **todo** o fluxo Open Finance, não apenas na lista de instituições. Entrada, detalhe de instituição, cartões/vínculos por conta, política e revisão de importação, transações, histórico, compartilhamentos, reconciliação e revisão de duplicidades usam agora a mesma hierarquia e o design system responsivo, com temas claro/escuro. As telas técnicas de diagnóstico permanecem acessíveis separadamente, com acabamento visual consistente.

O gerenciamento de vínculos passa a usar os logotipos originais das instituições, transparentes, e bandeiras **ampliadas**, inclusive nas frentes dos cartões dos finais detectados. O chip e a numeração utilizam o modo de cartão já aprovado em `/cards` e `/geral`. Na área de compartilhamentos, as regras são contextualizadas e há uma explicação das proteções de autorizações; o modal de reconciliação mantém a operação em duas etapas (prévia, confirmação) e todos os tratamentos de erro e bloqueio já existentes. No histórico, as consultas recentes podem ser lidas diretamente, sem abrir o diagnóstico técnico.

**Contrato de estabilidade:** nenhuma rota, serviço, repository, migration, política financeira, regra de compartilhamento, ação destrutiva, token ou dados do Pluggy foi alterado. Sem novas dependências e sem alterações no `.env`. PATCH **8.0.39 → 8.0.40**, instalar exclusivamente sobre a 8.0.39 consolidada; revisar o diff, commit/push, `git pull`, reiniciar Node/PM2 e fechar/reabrir o PWA. Cache `v8.0.40-pluggy-full-prototype1`. Testes e limites estão detalhados em `docs/releases/8.0.40.md`. A homologação visual/funcional com dados reais em Pré-Produção continua indispensável.

---

## Atualização 8.0.39 — Open Finance renovado (`/pluggy`)

Reformulação visual da área Pluggy/Open Finance conforme o protótipo aprovado. Removida a faixa de três contadores globais. Cards de instituições com logotipo original, sem fundo artificial, busca e filtros locais (conectadas, atenção e desativadas). Visão de saúde da integração e atalhos de compartilhamentos/configurações preservados. Inclusão de navegação contextual para os fluxos existentes de cartões/vínculos, importação, transações e histórico, nos temas claro/escuro e em Desktop/Mobile/PWA. Formulários, rotas, CSRF, autorizações, sincronização, banco e regras financeiras permanecem intactos. O visual do protótipo é integrado ao shell do aplicativo, sem simulações de dados. **PATCH 8.0.38 → 8.0.39**. Cache `v8.0.39-pluggy-openfinance1`. Reiniciar Node/PM2 e reabrir PWA. Ver `docs/releases/8.0.39.md`.

---

## Atualização 8.0.38 — Geometria do chip e limpeza do cabeçalho

Nas frentes de cartão de `/cards` e na seção **Cartões do mês** de `/geral`, o chip voltou a ocupar o eixo horizontal central do cartão (50% de sua altura), com os números posicionados abaixo e espaçamento positivo antes do titular. A correção usa o modo `op-credit-card-front--enlarged-logos` já aprovado, mantendo a transparência e o tamanho das imagens institucionais e das bandeiras. Ajustes responsivos protegem o texto do titular e a marca Pluggy em 320–390 px, tablets e Desktop; a tela técnica Pluggy permanece com a apresentação anterior.

O cabeçalho Desktop compartilhado de todas as rotas deixa de exibir **“Seu espaço / [nome da página]”**. O título abaixo permanece e fica centralizado verticalmente na mesma barra, sem deslocar os controles de competência, notificações, tema e perfil. O cabeçalho Mobile/PWA já não possuía essa linha e não foi modificado. Sem alterações em cálculos, permissões, banco, migrations, `.env` ou dependências. **PATCH 8.0.37 → 8.0.38**. Validação: 677/679 testes aprovados (1 falha preexistente por ausência de `ejs`, 1 ignorado), 11/11 testes focados, 5/6 verificadores oficiais (pendência preexistente em script Pluggy), 14 combinações de cartão e 6 do cabeçalho em Chromium. Cache PWA `v8.0.38-card-chip-header1`; reiniciar Node/PM2 e reabrir o PWA após instalar. Ver `docs/releases/8.0.38.md`.

## Atualização 8.0.37 — Ícones de instituições e bandeiras dos cartões

Em `/cards` e na seção **Cartões do mês** de `/geral`, o logotipo da instituição vinculada ao Pluggy deixa de receber fundo branco, padding e sombra da caixa. A imagem original permanece íntegra e é exibida sobre o gradiente do cartão. Os ícones da instituição e da bandeira passam a ocupar aproximadamente **o dobro de sua dimensão visual anterior**, com tamanhos ajustados por largura para preservar o cartão e seus dados. A bandeira continua com fundo transparente; nomes de titulares podem quebrar linha em celulares estreitos para não serem encobertos.

O ajuste utiliza o mesmo componente EJS, mas é ativado somente nessas duas páginas. A tela técnica `/pluggy/items/.../accounts/...`, demais telas, edição de cartões, dados financeiros e vínculos Pluggy não foram alterados. Se o arquivo recebido da instituição tiver pixels brancos incorporados, o CSS não os remove. Não há migrations, alterações de `.env`, dependências novas ou mudança de banco. **PATCH 8.0.36 → 8.0.37**. Validação: 671/673 testes aprovados (1 falha preexistente e 1 ignorado), 16/16 testes focados, 5/6 verificadores oficiais, prévia Chromium em 10 cenários. Cache PWA `v8.0.37-card-logos2x1`; reiniciar Node/PM2 e reabrir o PWA. Ver `docs/releases/8.0.37.md`.

## Atualização 8.0.36 — Pesquisa de categorias e retrato no PWA de smartphones

No `op-rich-select`, o campo de pesquisa fica em uma área fixa, separada da lista rolável. As opções não podem mais aparecer por cima ou por trás da busca, inclusive no menu flutuante de Categoria do formulário global **Nova compra**. O comportamento de seleção, pesquisa, criação de categorias e os demais controles permanece intacto.

No **PWA instalado em smartphones compatíveis**, o aplicativo solicita orientação retrato por meio da Screen Orientation API. **Tablets e dispositivos 2-em-1 mantêm orientação livre**, inclusive horizontal, assim como abas do navegador e Desktop. O `manifest.json` continua sem orientação fixa, pois ela afetaria todos os dispositivos; no iOS ou em navegadores sem suporte, a tentativa falha sem bloquear a navegação. Exige homologação real em Android e iOS. Não há mudanças em dados financeiros ou backend.

PATCH **8.0.35 → 8.0.36**, sem migration nem dependências novas. Cache PWA `v8.0.36-listbox-portrait1`; reiniciar Node/PM2 e fechar/reabrir o PWA. Veja `docs/releases/8.0.36.md`.

## Atualização 8.0.35 — Listboxes do formulário global Nova compra

O cadastro Mobile/PWA aberto pelo botão `+` reutiliza agora o **mesmo componente `op-rich-select`** usado em `/month` e `/detalhamento` nos campos **Cartão** e **Categoria**. Preserva os campos HTML originais, o salvamento assíncrono, botões, demais inputs, tema, navegação e regras financeiras. O seletor de categoria oferece pesquisa quando há mais de seis opções, mantém "Sem categoria" e "Nova categoria" e atualiza a seleção visível após carregamento da API ou restauração do rascunho. Menus flutuantes fecham junto com o modal; a apresentação dos listboxes não depende de resets fornecidos pelo Tailwind CDN.

PATCH sobre **8.0.34**. Não há migrations, novas dependências, alteração em `.env`, no manifesto PWA, no banco ou no backend financeiro. Cache PWA: `v8.0.35-global-rich-select1`. Reiniciar Node/PM2 e fechar/reabrir o PWA para atualizar CSS e JS. Mais detalhes em `docs/releases/8.0.35.md`.

## Atualização 8.0.34 — Acabamento de navegação Mobile e cabeçalho de ponta a ponta

PATCH visual sobre a **baseline consolidada 8.0.33**, sem reabrir as nove telas de UI/UX já concluídas. No Mobile/PWA, o fundo translúcido (50%, blur 5px) da barra inferior começa 4 px abaixo, sem mover o botão + ou os quatro destinos. O recorte circular agora está centrado no botão e tem raio de 39 px para melhorar o respiro.

O cabeçalho pinta a largura completa da tela (o efeito de cor deixa de estar no contêiner interno), com cantos retos, ícone do AcerttaPay ampliado para 40 px e espaçamento entre notificações e perfil ampliado para 14 px (compactado proporcionalmente nas telas de até 355 px). A interface Desktop/tablet, o cadastro de compras e as regras financeiras permanecem inalterados. A cor preta fixa do PWA Android foi preservada; a integração Edge-to-Edge continua dependendo do Chrome.

Sem migrations, instalação de dependências, alterações no banco ou `.env`. Cache PWA: `v8.0.34-mobile-nav-header-polish1`. Aplicar sobre 8.0.33, reiniciar Node/PM2 e fechar/reabrir o PWA. Detalhes em `docs/releases/8.0.34.md`.

## Atualização 8.0.33 — Preto fixo no PWA Android e navegação Mobile translúcida

Aplicada **diretamente à baseline 8.0.31**, sem incluir o patch 8.0.32 descartado. O manifesto solicita `theme_color: #000000` ao Android para que a faixa nativa do PWA permaneça preta; a metatag da página mantém essa solicitação apenas no PWA Android instalado, enquanto o Chrome normal e o iOS continuam atualizando a cor por tema. A aparência nativa depende do Chrome/WebAPK e exige homologação nos aparelhos reais.

Na barra inferior do telefone, os cantos superiores ficam retos, a superfície cobre a largura inteira e recebe fundo de 50% de opacidade com desfoque de 5px, **sem reduzir a opacidade de ícones ou textos**. O indicador da opção ativa desce 8px sem deslocar os ícones, o botão global + ou os alvos de toque. Não altera tablet, Desktop, regras financeiras, compartilhamentos ou cadastro.

Sem migrations, alteração no banco, dependências ou `.env`. Cache PWA `v8.0.33-fixed-black-glass-nav1`. Reiniciar Node/PM2 e fechar/reabrir o PWA; a cor nativa poderá depender da atualização do WebAPK. Detalhes em `docs/releases/8.0.33.md`.

## Atualização 8.0.31 — Encaixe inferior da barra Mobile/PWA

Corrige apenas o acabamento da barra de navegação Mobile/PWA: remove a folga inferior que deixava conteúdo das páginas visível sob a barra e estende a superfície até o limite inferior da área segura. A borda superior arredondada e o recorte circular central, os cinco controles, a cor, o botão + e os comportamentos de navegação/cadastro permanecem intactos. A área do gesto do sistema operacional é respeitada com preenchimento `safe-area-inset-bottom` interno. Corrige a faixa estreita nos cantos laterais inferiores sem afetar Desktop/tablet.

Sem migrations, dependências, alterações de `.env` ou dados. Cache PWA: `v8.0.31-bottom-nav-safe-area1`. Reiniciar Node/PM2 e reabrir o PWA. Detalhes em `docs/releases/8.0.31.md`.

## Atualização 8.0.30 — Nova compra global no Mobile/PWA

A barra inferior do **Mobile/PWA** agora reproduz o conceito aprovado: **Painel · Compras · + · Cartões · Mais**, com botão verde elevado no centro, encaixado em recorte circular, e menu Mais com reticências verticais. Resumo e Conta Bancária permanecem acessíveis pelo menu Mais quando disponíveis. Tablet e Desktop mantêm a navegação existente.

O botão central abre **um único formulário global**, em qualquer tela autenticada, sem replicar o modal em cada página. Os cartões e categorias ativos são carregados apenas quando o formulário é aberto. Preserva data, valor, descrição, competência sugerida por fechamento/vencimento, parcelas, recorrências, categoria e atribuição ao próprio usuário. O backend continua aplicando todas as validações de cartão, competência fechada e permissões.

O cadastro global é enviado por **POST assíncrono** à mesma rota `/txn/manual`, com resposta JSON para este fluxo. Ao salvar, o usuário permanece na página e recebe uma confirmação discreta. O cadastro Desktop continua com seu redirecionamento tradicional. Os outros botões locais de Nova compra são ocultados somente no Mobile/PWA. Rascunhos offline são preservados; não há reenvio automático em situação de resposta incerta.

Sem migration, dependências ou alterações de `.env`; cache PWA `v8.0.30-mobile-global-purchase1`. Reiniciar Node/PM2 e fechar/reabrir PWA na instalação. Veja `docs/releases/8.0.30.md`.

## Atualização 8.0.29 — Perfis compactos, recado inline e fotos sem recarregar

A tela `/people` mantém seu tema e navegação, mas exibe uma **grade responsiva de até seis contatos por linha** no Desktop e até dois no Mobile/PWA (em 320 px, uma coluna quando necessário). A foto, o vínculo, o Recado rápido autorizado e todos os controles de contato permanecem disponíveis.

O **Recado rápido** passa a ser editado diretamente no card Meu perfil, por lápis discreto, com ações Salvar/Cancelar e contador de até 60 caracteres; quando vazio, mostra **Adicionar recado**. Não há modal nem prévia. Dados pessoais e foto de perfil próprio continuam em Configurações, sem atalho duplicado.

O modal **Editar contato** utiliza cabeçalho e campos mais claros. A foto enviada com recorte é atualizada imediatamente no avatar do modal e no card do contato sem recarregar; a remoção também atualiza o fallback (foto da amizade quando disponível ou iniciais). Campos do formulário ainda não salvos não são descartados por ações de foto; falhas de envio mostram erro no próprio modal.

Os endpoints existentes e as regras de amizade, segurança, rateio e finanças permanecem preservados. Sem migration, dependências ou mudanças em `.env`. Cache `v8.0.29-people-inline-photo1`. Testar e homologar em Pré-Produção. Veja `docs/releases/8.0.29.md`.

## Atualização 8.0.28 — Minha Rede, visual social compacto

A página `/people` foi reorganizada em **Meu perfil**, **Convites** (somente quando houver) e **Pessoas da sua rede**. No Desktop, os contatos aparecem em duas colunas; no Mobile/PWA, em lista única, sem chips e descrições redundantes. Busca por nome, telefone e e-mail, filtros por relacionamento, avatares, foto de contato e menu com **todas as operações existentes** permanecem disponíveis.

O botão **Editar perfil** abre um modal com **Recado rápido**, opcional (até 60 caracteres), contagem e prévia; nome, dados e foto continuam editáveis em Configurações por link dedicado. O seletor legado **Seu status por aqui** foi descontinuado sem remover seu campo do SQLite; a visualização dos amigos usa somente o recado e respeita a amizade ativa. Nenhum relacionamento, permissão, compartilhamento ou dado financeiro foi alterado. Não há migrations nem novas dependências. Cache `v8.0.28-people-social1`.

A versão exige validação funcional e visual em Pré-Produção antes de homologação. Veja `docs/releases/8.0.28.md`.

## Atualização 8.0.27 — Tabela de Fluxo e alinhamento de Gastos

Em `/analytics`, o histórico da aba **Fluxo** segue o padrão visual da tabela de lançamentos de `/month` (cabeçalho suave, divisórias, tipografia e valores alinhados). Na aba **Gastos**, o espaçamento entre títulos e painéis foi compactado e as duas superfícies permanecem alinhadas no Desktop. O Mobile/PWA conserva os cartões adaptados para valores completos. Não altera dados, filtros, cálculos ou rotas; sem migration. Veja `docs/releases/8.0.27.md`.

## Atualização 8.0.26 — Cabeçalhos externos nos gráficos de Análises

Em `/analytics`, os títulos e subtítulos dos gráficos e painéis analíticos das quatro abas passam a ficar **fora dos contêineres de fundo**, seguindo o padrão existente em Conta bancária. Os controles de período, seleção de cartões e links foram preservados, assim como os dados, a navegação Desktop/Mobile/PWA e os cálculos. Não há migrations ou alterações de dependências. Mais detalhes em `docs/releases/8.0.26.md`.

## Atualização 8.0.25 — Refinamento compacto de Análises

Visão Geral, Cartões e Fluxo de `/analytics` foram compactadas conforme conceito aprovado. Visão Geral mantém 12 meses sem rolagem lateral no Desktop e deixa de repetir a competência. Cartões combina participação, valores e seleção múltipla em uma única lista ao lado do gráfico; **Limpar** restaura o consolidado. Fluxo mostra 12 meses e histórico em coluna lateral no Desktop, com apresentação responsiva no Mobile. Aba Gastos, cálculos, banco e navegação global preservados. Documentação em `docs/releases/8.0.25.md`.


</details>

### 8.14.4 — Revisão segura em lote da reconexão Pluggy

A instituição com Item ID substituído apresenta, no lápis da instituição, a revisão de transações em lote. A revisão pesquisa possíveis compras locais (manuais, PDF/CSV e Pluggy), separa ambiguidades e permite decisões em lote sem alterar compras ou rateios. A decisão de “confirmar como nova” é bloqueada quando há candidato local ou histórico ambíguo; compras equivalentes podem ser mantidas sem importação duplicada. O estado da sincronização financeira permanece pausado até sua liberação consciente. Veja `docs/releases/8.14.4.md`. Instalar: `sh scripts/install-preprod-8.14.4.sh --dry-run`, depois `--execute` na Pré-Produção após revisão e backup.

### 8.14.5 — Importação por demanda após reconexão Pluggy

Após revisão de um Item ID recriado, as compras autorizadas como novas agora podem ser **importadas explicitamente em lote** na página da instituição, mesmo com política geral `auto/next`. A coleta preserva as decisões `independent` e continua ignorando itens rejeitados. Cada lançamento passa novamente pelas validações normais de compra, competência, cartão, mês fechado e duplicidades, com relatório persistido; movimentações bancárias são tratadas separadamente. A instalação não importa compras automaticamente. Migration aditiva, backup consistente e atualização do cache PWA exigidos. Detalhes em `docs/releases/8.14.5.md`. Instalação: `sh scripts/install-preprod-8.14.5.sh --dry-run` e, após conferência, `--execute`.


### 8.14.6 — Reconexão Pluggy sem painel paralelo de importação

A página da instituição não exibe mais o painel **Compras autorizadas na reconexão**. Seu HTML, JavaScript, estilos e precache PWA foram removidos; a aba normal **Importação** e a central de **Duplicidades** permanecem acessíveis. Nenhuma compra, vínculo, decisão, alias de Item/Account/Transaction ID, parcela, fatura ou configuração financeira foi alterada. O serviço e as rotas da importação excepcional da 8.14.5 permanecem temporariamente no backend por compatibilidade com operações já registradas, mas deixam de ser oferecidos na interface. Não há migration nem dependências novas. A confirmação da compra anteriormente pendente foi informada pelo usuário; não se assume importação automática de históricos fora da política `auto/next`. Consulte `docs/releases/8.14.6.md`. Instalação: `sh scripts/install-preprod-8.14.6.sh --dry-run` e depois `--execute`, após remoção explícita dos arquivos de interface legados.

### 8.15.0 — Reconexao Pluggy integrada a Importacao e Duplicidades

A substituicao de Item ID passa a reutilizar a **Importacao** e a central normal de **Duplicidades** para lancamentos antigos com novos IDs, sem criar fila ou painel de importacao separado. Compras historicas incertas ficam apenas em revisao individual na Importacao, enquanto novas transacoes seguem a politica habitual depois de reativar a sincronizacao; decisoes antigas e aliases permanecem preservados. A central normal passa a considerar as compras Pluggy anteriores do mesmo Item, impedindo duplicidades. Sem migration ou novas dependencias; cache PWA atualizado. Detalhes em `docs/releases/8.15.0.md`. Instalar com `scripts/install-preprod-8.15.0.sh --dry-run` e, apos revisao, `--execute`.
