# AcerttaPay — E01-A: auditoria do inventário SQLite 8.3.0

**Data:** 23/12/2026. **Ambiente:** exclusivamente Laboratório. **Branch informada:** `mariadb_implementar`.  
**Banco analisado:** `data/app.db` do Laboratório, capturado pelo script E01 executado no Odroid N2.  
**Fontes:** `E01_Inventario_Estrutural.json` e `E01_Resumo.md`, gerados pelo laboratório em 23/12/2026.  
**Status:** **E01-A ANALISADA**; E01-B e confronto com migrations/código consolidado **PENDENTES**.  
**Banco ativo:** SQLite. **MariaDB `acerttapay_lab`:** sem importação/tabelas criadas pela E01.  
**Escopo:** metadados e auditoria estrutural; nenhum dado de linha foi disponibilizado neste relatório.

## 1. Evidências verificadas

| Informação | Resultado |
|---|---:|
| Tabelas SQLite | **93** |
| Tabelas com registros | **65** |
| Tabelas sem registros | **28** |
| Views | **0** |
| Triggers | **3** |
| Chaves estrangeiras declaradas (entradas `PRAGMA foreign_key_list`) | **85** |
| Entradas de índice contabilizadas por tabela, incluindo autoíndices | **191** |
| Índices únicos, incluindo PK e autoíndices | **71** |
| Índices únicos parciais | **3** |
| Tabelas com `CHECK` | **23** |
| Total de registros no momento da coleta | **46.653** |
| Tamanho do arquivo SQLite | **49.156.096 bytes (~46,9 MiB)** |
| SQLite runtime | **3.46.1** |
| `PRAGMA quick_check` | **ok** |
| Violações em `PRAGMA foreign_key_check` | **0** |

> Estes resultados atestam a condição observada no momento da coleta. Não provam compatibilidade com MariaDB nem garantem que todas as regras lógicas estejam expressas por FKs. Contagens podem mudar se o app gravar durante a auditoria.

### 1.1 Tabelas de maior volume

| Tabela | Registros | Relevância |
|---|---:|---|
| `purchase_share_events` | 23.388 | Histórico de compartilhamentos e projeções, não descartar |
| `allocations` | 4.105 | Rateios financeiros |
| `transactions` | 3.862 | Compras e parcelas locais |
| `pluggy_seen_transactions` | 3.626 | Rastreio/antiduplicidade Pluggy |
| `pluggy_transactions` | 3.626 | Transações bancárias cartão via Pluggy |
| `pluggy_bank_transactions` | 3.073 | Movimentações bancárias |
| `pluggy_installment_members` | 1.090 | Identificação de parcelas Open Finance |

A tabela de eventos de compartilhamento concentra cerca de metade dos registros: **não é uma tabela temporária a eliminar**. O migrador deverá copiar o histórico completo, preservando a identidade e a ordem dos eventos.

### 1.2 Tipos declarados no SQLite

| Tipo | Colunas |
|---|---:|
| `TEXT` | 636 |
| `INTEGER` | 376 |
| `REAL` | 3 |
| `BLOB` | 1 |
| **Total** | **1.016** |

Os três campos `REAL` são `pluggy_installment_groups.confidence`, `pluggy_installment_members.confidence` e `pluggy_items.institution_match_confidence`: **não** são campos de valores monetários. O `BLOB` é `pluggy_institution_logo_cache.body`.

## 2. Riscos e diretrizes para a compatibilidade

| ID | Gravidade | Descoberta concreta | Mitigação/validação obrigatória |
|---|---|---|---|
| R01 | **Crítica** | O SQLite possui **3 triggers** de proteção. | Analisar DDL e operações protegidas; criar mecanismo MariaDB equivalente e testes positivos/negativos. |
| R02 | **Crítica** | `*_cents` estão armazenados como `INTEGER` e há relações de rateio, pagamentos e saldos. | Manter inteiros com alcance adequado (`BIGINT` assinado quando aplicável), sem `FLOAT`/`DOUBLE` para dinheiro; conferir centavos e reconciliação. |
| R03 | **Alta** | **3 índices únicos parciais** (`WHERE` no índice). | Traduzir a condição explicitamente, potencialmente com coluna gerada/expressão quando compatível; não transformar em unicidade global. |
| R04 | **Alta** | Todos os campos textuais indexados apresentados têm comparação SQLite `BINARY`. | Preservar semântica de unicidade e identificação; não deixar a collation padrão `utf8mb4_uca1400_ai_ci` alterar IDs/chaves sem análise. |
| R05 | **Alta** | Muitos IDs Pluggy são `TEXT` e participam de chaves compostas. | Preservar `(user_id,item_id,account_id,transaction_id)` e outras combinações; nunca substituir por final bancário nem converter para número. |
| R06 | **Alta** | 23 tabelas contêm `CHECK`, 85 entradas FK e 2 relações com `ON DELETE CASCADE`. | Comparar DDL exato; preservar integridade e políticas de deleção; não ampliar cascatas. |
| R07 | **Alta** | 1.047 `.prepare()` e 95 `.transaction()` no scanner do código, com acessos em `server.runtime.js`, Pluggy e sharing. | Mapear call sites e transações para suporte assíncrono real, sem prometer adaptação por simples troca de driver. |
| R08 | **Alta** | Uso de `INSERT OR IGNORE`, `ON CONFLICT`, `PRAGMA`, `sqlite_master`. | Converter por semântica/contrato, não por substituição global de strings. |
| R09 | **Média/Alta** | SQLite aceita `TEXT` de comprimento flexível, inclusive chaves/indexação. | Medir comprimentos em bytes e definir `VARCHAR`, `TEXT`, `BLOB` e índices sem truncamento. |
| R10 | **Média/Alta** | Datas, horários e meses são representados por múltiplas colunas `TEXT`. | Medir formatos; preservar regras de fechamento/vencimento e o calendário usado pelo app. |
| R11 | **Alta** | Módulos de sharing e Pluggy incluem tabelas sem FK declarada. | Auditar vínculos lógicos no código: FK=0 não significa independência, nem autoriza descarte. |
| R12 | **Alta** | Registro SQLite `AUTOINCREMENT` e PKs múltiplas. | Preservar IDs existentes e próximo ID, considerando `sqlite_sequence`; evitar colisões após corte. |
| R13 | **Alta** | Banco de sessões SQLite é **separado** da base financeira. | Considerar projeto próprio de sessões distribuídas na etapa multi-instâncias, não tratar as 93 tabelas como toda a persistência. |
| R14 | **Média** | Caches, links para fotos, backups e arquivos podem referenciar caminhos locais. | Registrar dependências de filesystem, sem presumir que MariaDB compartilhe arquivos. |

### 2.1 Triggers identificadas — comportamento exato ainda depende do DDL original

1. `trg_local_card_share_protect_card` — tabela `cards`.
2. `trg_pluggy_l4_no_bulk_delete` — tabela `transactions`.
3. `trg_pluggy_l4_no_finance_edit` — tabela `transactions`.

O inventário inclui **nomes e hashes**, mas não os corpos SQL. Antes de portar, comparar as definições em `scripts/migrate.js` e módulos `src/pluggy`, `src/sharing`. O objetivo é preservar a proteção atual, inclusive exceções/autorizações previstas no código, e não criar regras novas.

### 2.2 Índices únicos parciais — exigem tradução sem perda de semântica

| Tabela | Índice | Chave observada |
|---|---|---|
| `monthly_finances` | `idx_monthly_finances_user_period_carry_key` | `(user_id, month, year, carry_key)` |
| `people` | `idx_people_user_self_unique` | `(user_id)` |
| `purchase_categories` | `idx_purchase_categories_seed_key` | `(user_id, seed_key)` |

**Atenção:** a expressão `WHERE` de cada índice não consta do JSON. Somente o SQL original permitirá definir seu equivalente MariaDB. Migrar diretamente como `UNIQUE` não condicionado pode bloquear registros válidos.

### 2.3 Atenção à collation

O banco MariaDB criado para o Laboratório usa `utf8mb4_uca1400_ai_ci`, enquanto os índices SQLite mapeados usam `BINARY`. Uma igualdade case-/accent-insensitive pode considerar iguais valores que o SQLite considera diferentes. Inversamente, passar tudo para collation binária também pode modificar funcionalidades de busca `LIKE`/ordenação. **Definir collation por contrato de campo e testar comportamento de consulta; não escolher indiscriminadamente a mesma para todas as colunas.**

O diagnóstico E01-B fornece uma triagem Unicode de potenciais colisões **sem exportar conteúdo**, mas essa triagem não reproduz o algoritmo de comparação do MariaDB. A ausência de colisão na amostra não garante equivalência futura.

### 2.4 Tipos e dinheiro — conversão **proposta**, não implementada

- Dinheiro (`*_cents`, inclusive `share_cents`, `paid_cents`, `balance_cents`): inteiro com capacidade adequada, preferir `BIGINT` assinado após validação de limites. Não usar `DECIMAL` ou ponto flutuante sem discussão explícita; a aplicação hoje trabalha em centavos inteiros.
- IDs locais `INTEGER PRIMARY KEY`/`AUTOINCREMENT`: mapear para chaves inteiras geradas sem remapear IDs; planejar sequência após carga.
- IDs Pluggy `TEXT` (Item/Account/Transaction e identificadores de terceiros): **continuam textuais**, com tamanhos aferidos e índices compostos preservados.
- `TEXT` de data e mês: não converter automaticamente tudo para `DATE`/`DATETIME`, pois formato e ordenação precisam ser verificados; `close_day`/`due_day` permanecem **dias do mês**.
- `REAL`: utilizado em pontuações de confiança, não dinheiro; avaliar `DOUBLE`/`DECIMAL` conforme contrato de uso.
- `BLOB`: manter binário para cache de imagens, de acordo com tamanho aferido e política de cache.
- Índices, FKs e triggers: revisar um a um. Não criar esquema genérico com `TEXT` irrestrito em PKs MariaDB.

## 3. Pontos de maior dependência de SQLite no código

| Local | Ocorrências de padrões SQLite (triagem) |
|---|---:|
| `server.runtime.js` | 268 |
| `src/pluggy/repository.js` | 78 |
| `src/sharing/repository.js` | 63 |
| `src/pluggy/local-card-sharing-v74.js` | 55 |
| `src/sharing/service.js` | 54 |
| `scripts/migrate.js` | 53 |
| `src/pluggy/sync-l5.js` | 41 |

**Observação:** `src/pluggy/reset-lab-l4a.js` tem 96 ocorrências e é um utilitário de laboratório com potencial destrutivo. Deve ser auditado, mas **não executado** por este processo. Contagens estáticas não equivalem a chamadas efetivas nem à quantidade de consultas distintas.

Prioridade de auditoria de código: `src/db.js` e bootstrap → repositórios críticos → `server.runtime.js` → sharing/Pluggy → migrations/scripts operacionais → jobs/sessões/backup → testes de regressão.

## 4. Próxima coleta: E01-B, diagnóstico de perfil sem exportação de linhas

Executar apenas no Odroid do Laboratório, com o código E01-B distribuído em arquivo separado:

```bash
cd /opt/cartoes-jp-app
python3 /tmp/AcerttaPay_E01B_Perfil_SQLite_Somente_Leitura.py \
  --project /opt/cartoes-jp-app \
  --db /opt/cartoes-jp-app/data/app.db \
  --inventory /tmp/acerttapay-e01/E01_Inventario_Estrutural.json \
  --output /tmp/acerttapay-e01b
```

Enviar **somente** `/tmp/acerttapay-e01b/E01B_Resumo.md` e `/tmp/acerttapay-e01b/E01B_Perfil_Agregado.json`. Nenhum DB, WAL, SHM, `.env`, credencial, dado financeiro ou sessão. A saída contém agregados de tipos, comprimentos, formatos de datas e potenciais conflitos em chaves únicas.

### E01-B verifica

- `NULL` em PK textuais (incompatível com MariaDB PK NOT NULL).
- Dinheiro `_cents` gravado com tipo diferente de inteiro.
- Colunas textuais indexadas com comprimento elevado em bytes.
- Potenciais colisões case/acento em índices únicos não parciais (heurística, não afirmação de resultado MariaDB).
- Índices únicos parciais que exigem revisão da cláusula `WHERE`.
- Formatos heterogêneos em datas e meses.
- Deriva de contagem em relação ao inventário E01.
- Tamanho agregado da coluna BLOB sem revelar os bytes.

### Testes do script nesta entrega

- Análise sintática `python3 -m py_compile`: aprovada.
- Execução em SQLite sintético com tabelas, PKs, índices únicos, índice parcial, datas e valores `_cents`: aprovada.
- Identificação de colisão artificial de maiúsculas/acentos no banco sintético: aprovada.
- **Não testado no banco real do Laboratório**; usuário deve executar o arquivo de diagnóstico.

## 5. Critério de conclusão da E01 — **ainda não atingido**

- [x] Conexão remota ao MariaDB e isolamento atestados na E00.
- [x] Inventário do esquema de 93 tabelas, tipos e volumetria.
- [x] Verificação `quick_check` e `foreign_key_check` sem problemas reportados.
- [x] Identificação de índices únicos parciais e triggers.
- [ ] Executar E01-B e revisar alertas de dados/semântica.
- [ ] Confrontar o esquema real com migrations e **código consolidado completo 8.3.0 da branch do Laboratório**.
- [ ] Definir mapa de tipos, collations e DDL sem perder restrições.
- [ ] Documentar ordem de dependências e os vínculos lógicos além das FKs.
- [ ] Auditar contratos de transações e consultas para adaptação assíncrona.
- [ ] Revisar o papel de sessões, arquivos, backups e tarefas agendadas.
- [ ] Obter aprovação explícita do escopo de implementação E02.

**E02 não iniciada.** Nenhuma tabela foi criada, nenhum dado transferido, nenhuma mudança no código da aplicação e nenhuma migration executada.

## 6. Pendências operacionais E00 não bloqueantes para diagnóstico

- Confirmar uso efetivo de `data/app.db` pelo PM2, sem revelar `.env`.
- Confirmar senha **distinta** para `acerttapay_lab_app` em relação a `root` (hashes previamente iguais).
- Verificar autenticação TLS do **certificado/identidade** do servidor MariaDB antes de transferir dados reais. `Ssl_cipher` indica criptografia, não necessariamente verificação de identidade.
- `app.db` na raiz apareceu como arquivo não rastreado; não adicionar ao Git nem apagar sem verificar conteúdo e dependências.
- Para implementar/alterar código, receber o **pacote completo consolidado atual** da branch `mariadb_implementar`, ou confrontar integralmente a baseline reconstruída com o estado real atual. Incrementais antigos não são baseline de desenvolvimento.

## 7. Continuidade em outro chat

> Projeto AcerttaPay SQLite + MariaDB, somente Laboratório, branch `mariadb_implementar`, versão confirmada em diagnóstico 8.3.0. E00 conectividade MariaDB 11.8.9 (`192.168.0.124:3315`, DB `acerttapay_lab`, conta restrita autenticada via TLS) validada. E01-A: SQLite `data/app.db`, 93 tabelas, 46.653 registros, 85 FK, 191 índices, 3 triggers, `quick_check=ok`, FKs=0. E01-B: **pendente**, executar `AcerttaPay_E01B_Perfil_SQLite_Somente_Leitura.py` com o inventário E01. Não implementar/migrar/criar tabelas ainda. Plano mestre em `docs/roadmaps/PLANO_MARIADB_LABORATORIO.md`; relatório em `docs/roadmaps/RELATORIO_E01.md`. Para implementação exigir pacote completo consolidado atual, aprovação e testes. SQLite padrão, MariaDB opcional, mudança unidirecional.
