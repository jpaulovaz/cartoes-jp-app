# Relatório E07-D — Validação da matriz integral no scratch (8.4.5)

## Estado e evidências

- **Baseline:** AcerttaPay 8.4.4, branch `mariadb_implementar`, pacote anterior conferido com 10/10 arquivos idênticos, package e lockfile 8.4.4.
- **E07-C homologada pelo usuário:** 222 testes de persistência +13 notificações no Odroid = **235/235**; conexão MariaDB TLS e scratch com 93 tabelas; 12 registros sintéticos conciliados em seis tabelas TEMPORARY; rollback e cleanup concluídos. PM2 8.4.4 foi iniciado. Isso não homologa a migração real.
- **E07-D:** 18/18 testes novos aprovados; 240 testes de persistência (235 aprovados, cinco ignorados na montagem por falta do better-sqlite3 nativo, zero falhas) e 13/13 notificações aprovados. Suíte geral registrou 1.350 testes enumerados, 189 falhas com nomes iguais às da 8.4.4, mas terminou por limite de execução antes do resumo (não aprovada). Verificadores de Resumo passaram; refatoração, implantação, tema e rebrand continuam com falhas já conhecidas. O MariaDB remoto **não foi acessado na montagem**.

## Contrato técnico

- Plano privado E07-B obrigatório (JSON agregado sem linhas); valida referência 93 tabelas, 1.016 colunas, 85 FKs, 191 índices da origem, ordem de pais antes dos filhos, valores não negativos e ausência de ciclos.
- `--check` é somente leitura e somente aceita `acerttapay_e04c_scratch`: chama `verifySchema` (TLS, 93 tabelas, 1.018 colunas, 85 FKs, 38 CHECKs, três triggers e collation NO PAD) e confere individualmente os nomes/tipos/NO PAD das 1.018 colunas, incluindo as duas geradas. Não lê dados de usuários.
- `--exercise-temp` requer ação explícita e preflight anterior dentro da mesma execução. Com um lease fixo: cria `e07d_<tabela>` usando `CREATE TEMPORARY TABLE ... LIKE` para cada uma das 93 tabelas, compara `SHOW FULL COLUMNS` e `SHOW INDEX` do clone com a definição original, sem ler linhas permanentes. Em seguida reutiliza a E07-C (12 registros fictícios de SQLite `:memory:` em seis tabelas temporárias isoladas) e executa cleanup de todas as temporárias, inclusive se houver erro.
- Nenhum `INSERT/UPDATE/DELETE/DROP TABLE/ALTER` em tabela permanente. Não existe suporte a caminho `--source` ou `--database`; as opções são limitadas às variáveis `ACERTTAPAY_E05B_*` com scratch fixo. Sem mudança do `ACERTTAPAY_DB_ENGINE`.

## Limitações obrigatórias

1. `CREATE TEMPORARY TABLE ... LIKE` preserva índices e definição de colunas, mas **não reproduz as FKs** e não copia triggers. Logo o staging integral é **estrutural**, não cópia de todos os registros e não valida todas as relações.
2. Os **12 registros sintéticos** são os mesmos da E07-C, não amostragem dos 47.788 registros reais. Nenhum segredo, passkey, token ou usuário real é transferido.
3. O ensaio de criação das 93 tabelas temporárias **ainda precisa rodar no MariaDB real** e pode encontrar diferenças de DDL e permissão; se falhar, interromper e reportar, sem `--force` ou recriar banco.
4. O snapshot real com WAL, manutenção e bloqueio de gravações, sequências/autoincrementos reais, dados sensíveis, lotes, reprocessamento, reconciliador integral, sessões/jobs multi-instância e recuperação antes de corte permanecem pendentes.
5. `acerttapay_lab` permanece vazio e sem criação de esquema por estas ferramentas; SQLite é o banco ativo.

## Próxima etapa

E07-E: construir laboratório sintético de **linhas reais do schema** para domínios financeiros de alto risco (compras, cartões, rateios, compartilhamentos, Pluggy), tratar FKs/triggers explicitamente, contagens/IDs/somatórios/referências/autoincrementos e falhas parciais — sem usar SQLite real nem habilitar MariaDB operacional. Revisar o potencial bloqueio de restauração e os 21 avisos npm antes da migração E08.
