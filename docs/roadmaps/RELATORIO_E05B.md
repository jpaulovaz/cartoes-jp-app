# Relatório E05-B — Conector MariaDB: validação técnica isolada

**Versão:** AcerttaPay 8.3.10 · **Branch:** `mariadb_implementar` · **Ambiente:** Laboratório, somente scratch.

## Evidências de entrada

- E04-C: usuário confirmou MariaDB 11.8.9 scratch `acerttapay_e04c_scratch` com 93 tabelas, 1.018 colunas, 85 FKs, 38 CHECKs, 3 triggers, sem divergência textual de collation, 29/29 + 16/16 cenários sintéticos e dois relatórios `ROLLBACK_COMPLETE`.
- E05-A: usuário aplicou 8.3.9 com commit `02a6a3d`, 111/111 testes de persistência e 13/13 de notificações aprovados; PM2 iniciou 8.3.9.

## Implementação E05-B

- Fábrica `scratchPool.js`: **não** cria conexões ao importar; exige driver injetado, host/porta/usuário/senha explícitos e banco exatamente `acerttapay_e04c_scratch`. Sem acesso a `acerttapay_lab` por essa fábrica. Configura TLS com `rejectUnauthorized:true` e CA opcional, sem autenticação enfraquecida; converte `BIGINT` e insertId sem coerção para Number; não permite multi-statements.
- CLI `mariadb-e05b-live-smoke.js`: **`--check` somente leitura** e checagens estritas de TLS e integridade do esquema. **`--exercise-tx` opt-in** repete pré-verificações, cria somente uma tabela TEMPORÁRIA por conexão, testa valor acima de 2^53, bindings, INSERT, rollback e commit, limpa a tabela e encerra o pool.
- O servidor AcerttaPay continua rejeitando `ACERTTAPAY_DB_ENGINE=mariadb`. Nenhum acesso a dados financeiros, migrations, rotas, sessões, jobs ou configuração operacional foi adicionado.

## Limitação essencial

O registro npm retornou `EAI_AGAIN` na montagem. **Não foi possível instalar nem rodar o driver oficial MariaDB real.** Não criamos package-lock fictício e não registramos dependência não instalada. No Laboratório, o driver oficial `mariadb@3.5.6` deve ser instalado manualmente em node_modules **em `/tmp`, sem tocar package/lock nem `node_modules` operacional** e os ensaios devem ser executados no Odroid. Antes do uso definitivo será obrigatório consolidar dependência em package.json/lockfile, validar CA/SAN e testar erros/transações reais.

## Testes locais e critérios para homologação

- Testes automatizados de fábrica, SQL, falha fechada, TLS simulado e tabela temporária simulada; **15 testes novos E05-B: 15 aprovados, 0 falhas.** Persistência geral dirigida 126/121 aprovados/5 ignorados/0 falhas; notificações 13/13 aprovados. Suíte geral 1236/1041 aprovados/189 falhas/6 ignorados, mesma quantidade de falhas da 8.3.9, sem comparação nominal completa. Verificadores `verify:summary` e `verify:summary-ui` aprovados; `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand` falharam com exigências históricas.
- `node --test tests/persistence/*.test.js` e suites de notificações; `verify:summary`, `verify:summary-ui`, `verify:refactor`, `verify:deployment`, `verify:ui-theme`, `verify:rebrand` quando disponíveis; registrar falhas históricas sem forçar testes verdes.
- **E05-B não homologada em MariaDB** até retorno real dos comandos `--check` e `--exercise-tx` no Odroid. Sem ativação MariaDB mesmo se ambos aprovados.
