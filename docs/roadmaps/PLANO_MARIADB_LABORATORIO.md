# AcerttaPay — Plano mestre de suporte SQLite + MariaDB

> **Documento de continuidade, arquitetura, segurança e implantação por etapas**  
> Referência inicial de código: **AcerttaPay 8.3.0**, `package.json` e `package-lock.json` conferidos em 23/12/2026.  
> **Ambiente autorizado para experimentar:** Laboratório, em branch isolada.  
> **Estado do projeto MariaDB:** planejamento documental; **nenhuma etapa de implementação iniciada, nenhuma migração executada, nenhum banco MariaDB ativado**.  
> **Próximo marco:** E00 — preparar branch e ambiente físico/lógico isolado.  
> **Dono das decisões de ativação, homologação e promoção:** usuário responsável pelo AcerttaPay.

Este é o **documento canônico do projeto MariaDB**. Atualizá-lo **em cada pacote/etapa** torna possível continuar em outro chat, computador ou sessão sem depender de memória da conversa. O código e as migrations da *baseline consolidada da branch em trabalho* continuam sendo a fonte técnica de verdade; este documento registra intenção, contratos, critérios de aceite e evidências.

## 1. Objetivo, limites e decisões aprovadas

### 1.1 Objetivo do produto

1. Uma instalação nova do AcerttaPay inicia com **SQLite funcional por padrão**, sem exigir MariaDB.
2. O administrador pode, futuramente, configurar um servidor MariaDB opcional em **Configurações → Banco de dados**, verificar conexão/segurança e iniciar uma migração assistida.
3. A migração copia integralmente os **dados de negócio existentes**, incluindo IDs, relacionamentos, valores, competências históricas internas, usuários, configurações, compras, cartões, parcelas, rateios, controles financeiros, compartilhamentos, Pluggy, auditorias e notificações; a lista exata será extraída do esquema real, não de uma lista manual incompleta.
4. Enquanto a migração ocorre, a aplicação entra em **manutenção global e sem gravações**, inclusive jobs, webhooks, scripts e instâncias adicionais. Dados são copiados, conferidos e somente então o banco ativo é alterado.
5. Após o corte para MariaDB, a instalação usa **apenas MariaDB como fonte de verdade**. O SQLite anterior é preservado como **backup histórico imutável**, **não** como fallback ou retorno automático.
6. O MariaDB deve permitir **duas ou três instâncias do AcerttaPay** compartilhando dados, sessões e arquivos necessários, sem execução duplicada de tarefas.
7. Quem não deseja migrar continua em SQLite com o mesmo comportamento e regras financeiras.

### 1.2 Decisões fixadas

| Decisão | Estado |
|---|---|
| Dois mecanismos de banco em um **único aplicativo** | **Aprovada como direção arquitetural** |
| SQLite como configuração padrão de instalação nova | **Aprovada** |
| MariaDB opcional por configuração administrativa | **Aprovada** |
| Processo de migração assistida com manutenção e validação | **Aprovada como objetivo** |
| Mudança **unidirecional** de SQLite para MariaDB | **Aprovada** |
| Não implementar retorno automático MariaDB → SQLite | **Aprovada** |
| Testar desenvolvimento de banco **somente no Laboratório** | **Aprovada** |
| Branch específica derivada de `desenvolvimento` | **Aprovada**; nome sugerido: `laboratorio/mariadb` |
| Integrar à `desenvolvimento` **apenas após testes e aprovação** | **Aprovada** |
| Levar à `main` **somente após a etapa de homologação aplicável** | **Aprovada** |
| Versão MariaDB, topologia do servidor e storage compartilhado | **A definir na E00/E01**, sem bloquear este documento |

### 1.3 O que não está aprovado nesta fase

- Alterar o banco de Pré-Produção ou Produção, executar migrações em dados reais ou apontar o Laboratório para esses bancos.
- Habilitar automaticamente Pluggy real, webhooks públicos, push, envio de e-mails/WhatsApp ou jobs de importação no Laboratório.
- Copiar dados pessoais reais para ambientes menos protegidos sem autorização, isolamento e tratamento apropriados.
- Fazer *dual-write* SQLite+MariaDB durante a operação normal. **O corte será único; não haverá gravação simultânea nos dois bancos.**
- Adotar uma camada de compatibilidade que preserve a aparência das APIs mas altere silenciosamente transações, garantias financeiras ou permissões.
- Renomear campos de banco, tabelas, IDs ou contratos financeiros apenas por estética.

### 1.4 Terminologia de estado

**Proposto → aprovado → implementado → testado → homologado.** Um teste técnico não é homologação; um ZIP gerado não significa instalado. Atualizar cada estado separadamente neste documento.

---

## 2. Baseline, evidências e continuidade

### 2.1 Referência examinada para esta versão do plano

- Pacote de código consolidado reconstruído até **8.3.0**; `package.json` e lockfile com versão `8.3.0`.
- A 8.3.0 está **entregue**, mas a instalação/homologação não foi comprovada nesta análise. Isso precisa ser revalidado antes da primeira implementação.
- Atualmente `src/db.js` exporta um objeto `better-sqlite3` síncrono com `journal_mode=WAL`.
- `scripts/migrate.js` concentra a trilha SQLite e utiliza `PRAGMA`/`sqlite_master`.
- `src/bootstrap/runtimeConfig.js` resolve caminho do banco e das sessões usando, por compatibilidade histórica, `ORGANIZAPAY_DB_PATH`, `ORGANIZAPAY_SESSION_DB_PATH`, `ORGANIZAPAY_SESSION_DIR` e `ORGANIZAPAY_SESSION_DB`.
- `src/app/sessionStore.js` utiliza `connect-sqlite3`; o arquivo de sessões é independente do banco financeiro.
- `server.runtime.js`, `src/services`, `src/repositories`, módulos Pluggy e scripts contêm SQL e operações síncronas; a inspeção estática encontrou aproximadamente **1.048 ocorrências de `.prepare(`** (inclusive scripts e usos não necessariamente executados em produção). Esse número é apenas um indicador de dimensão, **não** uma lista validada de consultas a migrar.
- Existem uploads/fotos locais sob `public/uploads` e outros arquivos operacionais fora do SQLite; devem ser auditados separadamente.
- `src/app/schedulers.js` e `server.runtime.js` coordenam trabalhos agendados; múltiplas instâncias exigem controle de execução.

### 2.2 Fontes de verdade em cada novo chat

1. **Pacote completo consolidado mais recente da branch em trabalho**, com `package.json`/lockfile.
2. Código da branch e migrations efetivamente executadas no Laboratório.
3. Testes e relatórios reais daquele pacote.
4. Este plano e seus registros de evidências.
5. README, notas de release e decisões previamente aprovadas.

**Não usar incremental isolado como baseline.** Se o pacote completo não estiver disponível, pedir ao usuário: **“Envie o pacote completo mais atual do AcerttaPay para eu utilizá-lo como baseline.”** Não presumir que o último ZIP entregue está instalado nem que a branch remota foi atualizada.

### 2.3 Registro de continuidade — preencher após cada etapa

| Campo | Valor agora |
|---|---|
| Documento | `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md` |
| Data de referência | 23/12/2026 |
| Branch de estudo | `laboratorio/mariadb` **planejada; não criada aqui** |
| Código-base | 8.3.0 |
| Última versão de código implementada na branch Laboratório | **Nenhuma** |
| Banco operacional do código-base | SQLite |
| MariaDB no aplicativo | **Não suportado atualmente** |
| Última etapa técnica implementada | **Nenhuma** |
| Próxima etapa | E00 |
| Último pacote de Laboratório | **Nenhum** |
| Testes desta documentação | Revisão estática dos arquivos e da estrutura; **sem testes de aplicação MariaDB** |
| Bloqueios atuais | Laboratório, branch, infraestrutura e decisões técnicas ainda não preparadas |
| Autorização para migração real | **Não concedida** |

**Obrigatório ao concluir cada etapa:** editar esta tabela e a matriz da seção 5; indicar versão, commit, arquivos, relatório dos testes, pendências e próxima ação. Não marcar etapa como homologada por inferência.

---

## 3. Estratégia Git e ambientes isolados

### 3.1 Papéis das branches

| Branch | Uso previsto | Regra de entrada |
|---|---|---|
| `main` | Histórico estável destinado à Produção | Somente mudanças avaliadas e autorizadas; não experimentar MariaDB |
| `desenvolvimento` | Evolução normal e Pré-Produção | Base de integração estável; não receber trabalho MariaDB incompleto |
| `laboratorio/mariadb` | Experimentos e etapas da migração SQLite/MariaDB | Derivar de `desenvolvimento`; integrar de volta apenas ao completar os critérios |

A intenção do usuário é atualizar `main` com o conteúdo validado da `desenvolvimento` **antes de abrir a nova branch**. Esta promoção deve ser feita com comparação e revisão do histórico, **não** por `git reset --hard`, `push --force` ou cópia por cima sem histórico.

**Sequência orientativa, para o usuário executar após revisar os branches:**

```bash
# Primeiro, em desenvolvimento, aplicar e commitar este pacote APENAS de documentação.
git status --short
git branch --show-current
git fetch origin
git switch desenvolvimento
git pull --ff-only origin desenvolvimento
# Revisar diff; adicionar somente README.md e o plano.
git add README.md docs/roadmaps/PLANO_MARIADB_LABORATORIO.md
git commit -m "docs: plano de laboratorio SQLite e MariaDB"
git push origin desenvolvimento

# Verificar divergencias ANTES da promocao para main.
git fetch origin
git log --oneline origin/main..origin/desenvolvimento
git log --oneline origin/desenvolvimento..origin/main
# Preferir Pull Request revisado: desenvolvimento -> main.
# Se a politica local permitir e main for ancestral, pode-se usar merge fast-forward.

# Somente depois de main ter sido atualizada e a base aprovada:
git switch desenvolvimento
git pull --ff-only origin desenvolvimento
git switch -c laboratorio/mariadb
git push -u origin laboratorio/mariadb
```

**Os comandos acima não foram executados por esta documentação.** Caso haja commits exclusivos em `main`, divergência, proteções de branch ou conflitos, usar Pull Request/merge revisado. Não forçar alinhamento. Um novo chat deverá consultar `git status`, `git branch -vv`, `git log` e o histórico real antes de agir.

### 3.2 Branch não é isolamento de dados

O Laboratório precisa, **além da branch Git**, de:

- **Instalação própria** em diretório isolado (sem apontar para `/opt/cartoes-jp-app` em operação).
- **SQLite exclusivo** (se usar `ORGANIZAPAY_DB_PATH`, informar um caminho lab), **sessões SQLite exclusivas** e uploads separados.
- MariaDB **exclusivo** com base e usuário dedicados, de privilégio mínimo, sem permissões em bases reais.
- `.env` próprio, sem copiar credenciais de produção; `SESSION_SECRET` e chaves próprias para testes.
- Porta, domínio/host, cookies, callback OAuth e escopo do Service Worker/PWA distintos.
- Diretórios de backup, logs, anexos e trabalhos temporários diferentes.
- Integrações externas, webhooks, sincronizações, push, WhatsApp, e-mail, n8n e jobs agendados **desligados por padrão** até testes com mocks/credenciais de laboratório.
- Firewall e regras de rede impedindo o Laboratório de alcançar bancos de Produção/Pré-Produção.

**Atenção:** os nomes de variáveis `ORGANIZAPAY_*` são os nomes reais do código 8.3.0. Não são variáveis novas propostas e não devem ser renomeadas sem compatibilidade. Já `DATABASE_ENGINE`, `MARIADB_*` e similares são **nomes de design futuros, ainda não implementados**.

### 3.3 Segurança dos dados usados no teste

Usar **dados sintéticos** como padrão. Se algum teste exigir dados representativos, preparar cópia sanitizada, com autorização específica, armazenamento e descarte controlados; nunca levar `.env`, chaves Pluggy, IDs sensíveis, fotos reais ou banco operacional ao Git/ZIP. A migração destrutiva exige aprovação específica até no Laboratório; a existência de backup não é licença para apagar bancos sem escopo.

### 3.4 Promoção entre ambientes

`laboratorio/mariadb` → revisão e testes → **Pull Request** → `desenvolvimento` → homologação de Pré-Produção **após explicitamente autorizada** → Pull Request → `main`. Nenhum deploy automático do Laboratório sobre outros ambientes. Migrations só executadas no banco do ambiente cujo deployment foi aprovado.

---

## 4. Arquitetura-alvo

### 4.1 Modos de operação

```text
Instalação nova
     |
     +--> SQLite (padrão) ----------------------> App completa (uma instância)
     |
     +--> [admin configura MariaDB] -- conexão validada
                                     |
                                     v
                         Assistente de migração (somente SQLite -> MariaDB)
                         manutenção + backup + cópia + conferência
                                     |
                           [aprovação para ativar]
                                     |
                                     v
                         MariaDB como ÚNICA fonte de verdade
                                     |
                          1, 2 ou 3 instâncias Node/PM2
                    com sessões/arquivos/jobs coordenados
```

Não criar duas implementações separadas de serviços financeiros. O objetivo é uma **interface de persistência comum**, com adaptadores `sqlite` e `mariadb` e contratos equivalentes. Arquitetura mantida: `routes → controllers → services → repositories`. A tradução específica de SQL permanece em repositories/adaptadores, não em EJS ou CSS.

### 4.2 Desafio síncrono/assíncrono

`better-sqlite3` é síncrono, enquanto o conector oficial MariaDB usa, preferencialmente, `Promise` e pool de conexões. A E02–E05 deverá converter chamadas e fluxos gradualmente para contratos assíncronos (`async/await`) sem alterar o comportamento SQLite. **Não** usar sincronização artificial, bloqueio do event loop ou “shim” que apenas devolva Promises mantendo transações inconsistentes.

Definir uma API por operação, por exemplo `getOne`, `getAll`, `execute`, `transaction` dentro da camada de repositório, sem exigir que todas as consultas sejam SQL intercambiáveis em texto puro. Em transações, garantir que as consultas usem a **mesma conexão** e que commit/rollback sejam aguardados. Não passar uma transação como callback síncrono ao MariaDB sem adaptação real.

### 4.3 Regras de dinheiro e calendários

- Valores monetários permanecem exatos em **centavos** ou tipo decimal exato conforme o contrato real de cada coluna, nunca arredondados por `FLOAT` nem por conversões JavaScript inseguras.
- Mapear **cada coluna** existente antes de escolher `BIGINT`, `DECIMAL`, `INT`, `DATE`, `DATETIME`, `TEXT` etc.; não assumir que toda coluna de valor já armazena centavos inteiros no SQLite.
- Preservar `close_day`/`due_day` como **dias do mês**, e não datas completas. Não alterar fechamento, vencimento, competência interna, pagamentos, mês fechado, parcelas, recorrências ou rateios.
- Preservar semântica temporal existente (strings locais versus UTC, ausência de fuso em alguns campos, data de conciliação Pluggy). Comparar *antes e depois*, sem conversões automáticas de timezone.
- `DECIMAL` pode voltar como string e `BIGINT` como BigInt no Connector/Node.js. Definir conversões explícitas, testar JSON/serialização e manter IDs e valores exatos.
- Manter restrições por `user_id`, IDs locais, IDs bancários Pluggy, compras e compartilhamentos independentes; nunca relacionar destinatários apenas por final de cartão.

### 4.4 Diferenças SQL a tratar

Auditar `PRAGMA`, `sqlite_master`/`sqlite_schema`, `AUTOINCREMENT`, `last_insert_rowid`, `INSERT OR IGNORE`, `ON CONFLICT`, `RETURNING`, `REPLACE`, UPSERT, placeholders, `datetime('now')`, `strftime`, collation/CASE, `LIKE`, CTE, JSON, `ROWID`, `GROUP_CONCAT`, índices parciais, unicidade de `NULL`, booleanos, `CHECK`, chaves estrangeiras, triggers e concorrência. **Não** automatizar conversões por substituição simples de strings.

Definir explicitamente `utf8mb4` e collation compatível com regras de igualdade atuais; diferenças entre collation case-sensitive/case-insensitive podem alterar categorias normalizadas, emails e deduplicação Pluggy. Testar acentos, nomes idênticos, espaços e Unicode.

### 4.5 Configuração e credenciais

O seletor de banco ativo precisa ser lido **antes** de iniciar a conexão principal; por isso não pode depender exclusivamente de uma tabela do próprio banco em migração. Propor configuração de bootstrap fora do banco (arquivo privado/variável de ambiente/secret store, com escrita atômica e controle de acesso). A tela administrativa deverá usar backend protegido, CSRF, reautenticação quando apropriado e não expor senhas em HTML, logs, Git ou exportações. Teste de conexão valida TLS/certificados, privilégios mínimos, hostname autorizado e tempo limite; impedir exploração da função de teste de conexão para varrer redes internas.

### 4.6 Arquivos, sessões e tarefas distribuídas

MariaDB compartilhado **não** replica fotos/arquivos do filesystem. Escolher e validar armazenamento partilhado ou serviço de objetos para uploads, com acesso e exclusão seguros. Sessões devem ir para um **store compartilhado** entre instâncias e usar segredos/cookies compatíveis; sessões atuais `sessions.sqlite` podem requerer novo login após ativação, sujeito a decisão explícita. Agendamentos, Pluggy, webhooks, e-mails, alertas e backups exigem **execução única, deduplicação durável ou particionamento seguro**. Locks com `GET_LOCK` são **por conexão**, não fazem parte da transação e não substituem idempotência; jobs longos precisam de heartbeat/lease/fencing ou equivalente.

### 4.7 Integridade do mecanismo de manutenção

Manutenção global não é só uma página visual. É uma barreira efetiva de gravações, incluindo:

1. Requisições HTTP e endpoints GET com efeitos colaterais.
2. Workers/schedulers/filas e integradores.
3. Webhooks Pluggy recebidos durante a janela — responder de forma que o provedor consiga tentar novamente **ou** enfileirar duravelmente antes de confirmar recebimento; verificar o contrato real antes de escolher.
4. Importações, upload, notificações, scripts CLI e outras instâncias.
5. Transações já iniciadas — aguardar a conclusão ou encerrar com rollback antes do snapshot.
6. Proteção no backend/persistência contra gravação mesmo se alguém contornar a interface.

Preferir `503 Service Unavailable`, página de manutenção e `Retry-After` quando apropriado, com readiness negativa, preservando um canal administrativo autenticado para acompanhamento. Não responder sucesso a operação que não foi persistida. O estado de manutenção deve ficar acessível a todas as instâncias e sobreviver a reinício; **não** depender apenas de memória local do processo.

---

## 5. Roadmap incremental e critérios de aprovação

**Regra de execução:** implementar somente uma etapa/pacote por vez após aprovar o escopo correspondente. Cada etapa deve funcionar com SQLite e conter instalação, testes, limites, rollback de código e evidências. Migrations de banco MariaDB serão sempre separadas, idempotentes e aplicadas só no Laboratório até nova autorização.

| Etapa | Conteúdo | Estado | Principal condição de saída |
|---|---|---|---|
| **E00** | Git, isolamento e infraestrutura Laboratório | **Pendente** | Teste provando impossibilidade de tocar banco/serviços reais |
| **E01** | Inventário de SQL, esquema, volumes e dados externos | **Pendente** | Matriz completa de tabelas/consultas/dependências |
| **E02** | Contratos de repositório e transações, sem MariaDB ativo | **Pendente** | SQLite passa regressões sem diferença financeira |
| **E03** | Adaptação progressiva de services/controllers para async | **Pendente** | Principais fluxos e scripts usam contratos seguros |
| **E04** | Esquema e migrations exclusivas MariaDB | **Pendente** | Criar/recriar schema vazio, integridade e índices OK |
| **E05** | Adaptador MariaDB e paridade funcional | **Pendente** | Suíte equivalente nos dois motores com fixtures |
| **E06** | Configuração administrativa e teste de conexão | **Pendente** | Opção segura, somente admin, sem mudança involuntária de banco |
| **E07** | Migração em dry-run e reconciliação integral | **Pendente** | Contagens, hashes e somatórios aprovados |
| **E08** | Orquestração de manutenção e corte definitivo | **Pendente** | Falhas antes do corte não alteram SQLite; pós-corte sem fallback |
| **E09** | Sessões, arquivos, jobs e operação multi-instância | **Pendente** | 2–3 instâncias sem duplicidade e com persistência comum |
| **E10** | Testes de estresse, falhas e recuperação MariaDB | **Pendente** | Desempenho, backup/restore e failover documentados |
| **E11** | Homologação Laboratório e decisão de promoção | **Pendente** | Critérios completos e autorização explícita para PR |

### E00 — Montar ambiente isolado

**Entregáveis:** branch `laboratorio/mariadb` criada a partir do commit correto de `desenvolvimento`, projeto em diretório de lab, `.env` isolado, SQLite sintético, MariaDB dedicado (pode ser contêiner local), portas/dominios/callbacks separados, jobs e integrações externas bloqueados. Definir versões de Node.js, MariaDB, conector e SO **após** consultar requisitos e ambiente real. Documentar recursos, controle de acesso e rede.

**Testes:** fazer leitura dos endpoints e da configuração efetiva; confirmar nenhum caminho de storage/dados/host/porta em comum com outro ambiente. Simular chamada de webhook e impedir saída para serviço externo real. **Gate:** evidência de isolamento aceita pelo usuário. **Rollback:** descartar apenas o ambiente de lab; nunca alterar ambientes reais.

### E01 — Inventário de compatibilidade

**Entregáveis:** levantamento automatizado de **todas** as tabelas, colunas/tipos, FK, triggers, views, índices, volume, dados SQLite, migrations, chamadas SQL e acessos diretos; mapa `rota/serviço/repositório/tabelas`; matriz de dados binários, hashes criptográficos, preferências, jobs, sessões e arquivos locais; classificação de risco e ordem de migração por dependências. Referências de código iniciais: `src/db.js`, `scripts/migrate.js`, `server.runtime.js`, `src/repositories`, `src/services`, `src/pluggy`, `src/app/sessionStore.js`, `src/app/schedulers.js`, `src/services/adminCore.service.js`.

**Testes:** inventário reproduzível a partir de banco sintético e do schema real da versão; nenhum objeto ignorado. **Gate:** esquema e operações cobertos e mapeados. **Rollback:** sem mudança de dados.

### E02 — Criar fronteira de persistência mantendo SQLite

**Entregáveis:** contratos de repository e de transação isolados; reduzir SQL em services e runtime; wrappers assíncronos reais onde necessários; SQLite permanece padrão e único motor ativo. Preservar APIs externas, middlewares, índices e idempotência.

**Testes:** regressão por operações e por módulo; confrontar SQL, IDs, erros e valores antes/depois; confirmar não bloquear event loop desnecessariamente. **Gate:** paridade SQLite comprovada. **Rollback:** pacote anterior sobre lab SQLite, sem mudança no schema operacional.

### E03 — Adaptação de fluxo assíncrono

**Entregáveis:** atualizar controllers/services/schedulers e scripts para chamadas awaited, tratamento correto de erros, sessões de transação, cancelamentos/timeout e concorrência. Revisar todos os caminhos, inclusive exceções Pluggy e importações, preservando responsabilidades de `routes → controllers → services → repositories`.

**Testes:** cenários de falha no meio de transação, exclusões, rateios em lote, meses fechados, concursos de atualização, retry sem duplicação, execução do scheduler. **Gate:** nenhuma transação parcial observada e SQLite continua íntegro. **Rollback:** restore de código no Lab.

### E04 — Schema/migrations MariaDB

**Entregáveis:** DDL **independente** para MariaDB/InnoDB, sem reutilizar cegamente SQL SQLite; tabelas com PK/FK, tipos mapeados, índices/constraints de dedup, charset/collation explícitos e tabela de versão de migrations. Criar migrações aditivas/idempotentes, revisadas por etapa. Não alterar schema SQLite por necessidade estética.

**Testes:** criar schema vazio várias vezes; FK/uniques/índices/colunas; casos `NULL`, acentos, BLOB, JSON, datas e centavos. **Gate:** esquema equivalente e auditado. **Rollback:** apagar exclusivamente base descartável do Laboratório, sob autorização específica.

### E05 — Adaptador MariaDB e testes de equivalência

**Entregáveis:** pool, timeouts, TLS, transactions, CRUD, repositórios e SQL específicos MariaDB; engine selecionada somente por configuração server-side; startup deve falhar explicitamente se MariaDB ativo estiver indisponível (**nunca cair silenciosamente em SQLite**). Testes reproduzíveis com fixtures iguais nos dois bancos.

**Testes:** catálogo de compras, cartões, faturas, parcelas, rateios, compartilhamentos, pessoas, notificações, Pluggy, banco, categorias, correções, exclusão, duplicidades, status, meses fechados, Controle Financeiro, importação, edição em lote. **Gate:** nenhuma diferença de resultados financeiros/segurança entre engines.

### E06 — Interface administrativa de configuração

**Entregáveis:** área Banco de dados em Configurações com estado ativo, endereço/porta/banco/usuário, credencial mascarada, TLS e **Testar conexão**; permissões de admin e proteção antifraude; diagnósticos de rede e esquema; botões futuros separados: Preparar migração, Simular, Migrar, consultar progresso. UI informa claramente que a migração é **definitiva** depois de ativada.

**Testes:** usuário comum não vê/usa ações; admin reautenticado; CSRF, SSRF, segredo nunca retorna ao cliente/log/backup público; falha de rede não altera configuração ativa; UI PWA/Desktop/tema. **Gate:** configurações persistidas e não ativadas até comando explícito.

### E07 — Motor de cópia integral, primeiro em dry-run

**Entregáveis:** pré-flight (integridade, disponibilidade, destino vazio/compatível, versão, espaço, PK, FK); snapshot SQLite consistente com WAL; plano de ordem por tabelas; copia em lotes **preservando IDs e bytes**; validações por tabela e por grupo financeiro; progresso persistente; checkpoint, logs sem segredos; resume seguro apenas antes do corte, sem duplicar registros; relatório JSON/Markdown. **Dry-run padrão**: executar preflight e simulação, sem mutar o destino produtivo nem o engine ativo.

**Testes:** datasets pequenos/grandes, dados antigos, tabelas vazias, relações com usuários, imagens referenciadas, interrupção, destino parcialmente preenchido, repetição de lote, perda de conexão, campos nulos, centavos. **Gate:** relatório 100% consistente, sem diferenças não explicadas. **Rollback:** interromper experimento e descartar apenas staging lab com autorização; SQLite original imutável.

### E08 — Manutenção coordenada e corte irreversível

**Entregáveis:** barreira de escrita global, suspend/resume de workers e webhooks, drenagem de requisições, backup SQLite WAL íntegro, cópia/reconciliação, validação final, **aprovação humana distinta para ATIVAR MariaDB**, escrita atômica da configuração do engine, reinício controlado e readiness/health. Antes da ativação, reabrir SQLite após erro; após a ativação, **proibir fallback automático**, manter manutenção em caso de incidente e restaurar o MariaDB a partir de backup quando necessário.

**Testes:** falha em cada ponto, transação em andamento, webhook repetido, concorrência, reboot no meio, browser aberto, bloqueio de todas as rotas de escrita, não perda/duplicação de eventos. **Gate:** pelo menos um ensaio completo de ativação em lab com relatório e autorização. **Rollback:** somente antes da ativação. Após ativação, recuperar MariaDB; SQLite é snapshot histórico, não fonte ativa.

### E09 — 2/3 instâncias, sessões e arquivos

**Entregáveis:** sessão compartilhada (avaliar store MariaDB ou outra solução sustentada), `SESSION_SECRET` e política de cookie consistentes, arquivos de upload em volume/objeto comum, balanceador, health/readiness e bloqueios para jobs; locks por conexão para tarefas curtas e leases/fencing/idempotência para tarefas longas; agendamentos Pluggy, faturas, alertas e limpeza coordenados.

**Testes:** login/lock/PIN na instância A e navegação na B, upload na A lido na C, compra criada simultaneamente em duas instâncias, apenas um alerta, webhook repetido idempotente, queda de uma instância sem perda de sessão/compra. **Gate:** nenhuma duplicação, perda de dados ou sessão não explicada.

### E10 — Estabilidade, backup e recuperação

**Entregáveis:** backup MariaDB consistente + criptografado + retenção; restauração testada; indicadores (latência p50/p95, erros, deadlocks, pool, locks, jobs, duração da migração); alertas de saúde; teste de 2–3 instâncias sob carga. Plano de atualização/migrations com instâncias antigas e novas (compatibilidade de schema), parada segura e rotação de chaves. Comparar desempenho SQLite e MariaDB com **mesma carga**; não prometer que MariaDB será mais rápido por si só.

**Testes:** reinício de MariaDB, instância Node indisponível, conexão perdida no commit, timeout, deadlock, falha de rede, backup e recuperação completa, retenção em bytes e integridade. **Gate:** indicadores comparados contra referência e recuperação demonstrada.

### E11 — Homologação do Laboratório e decisão de integração

**Entregáveis:** checklist funcional, relatório de diferenças, registro de riscos residuais, changelog, README atualizado, documentação de instalação/upgrade/rollback de código, matriz de compatibilidade de ambas engines, evidência de migração unidirecional e regras de operação distribuída. Revisão do diff e segurança, sem dados reais no ZIP.

**Gate:** usuário homologa explicitamente no Laboratório e autoriza Pull Request para `desenvolvimento`. **Integrar não autoriza deploy em Pré-Produção/Produção.** O passo futuro de liberar MariaDB em ambientes reais depende de aprovação adicional com migração de dados próprios e backup real validado.

---

## 6. Contrato da migração SQLite → MariaDB

### 6.1 Pré-condições obrigatórias

- Administrador autorizado e reautenticado; operação auditada com ator, instante e identificador.
- Banco origem SQLite funcional, com `integrity_check` e verificação de FK; backup consistente com WAL e teste de leitura.
- Banco MariaDB destinado **exclusivamente** à migração atual ou schema staging isolado, com privilégios mínimos.
- Destino com versão/schema/migrations compatíveis, índices/constraints existentes e charset/collation explicitamente selecionados.
- Inventário de todas as tabelas e dependências, inclusive legadas e auditorias; nenhuma exclusão de dados por estarem “sem uso”.
- Tempo de manutenção previsto e operação externa coordenada; os serviços não podem continuar alterando origem.
- Plano de tratamento de sessões, uploads e eventos recebidos durante manutenção definido e testado.
- Espaço em disco, pool, limites de timeout, quota de backups e acesso administrativo confirmados.

### 6.2 Fases e transições de estado (projeto futuro)

| Estado | Efeito | Falha permitida |
|---|---|---|
| `READY` | SQLite ativo, nenhum efeito sobre dados | Apenas cancelar |
| `PREFLIGHT` | Testes e inventário, read-only | Cancelar |
| `MAINTENANCE` | Barrier global e jobs pausados | Voltar a SQLite com reabertura controlada |
| `SNAPSHOT_OK` | Backup e marca de consistência registrados | Voltar a SQLite |
| `COPYING` | Destino de staging recebe dados | Voltar a SQLite, sem ativar staging |
| `VALIDATING` | Contagens/IDs/valores/FK/hashes comparados | Voltar a SQLite |
| `AWAITING_ACTIVATION` | Relatório e aprovação humana para corte | Voltar a SQLite |
| `ACTIVATING` | Troca única e atômica do engine + startup validado | Não liberar requisições antes de confirmar engine único |
| `MARIADB_ACTIVE` | MariaDB ativo, SQLite preservado como arquivo histórico | **Sem retorno automático a SQLite** |
| `FAILED_AFTER_CUTOVER` | Manutenção; diagnosticar/restaurar MariaDB | **Nunca** reabrir SQLite antigo como fonte de verdade |

A definição exata de transações, estado persistido, bloqueios e journal de migração virá nas E07–E08. **Uma transação SQL não abrange atomicamente dois bancos distintos**: precisamos de orquestração, idempotência, validação e fronteira clara de ativação. “Cancelar” antes do corte só é seguro se não houver gravações novas perdidas: a manutenção deve permanecer ativa até reencontrar um único banco de verdade.

### 6.3 Integridade a comparar

- **Todas as tabelas:** contagem, PK/unique, FKs, dependências, amostra determinística e hash normalizado por registro/lote; tabelas vazias também fazem parte.
- **Financeiro:** valores e somatórios exatos em centavos, mês/cartão/usuário/pessoa, pagamentos, rateios por destinatário, saldo, recorrência, fatura fechada, vencimento, parcelas e história preservada.
- **Multiusuário:** escopo de `user_id`, permissões, categorias, pessoas, amizades e compartilhamentos isolados.
- **Pluggy:** Item/Account/Card/Transaction/Bill IDs, vínculo local, categorias transacionais, controle de dedup, filas, status, auditoria, credenciais criptografadas e notificações.
- **Mensagens:** templates, histórico, alertas enviados, preferências e idempotência.
- **Autoincremento:** próximos IDs no MariaDB devem ser superiores aos IDs importados, evitando colisões após migração.
- **Arquivos e fotos:** manifest de caminhos e verificação de existência/conteúdo; dados fora do SQLite precisam de estratégia específica.
- **Relatório:** zero divergência financeira; divergências não financeiras somente se justificadas e aprovadas explicitamente.

### 6.4 Falhas e idempotência

Simular interrupção após copiar uma tabela, no meio de um lote, depois do último lote, após reconciliação e antes de ativar; simular perda de rede MariaDB, reinício Node, timeout, banco de destino com dados prévios, duplicidade de chave, usuário concorrente, webhook recebido e mudança de schema entre origem e destino. Cada teste precisa provar **ou** corte completo e válido **ou** retorno seguro ao SQLite **antes do corte**, sem estado misto.

### 6.5 Sem retorno a SQLite depois da ativação

A escolha foi explicitamente aprovada. Portanto, o painel não exibirá “Voltar ao SQLite”. O arquivo da origem deve ficar preservado e protegido contra novas gravações, com identificação da data e checksum. Caso ocorram problemas após migrar e continuar operando em MariaDB, o procedimento correto é **manutenção + recuperação de MariaDB**, nunca reativar uma cópia SQLite defasada. Migração reversa exigiria um projeto novo e autorização separada; está fora deste escopo.

---

## 7. Matriz de regressão obrigatória

| Domínio | Verificações mínimas nas duas engines |
|---|---|
| Autenticação e segurança | Login Google, PIN, lock, passkey, reset/expiração de sessão, acesso admin |
| Usuários e permissões | `user_id` em toda consulta, amizade, compartilhamento, `canAllocate`/`canEdit`/`canMove`/`canDelete` |
| Cartões e faturas | Dias de fechamento/vencimento, mês aberto/fechado, pagamento, limites, cores e status |
| Compras | Manual/parcelada/recorrente, edição individual/lote, exclusão, categoria, importação, duplicidade |
| Rateios e pessoas | Partes iguais, valor definido, centavos ímpares, alterações de participantes, compartilhamento somente da parte permitida |
| Controle Financeiro | Recebimentos, fixa/variável, pausa/reativação, data efetiva, vencimento, 29/30/31, meses fechados, alertas 3 dias/no dia |
| Pluggy | Items, Accounts, Cards, Transactions, Bills, webhooks, sync, classificação, normalização de categorias, idempotência |
| Dados bancários | Extratos, vínculos, multi-conta, período próprio de `/bank-account`, conciliação |
| Exportação/mensagens | CSV/PDF, WhatsApp, `/share`, `/whatsapp`, e-mails, templates, notificações, push e histórico |
| Administração | Backup/restore, migrations, configurações, mensagens, exportação, reautenticação |
| Desktop/Mobile/PWA | 320/360/390 px, paisagem, desktop ≥1366 px, temas, barra, menus, Service Worker, safe-area |
| Concorrência | 2/3 instâncias, mesmo usuário em instâncias distintas, jobs apenas uma vez, webhooks repetidos |
| Falhas | Sem fallback oculto, rollback de transação, timeout, crash, manutenção, restore MariaDB |

**Scripts já existentes a executar e relatar, conforme disponibilidade da branch:** `npm test`, `npm run verify:refactor`, `npm run verify:deployment`, `npm run verify:ui-theme`, `npm run verify:rebrand`, `npm run verify:summary`, `npm run verify:summary-ui` e testes de domínio adicionais. Registrar **total, aprovados, falhas e ignorados** e comparar nominalmente falhas históricas; não reescrever testes para ficarem verdes.

Condição de aceite não se resume a contagem de testes: validar operações reais em base sintética/isolada, acessos concurrentes, UI visual e reconciliação financeira determinística.

---

## 8. Segurança, observabilidade e operação

### 8.1 Segurança

- Privilégios DB mínimos: contas separadas de runtime, administração/migrations e backup; nunca usuário `root` no app.
- Conexões protegidas por TLS quando trafegarem na rede, certificados validados; segredos somente no servidor/secret store, com mascaramento e rotação planejada.
- Segregação de host/usuário/rede, proteção contra SQL injection (parâmetros), auditoria de ações administrativas e limitação de conexões.
- Acesso `/settings` à configuração DB somente para administrador autorizado; reautenticação para migrar/ativar; validar CSRF/SSRF.
- Nenhum segredo, banco real, sessão, upload, cache ou backup no ZIP ou Git.

### 8.2 Monitoramento

Coletar readiness/health, pool aberto/ocupado, latência por consulta/operação, erros/timeout, deadlocks, idade de job, locks, tentativas de webhook, entregas de notificação, divergência de auditoria e uso de disco. Logs devem usar identificadores e correlação sem expor mensagens completas, senhas, tokens ou dados bancários sensíveis.

### 8.3 Backup e restauração

SQLite: usar backup consistente pela API ou procedimento verificado com WAL, seguido de `integrity_check` e prova de restauração em base descartável. MariaDB: escolher mecanismo compatível e consistente (`mariadb-backup` ou dump transacional, conforme cenário) e **testar recuperação**, inclusive credenciais, schema, blobs e arquivos externos. Ter snapshots *antes* e *depois* de migração no Laboratório. RTO/RPO só serão definidos após ensaios, não inventados antecipadamente.

### 8.4 Custo e desempenho

MariaDB exige serviço, memória, pool de conexões, monitoramento e backups próprios. Não presumir ganho de velocidade; medir comparativamente CPU, IO, latência HTTP e p95 em fluxo real. A motivação principal é **multi-instância e administração centralizada**, não promessa de performance.

---

## 9. Entrega esperada de cada etapa

Cada pacote incremental do Laboratório deverá incluir:

1. **Baseline anterior → versão nova** (SemVer coerente) e branch/commit.
2. ZIP apenas com arquivos novos/modificados; `package.json`/lockfile coerentes; arquivos históricos do app preservados.
3. Diff revisado, testes executados (números reais), falhas herdadas, riscos e limitações.
4. Instrução de instalação em **Laboratório**: `npm ci/install`, migrations apropriadas, `.env` requerido, reinício PM2, cache PWA, smoke test e rollback de código.
5. Relatório de compatibilidade SQLite/MariaDB e de segurança; se houver migração, pré-checks, contagens, somatórios, checksum, objetos copiados e eventos impedidos.
6. Atualização da **seção 2.3 e da tabela de etapas**, com etapa implementada/testada/homologada, próxima pendência e artefatos.
7. Resumo de commit e Pull Request em português.

Não realizar commits/push, criação de branches, migrar banco, excluir dados, trocar engine ou deploy sem autorização para a ação externa específica.

### 9.1 Modelo de registro de etapa (copiar e preencher)

```text
Etapa: E__
Data:
Status: PROPOSTA | APROVADA | IMPLEMENTADA | TESTADA | HOMOLOGADA
Baseline (pacote COMPLETO):
Branch e commit:
Versão anterior -> nova:
Arquivos alterados:
Migrations: NÃO | SIM (nomes, banco-alvo e efeito)
Dados usados: sintéticos | sanitizados autorizados
Implementação / decisões:
Teste SQLite: n aprovados, n falhas, n ignorados
Teste MariaDB: n aprovados, n falhas, n ignorados
Testes de concorrência e recuperação:
Diferenças financeiras (centavos):
Falhas/limitações:
Backups/rollback de código:
Homologação explícita por:
Próximo passo:
Artefatos/links:
```

### 9.2 Texto para iniciar um novo chat

> Estamos no projeto AcerttaPay — migração opcional SQLite → MariaDB, **somente Laboratório**. Leia integralmente `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md`, sobretudo o status da seção 2.3 e as etapas da seção 5. Confirme a baseline pelo **pacote completo consolidado mais recente** da branch `laboratorio/mariadb`, `package.json` e lockfile. Não presuma que ZIP anterior foi instalado ou homologado. Execute apenas diagnóstico e proposta até minha aprovação explícita da próxima etapa. Preserve SQLite padrão e o corte MariaDB **sem retorno automático**. Nunca acesse nem altere bancos/integrações de Pré-Produção ou Produção. Entregas incrementais devem atualizar este plano e documentar testes, migrations, rollback e Git.

---

## 10. Pendências a decidir na etapa adequada

Estas escolhas **não precisam impedir o início da E00**. Não inventar uma decisão durante a implementação:

| Tema | Hipótese inicial para planejamento | Quando decidir |
|---|---|---|
| Infraestrutura MariaDB | Contêiner/serviço dedicado no Laboratório, com dados em volume isolado | E00 |
| Versão MariaDB/Node/driver | Escolher versões mantidas e compatíveis com o hardware/Node reais | E00/E04 |
| Armazenamento compartilhado de fotos | Volume compartilhado seguro ou armazenamento de objetos | E01/E09 |
| Sessões antigas na ativação | Preferir solicitar novo login ao invés de copiar sessões temporárias; validar UX | E06/E08 |
| Modelo de worker distribuído | Um executor líder + idempotência por evento, ou particionamento com lease | E09 |
| Exposição da UI DB | Admin com reautenticação e registro de auditoria | E06 |
| Cenário de migração com dados reais | **Não autorizado** nesta fase; somente após homologação e nova decisão | Depois de E11 |
| Integração futura em `desenvolvimento` | Pull Request revisado, SQLite ainda padrão | Depois de E11 |

## 11. Referências técnicas oficiais

As URLs são documentação técnica externa, **não** são fontes de regras financeiras do AcerttaPay:

- MariaDB Connector/Node.js (Promises, transações e pool): https://mariadb.com/docs/connectors/mariadb-connector-nodejs/connector-nodejs-promise-api
- MariaDB `GET_LOCK` e semântica por conexão: https://mariadb.com/docs/server/reference/sql-functions/secondary-functions/miscellaneous-functions/get_lock
- MariaDB charset/collations: https://mariadb.com/docs/server/reference/data-types/string-data-types/character-sets/setting-character-sets-and-collations
- MariaDB Backup: https://mariadb.com/docs/server/server-usage/backup-and-restore/mariadb-backup/mariadb-backup-overview
- SQLite WAL: https://www.sqlite.org/wal.html
- SQLite Online Backup API: https://www.sqlite.org/backup.html
- SQLite foreign keys: https://www.sqlite.org/foreignkeys.html

**Estado final deste documento:** criado para orientar a continuidade. **Nenhum módulo SQLite/MariaDB foi implementado**, nenhum banco ou servidor foi configurado, nenhuma branch remota foi criada, nenhuma operação destrutiva foi executada e nenhum merge foi realizado.
