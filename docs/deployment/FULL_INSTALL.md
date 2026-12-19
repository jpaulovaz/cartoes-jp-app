# AcerttaPay 8.0.8 — instalação completa

Este repositório é a versão consolidada 8.0.8 (atualização compatível sobre 8.0.7), com duas interfaces ativas (Mobile/PWA para celulares e Desktop para tablets/2 em 1/notebooks/desktops), Pluggy/Open Finance com categorização e sobrescrita auditável de duplicidades, Admin seccionado, contexto mensal persistente, notificações de compartilhamento e a suíte de regressão atual.
Ele não contém `.env`, banco real, `node_modules`, sessões, uploads, backups ou arquivos de staging.

## Pré-requisitos

- Node.js 20 LTS ou superior (Node 22 recomendado; a suíte Pluggy completa usa `node:sqlite`)
- npm
- SQLite é acessado pelo módulo `better-sqlite3`
- `pdftotext`/`poppler-utils` quando a importação PDF for utilizada
- PM2 opcional para operação do serviço

## Instalação

```bash
cp .env.example .env
# edite .env
bash scripts/install-fresh.sh
```

O instalador executa `npm ci`, cria os diretórios de runtime, aplica a trilha oficial de migração, roda a suíte e os verificadores.

## Segredos mínimos

Configure pelo menos `SESSION_SECRET` e Google OAuth antes do primeiro login.
Para Pluggy, gere uma chave própria do ambiente:

```bash
openssl rand -base64 32
```

Grave o resultado em `PLUGGY_ENCRYPTION_KEY` e não o altere depois de salvar Client ID/Secret via interface.

Para webhook Pluggy/Passaporte, cada usuário configura seus próprios secrets em **Configurações → Pluggy**. Gere o header secret com `openssl rand -hex 32`; o signing secret `whsec_...` vem do Dashboard da aplicação Pluggy daquele usuário. Os secrets são criptografados no SQLite com `PLUGGY_ENCRYPTION_KEY` e nunca retornam preenchidos ao HTML.

## Banco novo

`scripts/migrate.js` agora é a trilha oficial única. Ela cria o schema principal e todas as etapas Pluggy de forma idempotente. Em bancos novos, as compras Pluggy já nascem com a categoria remota quando disponível. Não execute scripts históricos de hotfix.

## Runtime fora do Git

Os seguintes caminhos são locais de cada ambiente e não devem ser copiados entre servidores pelo pacote de código:

- `.env`
- `data/`
- `storage/`
- `public/uploads/`
- `sessions.sqlite*`
- `node_modules/`

## Primeiro start

```bash
pm2 start ecosystem.config.js --update-env
pm2 status
pm2 logs acerttapay --lines 60
```

## Interface 7.3.0

A linguagem visual é compartilhada entre Desktop e Mobile/PWA por `public/rebrand.css` e pelo contrato canônico `public/design-system.css`. O `manifest.json` abre a Home. O cache atual do Service Worker usa `v8.0.8-summary-payment-actions1`; feche e reabra o PWA apos a implantacao. Nao ha migration especifica para 7.3.0.

## Refinamentos 7.3.1

O patch visual 7.3.1 mantém o schema e dependências da 7.3.0, integra controles do Painel à visão financeira desktop, corrige Resumo mobile e a rolagem horizontal da distribuição, filtra compras recentes pela parte do titular e recupera a carteira original em verde-petróleo (favicon/PWA/Apple). Atualizar o cache e reiniciar a aplicação após o deploy.

## Tema unificado 7.3.2

A paleta única Executivo Claro/Escuro foi aplicada a todos os templates, JS dinâmico e páginas independentes, incluindo os cinco painéis operacionais de `/detalhamento`. Sem alteração financeira ou de banco. Após aplicar o ZIP sobre a 7.3.1, reiniciar o processo e reabrir o PWA. Verificar os dois temas e os formulários de edição em Pre-Prod.



## Consolidação do Resumo 8.0.3

O `/summary` passa a apresentar um card consolidado com Faturas, Pago, Restante, Já reunido e Saldo em caixa, tanto em Desktop quanto em Mobile/PWA. O antigo card de caixa foi removido por redundância; a coluna Pagamento foi removida dos acertos e a coluna Já entrou passou a oferecer edição inline por lápis (o mesmo vale para pagamento e vencimento de faturas). Cores negativas no tema escuro foram ajustadas; logos Pluggy são obtidos pelo endpoint já autenticado, com fallback AcerttaPay para cartões locais. Sem alteração financeira, migration ou dependências; upgrade 8.0.2 → 8.0.3, reiniciar o aplicativo e reabrir o PWA (cache `v8.0.3-summary1`).

## Polimento de `/summary` 8.0.4

Desktop: cabeçalhos das tabelas completos, alinhamento e largura de valores pagos, resumo consolidado na organização de `/detalhamento` com divisor entre Pago/Restante e Já reunido/Saldo em caixa. Acertos por pessoa mostra **Valor recebido** e **Saldo pendente**; a distribuição usa **Compartilhar**, com ícones WhatsApp ou compartilhamento geral conforme as permissões. Acertos e distribuição exibem miniaturas de pessoas, usando foto local, foto vinculada somente em amizade ativa ou iniciais. Na distribuição, os dois primeiros nomes ficam em uma linha, com rolagem horizontal disponível quando necessário. Mobile mantém sua disposição. Sem migration, dependências ou mudança financeira; reiniciar e reabrir o PWA (`v8.0.4-summary-polish1`).

## Ajuste visual 8.0.2

Em `/month`, os círculos de status coloridos dos participantes foram ampliados de 2 px para 4 px de espessura. Os círculos neutros continuam com 2 px. **Upgrade 8.0.1 -> 8.0.2:** sem migration, instalação npm ou mudança de `.env`; reinicie o app e reabra o PWA para aplicar `v8.0.2-avatar-ring1`. Ver `docs/releases/8.0.2.md`.

## Correções 8.0.1

Envios históricos individual/lote e reconciliação Pluggy usam modal com estado de processamento, resultado e OK. `/month` exibe bordas de situação de entrega junto aos avatares (o verde é confirmado por transação na conta destino). O logo seleciona o primeiro mês aberto a partir do mês atual e o gate de PIN evita responder duas vezes. Nenhuma migration, dependência ou `.env` nova para o **upgrade 8.0.0 → 8.0.1**. Reinicie o app e reabra o PWA. Consulte `docs/releases/8.0.1.md`.

## Compartilhamento unificado 8.0.0

O novo motor usa um único vínculo por compra/remetente/destinatário. Amizade ativa autoriza novos recebimentos; histórico só entra por envio explícito ou reconciliação Pluggy. O cartão local inteiro deixa de ser compartilhável, regras por final Pluggy tornam-se prospectivas e compras recebidas continuam usando `transactions`, preservando a contabilidade existente. A migration é aditiva e deve ser executada com `npm run migrate`. Não há dependência ou `.env` novo.

## Proteção da referência bancária 7.16.1

A rota `/bank-account` permanece exatamente com a composição visual aprovada da 7.14.6 e não consome o escopo `ap-ui-screen` extraído na consolidação. As demais rotas continuam usando `public/design-system.css`. O hotfix não altera regras financeiras, integrações, banco, dependências ou `.env`.

## Consolidação visual completa 7.16.0

Todas as rotas renderizadas usam o contrato visual canônico de `public/design-system.css`, derivado da hierarquia de `/bank-account`. A versão unifica tipografia, cards, KPIs, listas, tabelas, formulários e estados vazios, preservando as geometrias distintas de Desktop e Mobile/PWA. Overlays continuam com elevação semântica e a arte de cartões físicos permanece específica. Não há migration, dependência npm ou nova variável `.env`.

## Ciclo de vida Pluggy e mensagens 7.14.6

Os webhooks `item/created` e `item/deleted` passaram a ter tratamento funcional. Novos Items são validados e cadastrados automaticamente; Items removidos remotamente são desativados localmente sem perda de histórico. As mensagens desses eventos integram a Central de Mensagens e podem ser personalizadas. O patch também corrige o empilhamento do menu de contatos compactos em `/people`. Não há migration, dependência npm ou nova variável `.env`.

## Fluxo bancário e hierarquia visual 7.14.5

A Conta Bancária usa **Saldo atual** como posição real das contas selecionadas e **Fluxo líquido** como Entradas `POSTED` menos Saídas `POSTED` da competência. O módulo não navega para meses futuros. Débitos `PENDING` reais dos próximos 30 dias aparecem apenas como **Despesas futuras** e não entram nos indicadores atuais. A versão também consolida títulos de seção fora dos cards, compacta `/people`, ajusta `/import` e corrige a geometria do rich-select em modais Mobile. Sem migration, dependências ou `.env` novos.

## Posição financeira Conta Bancária 7.14.2

A posição projetada reutiliza a mesma fonte do `/summary`: saldo bancário atual menos o que ainda está em aberto em todas as faturas, somado ao que ainda está previsto receber das outras pessoas. Pagamentos de cartão e repasses já registrados não são contabilizados novamente. O KPI **Cartões x entradas** passa a usar o total geral dos cartões da competência. A aba de contas mostra a última atualização da instituição informada pela Pluggy e o filtro de conta do extrato usa o rich select padrão. Sem alteração de schema, dependências ou `.env`; após atualizar, reinicie o app e reabra o PWA para ativar `v7.14.5-flowui1`.

## Refinamento Conta Bancária 7.14.1

A interface bancária usa o mesmo seletor global de competência do restante do app e as três abas foram reorganizadas no layout aprovado. Contas, extrato e rankings reutilizam os logos institucionais já resolvidos pelo Pluggy. No Item Pluggy, o bloco bancário só aparece quando há conta `BANK` descoberta e a ativação pelo modal retorna ao mesmo Item. A 7.14.1 não altera schema, dependências ou `.env`; após atualizar, reinicie o app e reabra o PWA para ativar `v7.14.1-bankui1`.

## Conta Bancária 7.14.0 — Open Finance opt-in

- contas `BANK` são descobertas a partir dos mesmos Items Pluggy, mas nascem sempre desativadas;
- ativação é individual por `accountId` e importa até 12 meses disponíveis no primeiro carregamento;
- saldo exibido usa `account.balance`; aplicações automáticas e cheque especial não são somados ao saldo;
- extrato, fluxo e categorias bancárias ficam isolados de compras/categorias de cartão;
- transferências entre contas próprias continuam no extrato, mas ficam fora dos indicadores analíticos;
- pagamento de fatura continua no extrato e é excluído apenas do gasto consolidado combinado com cartões;
- `/detalhamento` recebe o bloco independente **Contas hoje**, sem alterar a fórmula de **Visão financeira do mês**;
- scheduler de 6 horas e webhook continuam acionando o pipeline existente; pausa automática do Item também pausa o ramo bancário;
- migration obrigatória e aditiva; não há nova dependência npm nem nova variável de `.env`.

Após o upgrade de uma instalação existente, rode `npm run migrate` e use **Verificar agora** nos Items Pluggy já cadastrados para descobrir contas BANK. A descoberta nunca ativa uma conta automaticamente.

## Webhooks 7.13.1 — Pluggy / Passaporte

- rota pública autenticada `POST /webhooks/pluggy`;
- header secreto + assinatura HMAC sobre o corpo bruto;
- fila persistente/idempotente em `pluggy_webhook_events`;
- journal de observação em `data/pluggy-webhooks/`;
- notificação temporária aos admins por `eventId` novo;
- eventos financeiros relevantes acionam o pipeline L5 existente, respeitando pausas e políticas;
- polling de 6 horas permanece ativo;
- migration obrigatória, sem dependência npm nova.

Após a instalação, cada usuário deve configurar o webhook da sua própria aplicação no Dashboard Pluggy para **todos os eventos**, URL `https://SEU-DOMINIO/webhooks/pluggy`, e header `X-AcerttaPay-Webhook-Secret` correspondente à sua configuração em **Configurações → Pluggy**. Rode `npm run migrate` antes de habilitar o endpoint.

## Correções 7.12.5 — alinhamento Pluggy Mobile/PWA

- status Pluggy/Fatura alinhado à esquerda nos cards mobile;
- nenhuma alteração de dados, banco ou contratos financeiros.

## Correções 7.12.4 — filtros Mobile/PWA e identificação do cartão

- a tela de Compras mobile usa apenas o botão de filtro da busca para abrir o painel avançado;
- chips redundantes e o aviso de revisão foram retirados dessa tela;
- a faixa de estado aparece somente com filtros avançados ativos e oferece limpeza imediata;
- nome e final do cartão passam a aparecer nos cards de compra sem alterar o Desktop;
- sem migration, dependência nova ou alteração de `.env`.

## Correções 7.12.3 — refinamentos de Settings

- placeholders vazios do Perfil foram removidos;
- Receber por Pix usa uma composição mais compacta e responsiva;
- renomear/remover categorias ocorre em-place, preservando modal e rolagem;
- fallback HTML das rotas de categoria continua disponível;
- sem migration, dependência nova ou alteração de `.env`.

## Correções 7.12.2 — Settings, pilha de modais e Nova compra

`/settings` não herda mais a superfície global de `rebrand.css`; o wrapper de conteúdo permanece transparente e apenas as superfícies de cada seção recebem fundo e borda. A confirmação de remoção de categoria usa uma camada acima do gerenciador e `Esc` fecha primeiro a confirmação sem desmontar o modal pai.

O texto e as ajudas do modal **Nova compra** de `/month` são a referência também em `/detalhamento` e `/home`, preservando os valores contextuais de competência e todas as regras financeiras existentes.

Upgrade sobre 7.12.1: reiniciar e reabrir o PWA para ativar `v7.12.2-settingsstack1`. Não há migration, dependência nova ou alteração de `.env`.

## Polimento 7.12.1 — modais e hierarquia de Configurações

No Desktop, o modal de nova compra prioriza a largura do cartão e reduz campos curtos sem alterar a composição Mobile/PWA. Rich-selects dentro de modais são posicionados como overlays vinculados ao seletor, limitados ao viewport, evitando scrollbars concorrentes e perda do rodapé. Rótulos de campos de modal usam caixa de sentença.

`/settings` deixa de usar um grande invólucro visual para todas as seções e passa ao padrão título/descrição + superfície de opções. O gerenciamento completo de categorias abre em modal dedicado com rolagem interna, mantendo na página apenas o resumo e o botão de acesso.

Upgrade sobre 7.12.0: reiniciar e reabrir o PWA para ativar `v7.12.1-settingsmodal1`. Não há migration, dependência nova ou alteração de `.env`.

## Categorias e picklists 7.12.0 — gestão em Configurações

O cadastro estrutural de categorias sai de `/month` e passa para `/settings#categories`. Remover uma categoria é uma exclusão lógica: ela deixa de aparecer em novos seletores, mas compras e recorrências existentes preservam a referência histórica. Mapeamentos Pluggy associados são liberados para nova classificação. Categorias padrão usam `seed_key` estável, permitindo renomear sem que o seed recrie o nome antigo.

Os formulários de compra usam o rich-select atual para cartão e categoria, com bandeira/final do cartão quando disponíveis, busca de categoria e criação rápida. O `<select>` nativo continua por baixo do componente para preservar contratos de formulário e regras financeiras.

Upgrade sobre 7.11.0: executar `npm run migrate`, reiniciar e reabrir o PWA para ativar `v7.12.0-categoriesux1`. Sem dependências novas ou alteração de `.env`.

## Categorias Pluggy 7.11.0 — taxonomia oficial em português

A importação automática passa a resolver categorias por `categoryId`. Durante a sincronização, o AcerttaPay mantém um cache de `GET /categories` da Pluggy e usa `descriptionTranslated` como fonte oficial em português. Categorias padrão equivalentes são reutilizadas; categorias específicas sem equivalente são criadas com a tradução oficial. Um mapeamento por usuário mantém `categoryId -> purchase_category_id` estável. Categorias escolhidas manualmente continuam protegidas. Se o catálogo estiver indisponível, a sincronização não falha e nenhuma categoria nova em inglês é criada.

Upgrade sobre 7.10.0: executar `npm run migrate`, reiniciar e reabrir o PWA para ativar `v7.11.0-categories1`. Sem dependências novas ou alteração de `.env`.

## Ajustes 7.10.0 — atenção persistente e refinamentos de interface

Em `/detalhamento`, estados e agenda de Entradas/Saídas usam metadados compactos em vez das cápsulas antigas. A âncora de Pontos de atenção respeita a topbar sticky. No Mobile/PWA, o botão Aparência fecha o menu Mais antes de abrir o seletor de tema.

Possíveis duplicidades Pluggy e compras sem pessoas recebem aviso imediato e, enquanto continuarem pendentes, no máximo um lembrete diário no horário/fuso da agenda automática. Os seis textos novos são cadastrados na Central de Mensagens e podem ser personalizados sem novo pacote. A migration adiciona duas preferências de usuário e `attention_notification_state`; não altera compras, rateios ou dados financeiros.

Upgrade sobre 7.9.0: executar `npm run migrate`, reiniciar o processo e reabrir o PWA para ativar `v7.10.0-attention1`. Sem dependência nova ou alteração de `.env`.

## Ajustes 7.9.0 — competência Pluggy pelo ciclo financeiro

A importação deixa de tratar `forecast_month` como autoridade universal. Pagamentos de fatura (`PAGAMENTO_FATURA`) são excluídos do fluxo de compras mesmo quando o conector os envia como `DEBIT` positivo. Transações `POSTED` usam a fatura concreta e seu `due_date`; transações `PENDING` usam data da ocorrência, fechamentos reais conhecidos e `close_day`/`due_day`. Parcelamentos `PENDING` são posicionados pela família e por âncoras confiáveis. Casos históricos, duplicados ou conflitantes permanecem em revisão. O `raw_json` local preserva forecast original, competência resolvida, fonte e confiança para auditoria.

Upgrade sobre 7.8.0: reiniciar o processo e reabrir o PWA para ativar `v7.9.0-competence1`. Não há migration, dependência nova nem alteração de `.env` específica da 7.9.0. Qualquer reset de dados Pluggy deve continuar sendo executado separadamente, em dry-run e somente após autorização explícita.

## Ajustes 7.8.0 — famílias parceladas Pluggy e quitação visual

A reconciliação de parcelamentos passa a preservar o final bancário e o timestamp original da compra para formar famílias inequívocas. Grupos antigos fragmentados são consolidados durante a sincronização quando não há duplicidade de número de parcela nem conflito entre regras. Rateios já existentes são preservados; uma regra compatível alcança somente parcelas da mesma família sem decisão local. A última parcela não oferece propagação para parcelas inexistentes. A migration 7.8.0 adiciona `card_last4` e `purchase_datetime` a grupos e membros. Em `/detalhamento`, saídas fixas pagas mantêm a data editável sem aparência de obrigação pendente.

Upgrade sobre 7.7.0: executar `npm run migrate`, reiniciar o processo e reabrir o PWA para ativar `v7.8.0-installments1`. Sem novas dependências ou alteração de `.env`.

## Ajustes 7.7.0 — navegação mensal persistente

As cinco superfícies mensais principais compartilham o mesmo contexto de competência. No Desktop, Anterior / Compras · MM/AAAA / Próximo ficam na topbar; no Mobile/PWA, um seletor mensal compartilhado aparece no topo. Painel e demais atalhos mensais preservam o mês selecionado mesmo depois de navegar por telas sem competência. Apenas a marca AcerttaPay volta para o mês corrente. O Painel mobile exibe Fechar/Abrir mês e Nova compra lado a lado em retrato e paisagem. Sem migration, `.env` ou dependências novas. Reabrir o PWA para ativar `v7.7.0-monthnav1`.

## Ajustes 7.6.3 — Resumo e identidade nominal Pluggy

No Desktop, as três tabelas principais de `/summary` passam a compartilhar uma escala tipográfica coerente, com redistribuição cuidadosa apenas das colunas de Faturas do período e redução da escala antes exagerada da coluna Pessoa na distribuição. O layout Mobile/PWA permanece independente. Ao vincular uma conta Pluggy a um cartão local existente, o nome normalizado da conta Pluggy passa a ser persistido em `cards.name`; todas as áreas que usam o cartão local passam a refletir esse nome sem lógica paralela. A operação de vínculo e renomeação é atômica e bloqueia colisões de nome. Sem migration, `.env` ou dependências novas. Reabrir o PWA para ativar `v7.6.3-summaryname1`.

## Ajustes 7.6.2 — refinamentos finais de homologação

Em `/month`, o cabeçalho de Lançamentos do período passa a ser estruturalmente separado da superfície da tabela, mantendo título e Selecionar em lote fora do card. Em `/pluggy/items/:itemId/accounts/:accountId`, os finais identificados passam a usar a mesma grade responsiva `op-credit-card-grid` da carteira, mantendo as opções atuais abaixo de cada cartão. No modal de possíveis duplicidades, o texto auxiliar do rodapé é removido e as três ações em lote ficam alinhadas em uma linha no Desktop, preservando a ordem manter/importar/sobrescrever. Sem migration, `.env`, dependências novas ou alteração financeira. Reabrir o PWA para ativar `v7.6.2-polish2`.

## Ajustes 7.6.1 — homologação visual e cartões Pluggy

Remove os últimos fundos de cabeçalho legados em `/detalhamento` e `/month`, ajusta a barra de atalhos de Minha Rede ao conteúdo em telas grandes e faz os cards de Configurações ocuparem a largura útil com reorganização interna no Desktop. A tela de classificação de finais Pluggy passa a reutilizar a mesma frente física de cartão de `/cards`, mantendo abaixo dela Tipo, Pessoa, compartilhamento e Detalhes. Mobile/PWA preserva composição vertical e controles de toque. Sem migration, `.env`, dependências novas ou alteração financeira. Reabrir o PWA após implantação para ativar `v7.6.1-polish1`.

## Ajustes 7.6.0 — design system unificado

A interface atual passa a utilizar uma escala única de tipografia, raios, bordas, espaçamentos e superfícies. Heroes decorativos tornam-se cabeçalhos de página, sombras de cards de conteúdo são removidas e seções operacionais adotam título/ação fora da superfície de dados quando a estrutura permite. O mesmo contrato cobre Dashboard, Resumo, Compras, Cartões, Analytics, Minha Rede, Configurações, Pluggy, Importação, compartilhamento/WhatsApp e Administração. Modais, alertas semânticos e cartão bancário visual mantêm tratamento próprio.

Celulares continuam com shell/densidade Mobile/PWA em retrato e paisagem; tablets e dispositivos 2 em 1 continuam no shell Desktop, sem usar touch como critério para ativar mobile. Sem migration, `.env`, dependências novas ou alteração financeira. Reabrir o PWA após implantação para ativar `v7.6.0-design1`.

## Ajustes 7.5.0 — contrato de dispositivo e duplicidades Pluggy

Celulares usam a experiência Mobile/PWA em retrato e paisagem; orientação não altera o tipo de interface. Tablets, iPads, dispositivos Windows 2 em 1, notebooks e desktops usam o shell Desktop atual mesmo quando aceitam toque. O shell desktop possui uma variante compacta para larguras menores. Foram removidos o cabeçalho desktop legado, o seletor `?desktop=legacy` e os antigos hero/KPIs de `/detalhamento`. `/detalhamento` e `/cards-overview` têm composição própria para celular horizontal, e `/month`/`/summary` permanecem estilizados fora do antigo limite de 767 px.

A revisão de duplicidades Pluggy esconde o picklist quando há alvo manual único, mantém seleção explícita em casos ambíguos e adiciona **Importar e sobrescrever todas**. Sobrescritas individual e em lote usam confirmação destrutiva e continuam sujeitas às validações do serviço financeiro, transação SQLite, preservação de ID/categoria/rateios e auditoria. Sem migration, `.env` ou dependências novas.

## Ajustes 7.4.1 — Resumo Mobile/PWA

Faturas do período agora organiza Fatura/Restante acima de Vencimento/Pago. Os dois campos editáveis têm altura idêntica (44 px) e, abaixo de 360 px, passam a ocupar linhas completas. Acertos por pessoa alinha Já entrou e Restante à direita. Desktop e autosave preservados. Sem migration ou novas dependências.

## Ajustes 7.4.0 — compartilhamento por cartão local

Incluídas tabelas `local_card_shares`, `local_card_share_entries` e `pluggy_overwrite_audit` por migration aditiva. A central Pluggy permite compartilhar cartão local (independente do final), revisar compras históricas/parceladas e tratar duplicidades por pessoa. A importação Pluggy da interface agora usa o resolvedor de categorias. Removido o bloco duplicado de envio de resumo no Mobile/PWA; as ações seguem na distribuição por pessoa. Para upgrades sobre 7.3.4, executar `npm run migrate`, reiniciar o app e atualizar o PWA. Não há alterações de `.env` nem dependências.

## Ajustes 7.3.4 — identidade Pluggy entre Items

Importação bancária reconhece a mesma identidade `user_id + account_id + transaction_id` mesmo após troca do Item ID. Migra automaticamente vínculos seguros quando o Item antigo foi removido e todos os campos financeiros coincidem; em situações ambíguas retém para revisão. Incluído índice aditivo para busca eficiente entre Items (executar `npm run migrate`) e script separado `scripts/reset-pluggy-preprod.js`, com dry-run e backup obrigatório, preservando credenciais e cartões locais. Veja `docs/deployment/PREPROD_UPGRADE.md`.

## Ajustes 7.3.3

Resumo: Faturas do período / Acertos por pessoa, cabeçalhos em caixa normal e cards mobile editáveis. Compras: tabela sem moldura interna e filtros em paleta semântica. Pluggy: seta fixa de navegação. PWA instalado: tentativa automática única de Passkey com fallback por botão e PIN, conforme suporte do navegador. Sem migration nem dependências novas; reiniciar e atualizar cache.

## Ajustes 7.4.2 — WhatsApp mobile e atalhos

A tela `/whatsapp` apresenta os botões Resumo, Baixar imagem e Enviar no WhatsApp em linhas visíveis no PWA retrato. Os atalhos Desktop e Mobile descrevem o destino de forma neutra: Imagem e resumo por pessoa. A permissão de envio automático continua restrita a administradores e é verificada no servidor. Sem migration ou dependências novas.

## Refinamento multiconta Conta Bancária 7.14.3

O módulo Conta Bancária possui seletor multiconta no próprio cabeçalho. Sem parâmetro, todas as contas ativas são consideradas; com seleção parcial, os agregados bancários, distribuição, fluxo, categorias, maiores gastos, despesas futuras e extrato utilizam somente as contas selecionadas. A seleção é transportada entre abas e no seletor de competência por query string e é naturalmente descartada ao sair do módulo. Nomes de instituições são normalizados apenas para exibição e o horário da Pluggy aparece como **Atualizado até DD/MM às HH:MM**. Não há migration ou dependência nova.

### Versão 8.0.4 — refinos do resumo

A instalação consolidada apresenta o resumo Desktop com quatro indicadores alinhados, divisor entre grupos, três tabelas sem faixa de scrollbar, edição por lápis alinhada e compartilhamento por ícones acessíveis. O Mobile/PWA mantém sua composição. Aplicar incremental 8.0.4 somente sobre 8.0.3; reiniciar Node/PM2 e atualizar PWA. Sem migration, dependências ou `.env`.

### Versão 8.0.5 — Falta receber no resumo consolidado

Acrescentado indicador **Falta receber** em `/summary`, no mesmo grupo de Já reunido e Saldo em caixa, reutilizando a soma dos saldos pendentes por pessoa (sem compensar pagamentos excedentes). O indicador é atualizado após confirmação de pagamento. Renomeado **Saldo pendente** para **Falta receber** na tabela de Acertos por pessoa e no Mobile. Atualizar 8.0.4 → 8.0.5 pelo incremental, reiniciar e reabrir PWA. Não requer npm install, migration ou mudança de `.env`.

### Versão 8.0.6 — Resumo Mobile/PWA

Correção visual pontual em `/summary`: **Restante** negativo é apresentado em vermelho nos modos claro e escuro; **Saldo em caixa** fica na coluna direita, abaixo e alinhado a **Falta receber**. Layout Desktop, regra financeira, autosave e banco inalterados. Atualizar 8.0.5 → 8.0.6 pelo incremental, reiniciar Node/PM2 e reabrir PWA para o cache `v8.0.6-summary-mobile1`. Não requer `npm install`, migration ou mudança de `.env`.


### Versão 8.0.7 — Centralização de Já reunido no resumo Mobile/PWA

Em `/summary`, o indicador **Já reunido** continua na coluna esquerda, mas ocupa verticalmente o espaço das duas linhas da coluna direita e fica centralizado entre **Falta receber** e **Saldo em caixa**. Sem alteração da geometria horizontal, conteúdo, cálculo, tema ou visualização Desktop. Atualizar sobre a 8.0.6, reiniciar e reabrir PWA para o cache `v8.0.7-summary-cash-align1`. Sem migration, `npm install`, `.env` ou rebuild.

### Versão 8.0.8 — Somar/Substituir/Zerar pagamentos

No `/summary`, o lápis de **Valor pago** (faturas) e **Valor recebido** (pessoas) abre um lançamento vazio. Somar acrescenta aos centavos registrados, Substituir informa o total definitivo, Zerar limpa o total e Cancelar descarta a edição. O backend compara o valor anterior dentro da transação; solicita atualizar a página em caso de alteração concorrente. O vencimento mantém sua edição anterior. **Sem migration, `.env`, dependências ou rebuild.** Aplicar apenas sobre 8.0.7, reiniciar e reabrir o PWA para `v8.0.8-summary-payment-actions1`.
