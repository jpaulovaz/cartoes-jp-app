# AcerttaPay — Relatório E01-D: auditoria dos textos (Laboratório)

Data da coleta: **23/12/2026** | Baseline **8.3.0**, branch **`mariadb_implementar`**.

## Escopo e integridade

Arquivos analisados: `E01D_Resumo.md` e `E01D_Perfil_Agregado.json`, provenientes de `data/app.db`. O script declarou `read_only=true`, `no_row_export=true` e `no_mariadb_connection=true`. Análise cruzada com `AcerttaPay_MariaDB_E01C_Matriz_Estrutural.json`, obtida do pacote completo 8.3.0.

| Métrica | Resultado |
|---|---:|
| Tabelas | **93** |
| Colunas TEXT examinadas | **636** |
| Correspondência com E01-C | **636/636**; nenhuma ausente ou extra |
| Maior texto existente | **21,423 bytes** |
| Colunas com texto acima de 65.535 bytes | **0** |
| Valores acima de 65.535 bytes | **0** |
| Colunas com valores acima de 16.777.215 bytes | **0** |

### Maiores valores observados (somente tamanhos)

| Tabela | Coluna | Máximo em bytes |
|---|---|---:|
| `pluggy_openfinance_organisations` | `organisations_json` | 21.423 |
| `import_overwrite_events` | `after_snapshot_json` | 1.588 |
| `import_overwrite_events` | `before_snapshot_json` | 1.122 |
| `pluggy_overwrite_audit` | `after_json` | 1.058 |
| `purchase_share_events` | `after_json` | 1.044 |
| `purchase_share_projections` | `pending_json` | 1.044 |
| `message_template_import_batches` | `summary_json` | 873 |
| `transactions` | `raw_json` | 684 |

## Interpretação para MariaDB 11.8

1. **Compatibilidade presente:** não há nenhum valor de TEXT atualmente armazenado que exceda 65.535 bytes. Isso é só compatibilidade de tamanho da amostra, não de semântica SQL.
2. **Não dimensionar pelo máximo atual.** O JSON `organisations_json` tem 21.423 bytes e pode aumentar em atualizações futuras; planejar `MEDIUMTEXT` onde o domínio comporta crescimento de payloads/auditorias. Escolher `VARCHAR` com limites funcionais reais e indexação adequada, não com base nos máximos encontrados.
3. **Índices e comparações:** separar `VARCHAR` indexável de grandes conteúdos JSON; revisar collation por coluna nos IDs, e-mails normalizados e chaves de deduplicação, sem presumir equivalência da triagem Unicode E01-B.
4. **BLOB separado:** da E01-B, `pluggy_institution_logo_cache.body` exige no mínimo `MEDIUMBLOB` (111 imagens, máximo 572.441 bytes). E01-D analisou TEXT, **não** BLOB.
5. **Valores e datas:** preservar inteiros de centavos e convenções `YYYY-MM`/ISO em campos e cálculos; qualquer conversão para DATE/DATETIME precisa de testes e definição de fuso. Não confundir `close_day`/`due_day` com datas completas.
6. **JSON:** manter os textos JSON sem perda de representação durante a migração; conversão para tipo JSON validado deve ser decisão específica e testada, nunca automática.

Documentação MariaDB: https://mariadb.com/docs/server/reference/data-types/string-data-types/text ; https://mariadb.com/docs/server/reference/data-types/string-data-types/mediumtext ; https://mariadb.com/docs/server/reference/data-types/string-data-types/mediumblob

## Limites e pendências

- Não houve teste de DDL, importação, inserts reais, collation concreta MariaDB, equivalência de consultas, FKs ou cálculo financeiro no novo engine.
- Uma coluna TEXT vazia no Laboratório pode receber textos maiores no futuro; não concluir que o tamanho observado zero justifica VARCHAR pequeno.
- Os 3 índices únicos parciais, 3 triggers de proteção e usos Pluggy permanecem trabalho obrigatório das próximas etapas.
- E00 continua com pendências complementares: verificar identidade do certificado TLS, senha da conta operacional distinta da administrativa e variáveis reais PM2 sem expor valores; `app.db` na raiz não deve ser versionado.

## Estado

**E01-A, E01-B, E01-C e E01-D concluídas como auditorias.** O plano pode seguir para proposta e aprovação **E02-A**. **E02-A ainda não foi aprovada nem implementada.** SQLite ativo; MariaDB não populado; nenhuma mudança de lógica, dados ou versão.
