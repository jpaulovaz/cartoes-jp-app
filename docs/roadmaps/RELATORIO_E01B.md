# AcerttaPay — E01-B: revisão do perfil SQLite e compatibilidade MariaDB

**Data:** 23/12/2026. **Ambiente:** somente Laboratório, branch informada `mariadb_implementar`.  
**Evidências:** `E01_Inventario_Estrutural.json`, `E01_Resumo.md`, `E01B_Perfil_Agregado.json`, `E01B_Resumo.md` do usuário.  
**Código investigado:** cópia sanitizada/remontada de 8.3.0, com `package.json` e `package-lock.json` 8.3.0, **não homologada como o pacote consolidado mais atual da branch**.  
**Segurança:** não foram fornecidos dados de linhas, credenciais ou arquivos SQLite. Nenhuma operação foi realizada no MariaDB.

## Veredito

**E01-B EXECUTADA E ANALISADA: 0 anomalias automáticas nas verificações informadas. E01 ainda aberta. E02 não iniciada.**

### Resultado agregado

| Verificação | Resultado | Interpretação |
|---|---:|---|
| Tabelas | 93 | Mesmo número da E01-A |
| Variação de contagens entre coletas | 0 | Sem diferença de contagem observada; não é garantia de snapshot imutável |
| Colunas monetárias `*_cents` com tipo inesperado | 0 / 27 | Dados atuais aparecem como inteiros; não prova limites de overflow futuro |
| Chaves primárias textuais com `NULL` | 0 | Triagem sem alertas |
| Colunas textuais indexadas > 768 bytes | 0 / 176 | Comprimentos atuais confortáveis, mas não fixa limites futuros |
| Possíveis colisões por diferenças de maiúsculas e acentos | 0 | Heurística Unicode, NÃO a collation real do MariaDB |
| Índices únicos parciais | 3 | Precisam de equivalência manual |
| Datas com formato fora dos padrões reconhecidos | 0 / 239 | Não verifica calendário, interpretação temporal nem fuso |
| Colunas BLOB examinadas | 1 | Exige escolha de tipo suficiente |

A E01-A anterior registrou 46.653 linhas em 93 tabelas, 85 entradas de FK, 191 índices, três triggers, 23 tabelas com `CHECK`, `quick_check=ok` e zero violações FK. Esses controles não foram substituídos nem novamente executados pela E01-B.

## Descoberta concreta adicional — imagem binária

`pluggy_institution_logo_cache.body`: 111 registros não nulos e maior valor observado de **572.441 bytes**. Um `BLOB` comum do MariaDB suporta no máximo 65.535 bytes. Proposta para o mapeamento: **`MEDIUMBLOB`**, que suporta até 16.777.215 bytes. Não limitar/truncar os registros; validar igualdade de bytes após uma futura migração controlada. Fonte: documentação MariaDB `BLOB` e `MEDIUMBLOB`.

## Índices únicos parciais: cláusulas encontradas na referência de código 8.3.0

| Tabela / Índice | Predicado SQLite | Implicação de projeto |
|---|---|---|
| `people` / `idx_people_user_self_unique` | `WHERE profile_kind = 'self'` | Um perfil próprio por usuário. Estudar chave gerada anulável para os demais perfis. |
| `purchase_categories` / `idx_purchase_categories_seed_key` | `WHERE seed_key IS NOT NULL AND seed_key <> ''` | Não aplicar `UNIQUE(user_id, seed_key)` sem considerar `seed_key=''`. Estudar índice em chave gerada com `NULLIF`, preservando a collation pretendida. |
| `monthly_finances` / `idx_monthly_finances_user_period_carry_key` | `WHERE carry_key IS NOT NULL` | Um `UNIQUE(user_id, month, year, carry_key)` com `carry_key` anulável pode reproduzir a unicidade dos valores não nulos, mas ainda exige testes de NULL/collation. |

**Fontes de código da referência:** `scripts/migrate.js` e `src/purchase-categories/schema-v712.js`. Os corpos das definições do SQLite real não vieram no JSON: apenas nomes e hashes. Validar contra o pacote consolidado atual e o DDL efetivo antes de dar equivalência como comprovada.

## Triggers: comportamento identificado no código

1. **`trg_local_card_share_protect_card`** (definição em `src/pluggy/schema-v74.js`): bloqueia exclusão de cartão local vinculado a compartilhamento com status `pending` ou `accepted`, tanto no lado titular quanto destinatário.
2. **`trg_pluggy_l4_no_bulk_delete`** (`src/pluggy/schema-l4.js`): impede `DELETE` de compra local com vínculo financeiro Pluggy ativo; o nome "bulk" não significa que a trigger opere apenas em exclusões em lote.
3. **`trg_pluggy_l4_no_finance_edit`**: há definições sucessivas em `schema-l4.js`, `schema-l5.js` e `schema-v71.js`. A migração 7.1 roda depois da L5 e permite edição da categoria local ao omitir `purchase_category_id` do bloqueio, mantendo imutáveis outros campos financeiros para transações vinculadas, exceto alterações autorizadas por `pluggy_financial_write_guards`.

**Contrato delicado:** `pluggy_financial_write_guards` é usado como autorização temporária dentro de transações SQLite. O caminho MariaDB precisará garantir a mesma conexão por transação, isolamento, rollback e ausência de guardas persistentes indevidamente, com testes de concorrência. Não criar a trigger anterior em vez da vigente.

## Limites e riscos ainda abertos

- Colisão de strings: não houve alertas na amostra. O banco MariaDB preparado usa `utf8mb4_uca1400_ai_ci`, mas a triagem Unicode não reproduz sua collation. Definir semântica dos IDs externos, nomes, e-mails e categorias por contrato; não adotar uma única collation indistintamente.
- `*_cents` devem continuar inteiros e precisos. Incluir testes de números altos, conversão Node `BIGINT`, serialização JSON, pagamento, parcelas e soma de rateios sem arredondamentos.
- Datas ISO e `YYYY-MM` têm padrões reconhecidos, mas exigem avaliação por campo para preservar texto, fuso e distinção entre dia do mês e data efetiva.
- Índices de várias colunas, FKs lógicas não declaradas, `CHECK` e caches/tabelas vazias precisam de análise; dados zero não autorizam remoção de funcionalidade.
- `better-sqlite3` é síncrono (`src/db.js`) e transações usam `db.transaction`/`SAVEPOINT` em vários módulos. MariaDB exigirá adaptação assíncrona real e conexão transacional estável, sem substituir strings SQL cegamente.
- Conferências operacionais E00: destino MariaDB efetivamente vazio no momento da execução futura, identidade/certificado TLS validado, credencial distinta da administrativa e variáveis efetivas PM2 sem revelar valores.

## Próximo marco E01-C (proposto, sem alterar aplicativo)

1. **Confirmar baseline atual com pacote completo consolidado** da branch `mariadb_implementar`; conferir `package.json`, lockfile, README, migrations e todos os testes. A cópia de auditoria remontada 8.3.0 não substitui essa confirmação.
2. Comparar esquema efetivo das 93 tabelas com fontes/migrations (chaves, nulos, defaults, `CHECK`, FKs, triggers e índices), incluindo divergências históricas.
3. Definir matriz por tabela/coluna: tipos numéricos, datas, blobs, collations, índices, PKs, FKs, guards e equivalentes SQL.
4. Mapear transações/consultas síncronas críticas por módulo: compras, rateios, compartilhamentos, Pluggy, sessões, jobs, notificações, backup, importação.
5. Propor escopo e testes de E02 (fronteira de persistência mantendo **SQLite padrão**), com rollback. **Implementar E02 somente com aprovação explícita.**

**NÃO executar agora:** `npm run migrate`, `CREATE TABLE`, importação de dados, corte de engine, alteração de `.env`/PM2, scripts destrutivos, migração de sessões ou qualquer gravação no MariaDB.
