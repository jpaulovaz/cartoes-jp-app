# AcerttaPay — E01-C: confronto da baseline consolidada 8.3.0 com SQLite

**Data:** 23/12/2026. **Ambiente permitido:** Laboratório, branch informada `mariadb_implementar`.  
**Estado:** E01-C — auditoria estática de código, esquema e migrations **concluída**; testes de equivalência MariaDB **não executados**. E02 **não implementada**.  
**Fonte de verdade do código:** ZIP consolidado enviado `cartoes-jp-app-new-baseline.zip`. SHA-256 `4b51e474e2c9d5f3b4e95fa13d953b9eb111d737b6d673c0ca40ed7a7974cd72`.  
**Fonte de verdade do esquema real:** `E01_Inventario_Estrutural.json` (E01-A) e `E01B_Perfil_Agregado.json` (E01-B). Não foi fornecido o SQLite em si.

## 1. Baseline e escopo

- ZIP íntegro (teste de arquivo do contêiner), **752 entradas, 701 arquivos**. `package.json`, `package-lock.json` e raiz do lockfile: **8.3.0**. Sem `.env` ou banco real no ZIP.
- `README.md`, `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md`, módulos, migrations e testes localizados. Existem **201 arquivos de testes** na árvore `tests/` e **25 arquivos** em `scripts/` (contagem de arquivos, não de testes individuais).
- Arquivo ZIP não contém histórico `.git`, logo não atesta por si só o commit ou branch remotos. `mariadb_implementar` foi informada e diagnosticada no Odroid.
- Análise **somente leitura** do pacote e dos JSONs. **Não** foram executados `npm run migrate`, código do aplicativo, jobs, conexões MariaDB, nem testes integrados; seis arquivos JS-chave passaram em `node --check`.

## 2. Confronto estrutural

| Métrica | SQLite E01-A | Origem no código 8.3.0 | Conclusão |
|---|---:|---|---|
| Tabelas | **93** | **93/93** com `CREATE TABLE` identificável | Nomes rastreados |
| Colunas | **1.016** | **1.016/1.016** em definições, `ALTER TABLE` ou rotina dinâmica L4A | Nomes rastreados, **não** tipos/defaults integralmente equivalentes |
| Índices totais | **191** | **124** explícitos + **67** automáticos SQLite | 123/124 nomes explícitos aparecem no código; 1 é alias histórico |
| FKs declaradas | **85** | Múltiplas definições em SQL de schema | Sem ciclos entre tabelas no grafo declarado |
| Triggers | **3** | **3/3** nomes definidos no código | Corpos/ordem exigem port específico |
| Tabelas com `CHECK` | **23** | Definições presentes nas migrations | Revisar lógica das expressões e NULL |
| Tipos de colunas | **376 INTEGER; 636 TEXT; 3 REAL; 1 BLOB** | Referências de schema localizadas | Traduzir por semântica, não globalmente |
| Tabelas sem registros | **28** | Tabelas existentes mesmo sem registros | **Não excluir** funcionalidades por volume zero |

**Ressalva de método:** o scanner encontrou os nomes de colunas nas declarações de schema atuais. Isso **não garante igualdade byte a byte** entre o DDL instalado e o código; o JSON E01-A contém hashes abreviados, não o SQL completo do `sqlite_master`. Comparação de defaults, triggers e CHECK com o DDL real permanece como validação de equivalência na futura criação do MariaDB.

### Índice histórico encontrado

A tabela `recurring_exceptions` contém **ambos** os índices `idx_recurring_exceptions_user_rule_month` e `idx_recurring_exceptions_rule_month`; as colunas são equivalentes na evidência E01-A. O primeiro é nome de compatibilidade reconhecido em `scripts/migrate.js` pela função `ensureIndexWithAliases`. Na tradução MariaDB, **não duplicar índice sem justificativa**; manter índice necessário com plano de consulta validado. Não remover índice do SQLite nesta etapa.

### Relações e ordem de cópia

O grafo das **85 FKs declaradas** possui **zero ciclos** e **zero auto-relacionamentos**. Isso permite planejar uma ordem de carga dos pais antes dos filhos. Há **83 FKs com `NO ACTION`** e **2 com `ON DELETE CASCADE`**; essas ações precisam ser preservadas. A ausência de ciclos declarados **não prova ausência de vínculos lógicos**: várias tabelas de compartilhamento/Pluggy utilizam IDs e regras no código sem FK declarada.

## 3. Riscos de conversão de dados

| Família | Quantidade / fato | Direção proposta (a validar no banco de testes) |
|---|---|---|
| Inteiros SQLite | 376 colunas `INTEGER`; E01-B verificou 27 `_cents` sem tipos anômalos | Manter centavos como inteiros, preferir `BIGINT` onde o domínio pede 64 bits; validar `Number.isSafeInteger` no Node, IDs e booleanos |
| Texto SQLite | 636 colunas `TEXT`, incluindo ISO, `YYYY-MM`, JSON, IDs e nomes | Definir `VARCHAR`/`TEXT`/`MEDIUMTEXT` por campo; **não** usar `TEXT` indistintamente em chaves únicas; preservar datas ISO e fusos inicialmente |
| Binários | `pluggy_institution_logo_cache.body`: máximo observado **572.441 bytes** | `MEDIUMBLOB` ou maior; conferir hash/bytes após cópia |
| Reais | 3 colunas de confiança (`pluggy_installment_groups.confidence`, `pluggy_installment_members.confidence`, `pluggy_items.institution_match_confidence`) | `DOUBLE` ou precisão explicitamente testada; não afetar centavos |
| Collation | SQLite índices `BINARY`; MariaDB destino configurado `utf8mb4_uca1400_ai_ci` | Collation específica para IDs de origem, chaves técnicas e unicidades; não presumir que comparação sem acentos/case será equivalente |
| Datas e meses | 239 colunas triadas pela E01-B, sem formato inesperado | Manter `YYYY-MM`, datas efetivas e ISO conforme contratos; `close_day`/`due_day` são dias do mês, não timestamps |

**Leitura correta da E01-B:** nenhuma anomalia automática foi observada nas amostras/colunas verificadas. A heurística de colisões **não equivale** à collation real do MariaDB; limites máximos de campos não indexados ainda requerem medição agregada (E01-D).

### Três índices únicos condicionais: preservar os predicados

| Tabela | Índice SQLite / condição | Proposta MariaDB sujeita a testes |
|---|---|---|
| `people` | `idx_people_user_self_unique` — `WHERE profile_kind = 'self'` | Coluna gerada anulável para outros tipos e índice `UNIQUE`; um `self` por usuário |
| `purchase_categories` | `idx_purchase_categories_seed_key` — `WHERE seed_key IS NOT NULL AND seed_key <> ''` | Gerada com `NULLIF(seed_key, '')` e chave única por usuário; fixar a collation da chave |
| `monthly_finances` | `idx_monthly_finances_user_period_carry_key` — `WHERE carry_key IS NOT NULL` | Chave única composta em colunas anuláveis se equivalência de `NULL` e collation for comprovada |

### Triggers e autorizações sensíveis

1. `trg_local_card_share_protect_card` em `src/pluggy/schema-v74.js`: protege cartão local vinculado a compartilhamento `pending`/`accepted` contra exclusão.
2. `trg_pluggy_l4_no_bulk_delete` em `src/pluggy/schema-l4.js`: bloqueia exclusão de compra local com vínculo Pluggy financeiro ativo, salvo autorização conforme código.
3. `trg_pluggy_l4_no_finance_edit`: **definições históricas divergentes**; a versão em `src/pluggy/schema-v71.js` é aplicada depois das anteriores (`src/pluggy/migrations.js`) e **permite editar a categoria local**, enquanto protege os demais campos financeiros. A futura criação MariaDB deve usar a regra final, não a inicial.

A tabela `pluggy_financial_write_guards` é uma autorização transacional. A implementação assíncrona deverá usar **a mesma conexão do pool dentro da transação**, com rollback/limpeza de guardas em erro e testes de concorrência. Não habilitar escrita compartilhada sem demonstrar essa garantia.

## 4. Impacto sobre o código

A varredura textual da árvore operacional (`src/`, `scripts/migrate.js`, `server.js`, `server.runtime.js`) identificou aproximadamente:

| Operação/padrão | Ocorrências |
|---|---:|
| `.prepare(` | **1.006** |
| `.transaction(` | **91** |
| `sqlite_master` | **62** |
| `PRAGMA` | **40** |
| `INSERT OR IGNORE` | **19** |
| `ON CONFLICT` | **33** |
| `SAVEPOINT` | **5** |
| `COLLATE NOCASE` | **3** |

*Contagens textuais aproximadas; podem incluir strings/migrations e não representam 1.006 consultas distintas a reescrever.*

**Pontos de maior concentração de `.prepare`:** `server.runtime.js` (**233**), `src/pluggy/repository.js` (**67**), `src/pluggy/reset-lab-l4a.js` (**70**, script técnico), `src/sharing/repository.js` (**57**), `src/pluggy/local-card-sharing-v74.js` (**50**). Separar fluxo operacional, validações e scripts técnicos antes de estimar o custo real.

### Barreiras arquiteturais confirmadas

- `src/db.js`: instancia e exporta diretamente `better-sqlite3` síncrono e ativa WAL. Um driver MariaDB assíncrono **não** pode substituir esse objeto sem adaptar os consumidores.
- `server.runtime.js`: contém acesso direto ao banco, fora da fronteira estrita `routes → controllers → services → repositories`, inclusive operações financeiras, compartilhamento, backup e notificações.
- `src/bootstrap/databaseBootstrap.js` / `server.js`: **executam `scripts/migrate.js` automaticamente no startup**. Essa trilha contém alteração de schema, seeds, limpeza legada e operações em arquivos; não pode ser executada indiscriminadamente em MariaDB nem em instância distribuída.
- `scripts/migrate-v5-remove-sharing.js` remove tabelas e dados legados; `src/db/legacyIntegrationCleanup.js` elimina objetos históricos; **não reexecutar esses fluxos como estratégia de criação do schema MariaDB**. A própria migration retira diretórios legados no startup.
- `src/app/sessionStore.js`: sessões em `connect-sqlite3` local. Para duas/três instâncias, implementar sessão compartilhada e rotação/compatibilidade de chaves.
- `server.runtime.js`: inicializa schedulers (Pluggy, webhooks, lembretes, recorrências, manutenção, backups) em cada processo; exigirá *leader election*, leases ou filas/idempotência antes de múltiplas instâncias.
- `server.runtime.js` usa `db.backup()` e recuperação de arquivo `data/app.db`; `src/services/databaseMaintenance.service.js` depende de `PRAGMA` e `VACUUM`. Esses recursos exigem implementação própria e separação explícita de engine.
- `public/uploads`, arquivos e credenciais de criptografia Pluggy precisam de estratégia compartilhada; o banco único **não** compartilha arquivos locais automaticamente.
- O runtime MariaDB exigirá traduções verificadas de `.lastInsertRowid`, `.changes`, `INSERT OR IGNORE`, `ON CONFLICT`, `COLLATE NOCASE`, `substr`, `typeof` e outras diferenças de dialeto/semântica, sem alterar centavos ou meses fechados.

## 5. Requisitos de arquitetura antes do primeiro MariaDB operacional

1. **Configuração única na UI**, SQLite padrão; seleção do engine e credenciais fora do banco que será migrado; segredos no servidor. O usuário final não precisará cadastrar duas contas.
2. **Separar inicialização de migrations**: startup só verifica compatibilidade do schema e falha fechado se há necessidade de atualização; DDL é um passo administrativo distinto, com autorização específica. MariaDB faz commits implícitos em muitos comandos DDL: planejar migrações idempotentes com estado persistente e recuperação, não prometer transação total para um schema inteiro.
3. **Sem dual-write** e sem fallback silencioso após corte; destino isolado; manutenção global até validação, troca controlada do engine e liberação.
4. Adaptadores de persistência com interfaces **assíncronas** e transações por conexão; manter caminho SQLite estável, com testes cruzados de cada serviço financeiro.
5. **Compatibilidade não é só copiar tabelas**: incluir sessões, jobs, scripts, importações, backups/restauração, armazenamento de fotos, tokens/passkeys e a consistência de notificações.
6. **Segurança**: autenticação MariaDB do IP do Lab já validada via `192.168.0.124:3315`, TLS em uso; ainda verificar **identidade do certificado TLS**, senha distinta da conta root e variáveis efetivas do PM2 sem divulgar valores.
7. **Git e documentação:** a branch atual informada é `mariadb_implementar`; README e plano original ainda citam `laboratorio/mariadb` *a criar*. Corrigir o texto de documentação sem fazer merge/deploy. `.gitignore` atualmente ignora `data/*`, mas não `app.db` na raiz, que apareceu como não rastreado no Laboratório. Não versionar esse arquivo.

## 6. Marco recomendado após E01-C

**E01-D (somente leitura, já preparado):** verificar comprimentos agregados dos **636 campos TEXT** do SQLite, incluindo campos não indexados/JSON que a E01-B não dimensionou. O script da E01-D não exporta valores nem toca no MariaDB. Usar o comando abaixo no Odroid:

```bash
cd /opt/cartoes-jp-app
python3 /tmp/AcerttaPay_E01D_Perfil_Textos_Leitura.py \
  --project /opt/cartoes-jp-app \
  --db /opt/cartoes-jp-app/data/app.db \
  --output /tmp/acerttapay-e01d
```

Enviar **somente** `/tmp/acerttapay-e01d/E01D_Resumo.md` e `/tmp/acerttapay-e01d/E01D_Perfil_Agregado.json`, sem `.env`, banco, senhas ou uploads. Teste sintético do utilitário: 1/1 aprovado, com detecção de campo acima de 65.535 bytes e arquivo de banco inalterado.

**E02-A (somente após aprovação explícita):** preparar a fronteira de persistência, começando sem troca de engine nem migração. Propor interfaces assíncronas e um primeiro módulo pequeno para migração progressiva, preservando SQLite. Exigir regressões em cenários multiusuário, rateios, datas, Pluggy e backup; manter E02-A isolada na branch do Laboratório, empacotada de forma incremental com diff, versão e rollback.

## 7. Matriz estrutural — 93 tabelas

O arquivo irmão `AcerttaPay_MariaDB_E01C_Matriz_Estrutural.json` contém todas as **1.016 colunas**, tipos declarados, PKs, FKs, índices e fontes de criação. O quadro abaixo resume cada tabela sem incluir registros:

| Tabela | Linhas E01-A | Colunas | FKs | Índices | CHECK | Fonte inicial |
|---|---:|---:|---:|---:|---|---|
| `allocations` | 4105 | 6 | 3 | 5 | — | `scripts/migrate.js` |
| `app_settings` | 72 | 4 | 1 | 1 | — | `scripts/migrate.js` |
| `attention_notification_state` | 315 | 7 | 1 | 2 | — | `src/db/attentionNotificationMigration.js` |
| `backup_restores` | 0 | 9 | 2 | 1 | — | `scripts/migrate.js` |
| `backup_runs` | 265 | 15 | 1 | 1 | — | `scripts/migrate.js` |
| `card_statements` | 122 | 10 | 2 | 2 | — | `scripts/migrate.js` |
| `cards` | 29 | 11 | 1 | 2 | — | `scripts/migrate.js` |
| `closed_months` | 16 | 3 | 1 | 2 | — | `scripts/migrate.js` |
| `email_delivery_events` | 47 | 14 | 2 | 2 | — | `scripts/migrate.js` |
| `fin_v2_due_alert_logs` | 0 | 7 | 1 | 2 | Sim | `src/db/financeDueAlertV829.js` |
| `fin_v2_fixed_overrides` | 2 | 5 | 1 | 1 | Sim | `src/db/financeControlV820.js` |
| `fin_v2_fixed_pauses` | 0 | 6 | 1 | 1 | — | `src/db/financeControlV820.js` |
| `fin_v2_fixed_payments` | 10 | 10 | 1 | 2 | Sim | `src/db/financeControlV820.js` |
| `fin_v2_fixed_plans` | 2 | 7 | 1 | 1 | Sim | `src/db/financeControlV820.js` |
| `fin_v2_fixed_versions` | 3 | 10 | 2 | 2 | Sim | `src/db/financeControlV820.js` |
| `fin_v2_oneoffs` | 20 | 13 | 2 | 1 | Sim | `src/db/financeControlV820.js` |
| `finance_categories` | 0 | 4 | 1 | 1 | — | `scripts/migrate.js` |
| `friend_requests` | 9 | 14 | 3 | 3 | — | `scripts/migrate.js` |
| `friendships` | 5 | 10 | 4 | 2 | — | `scripts/migrate.js` |
| `import_overwrite_events` | 100 | 12 | 4 | 2 | — | `scripts/migrate.js` |
| `imports` | 58 | 7 | 2 | 1 | — | `scripts/migrate.js` |
| `local_card_share_entries` | 0 | 12 | 1 | 3 | Sim | `src/pluggy/schema-v74.js` |
| `local_card_shares` | 0 | 10 | 0 | 3 | Sim | `src/pluggy/schema-v74.js` |
| `merchant_learning_feedback` | 19 | 9 | 1 | 2 | — | `scripts/migrate.js` |
| `message_template_history` | 96 | 11 | 2 | 2 | — | `src/messageCatalog.js` |
| `message_template_import_batches` | 2 | 9 | 1 | 1 | — | `src/messageCatalog.js` |
| `message_templates` | 76 | 15 | 1 | 4 | — | `src/messageCatalog.js` |
| `monthly_finance_alert_logs` | 0 | 8 | 1 | 2 | — | `scripts/migrate.js` |
| `monthly_finance_carry_exceptions` | 0 | 6 | 1 | 2 | — | `scripts/migrate.js` |
| `monthly_finance_items` | 0 | 10 | 2 | 2 | — | `scripts/migrate.js` |
| `monthly_finances` | 0 | 16 | 2 | 1 | — | `scripts/migrate.js` |
| `notifications` | 199 | 11 | 1 | 1 | — | `scripts/migrate.js` |
| `people` | 45 | 20 | 1 | 6 | — | `scripts/migrate.js` |
| `person_app_links` | 9 | 7 | 3 | 3 | — | `scripts/migrate.js` |
| `person_payments` | 162 | 8 | 2 | 2 | — | `scripts/migrate.js` |
| `pluggy_account_links` | 6 | 5 | 0 | 2 | Sim | `src/pluggy/schema-l2.js` |
| `pluggy_accounts` | 7 | 10 | 0 | 1 | — | `src/pluggy/schema.js` |
| `pluggy_audit_events` | 0 | 10 | 0 | 1 | — | `src/pluggy/schema-l5.js` |
| `pluggy_bank_accounts` | 8 | 27 | 1 | 4 | — | `src/bank-accounts/schema-v714.js` |
| `pluggy_bank_item_state` | 17 | 8 | 1 | 1 | — | `src/bank-accounts/schema-v714.js` |
| `pluggy_bank_transactions` | 3073 | 31 | 1 | 4 | — | `src/bank-accounts/schema-v714.js` |
| `pluggy_bills` | 62 | 7 | 0 | 1 | — | `src/pluggy/schema.js` |
| `pluggy_card_ending_shares` | 0 | 18 | 0 | 3 | Sim | `src/pluggy/schema-l6-1.js` |
| `pluggy_card_endings` | 29 | 8 | 0 | 2 | Sim | `src/pluggy/schema-l2.js` |
| `pluggy_card_shares` | 0 | 16 | 0 | 3 | Sim | `src/pluggy/schema-l5-2.js` |
| `pluggy_category_catalog` | 126 | 6 | 0 | 2 | — | `src/pluggy/schema-v711.js` |
| `pluggy_category_mappings` | 27 | 6 | 1 | 2 | — | `src/pluggy/schema-v711.js` |
| `pluggy_credentials` | 1 | 6 | 0 | 0 | Sim | `src/pluggy/schema.js` |
| `pluggy_duplicate_cases` | 99 | 18 | 0 | 3 | Sim | `src/pluggy/schema-fin07b1.js` |
| `pluggy_ending_share_baseline` | 0 | 3 | 0 | 2 | — | `src/pluggy/schema-l6-1.js` |
| `pluggy_financial_links` | 209 | 12 | 0 | 5 | Sim | `src/pluggy/schema-l4.js` |
| `pluggy_financial_write_guards` | 0 | 4 | 0 | 1 | — | `src/pluggy/schema-l5.js` |
| `pluggy_import_baseline` | 0 | 5 | 0 | 2 | — | `src/pluggy/schema-l3.js` |
| `pluggy_import_policies` | 5 | 13 | 0 | 1 | Sim | `src/pluggy/schema-l3.js` |
| `pluggy_installment_groups` | 324 | 17 | 0 | 2 | — | `src/pluggy/schema-v61.js` |
| `pluggy_installment_members` | 1090 | 18 | 1 | 3 | — | `src/pluggy/schema-v61.js` |
| `pluggy_installment_rules` | 20 | 9 | 1 | 1 | Sim | `src/pluggy/schema-v61.js` |
| `pluggy_institution_logo_cache` | 111 | 6 | 0 | 1 | — | `src/pluggy/schema-v56.js` |
| `pluggy_items` | 5 | 37 | 0 | 1 | Sim | `src/pluggy/schema.js` |
| `pluggy_openfinance_directory_meta` | 1 | 3 | 0 | 0 | Sim | `src/pluggy/schema-v56.js` |
| `pluggy_openfinance_organisations` | 104 | 3 | 0 | 1 | — | `src/pluggy/schema-v56.js` |
| `pluggy_overwrite_audit` | 6 | 10 | 0 | 1 | — | `src/pluggy/schema-v74.js` |
| `pluggy_reconciliation_queue` | 0 | 13 | 0 | 2 | Sim | `src/pluggy/schema-l5.js` |
| `pluggy_remote_absences` | 0 | 7 | 0 | 2 | Sim | `src/pluggy/schema-l5.js` |
| `pluggy_review_decisions` | 0 | 7 | 0 | 2 | Sim | `src/pluggy/schema-l3.js` |
| `pluggy_seen_transactions` | 3626 | 6 | 0 | 2 | — | `src/pluggy/schema-l5-1.js` |
| `pluggy_share_baseline` | 0 | 3 | 0 | 2 | — | `src/pluggy/schema-l5-2.js` |
| `pluggy_shared_financial_links` | 0 | 16 | 0 | 4 | Sim | `src/pluggy/schema-fin07c1.js` |
| `pluggy_sync_runs` | 112 | 17 | 0 | 1 | — | `src/pluggy/schema.js` |
| `pluggy_transactions` | 3626 | 23 | 0 | 3 | — | `src/pluggy/schema.js` |
| `pluggy_webhook_configs` | 1 | 10 | 1 | 1 | — | `src/pluggy/schema-v7131.js` |
| `pluggy_webhook_events` | 120 | 26 | 1 | 4 | — | `src/pluggy/schema-v713.js` |
| `purchase_categories` | 281 | 10 | 1 | 4 | — | `scripts/migrate.js` |
| `purchase_share_card_mappings` | 0 | 8 | 0 | 2 | — | `src/sharing/schema-v800.js` |
| `purchase_share_events` | 23388 | 10 | 0 | 2 | — | `src/sharing/schema-v800.js` |
| `purchase_share_future_blocks` | 0 | 11 | 0 | 2 | — | `src/sharing/schema-v800.js` |
| `purchase_share_pluggy_rules` | 1 | 11 | 0 | 2 | — | `src/sharing/schema-v800.js` |
| `purchase_share_projections` | 127 | 25 | 0 | 4 | — | `src/sharing/schema-v800.js` |
| `purchase_share_synthetic_cards` | 5 | 8 | 0 | 3 | — | `src/sharing/schema-v800.js` |
| `push_subscriptions` | 11 | 6 | 1 | 2 | — | `scripts/migrate.js` |
| `recurring_exceptions` | 9 | 6 | 2 | 3 | — | `scripts/migrate.js` |
| `recurring_rules` | 20 | 15 | 3 | 1 | — | `scripts/migrate.js` |
| `scheduled_push_logs` | 243 | 7 | 1 | 2 | — | `scripts/migrate.js` |
| `scratchpad` | 86 | 6 | 1 | 1 | — | `scripts/migrate.js` |
| `statement_import_artifacts` | 0 | 8 | 1 | 1 | — | `scripts/migrate.js` |
| `statement_import_events` | 0 | 5 | 1 | 1 | — | `scripts/migrate.js` |
| `statement_import_job_attempts` | 0 | 12 | 1 | 1 | — | `scripts/migrate.js` |
| `statement_import_jobs` | 0 | 23 | 2 | 2 | — | `scripts/migrate.js` |
| `transactions` | 3862 | 15 | 4 | 7 | — | `scripts/migrate.js` |
| `user_notification_preferences` | 0 | 9 | 1 | 1 | — | `scripts/migrate.js` |
| `user_passkeys` | 2 | 13 | 1 | 3 | — | `scripts/migrate.js` |
| `user_security_settings` | 3 | 10 | 1 | 0 | — | `scripts/migrate.js` |
| `users` | 12 | 18 | 0 | 3 | — | `scripts/migrate.js` |

## 8. Validação executada / NÃO executada

**Executada:** teste de integridade do ZIP, conferência tripla das versões npm, inventário de fontes de 93 tabelas/1.016 colunas/3 triggers, índice/alias, grafo de FKs e seis verificações de sintaxe `node --check`. Utilitário E01-D testado com SQLite sintético e saída sem dados de linha.

**Não executada:** suíte geral do Node.js, browser/UI, teste de migration sobre uma base sintética completa, teste em servidor autenticado, testes SQL no MariaDB ou comparação de linhas/centavos em ambas engines. Não há evidência de instalação ou homologação do MariaDB no AcerttaPay.

**Estado final:** E01-C **concluída como auditoria estática da baseline**. E01-D pendente de execução no Lab; E02 **aguarda aprovação após fechamento das verificações de dados**. Nenhuma alteração de código do aplicativo, SQLite ou MariaDB.
