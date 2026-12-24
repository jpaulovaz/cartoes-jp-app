# E08-B — Núcleo da transferência SQLite → MariaDB (sem gravação operacional)

**Versão:** AcerttaPay 8.4.9, branch `mariadb_implementar`, Laboratório. **Baseline:** 8.4.8 completa, package/lock alinhados e dez arquivos do incremental anterior idênticos.

## Evidência anterior recebida do Odroid

- E08-A 8.4.8: 295/295 testes persistência e 13/13 notificações (308/308). `E08A_SOURCE_PAYLOAD_PASS` ao ler o SQLite do Lab (93 tabelas, 47.788 linhas, 592.920 campos, 0 incompatibilidades e 0 planos desatualizados). PM2 iniciou 8.4.8. Nenhuma conexão MariaDB ou escrita foi efetuada.

## Escopo desta implementação

- `src/persistence/mariadb/e08bTransfer.js` reutiliza E07-B/E07-D/E08-A para validar a ordem de carga, mapear exatamente as 1.016 colunas físicas, preservar as 85 dependências FK e retirar as duas colunas geradas MariaDB. A matriz de 93 tabelas evita SQL montado a partir de parâmetros externos arbitrários.
- Implementa codificação tipada de `BIGINT`/centavos (sem `Number` inseguro), `DOUBLE`, UTF-8, NULL, espaços finais e `MEDIUMBLOB`; divisão de lotes 1 a 128, limite de transporte 4 MiB por lote, `INSERT` parametrizado e `SELECT` de retorno por PK simples/composta. Confronta cada linha e seu conteúdo com digest SHA-256 **apenas em memória**. Não grava, registra ou transmite hashes de origem no relatório.
- `rehearseRollbackOnly()` foi construído para testar o circuito SQL com um lease **marcado exclusivamente como sintético**, com schema descartável fixo e TLS e sempre `ROLLBACK`; falhas de SQL, contagem, conteúdo ou rollback impedem sucesso. **Não conectar esse ensaio a MariaDB real nem a tabelas permanentes**: sequências `AUTO_INCREMENT` podem avançar mesmo com ROLLBACK. Não há opção `--exercise` no CLI, nem ativação da engine.
- CLI `scripts/mariadb-e08b-wire-dryrun.js`: exige `--source` SQLite explícito somente leitura, plano E07-B agregado e diretório privado 0700 fora do repositório. Executa quick_check, FK, matriz de tabelas/colunas/triggers, contagem por tabela e roundtrip do formato em memória; 0 conexões MariaDB e 0 DML/DDL/exports. Aborta se houver schema divergente, contagem desatualizada, valor incompatível ou linha acima do limite de transporte.
- Arquivos resultantes `E08B_Resumo.md` e `E08B_Relatorio_Readonly.json` em 0600, sem IDs, dados financeiros, e-mails, tokens, BLOBs, valores ou digests. Diretórios persistentes em `$HOME/.local/state/acerttapay-lab/` preservam resultados após falta de energia.

## Limites e decisões que ainda precisam de implementação

A E08-B **não confirma** escrita em MariaDB, instalação de esquema definitivo, commit, comportamento integral de PK/FK/UNIQUE/triggers no destino, proteção de `AUTO_INCREMENT`, manutenção, transferência de segredos/rotação, migração de sessões/uploads/jobs, restauração de backup ou habilitação do motor. Não migrar `acerttapay_lab` nem copiar dados reais sem aprovação específica, preparação operacional, snapshot WAL consistente e validação do cutover. O teste real de origem no Odroid ainda está pendente.

## Testes

- 20 testes unitários novos para o núcleo e o CLI sintético: 93 tabelas, colunas físicas, ordem FK, PK composta, centavos exatos, BIGINT, `DOUBLE`, Unicode/NULL/BLOB, corrupção e contagem no destino simulado, rollback em falha e controle de TLS/scratch, relatório 0600 e recusa de `--execute`.
- Teste CLI integrado com SQLite sintético de 93 tabelas no filesystem, data fictícia, sem qualquer MariaDB.
- Registros agregados da suíte geral, verificadores e reapply serão documentados na entrega após execução final.

**Próximo gate de risco:** construir o processo de carga e reconciliação real exclusivamente em banco descartável isolado e sem risco de mutação de sequências do `acerttapay_lab`, condicionado à aprovação do escopo. A migração efetiva continua não aprovada.
