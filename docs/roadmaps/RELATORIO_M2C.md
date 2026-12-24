# AcerttaPay 8.8.0 — Marco M2-C: Pluggy consultivo e contrato de exclusao de jobs

**Estado:** candidata implementada e testada localmente em 24/12/2026. Nao foi aplicada no Odroid nem homologada contra MariaDB real ate receber evidencia.

**Baseline consolidada:** 8.7.0 (`package.json` e `package-lock.json`); commit no Odroid/GitHub `7a4b19c`, 560/560 testes de persistencia, 13/13 avisos, PM2 8.7.0 e navegacao operacional aprovada pelo usuario.

## Entregue nesta candidata

- `mariadbOperationalPluggy.repository.js`: SELECTs assíncronos com `user_id` obrigatorio para instituicoes/Items, contas de cartao, transacoes de cartao, Bills, contas e movimentacoes bancarias e historico de consultas. Dinheiro lido como `CAST(... AS CHAR)`, sem float/truncamento. Nao carrega nem exibe chaves, credenciais criptografadas, payload de webhook ou URLs de API.
- `mariadbOperationalPluggy.controller.js` e `/pluggy` + `/pluggy/items/:id` somente GET autenticado. Item alheio responde 404, Item invalido 400; paginas EJS escapam texto bancario. Nenhuma acao de rede, importacao, reconciliacao, configuracao ou escrita na interface.
- `mariadbPluggyJobLease.service.js`: primitiva opt-in de exclusao por registro `pluggy_items ... FOR UPDATE` dentro de transacao MariaDB. Antes de inserir um run `RUNNING`, verifica outro ativo; disparo agendado so se consentimento de consulta local e credencial habilitados e prazo vencido. `abandon` so para owner/item/run correspondentes. Nao implementa worker remoto, reintentos, expiracao automatica, webhook nem processar dados.
- Runner laboratorio `scripts/mariadb-m2-operational-web.js`: preserva 34 tabelas M1, reutiliza 4 sombras Pluggy ja inclusas, cria somente outras 4 Pluggy e 1 tabela de sessao, todas `TEMPORARY`, sem DDL/DML permanente, com fixture inventada, teste de claim duplicado, API HTTP/EJS com isolamento de duas identidades e limpeza ao encerrar. Novo marcador `M2C_OPERATIONAL_PLUGGY_READ_PASS`.
- Navegacao M2-C no menu, CSS adaptativo, metadados 8.8.0 e Service Worker versionado.

## Testes efetuados localmente

- Persistencia: 576 testes, 571 aprovados, 5 ignorados (driver SQLite nativo ausente neste container), 0 falhas, com `umask 022` apenas na execucao Node.
- Avisos: 13/13 aprovados.
- Suíte geral: 1684 testes, 1489 aprovados, 189 falhas anteriores identicas por nome a baseline 8.7.0, 6 ignorados; nenhuma falha nova.
- Testes especificos de contrato, view EJS escapada e sombras temporarias incorporados. Sintaxe Node dos arquivos alterados: aprovada.
- MariaDB real e inspecao no Odroid: **pendentes**. Os testes locais não substituem essas verificacoes.

## Permissao do operador e proxima frente

O operador confirmou em 24/12/2026 a autorizacao para **preparar a migracao real**. Essa decisao permite implementar migrador, backup, plano, dry-run, testes e homologacao de corte. Nao equivale a efetuar um `DROP`, sobrescrever banco existente, alterar producao, copiar segredos sem plano ou ativar engine automaticamente.

Bloqueadores reais antes do corte: sincronizacao Pluggy (repository legado 67 chamadas `.prepare()` e 5 `.transaction()`; sync 35/3); importacao, categorias, webhook idempotente, filas/jobs persistentes e multi-instancia; migracao e reconciliacao de 93 tabelas; manutencao global, backup WAL consistente, protecao de sessoes/arquivos; rollback e validacao do PWA. A API Pluggy nao e chamada nesta candidata e o SQLite continua operacional.

**Pacotes:** trabalhar em grandes blocos; correcoes da candidata nao criam nova versao. Nao extrapolar a faixa aprovada 4 a 7 pacotes maiores restantes sem evidencia de escopo adicional. Evitar parcializar o repositório Pluggy em um pacote por metodo.

**Seguranca:** ZIP incremental nao contem `.env`, `env.minimal`, bancos, sessoes, backups, uploads, credenciais, token ou node_modules. Laboratorio temporario so em `acerttapay_e04c_scratch`. Nao usar `--serve-temp` com tokens em logs compartilhados.

## Correcao do ensaio no SCRATCH (candidata 8.8.0, sem nova versao)

O primeiro ensaio real falhou na criacao das tabelas temporarias com `ER_TABLE_EXISTS_ERROR` (1050), antes de semear os dados sinteticos; os 574 testes de persistencia no Odroid e 13 avisos passaram. O problema era dupla criacao de `pluggy_items`, `pluggy_accounts`, `pluggy_bills`, `pluggy_bank_accounts`, ja presentes nas 34 sombras M1. O gerador M2-C agora exige o diario completo de 34 shadows na mesma conexao, preserva os quatro existentes e cria somente `pluggy_transactions`, `pluggy_bank_transactions`, `pluggy_sync_runs`, `pluggy_credentials`. A limpeza dos quatro adicionais nao pode tocar os compartilhados. A nova regressao simula erro 1050 na criacao M1+M2C e verifica criacao e remocao sem duplicidade. O ensaio real corrigido continua **pendente de repeticao**; nao ha habilitacao de dados reais ou sync Pluggy.

**Estado da suite geral apos a correcao:** a reexecucao integral foi interrompida pelo limite de tempo do ambiente antes do resumo; nao e declarada concluida. O comparativo historico de 189 falhas e da primeira candidata antes desta correcao. Os conjuntos de persistencia e notificacoes da candidata corrigida foram concluidos separadamente.
