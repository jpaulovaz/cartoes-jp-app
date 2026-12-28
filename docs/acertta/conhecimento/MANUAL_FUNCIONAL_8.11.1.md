# AcerttaPay — Manual funcional para usuários e para o Acertta

**Base documental:** AcerttaPay 8.11.1, com o Acertta integrada à API Gemini. Validar as orientações no ambiente homologado antes de publicá-las.

**Finalidade:** ajudar pessoas a entender e usar o AcerttaPay em computador, pelo navegador, navegador móvel e PWA. É documentação do produto, não é código de cálculo financeiro, permissão de acesso ou instrução para executar transações. Antes de publicar ou de integrar ao Acertta, conferir as telas da instalação correspondente.

## 1. O que é o AcerttaPay?

O AcerttaPay é um aplicativo de organização financeira pessoal e de grupos, com controle de cartões, compras, meses financeiros, faturas, pagamentos registrados, distribuição de gastos entre pessoas, recebimentos e despesas. Também pode reunir informações de instituições financeiras conectadas por Open Finance/Pluggy, quando a integração estiver habilitada e autorizada.

O objetivo é permitir responder a perguntas como: quanto foi gasto, quanto está pago, o que falta pagar, qual valor cabe a cada participante, quais são as próximas parcelas e o que mudou entre meses. Os registros refletem o que está cadastrado no AcerttaPay. Uma compra registrada ou um pagamento marcado não constitui, por si só, comprovante de movimentação bancária.

As telas são diferentes no computador, acessado pelo navegador, e no aplicativo do celular, mas os dados e as regras financeiras são os mesmos. Os links deste manual são caminhos relativos dentro do AcerttaPay, dependem de sessão autenticada e podem ser condicionados por permissões.

## 2. Navegação e conceitos básicos

### No computador, pelo navegador

A barra lateral principal apresenta **Painel**, **Visão Mensal**, **Resumo**, **Compras**, **Cartões**, **Conta Bancária** (quando ativada), **Análises**, **Acertta**, **Minha Rede**, **Gerenciar cartões**, **Open Finance**, **Importar** (quando permitido), **Configurações** e **Administração** (somente para quem tem permissão). O cabeçalho das páginas mensais oferece navegação entre meses.

### No aplicativo do celular

A navegação principal fica na **barra inferior**. O botão **+** abre as ações rápidas: **Nova compra**, **Novo recebimento**, **Nova despesa fixa**, **Nova despesa variável** e **Conversar com o Acertta**. O menu **Mais** contém áreas secundárias, como Minha Rede, cartões, Open Finance, Análises, Configurações e outras conforme as permissões. A Central de Notificações abre pelo ícone de sino.

No aplicativo do celular, formulários normalmente são painéis que surgem por baixo. Alguns podem ser expandidos ou recolhidos com gestos. Em formulários com alterações não salvas, confirme o que deseja fazer antes de fechar.

### Seleção do mês

Na interface, o período exibido pode ser escolhido por mês/ano. O AcerttaPay utiliza internamente uma **competência financeira**, que pode ser diferente do dia em que a compra ocorreu. Para o usuário, prefira dizer **mês**, **mês da fatura** ou **mês analisado**. Não confunda a data da compra com o mês em que ela entra na fatura.

### Diferença entre valores

- **Total da fatura:** soma dos lançamentos atribuídos à fatura do cartão naquele mês.
- **Pago:** valor que foi registrado como pago no aplicativo.
- **Restante:** saldo ainda não registrado como pago no controle correspondente.
- **Sua parte:** parcela das compras atribuída ao usuário, depois da distribuição dos gastos, quando aplicável.
- **Acerto de uma pessoa:** valor atribuído àquela pessoa, pagamentos registrados e eventual restante; não é confirmação automática de transferência real.

É importante mencionar qual métrica e qual mês estão sendo usados. Em uma pergunta ambígua, esclarecer se a pessoa deseja o total da compra, a própria parte, a fatura ou o valor recebido.

## 3. Painel — `/` e `/detalhamento/AAAA/MM`

O Painel apresenta uma visão rápida da situação financeira no período: indicadores, cartões, compras recentes, pontos de atenção, contas, recebimentos e despesas, além das ferramentas do mês. O endereço inicial `/` direciona a experiência autenticada para o painel definido pelo aplicativo.

Em **Meu Detalhamento**, o usuário pode consultar indicadores, sua lista de cartões e compras recentes. A seção **Recebimentos e despesas** reúne lançamentos das modalidades financeiras, e **Anotações do mês** permite manter notas associadas ao período. Não confunda o conteúdo das anotações com uma transação financeira.

**Para consultar outro mês:** use o seletor de mês do cabeçalho ou abra a rota de mês correspondente em navegação interna. **Para abrir uma compra:** siga o link da compra, que poderá abrir seu contexto em `/month`.

## 4. Compras — `/month/AAAA/MM`

Esta é a área para acompanhar e administrar lançamentos nos cartões. A tabela tem filtros de data, descrição, cartão, final, valor, categoria, distribuição, pessoa e ordenação, conforme o layout. A lista carrega as primeiras compras e acrescenta as restantes conforme a rolagem.

### Como cadastrar uma compra

**No aplicativo do celular:** toque em **+ → Nova compra**. **No computador, pelo navegador:** abra **Compras → Nova compra**. Informe descrição, data, cartão e outros campos disponíveis. No campo **Valor total (R$)**, informe o valor **da compra inteira**, e no campo **Parcelas** indique o número de vezes. Finalize em **Salvar compra**.

**Exemplo obrigatório para orientar sobre compra parcelada:** se o celular custa **R$ 1.000,00** e foi comprado em **10 parcelas**, informe **R$ 1.000,00** em **Valor total (R$)** e **10** em **Parcelas**. O AcerttaPay registra **10 parcelas de R$ 100,00**, nos meses correspondentes a partir da primeira fatura escolhida. **Nunca informe R$ 100,00 como valor total nesse exemplo:** isso cadastraria uma compra total de R$ 100,00, não de R$ 1.000,00. Se o total não se dividir exatamente em centavos, o aplicativo ajusta a última parcela para preservar o total. Os meses e a primeira fatura obedecem à data da compra e ao fechamento do cartão, com possibilidade de ajuste no formulário.

**Importante:** dividir o preço da compra em vários meses é *parcelamento*. Dividir uma compra entre pessoas é outra função, apresentada como **Divisão da compra**. O aplicativo confirma a gravação antes de concluir a operação.

Se a compra cair em um mês financeiro diferente do mês aberto, ela deverá ser consultada no período ao qual foi atribuída. Não há motivo para cadastrar novamente porque a linha não apareceu no período atual.

### Como localizar uma compra

Acesse **Compras**, selecione o mês esperado e use os filtros. O dia em que a compra foi efetuada pode não ser o mesmo mês de apresentação da fatura. Ao receber um link de notificação, a página pode abrir e localizar a compra correspondente.

### Como editar uma compra

Abra a compra pela própria lista e utilize as ações permitidas de edição, categoria, cartão, distribuição ou exclusão. A disponibilidade depende da origem da compra, do estado do mês e das permissões. Uma compra recebida por compartilhamento ou vinculada ao Pluggy pode ter ações limitadas.

### Como selecionar várias compras

Use **Selecionar em lote**. Selecione os registros desejados e utilize apenas as ações apresentadas como disponíveis. O aplicativo considera as permissões compartilhadas entre os itens selecionados. A lista possui carregamento progressivo: compras ainda não visíveis podem continuar acessíveis pela rolagem.

### Como exportar

Na página **Compras**, use **Exportar CSV**. A exportação não se limita às primeiras linhas visíveis. O escopo exportado é controlado pela ação e pelo período selecionado.

### Recorrências

A página apresenta **Recorrências programadas** e caminhos para **Gerenciar recorrências**. Lançamentos recorrentes e compras parceladas são coisas distintas: recorrência é uma nova ocorrência programada; parcelas pertencem ao mesmo parcelamento.

## 5. Distribuição de compras e acertos por pessoa

### Como funciona a divisão da compra entre pessoas?

**A divisão da compra entre pessoas (também chamada tecnicamente de rateio) distribui o valor entre participantes da sua rede.** Por exemplo, uma compra de R$ 120,00 pode ser atribuída igualmente a duas pessoas (R$ 60,00 para cada) ou dividida por valores definidos. A soma deve respeitar o total da compra em centavos. O aplicativo mantém os acertos e os pagamentos registrados em **Resumo → Acertos por pessoa** para o mês correspondente. As permissões individuais são aplicadas a cada compra.

**Divisão entre pessoas NÃO é parcelamento, financiamento, prestação ou forma de pagamento.** Parcelamento distribui uma compra pelos meses; a divisão entre pessoas determina quanto cabe a cada participante. Uma compra pode ser parcelada e dividida entre pessoas, mas são operações independentes. Registrar um pagamento de acerto não transfere dinheiro: atualiza o controle do AcerttaPay.

**Como usar:** em Compras, abra a compra que pode ser distribuída, selecione **Distribuição/Participantes**, escolha pessoas e use **Partes iguais** ou **Valor definido**, conforme opções e permissões exibidas. Salve e confira os acertos na página **Resumo**. No aplicativo do celular, respeite o formulário apresentado pelo próprio aplicativo.


Uma compra pode ser dividida entre pessoas cadastradas. Na tela de distribuição, selecione os participantes e a forma de divisão disponível. As opções incluem **partes iguais** e **valor definido**, respeitando o total em centavos e as regras financeiras da aplicação.

**Para ver quanto uma pessoa deve ou já pagou:** acesse [Resumo do mês](/summary/2026/12) e procure **Acertos por pessoa**. O caminho acima usa dezembro/2026 apenas como exemplo; o link deve utilizar o mês selecionado na sessão. O demonstrativo separa valor atribuído, registrado como recebido e saldo restante.

**Para registrar um pagamento de acerto:** utilize os controles da pessoa na página Resumo. O registro altera o acompanhamento no AcerttaPay; não equivale à comprovação de uma transferência.

Uma pessoa da sua rede não dá acesso à carteira pessoal completa dela. O compartilhamento e as informações recebidas obedecem às autorizações existentes. Compras compartilhadas podem ter decisões de duplicidade independentes para titular e destinatário.

## 6. Resumo — `/summary/AAAA/MM`

A página **Faturas e acertos** consolida as faturas dos cartões e os valores distribuídos por pessoa para o mês selecionado. Permite acompanhar o que está pago e o que falta, bem como registrar/ajustar informações oferecidas pelos controles inline.

Os totais consideram o mês financeiro completo, não apenas as compras visíveis no início da lista de Compras. O Resumo é a referência indicada quando a pergunta envolve pagamento de fatura ou acerto entre pessoas.

**Compartilhar resumo:** a interface possui um acesso a imagem e resumo por pessoa. Isso pode abrir as páginas `/share/AAAA/MM/ID_PESSOA` e `/whatsapp/AAAA/MM/ID_PESSOA` para a pessoa autorizada. Não invente um identificador de pessoa; use links gerados pelo aplicativo.

## 7. Cartões e faturas — `/cards-overview/AAAA/MM`

A página **Cartões e faturas** reúne os valores por cartão e a situação do pagamento no mês. Possui filtros como **Todas**, **Em aberto** e **Quitadas**, além de ordenação e detalhes do cartão.

**Para ver as faturas de um mês:** acesse [Cartões e faturas](/cards-overview/2026/12) — caminho ilustrativo, a data deve ser substituída pela escolhida na interface. **Para consultar os lançamentos:** siga **Ver compras**. **Para consultar pagamento e distribuição:** use **Abrir Resumo**.

## 8. Gerenciar cartões — `/cards`

A área **Meus cartões** permite cadastrar, identificar e administrar cartões locais. O cadastro contempla informações como nome, cor, situação, fechamento e vencimento, conforme os campos do formulário. Fechamento e vencimento representam **dias do mês**, não datas fixas.

Um cartão local pode estar associado a uma instituição ou conta bancária. Isso não torna os IDs da instituição, da conta e do cartão equivalentes. O final do cartão, isoladamente, não identifica automaticamente o titular ou o destinatário de um compartilhamento.

Ajustes financeiros vinculados a cartões devem usar os controles previstos, sem alterar manualmente identificadores técnicos.

## 9. Análises — `/analytics/AAAA/MM`

A página **Análises** organiza visualizações como **Visão geral**, **Gastos**, **Cartões** e **Fluxo**. Permite observar tendências, gastos por categoria, evolução mensal e fluxo de recebimentos e pagamentos.

**Para comparar meses:** utilize os controles de período (por exemplo 3, 6 ou 12 meses, quando disponíveis). **Para ver em quais categorias gastou mais:** consulte **Gastos por categoria**. **Para ver fluxo de caixa:** abra **Fluxo**, observando a diferença entre valores realizados e pendentes.

Ao explicar valores, o Acertta deve distinguir total das faturas, sua parte nos gastos e fluxo efetivamente registrado. Não substituir um indicador pelo outro porque ambos podem ser descritos coloquialmente como “gastos”.

## 10. Visão Mensal — `/geral`

A **Visão Mensal** permite navegar pelos meses e visualizar a distribuição das faturas e cartões no período. É adequada para identificar a situação geral de vários cartões sem entrar em cada lançamento.

## 11. Conta Bancária — `/bank-account/AAAA/MM`

Quando o módulo está habilitado e existem contas disponíveis, a página **Conta Bancária** tem as áreas **Visão geral**, **Fluxo** e **Contas bancárias**. Inclui consulta de saldo disponível, distribuição, posição após cartões, movimentações e extrato, conforme os dados das contas ativadas.

**Se a área não aparecer:** pode estar desativada ou não disponível para a conta. Não orientar o usuário a forçar acesso por URL. Para abrir conexões, use **Open Finance**.

Os saldos bancários e o controle de cartões representam informações diferentes. O Acertta não deve somá-los indiscriminadamente.

## 12. Minha Rede — `/people`

É a área de pessoas e contatos usados nas distribuições de gastos. Permite manter contatos, fotos e vínculos/convites conforme a interface. O perfil pessoal pode aparecer como participante **Eu**.

Contatos removidos podem permanecer identificados em registros históricos. A remoção de um contato não deve apagar o histórico financeiro nem permitir novas distribuições para um contato excluído.

## 13. Open Finance / Pluggy — `/pluggy`

Esta área reúne instituições conectadas e seus itens, contas, cartões, sincronizações, importações e decisões de revisão. A disponibilidade depende de configuração e autorização do usuário.

**Para conectar uma instituição:** abra **Open Finance → Adicionar instituição** e siga o fluxo apresentado. A primeira consulta pode ser processada em segundo plano.

**Para atualizar:** abra a instituição e use **Verificar agora**, quando disponível. A conclusão pode ser informada após o processamento, sem bloquear a navegação.

**Para conferir transações:** abra a instituição e consulte suas seções de **Transações**, **Importação** e **Histórico**, conforme a tela. A página técnica **Diagnóstico** não é o caminho padrão de uso.

**Duplicidades:** a decisão de manter, substituir ou revisar um lançamento depende da origem, da política de importação e do estado existente. Não excluir ou reimportar compras automaticamente para “corrigir” um total. O usuário pode escolher políticas **Automático**, **Com revisão** ou **Manual**, conforme os controles disponíveis.

Uma instituição conectada não autoriza o Acertta a consultar todos os registros bancários de outra pessoa. IDs Pluggy permanecem privados e não são parâmetros de consulta livre da assistente.

## 14. Importar faturas — `/import`

Quando permitido, a página **Importar** aceita arquivos **CSV** e **PDF**, vinculados ao cartão e mês/ano escolhidos. No CSV, selecione arquivo e contexto e use **Analisar CSV**. No PDF, utilize **Enviar PDF para processamento**.

O processamento do PDF pode ocorrer em segundo plano, com posterior revisão. Antes de confirmar a importação, examine compras novas, possíveis correspondências e decisões disponíveis. Não presuma que todo registro recebido de arquivo deva ser importado como compra nova.

## 15. Recebimentos e despesas

No **Painel / Meu Detalhamento** encontram-se os controles financeiros de **Recebimentos**, **Despesas Fixas** e **Despesas Variáveis**. No aplicativo do celular, o botão **+** dá acesso rápido à criação dessas modalidades.

- **Recebimentos:** controle de valores que entram, com data efetiva e situação.
- **Despesas Fixas:** lançamentos por dia do mês, com possibilidade de pausa/retomada e duração em meses; não interpretar pausa como valor zero.
- **Despesas Variáveis:** lançamentos pontuais, com data e valor; não se repetem automaticamente por serem variáveis.

Pagar uma despesa ou registrar um recebimento é uma ação financeira que requer confirmação do aplicativo. Em meses fechados, algumas edições ficam indisponíveis até a reabertura autorizada.

## 16. Notificações e alertas

Abra a **Central de Notificações** pelo sino. É possível visualizar avisos, marcar como lidos, excluir notificações e acessar o contexto de uma ocorrência. Essas operações de organização da Central não precisam fechar o painel; tocar em **Abrir** uma notificação pode navegar até a tela correspondente.

No aplicativo do celular, a ação contextual alterna entre **Marcar todas como lidas** e **Limpar todos** quando não houver itens não lidos. A limpeza remove notificações, não compras ou pagamentos. Alertas e permissões de notificação do dispositivo podem ser configurados na área de Configurações.

## 17. Configurações — `/settings`

Reúne informações de perfil, preferências, aparência, segurança, formas de pagamento/Pix, categorias e alertas, conforme a versão e a autorização da conta.

Alguns campos são editáveis individualmente pelo ícone de lápis. O tema claro/escuro pode ser alternado também pelo controle disponível no aplicativo. Configurações de segurança, PIN e autenticação podem exigir confirmação adicional.

## 18. Administração — `/admin`

A área administrativa só deve ser exibida a usuários autorizados. Em **Admin → Integrações de IA** (`/admin?section=ai`), a mesma chave Gemini atende, quando ativados, à assistente Acertta e à leitura de faturas em PDF. Cada funcionalidade tem ativação e modelo independentes; as faturas também podem utilizar OpenAI. A seção inclui limites do Acertta, modelos e parâmetros das faturas.

Não fornecer instruções operacionais de restauração, exclusão de usuários, remoção de dados ou manutenção destrutiva como se fossem ações triviais. Tais operações exigem autorização, backup e validação. O Acertta não deve executar ações administrativas por conta própria.

## 19. Acertta — `/acertta`

A **Acertta** é a assistente integrada ao AcerttaPay. Seu motor de conversação é a **API Gemini do Google**, quando habilitada pelo administrador. Ela interpreta perguntas e seleciona ferramentas de consulta do próprio aplicativo; não executa comandos de alteração financeira. O histórico de conversas pertence a cada usuário. É possível iniciar nova conversa e apagar conversas.

**Consultas disponíveis:** compras, faturas, pagamentos registrados, acertos, gastos por descrição, categoria ou cartão, compras recentes e comparativos dentro dos limites do backend. O Acertta também pesquisa trechos deste manual para orientar a navegação, mas não deve inventar botões ou valores que não estejam documentados ou consultados.

**Privacidade:** perguntas, contexto curto e resultados financeiros autorizados podem ser transmitidos à API Gemini quando a integração estiver ativa. O Gemini não tem acesso direto ao SQLite nem pode executar SQL arbitrário. A identidade e os limites de acesso são impostos no servidor. Antes de ativar, o administrador deve avaliar as condições de tratamento de dados do provedor e informar os usuários.

## 20. Entendendo números e datas: perguntas comuns

- **“Quanto gastei em janeiro?”** Sem ano, considerar contexto conversacional e datas mencionadas; se ainda houver ambiguidade, perguntar o ano, não retornar silenciosamente zero para o período errado.
- **“Quanto Rafael pagou e quanto falta?”** Consultar os pagamentos e acertos registrados por pessoa, indicando o período. Não declarar que houve transferência bancária comprovada.
- **“Quanto gastei no dia 10?”** Consultar a data da compra, e explicar se o número representa compras integrais ou participação do usuário; não responder com total do mês.
- **“Quanto gastei nos últimos seis meses?”** Calcular os meses cobertos, totais e média usando serviços financeiros do backend; não somar categorias novamente se já houver visão consolidada.
- **“Até quando vão minhas parcelas?”** Informar o último mês das parcelas já registradas, distinguindo recorrências e compras ainda não lançadas.
- **“Onde vejo o resumo dos cartões?”** Abrir **Cartões e faturas** ou **Resumo**, conforme se trata de cartão específico ou consolidação; forneça o link interno com o período da sessão.

## 21. Proteção de dados e limites de ajuda

O Acertta pode explicar como usar o aplicativo mesmo sem acesso a contas financeiras. Para consultar dinheiro, compras, contatos e histórico, ela precisa respeitar o usuário autenticado e a autorização do serviço correspondente. Não expor dados financeiros de outros usuários por nome, e-mail ou identificador fornecido em um prompt.

O manual não é autorização para executar ações nem substitui os cálculos, a aplicação de permissões ou os testes. Quando não houver evidência da funcionalidade na versão instalada, informar a limitação em vez de inventar botões ou caminhos.


## Diretrizes de linguagem da Acertta (ajuda ao usuário)

Use **aplicativo no celular** e **no computador, pelo navegador**, não termos técnicos de dispositivo. Prefira **divisão da compra entre pessoas**, **compra dividida** e **valor de cada pessoa** a "rateio"; entenda esse termo caso o usuário o empregue. Em explicações de parcelamento, SEMPRE explicite que o cadastro recebe o **valor total da compra**, não o valor mensal. Não exiba termos internos de programação nem explique as telas usando campos inexistentes.
