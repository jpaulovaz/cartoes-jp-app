# AcerttaPay 8.3.5 — Relatório E03-B consolidada

**Branch:** `mariadb_implementar` — somente Laboratório.

**Baseline:** 8.3.4 (pacote completo 8.3.0 + incrementais 8.3.1–8.3.4, último patch verificado por SHA-256). E03-A homologada no Odroid (58/58 direcionados e validações funcionais declaradas pelo usuário).

## Escopo implementado

- `people.repository`: três `queryOne` assíncronos opt-in, compartilhando SQL com a API síncrona anterior: contato editável por `id + user_id`, perfil próprio Pix e foto da conta autenticada. Retornos sem dados de outros usuários e pessoas excluídas.
- `people.service`: seis ações reutilizam leituras com `await`: envio e remoção de foto de contato, foto própria enviada/restaurada/oculta, salvar Pix. Os métodos de gravação continuam exatamente no SQLite legado síncrono. `savePixProfile()` mantém retorno síncrono original, novo `savePixProfileAsync()` é opt-in.
- `people.controller`: captura rejeições em callbacks de upload e no POST Pix compatível com Express 4; impede segundo redirect/JSON após resposta enviada; coleta upload incompleto quando ocorre erro inesperado.
- `server.runtime.js`: injeção da camada SQLite existente no módulo Pessoas, sem alterar bootstrapping, migrations ou engine.
- `scripts/mariadb-schema-preflight.js`: ferramenta E04-P opcional, somente análise estrutural, sem executar SQL ou abrir banco. Relatório agregado de E01-C confirma 93 tabelas, 1.016 colunas, 85 FKs, 191 índices, três UNIQUEs parciais e um BLOB. A lista é proposta para revisão, não implementação MariaDB.

## Segurança e limitações

Não há MariaDB ativo, sessões compartilhadas, pool, DDL, migração, transação assíncrona, alteração de banco, funções financeiras, backups ou Pluggy. A camada SQLite retorna Promises mas executa consultas de forma síncrona internamente; não afirmar ganho de desempenho. A passagem de leitura para escrita continua sem isolamento transacional MariaDB e deve ser redesenhada antes de permitir engine MariaDB.

## Validação

- **Testes direcionados no ambiente de montagem:** 73 testes, 68 aprovados, **0 falhas**, 5 ignorados (`better-sqlite3` nativo ausente). Escopo: E02/E03 regressivo, novos módulos Pessoas/Perfil/Pix e notificações.
- **Novo teste de UI legado de Pessoas:** 6 testes, 5 aprovados e 1 falha já reproduzida em 8.3.4: o caso exige literalmente versão 8.0.50. Não alteramos o teste histórico para deixá-lo verde.
- **Suíte geral final:** 1.170 testes, **975 aprovados, 189 falhas, 6 ignorados**. A 8.3.4 tinha 1.155 (961 aprovados, 189 falhas, 5 ignorados); o número de falhas permanece igual. As falhas da suíte geral impedem declarar aprovação integral; não foi comprovada a comparação nominal de todos os casos com baseline nesta execução.
- **Verificadores:** `verify:summary` e `verify:summary-ui` aprovados. `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand` falham com artefatos/expectativas anteriores, incluindo verificação de versão desatualizada. Não foram editados para forçar aprovação.
- **Sintaxe:** verificações `node --check` dos componentes alterados aprovadas. Não foi possível realizar teste autenticado no Odroid ou validar o `better-sqlite3` nativo nesta montagem; isso fica para a instalação.
- **Preflight E04-P com matriz estrutural E01-C:** 93 tabelas, 1.016 colunas, 191 índices SQLite, 85 FKs, 23 tabelas com CHECK, 3 UNIQUEs parciais, 1 BLOB, 138 índices candidatos a verificação de collation textual BINARY. Nenhum SQL executado. Relatório agregado gerado em arquivo separado fora do repositório.

## Próxima etapa

Homologar a 8.3.5 no Laboratório. Prosseguir com E04-A em ambiente descartável para criar esquema e testar equivalência, mantendo MariaDB `acerttapay_lab` intacto até autorização explícita.
