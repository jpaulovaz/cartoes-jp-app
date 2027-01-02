# AcerttaPay — 8.17.3

**PATCH de reconexão Pluggy (8.17.2 → 8.17.3):** corrige a reativação indevida de `replacement_review_required=1` pelo coletor de conta bancária quando chegam movimentações antigas após troca de Item ID. As retenções por lançamento continuam preservadas e o Pix bancário retido não é inserido no extrato automaticamente. Mesmo quando há bloqueio legítimo da conciliação financeira, a consulta automática avança para a próxima janela de seis horas, evitando coletas de cinco em cinco minutos. A tela da instituição diferencia coleta bem-sucedida de conciliação financeira pausada. Adicionado diagnóstico e regularização explícita da instituição afetada, com **dry-run por padrão**, escopo por Item, validações, backup SQLite consistente (WAL) e transação. Sem importação automática das 12 retenções nem mudança em compras existentes, competências, rateios ou compartilhamentos.

**Distribuição:** ZIP incremental 8.17.3 sobre **8.17.2 completa** (ou 8.17.1 completa + incremental 8.17.2). `git pull --ff-only`, `pm2 restart acerttapay --update-env`; sem `npm install`/`npm ci`, migration ou edição de `.env`. Para corrigir `replacement_review_required=1` já persistido no Banco Inter, executar **separadamente** o diagnóstico `node scripts/repair-pluggy-replacement-schedule-v8173.js --item 9a50e31a`; somente depois, com confirmação do Item completo e backup, autorizar a aplicação do reparo no servidor. Atualize a página após o deploy (os recursos estáticos e o cache PWA da 8.17.2 não foram alterados). Consulte [release 8.17.3](docs/releases/8.17.3.md) e [continuidade 8.17.3](docs/CONTINUIDADE_8.17.3.md). Não declarar instalada/homologada sem confirmação.

---

## Histórico — 8.17.2

**Microinterações consistentes (PATCH 8.17.1 → 8.17.2):** retorno tátil discreto para botões e links com aparência de botão, inclusive componentes criados dinamicamente e administração; indicador deslizante nos seletores de `/cards`, `/bank-account`, `/analytics` e nas abas assíncronas de `/pluggy` (Desktop); processamento com confirmação real no salvamento inline de `/settings` (os formulários tradicionais preservam o indicador existente); carregamento estrutural discreto das abas assíncronas de `/pluggy` após espera real; abertura refinada do menu `+` no PWA mantendo suas ações e seu desenho. Modo claro/escuro, redução de movimento, teclado e toque preservados. **Somente apresentação, sem mudança em compra, centavos, rateios, competência, Pluggy Finance, SQL ou migrations.**

**Distribuição:** incremental 8.17.2 deve ser aplicado sobre a baseline completa 8.17.1. `git pull --ff-only` → `pm2 restart acerttapay --update-env` → fechar/reabrir PWA. **Sem `npm install`/`npm ci`, `npm run migrate`, `.env` ou rebuild**. Testes específicos: **7/7**; UI total: **420/524** aprovados (**104 falhas prévias**), comparados a **413/517** na baseline (**104 falhas prévias**); sem falhas novas. Ensaios Chromium de componentes em 320/360/390/1366 px e menu claro/escuro com acessibilidade. Instalação e homologação reais pendentes. Consulte [release 8.17.2](docs/releases/8.17.2.md) e [continuidade 8.17.2](docs/CONTINUIDADE_8.17.2.md).

**8.18.0 não integra esta baseline:** a experiência de classificação de cartões físicos/virtuais/adicionais foi descartada por decisão do usuário; não retomar sem aprovação.

---

## Histórico — 8.17.1

**Correção 8.17.1 (PATCH):** o limite disponível informado pela Pluggy pode ser **negativo** quando o cartão excede seu limite. `/cards` agora preserva o valor assinado e exibe o utilizado calculado em centavos (total − disponível); a barra é limitada visualmente a 100%, mas o percentual real (inclusive acima de 100%) permanece visível, junto do excedente destacado. Exemplo fictício: total R$ 10.000,00, disponível −R$ 525,00, utilizado R$ 10.525,00, 105,25% de utilização. O diagnóstico real do usuário foi utilizado somente durante a investigação e não faz parte do pacote. Total ausente ou dados inconsistentes continuam sem barra calculada; limite total zero não produz porcentagem infinita. **Não houve mudança no JSON, nas faturas, nas sincronizações, no banco ou nas autorizações.** Consulte [release 8.17.1](docs/releases/8.17.1.md) e [continuidade 8.17.1](docs/CONTINUIDADE_8.17.1.md).

**Instalação 8.17.1:** aplicar ZIP incremental apenas sobre **8.17.0**. Após commit/push e `git pull --ff-only`, reiniciar `pm2 restart acerttapay --update-env` e reabrir PWA para atualizar o CSS. **Não exige migration, npm install/ci, alteração de `.env`, reconexão ou sincronização Pluggy.** Conferir `/cards` no Inter, nos demais bancos, Desktop e PWA, em tema claro/escuro. **Estado:** implementada e testada localmente; instalação/homologação pendentes.

---

### Histórico 8.17.0 — Limites dos cartões e linguagem

**Novidade 8.17.0 (MINOR):** `/cards` mostra **limite total, utilizado e disponível** dos cartões com vínculo real à Pluggy em um bloco compacto, com barra proporcional quando os dados estão completos. A grade existente passa a exibir **Fechamento, Vencimento e Status**, sem repetir o limite disponível. A ordem da página é **vinculados à Pluggy → manuais → cartões especiais recebidos**, preservando ativos primeiro e nome em cada grupo. Não existe nova tela, nem adoção de valores de fatura/balance da Pluggy. O limite utilizado só é calculado com o total e disponível válidos, em centavos. Campos não informados permanecem não informados.

A linguagem exibida no aplicativo foi harmonizada: termos técnicos de divisão de compras e de mês de referência foram substituídos por expressões naturais em telas, mensagens financeiras, notificações visíveis, e-mail mensal e ferramentas da Acertta IA. **Identificadores técnicos, banco, variáveis de mensagens personalizadas (`{competencia}`) e regras financeiras permanecem inalterados.** Consulte [release 8.17.0](docs/releases/8.17.0.md) e [continuidade 8.17.0](docs/CONTINUIDADE_8.17.0.md).

**Instalação:** aplicar ZIP incremental somente sobre **8.16.9 consolidada**. Após commit/push e `git pull --ff-only`, fazer backup SQLite consistente antes de executar **`npm run migrate`** (migration aditiva `pluggy_accounts.credit_limit_cents`), e em seguida `pm2 restart acerttapay --update-env`. **Sem `npm install` / `npm ci`, alteração de `.env` nem rebuild.** Limites totais serão preenchidos na próxima sincronização válida de cada instituição, caso a Pluggy os forneça. Fechar e reabrir o PWA. Não declarar homologado antes de conferir dados reais dos cartões e UI Desktop/Mobile.

**Estado histórico 8.17.0:** instalada pelo usuário e parcialmente validada com bancos reais; a regressão de limite negativo no Inter é corrigida pela 8.17.1. Baseline anterior 8.16.9 homologada pelo usuário.

---

### Histórico 8.16.9 — E-mails transacionais

**Novidade 8.16.9:** e-mails de resumo financeiro mensal, boas-vindas e teste administrativo redesenhados com identidade verde/neutra do aplicativo e leitura responsiva em Gmail/SOGo/Outlook. O resumo agora apresenta Controle Financeiro (Recebimentos do mês; Fixas e Variáveis pendentes) ao lado dos cartões, com perspectivas pessoais separadas. CSV de compras passou a ser **opt-in**: desmarcado por padrão. Mensagens editáveis do catálogo e restrição de destinatário do resumo preservadas. Sem migration, mudança de SMTP/Pluggy, dependências novas ou alteração financeira. Consulte [release 8.16.9](docs/releases/8.16.9.md) e [continuidade 8.16.9](docs/CONTINUIDADE_8.16.9.md).

**Baseline desta alteração:** 8.16.8 consolidada; `package.json` e lockfile conferidos. O usuário homologou as alterações da 8.16.8. Versão 8.16.9 instalada e homologada pelo usuário. Estas funcionalidades permanecem preservadas na 8.17.0.

### E-mails transacionais (8.16.9)

- Três famílias HTML com base visual única em `src/emailLayout.js`: cabeçalho do AcerttaPay, tabelas HTML + estilos inline, pré-header oculto, CTA seguro, texto puro equivalente e layout adaptado a celulares. Logo oficial remoto quando disponível, com texto alternativo para bloqueio de imagens.
- Resumo: cartões totais/pagos/em aberto, parte própria em compras/rateios, Controle Financeiro no mês selecionado, categorias/histórico e distribuição por pessoa, sem somar duas vezes o mesmo valor. Indicadores de Controle Financeiro vêm de `financeControlService.monthView` em centavos, sem cálculos novos em EJS/HTML.
- Boas-vindas e teste preservam a Central de Mensagens, textos personalizados, recado/assunto de admin e auditoria existente. O CSV opcional continua disponível por escolha explícita; nunca enviar resumo a outro destinatário.
- `public/app.js`, cabeçalho, SW e revisão PWA atualizados para 8.16.9; fechar/reabrir o PWA após instalação. Testar os três modelos em Gmail/SOGo/Outlook, Desktop/Mobile e modo escuro.

### Histórico 8.16.8 e anteriores

Aplicativo financeiro Node.js, Express, EJS, SQLite e PWA. **Versão 8.16.8** acrescenta um círculo laranja para convites de amizade enviados, ainda sem resposta, em `/month`. A **8.16.7** agrupou quatro refinamentos aprovados da interface e atualizou a continuidade da investigação de desempenho, sem alteração de schema, migração, dependências ou regras de importação Pluggy. A **8.16.6**, instalada, mostrou melhora real na sincronização sem movimentações alteradas. A **8.16.5, homologada pelo usuário** em Carrefour e Sam’s Club, corrigiu a política de importação e a competência bancária. A 8.16.4 ampliou o diagnóstico de operações em segundo plano; a 8.16.3 direcionou a reconciliação de alterações em compras. A 8.16.1 corrige a interpretação de transações Pluggy com horário artificial
`00:00:00Z`, preservando o dia bancário sem exceções por instituição. Outros instantes
continuam convertidos para São Paulo. A versão 8.16.0 havia ampliado as variáveis
da Central de Mensagens, mantendo os 60 modelos e os nomes personalizados.

**Contexto histórico da 8.16.8:** baseline 8.16.7 consolidada, versões conferidas; o usuário já confirmou a aplicação e homologação do anel laranja. Sem alteração de dados já gravados, schema SQLite, regras financeiras ou dependências npm.

### Convite de amizade enviado em `/month` (8.16.8)

- Contato com `friendship_state = pending_sent`, sem amizade ativa e sem status histórico/excluído: círculo laranja de 4 px (`#EA580C`, claro; `#FB923C`, escuro) com indicação acessível **“Convite enviado · Aguardando resposta”**. Respeitar prioridade de qualquer estado real de entrega já existente; não interpretar convite como compra enviada.
- Não muda os círculos de usuário próprio (verde), contato exclusivamente local (azul), entrega de compartilhamento (vermelho/amarelo/verde/roxo) ou histórico; `pending_received` permanece neutro. A aprovação da amizade elimina o laranja na próxima renderização.
- **PWA:** CSS `/month-concept.css` e caches revisionados para 8.16.8; fechar e reabrir o app após instalação. Nenhuma migration, atualização npm, `.env` ou reconstrução. Veja [release 8.16.8](docs/releases/8.16.8.md) e [continuidade 8.16.8](docs/CONTINUIDADE_8.16.8.md).

### Refinamentos aprovados da interface e continuidade (8.16.7)

- `/month`: círculo verde de 4 px para o próprio perfil (“Registrada”) e azul de 4 px para contatos exclusivamente locais (“Cadastro local”); estados reais da rede (vermelho, amarelo, verde, roxo) mantêm prioridade. Histórico e casos neutros preservados.
- `/analytics`: foco verde interno de 2 px nas opções da lista rolável, evitando corte do marcador sem modificar a seleção múltipla.
- `/bank-account`: quadro “Saldo previsto após compromissos” soma uma linha “Fixas e variáveis a pagar” e desconta **apenas** os valores ainda pendentes de ambos os controles, em centavos, na competência escolhida. O usuário confirmou que essas despesas são independentes das faturas.
- `/pluggy`: remove unicamente o parágrafo de introdução redundante no modal de troca de Item ID; validação, confirmação e segurança intactas.
- Atualizada a [continuidade de desempenho](docs/PERFORMANCE_CONCORRENCIA_CONTINUIDADE.md) com os resultados reais da 8.16.6, `PRAGMA quick_check` = `ok` e as lacunas de homologação. Investigação pausada, sem eliminar instrumentação.

**Assets PWA:** `pwaAssetVersion=8.16.7`; `sw.js` invalida os caches antigos e os dois CSS corrigidos, `app.css` e `app.js` recebem URLs com a nova revisão. Reabrir/recarregar o PWA após instalação. Sem `npm ci`, migrations, alteração de `.env` ou rebuild de bundle. Consulte [release 8.16.7](docs/releases/8.16.7.md) e [continuidade 8.16.7](docs/CONTINUIDADE_8.16.7.md).

### Redução de bloqueios do Pluggy e compartilhamentos (8.16.6)

- Coleta real 8.16.5 evidenciou **4 reconciliações globais pós-HTTP** de aproximadamente 6 s cada e **2 reconciliações globais no Pluggy** de aproximadamente 5,9 s cada, com cerca de **53,7 mil operações SQL** por execução e atraso do Event Loop. A causa é local, não uma demora bancária: os snapshots ficaram em 393–621 ms e houve zero `SQLITE_BUSY` instrumentados.
- Rotas que apenas agendam sincronização, modificam credenciais/configurações sem compras locais ou **já concluíram sua própria conciliação** agora sinalizam isso ao middleware pós-resposta; falhas e caminhos sem escopo comprovado mantêm o fallback global. Importações manuais propagam **IDs locais reais** ao reconciliador, sem confiar em IDs do cliente.
- Durante sincronização bancária, as compras criadas/atualizadas/removidas são rastreadas e somente seus IDs são conciliados no compartilhamento. Um escopo **vazio não é global**. Há verificação independente para origem/destino órfãos, vínculos desfeitos e amizades revogadas; os gatilhos de configuração/política que podem afetar o histórico inteiro preservam a varredura segura.
- O reconciliador de compartilhamentos lê rateios, destinatários e projeções em **lotes de até 200 fontes**, em vez de consultar linha a linha. Para cartões sintéticos, o vencimento de cada cartão/competência é recalculado **uma vez ao final do lote**, com limpeza garantida também se ocorrer erro; meses fechados, escolhas individuais, notificações, centavos e IDs permanecem protegidos.
- No teste SQLite sintético com 60 compras compartilhadas, a varredura global caiu de cerca de **7.802 para 546 chamadas a `prepare`** (−93%), sem alterar lançamentos e vencimentos. Trata-se de benchmark artificial, **não de performance homologada em Produção**. Manter a instrumentação atual para comparação após instalação.
- **Sem migration, npm novo, alterações `.env`, SW ou rebuild PWA.** Veja [continuidade 8.16.6](docs/CONTINUIDADE_8.16.6.md), [release 8.16.6](docs/releases/8.16.6.md) e [investigação de desempenho](docs/PERFORMANCE_CONCORRENCIA_CONTINUIDADE.md).

### Política Pluggy com competência inicial fixa (8.16.5)

- A opção **Próxima fatura e futuras** passa a fixar o primeiro mês a partir da **ativação original** em `America/Sao_Paulo`, sem avançar automaticamente a cada virada mensal/anual. Ex.: ativação em dezembro/2026 → primeira competência janeiro/2027, permanecendo janeiro e as futuras elegíveis. O mesmo princípio vale para **Fatura atual e futuras**. Referências manuais permanecem respeitadas.
- Compras de dezembro podem pertencer à competência de janeiro; o Pluggy pode chamar a fatura de dezembro mesmo que o AcerttaPay use janeiro (vencimento). **Competência, política e data original da compra** determinam a elegibilidade automática — nunca só `forecast_month` ou o horário `00:00:00Z`. Compras com data original anterior ao mês inicial da política `next` ficam fora da importação automática, inclusive parcelas projetadas para competências futuras; decisões manuais explícitas permanecem preservadas.
- Para compras `PENDING`, o **ciclo informado pelo Open Finance é a fonte prioritária**, inclusive se Carrefour ou Inter alteraram recentemente fechamento/vencimento: dois ciclos recentes consistentes (dia fixo ou último dia do mês) sustentam projeção; um único ciclo pode ser corroborado por dia local coincidente, **nunca sobreposto** por um dia local divergente. Ciclos mudando/sem confirmação suficiente permanecem bloqueados para revisão. Nenhum dia do cartão local foi modificado.
- `/pluggy/.../transacoes` agora usa o mesmo resolvedor da importação, apresenta competência calculada e a previsão informada pelo banco quando diferem, e informa motivos precisos de não importação. O contador da instituição esclarece **final a revisar**. As compras históricas já pagas continuam fora das políticas cujo marco inicial é posterior.
- **Atenção na atualização:** políticas automáticas antigas com `reference_month` vazio poderão recuperar transações esquecidas **dentro de seu período originalmente autorizado** na próxima sincronização. Verificar políticas e simular em Pré-Produção antes de aplicar em Produção; rollback de código não desfaz compras já importadas.
- **Sem migration, npm novo, nova flag `.env` ou asset/SW estático.** Continuidades em [8.16.5](docs/CONTINUIDADE_8.16.5.md) e [release 8.16.5](docs/releases/8.16.5.md).
- O relatório de performance e concorrência das 8.16.1–8.16.6 está em [PERFORMANCE_CONCORRENCIA_CONTINUIDADE.md](docs/PERFORMANCE_CONCORRENCIA_CONTINUIDADE.md). A melhora da 8.16.6 foi medida e homologada no cenário sem movimentações alteradas; o restante segue registrado como pendência de medição.

### Diagnóstico de bloqueios de fundo e Pluggy (8.16.4)

- A reconciliação financeira global **não foi desativada nem modificada**; cada execução agora informa origem segura, quantidade de compras e visitas a projeções, duração, SQL e CPU. O serviço segue protegendo rateios, meses fechados e projeções órfãs.
- A telemetria reconhece `sharing.postResponse.targeted/global`, atribui SQL a etapas Pluggy, recorrência e compartilhamentos e acompanha CPU e pausas de coleta de lixo (GC) do processo. Nenhum identificador bancário, URL completa, SQL ou valor financeiro entra nos novos registros.
- O relatório `node scripts/perf-report.js [--since=...Z] arquivo.log` separa reconciliações globais e direcionadas, identifica suas fontes e ignora linhas PM2 duplicadas. A coleta continua opt-in e desligada por padrão.
- Instalação, comandos, roteiro de ações e **resultados esperados por cenário de medição** em [release 8.16.4](docs/releases/8.16.4.md); continuidade em [continuidade 8.16.4](docs/CONTINUIDADE_8.16.4.md).
- Não altera funções financeiras, ordem de commit, agendamentos, API, interface/PWA, banco, migrations, dependências ou cache.

### Reconciliação financeira direcionada (8.16.3)

- As rotas de compras e rateios que conhecem as transações alteradas informam seus IDs **somente após confirmar a alteração**. Compras excluídas usam os IDs originais para tratar projeções órfãs; meses fechados continuam bloqueando remoções do destinatário e mantendo a pendência.
- Rateios sincronizados explicitamente deixam de repetir a reconciliação global após a resposta. Rotas não mapeadas, como alterações mais amplas de cartões, importação e Pluggy, mantêm fallback global para preservar compatibilidade.
- Materiais e projeções sem alteração de dados ou categoria não recebem novos UPDATEs/eventos de histórico repetidos. Mudanças reais (valor, cartão, competência, descrição, categoria, rateio, mapeamento) continuam sincronizadas; a soma dos rateios do destinatário é validada antes de pular uma atualização.
- A telemetria passa a identificar `sharing.postResponse.targeted` e `sharing.postResponse.global` (em vez de um único `sharing.postResponse`). Sem flag, permanece desativada.
- Não migra tabelas, não altera regras de cálculo, não aumenta a concorrência de gravação e não modifica interface/PWA. Testes com banco SQLite sintético cobrem idempotência, alteração, exclusão, fechamento, lote e redução de custo.
- Ver [release 8.16.3](docs/releases/8.16.3.md) e [continuidade 8.16.3](docs/CONTINUIDADE_8.16.3.md).

### Desempenho e concorrência — instrumento de diagnóstico (8.16.2)

- Opt-in em `.env`: `ACERTTAPAY_PERF_ENABLED=1`; SQL principal adicional:
  `ACERTTAPAY_PERF_SQL=1`. **Ambos permanecem desligados por padrão**.
- Logs estruturados `[ap-perf]` medem HTTP (por grupo de rota), SQL agregado (incluindo contagens `SQLITE_BUSY`),
  reconciliação após resposta, descoberta de compras sem pessoa, fila, recorrências,
  manutenção SQLite, sincronizações Pluggy agendadas e Event Loop.
  Não incluem ID de usuário/compra, URL detalhada, texto SQL, parâmetros nem valores.
- A métrica `postFinishTurnMs` mede atraso até a próxima iteração, **não** exclusivamente
  tempo de reconciliação. Os spans `sharing.postResponse.targeted`, `sharing.postResponse.global` e `attention.unassignedDiscovery`
  identificam tempos específicos. SQL amostrado cobre a conexão principal e métodos
  `.prepare/.get/.all/.run/.iterate/.exec/.pragma`; conexões independentes não são cobertas.
- `node scripts/perf-report.js logs.txt` resume amostras p50/p95/p99.
- `npm run test:performance` (Node 22+, banco SQLite **sintético** em diretório temporário)
  testa a instrumentação e concorrência SQLite isolada; **não** valida automaticamente os
  fluxos financeiros HTTP reais. A coleta desses fluxos precisa ocorrer em Pré-Produção
  controlada, com cópia fictícia dos dados e revisão de integridade.
- Não instalar cluster, Workers, migrar banco, mudar tela ou rateios nesta fase.
- Ver [release 8.16.2](docs/releases/8.16.2.md) e
  [continuidade 8.16.2](docs/CONTINUIDADE_8.16.2.md).

### Pluggy — data bancária sem horário (8.16.1)

- Quando a data/hora de origem for exatamente `00:00:00Z`, preservar o dia informado.
- Demais horários UTC seguem a conversão `America/Sao_Paulo`, inclusive `00:00:00.001Z`.
- Importações novas usam a regra. Compras já importadas com dia anterior **não são corrigidas
  automaticamente** por esta versão; serão auditadas e tratadas em etapa separada.
- O ZIP 8.16.1 não altera assets PWA. `pwaAssetVersion` permanece 8.16.0.
- Ver [notas 8.16.1](docs/releases/8.16.1.md) e [continuidade 8.16.1](docs/CONTINUIDADE_8.16.1.md).

### Central de Mensagens — variáveis e CSV

- A coluna `Variáveis` do CSV exportado sempre representa o catálogo **da versão instalada**,
  nunca a lista de um arquivo previamente importado. Importar CSV só edita título/texto;
  a lista permitida é controlada pelo código.
- Ao editar um modelo, escolha uma variável disponível para inseri-la no campo ativo.
  Valores que não forem garantidos em todo evento são opcionais e podem estar vazios.
- Em mensagens agrupadas por várias contas/cartões, `{cartao}` só é definido quando
  **todas** as transações pertencem ao mesmo cartão local. `{cartoes}` pode mostrar uma lista
  quando todos estão identificados. Não deduzir vínculo apenas pelo final bancário.
- Para omitir um trecho cuja variável esteja vazia use `[Cartão: {cartao}]`.
- Títulos e textos personalizados existentes são preservados, assim como o histórico.
- Variáveis não reconhecidas são recusadas em novas edições e importações. Modelos já
  salvos permanecem preservados; exportações não alteram sua redação.
- As mensagens antigas já gravadas na Central de Notificações não são reescritas.

## Arquitetura

- `server.js` e `server.runtime.js`: bootstrap e composição do runtime existente.
- `src/routes/`: contratos HTTP; `src/controllers/`: handlers.
- `src/services/`: regras financeiras e orquestração; `src/repositories/`: SQLite.
- `src/pluggy/`, `src/sharing/` e `src/bank-accounts/`: fluxos especializados.
- `views/` + `public/`: interfaces Desktop/Mobile/PWA, estilos e assets.
- `scripts/migrate.js`: trilha oficial de migrations.
- `tests/`: regressões mantidas no Git, sobretudo finanças, Pluggy, rateios, segurança e fluxos atuais.
- `docs/`: documentação operacional, continuidade e notas recentes.

**Contratos:** fechamento (`close_day`) e vencimento (`due_day`) são dias do mês; competência,
pagamentos, parcelas, centavos e rateios são calculados pelo backend. Mudanças em meses fechados
exigem respeito aos bloqueios existentes. IDs Pluggy locais/remotos e decisões de duplicidade
exigem rastreabilidade. Não deduplicar compras somente por igualdade de descrição/valor.

## Instalação nova

Requisitos: Node.js compatível com `better-sqlite3`, npm, SQLite e acesso aos provedores
configurados. Recomenda-se uma linha LTS suportada e compatível com as dependências nativas. Node 20 está fora de suporte; a atualização de runtime requer validação separada.

```bash
npm ci
cp .env.example .env
# Preencha .env fora do Git com segredos próprios e seguros.
npm run migrate
npm start
```

Consulte [instalação completa](docs/deployment/FULL_INSTALL.md) e `.env.example` para
configuração inicial, autenticação, diretórios e permissões. Nunca versionar `.env`, bancos,
uploads, sessões, segredos, WAL/SHM ou backups reais.

## Atualização na Pré-Produção — 8.16.9

1. Aplicar o ZIP incremental **somente sobre a 8.16.8 consolidada**, conferir diff e fazer commit/push.
2. `git pull --ff-only` no ambiente correto; confirmar `package.json` e `package-lock.json` em **8.16.9**; reiniciar `pm2 restart acerttapay --update-env`.
3. **Sem migration, dependências npm novas, `.env` nova ou rebuild de bundle.** `app.js` e os caches PWA foram revisionados: fechar e reabrir o app.
4. Em Pré-Produção, enviar os três tipos de e-mail. Confirmar total pessoal versus fatura integral, Controle Financeiro (pagos, pendentes e pausados) e anexos CSV somente sob opt-in. Verificar textos personalizados do catálogo, assuntos/recados administrativos e restrição de destinatário.
5. Homologar Gmail/SOGo/Outlook em celular e Desktop, tema claro/escuro e imagens bloqueadas. Produção apenas após confirmação; rollback Git + restart + cache. Não se recuperam e-mails já enviados.

**Resultado local da 8.16.9:** 1.225 testes (1.100 aprovados, 124 falhas preexistentes, 1 ignorado), versus baseline 8.16.8 (1.216, 1.091, 124, 1); nenhum nome novo de falha. E-mails 9/9, desempenho 25/25, compartilhamentos 23/23 e Controle Financeiro 17/17. Verificadores `summary`, `summary-ui`, `import-edit` OK; legados `refactor`, `deployment`, `ui-theme`, `import-edit-route` permanecem falhando. Chromium não pôde renderizar capturas; homologar clientes reais.

## Testes e verificações

```bash
npm test
npm run test:performance   # Node 22+
npm run test:sharing:reconcile  # Node 22+
node --test tests/pluggy/l5-sync.test.js tests/performance/v8-16-6-pluggy-requests.test.js
node --test tests/pluggy/v8-16-5-policy-competence.test.js  # Node 22+
npm run verify:refactor
npm run verify:deployment
npm run verify:ui-theme
npm run verify:summary
npm run verify:summary-ui
node --test tests/deployment/v8-15-2-repo-cleanup.test.js
node --test tests/messages/v8-16-0-message-variables.test.js
node --test tests/pluggy/v8-16-1-date-normalization.test.js
node --test tests/pluggy/l4-finance.test.js tests/pluggy/l5-sync.test.js
```

O nome de versão em um teste **não torna o teste descartável**: a suíte mantém regressões
financeiras, Open Finance, segurança, distribuição, notificações e interfaces recentes.
Somente testes antigos de interface e asserts ligados exclusivamente à documentação histórica
foram aposentados nesta atualização. Existe um ZIP histórico separado com os arquivos retirados.

Os verificadores legados anteriores a 8.15.2 já continham expectativas obsoletas e podem
apresentar falhas preexistentes: registrar resultados, **não** alterar asserts financeiros para
forçar testes verdes. Teste automatizado não substitui homologação visual Desktop/Mobile/PWA.

## Operação e segurança

- **Ambientes:** Pré-Produção para validação; Produção somente após homologação. Laboratório
  não é baseline. SQLite permanece o backend de referência.
- **Backup:** antes de ações financeiras destrutivas, usar snapshot SQLite consistente em WAL;
  validar integridade e plano de rollback. A limpeza 8.15.2 atua **somente em arquivos de código
  e documentação enumerados**, sem abrir o banco, migrar ou editar transações.
- **Restauro de arquivos:** reverter commit via Git ou recuperar da cópia ZIP criada pelo
  script, antes de reiniciar o processo. Nunca restaurar um backup inteiro do banco para
  reverter esta limpeza: o banco não foi alterado.
- **Pluggy:** reconexões e importações dependem do vínculo por cartão local e da política do
  usuário; não reativar consultas automaticamente nem apagar histórico financeiro.
- **Assets:** imagens e CSS/JS usados pelo aplicativo (inclusive a imagem da Acertta) foram
  preservados, assim como ícones, manifest, service worker e PDFs públicos em uso.

## Histórico

Notas recentes: [`docs/releases/`](docs/releases/). Releases, instaladores e testes mais
antigos continuam recuperáveis pelo histórico Git e pelo ZIP histórico fornecido na limpeza
8.15.2; não são necessários para executar o app. Não executar scripts de migração ou remoção
anteriores sem avaliar a versão e os dados da instalação atual.
