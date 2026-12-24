# E08-A — Pré-validação do payload SQLite para a migração MariaDB

**Entrega:** AcerttaPay 8.4.8, branch `mariadb_implementar`, exclusivamente Laboratório. **Baseline:** 8.4.7 completa, `package.json`/lockfile e os 11 arquivos do PATCH anterior verificados. **Situação:** código implementado e testado localmente; ensaio com os dados atuais do Odroid ainda pendente.

## Por que mudamos de E07-G para E08-A

O usuário apontou corretamente que as seis subetapas E07 de testes sintéticos se tornaram excessivamente pequenas. A E07-F foi homologada no Odroid: 278/278 testes de persistência e 13/13 de notificações (291/291), `E07F_READONLY_PASS` e `E07F_BATCH_PARITY_PASS`, com 730 registros totalmente inventados em 19 lotes e descarte das temporárias. Já existe comprovação suficiente do mecanismo em partes; o próximo risco relevante é **compatibilidade dos dados reais com o DDL candidato**, não aumentar novamente a massa fictícia.

## Contrato E08-A

- `scripts/mariadb-e08a-source-readiness.js` aceita somente `--source /caminho/data/app.db --plan /caminho/E07B_Planejamento_Readonly.json --output /diretorio_privado`. **Não possui modo de migração**. Apenas leitura da origem SQLite explicitamente selecionada, usando `node:sqlite` com `{readOnly:true}`, `PRAGMA query_only=ON`, transação de leitura consistente e `ROLLBACK` de encerramento. **Nenhuma conexão MariaDB**.
- Reutiliza o inventário **93 tabelas, 1.016 colunas e 85 entradas FK**, a ordem de carga E07-B validada e `indexedTextWidths()` do gerador E04-A para representar o **mesmo mapeamento candidato**: `INTEGER→BIGINT`, `REAL→DOUBLE`, `BLOB→MEDIUMBLOB`, `TEXT→TEXT/MEDIUMTEXT/VARCHAR(128/191/255)` nos limites previstos.
- Varre linhas em streaming, em memória, para detectar classes de problemas que podem bloquear uma futura carga: tipo físico incoerente, `NULL` indevido, texto que ultrapassa tamanho definido para `VARCHAR` ou `TEXT/MEDIUMTEXT`, BLOB acima do limite, `REAL` não finito, perda de integridade referencial, divergência de tabela/coluna/trigger, mudança de contagem em relação ao planejamento E07-B.
- **Não exporta linhas, IDs, e-mails, nomes, contas, credenciais, blobs, valores financeiros ou hashes de conteúdo.** O relatório contém somente nomes estruturais de tabela/coluna, códigos de incompatibilidade e contagens. Registros de tabelas com potencial sensível aparecem apenas como nomes de tabelas a tratar na estratégia de migração.
- Relatórios armazenados exclusivamente em diretório **0700 fora do repositório**, arquivos **0600**, criação sem sobrescrita (`O_EXCL`) e recusando symlinks. Os diretórios operacionais usados após a queda de energia continuam em `$HOME/.local/state/acerttapay-lab/`.
- `E08A_SOURCE_PAYLOAD_PASS` significa **nenhum bloqueio encontrado no conjunto específico de verificações**; **não autoriza migração**. `E08A_SOURCE_PAYLOAD_BLOCKED` exige investigar classes de problemas ou gerar novo E07-A/E07-B quando as contagens mudarem.

## Segurança e limitações

- Leia apenas o SQLite **do Laboratório**. O modo leitura envolve a inspeção de linhas privadas **em memória**; por isso **não executar em Produção/Pré-Produção**. O relatório omite seus valores. Nunca anexe a base real ao chat ou ZIP.
- A E08-A não instala o DDL definitivo em `acerttapay_lab`, não cria dados de destino, não muda o motor, não executa jobs, não modifica transações financeiras, nem implementa cutover. A collation NO PAD, defaults, UNIQUE parciais e triggers têm apenas paridade parcial comprovada em ensaios separados.
- `TEXT`/`VARCHAR` em MariaDB podem ter outros limites dependentes de charset, índices e tamanho de linha além dos conferidos aqui; as verificações nesta etapa são necessárias, não suficientes. Segredos (Pluggy, passkeys, webhooks), sessões, uploads, idempotência, criptografia/rotação e **restauração antes do corte** continuam pendentes.
- A troca de motor não oferece fallback automático ao SQLite depois de ativada; a migração efetiva exigirá escopo confirmado, modo manutenção, snapshot WAL íntegro, comparação pós-cópia, plano de recuperação e testes multi-instância.
- O usuário deseja três modos no wizard (SQLite, MariaDB e pareamento), com permissão para parear desligada por padrão e duração máxima de 30 minutos, além de autenticação administrativa no servidor de origem. Continuam decisões aprovadas **a implementar em entregas futuras**.

## Execução no Odroid (após instalar)

```bash
cd /opt/cartoes-jp-app
mkdir -p "$HOME/.local/state/acerttapay-lab/e08a"
chmod 700 "$HOME/.local/state/acerttapay-lab/e08a"
node scripts/mariadb-e08a-source-readiness.js \
  --source /opt/cartoes-jp-app/data/app.db \
  --plan "$HOME/.local/state/acerttapay-lab/e07b/E07B_Planejamento_Readonly.json" \
  --output "$HOME/.local/state/acerttapay-lab/e08a"
```

Se houver `E08A_SOURCE_PAYLOAD_BLOCKED` por contagens diferentes, **não tente forçar o plano**: regenerar E07-A/E07-B no diretório persistente usando um novo subdiretório de saída e repetir E08-A em um diretório novo. A operação nunca executa DML/DDL nem MariaDB.

## Marcos restantes, sem falsas promessas de quantidade de PATCHes

1. **E08 — Migrador real:** preparação do esquema definitivo, tratamento de segredos, manutenção, snapshot, carregador integral, reconciliação, testes de falha/recovery e corte aprovado.
2. **Compatibilidade funcional MariaDB:** converter ou adaptar TODOS os caminhos de acesso ao banco (não apenas as cinco consultas já compatibilizadas), transações financeiras, autenticação, Pluggy, rateios e notificações; essa é uma frente potencialmente grande.
3. **Instalação e pareamento:** wizard dos três modos, autorização por 30 minutos, transporte seguro de credenciais servidor-a-servidor.
4. **Multi-instância e homologação:** sessões compartilhadas, uploads, locks/jobs/webhooks distribuídos, recuperação operacional e testes de múltiplos nós.

A avaliação de vulnerabilidades npm segue pendente (21 alertas informados anteriormente); não executar `npm audit fix --force` automaticamente.

## Testes e evidências de empacotamento (8.4.8)

- **17 regressões novas E08-A aprovadas**, com origem SQLite sintética, Unicode, BigInt, detecção de limites/tipos, esquema divergente, plano desatualizado, não exportação de dados, arquivo privado sem sobrescrita e varredura das 93 tabelas/1.016 colunas/85 FKs da referência com origem integral sintética vazia.
- **CLI completo também foi executado** contra um SQLite sintético no filesystem contendo a matriz de 93 tabelas e três triggers, com plano E07-B agregado sintético de zero linhas: retornou `E08A_SOURCE_PAYLOAD_PASS tables=93 rows=0 values=0 issues=0 ... DataExport=0` e relatórios 0600. **Não foi aplicado sobre o SQLite operacional do usuário nesta montagem**.
- **Suíte direcionada da montagem:** persistência 295 casos = 290 aprovados, 0 falhas, 5 ignorados (driver nativo SQLite `better-sqlite3` ausente na montagem); notificações 13/13 aprovados. No Odroid, com driver instalado, expectativa 308/308 aprovados.
- **Suíte geral local (concluída):** 1.405 casos, 1.210 aprovados, 189 falhas, 6 ignorados. Exatamente as 189 falhas nominais da última suíte completa comparável E07-E 8.4.6, após normalizar caminhos dos arquivos; **não aprovada**.
- **Verificadores:** `verify:summary` e `verify:summary-ui` passaram. `verify:refactor`, `verify:deployment`, `verify:ui-theme`, `verify:rebrand` falharam por artefatos/expectativas legadas já presentes na baseline. Essas falhas não foram mascaradas nem removidas.
- Nenhuma migration, nova dependência, alteração do SQLite do Odroid, requisição remota, mudança de motor, credencial ou banco MariaDB.
