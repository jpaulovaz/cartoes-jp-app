# E07-A — Inventário de pré-migração SQLite (somente leitura)

**Entrega proposta:** AcerttaPay 8.4.2, exclusivamente no Laboratório e na branch `mariadb_implementar`. **Baseline:** 8.4.1, homologada pelo operador em 23/12/2026 com 180/180 testes de persistência + 13/13 de notificações, tela de compatibilidade confirmando MariaDB 11.8.9, TLS e banco `acerttapay_lab` vazio (0/93 tabelas). Git limpo e PM2 online logo após o restart. A homologação da E07-A depende do ensaio no Odroid.

## Limite funcional

Foi incorporado o utilitário independente `scripts/mariadb-e07a-readonly-preflight.py`. Ele recebe obrigatoriamente um **caminho absoluto** para o SQLite do Laboratório e uma pasta absoluta para os relatórios, sem tocar na configuração MariaDB salva.

- Abre SQLite por URI `mode=ro` e força `PRAGMA query_only=ON` antes de qualquer consulta; faz leituras em transação para visão consistente dos metadados e contagens, inclusive em WAL. Pode usar estruturas de controle de locks/WAL da biblioteca SQLite; não executa mutações SQL.
- Confere nomes das 93 tabelas, colunas/tipos/NULL/defaults/PKs, índices e FKs contra `src/persistence/mariadb/schema-snapshot.json` (referência estática histórica E04-C), além dos três nomes de trigger.
- Conta linhas por tabela sem ler valores de compras, pessoas, senhas nem BLOBs. Inclui `PRAGMA quick_check(1)`, `PRAGMA foreign_key_check` e agregação de células `_cents` armazenadas com tipo não inteiro. O relatório só registra **contagens e nomes de tabelas/colunas**, nunca valores ou IDs de linhas.
- Gera dois arquivos de diagnóstico (`E07A_Inventario_Readonly.json`, `E07A_Resumo.md`) com modo `0600`. Uma referência alternativa existe apenas para testes sintéticos; os relatórios indicam se foi utilizada.
- Se faltar tabela, trigger, índice, coluna, integridade ou houver centavos não inteiros, classifica `BLOCKED_FOR_MIGRATION_PLANNING`, com retorno de processo 3; não altera nem corrige os dados. Sem bloqueios: `SOURCE_INVENTORY_READY_FOR_RECONCILIATION_DESIGN`, **nunca pronto para migração**.
- Não carrega driver MariaDB, não abre rede, não executa DDL/DML, não exporta linhas, não bloqueia a aplicação em manutenção nem muda a engine.

## Testes e cobertura

Novos **13 testes sintéticos** cobrem: arquivo somente leitura e preservado byte a byte, ausência de dados pessoais em relatórios, drift de tabela/coluna/tipo/índice/trigger, FK inválida, valor de centavos não inteiro, entrada inexistente, caminhos relativos e saída symlink. Foram adicionados ao `node --test tests/persistence/*.test.js`, utilizando SQLite do Python por processo único e sem dados reais.

**Verificações executadas na montagem da 8.4.2:** 193 testes de persistência (188 aprovados, 5 ignorados devido à ausência de driver SQLite nativo, 0 falhas) e 13/13 notificações (0 falhas). Os 13 testes novos E07-A passaram. Suíte geral: **1.303 testes, 1.108 aprovados, 189 falhas e 6 ignorados**. Os 189 casos com falhas são nominalmente os mesmos da última suíte geral completa disponível da 8.3.14 após normalizar caminhos; a suíte geral permanece não aprovada. `verify:summary` e `verify:summary-ui` passaram. `verify:refactor`, `verify:deployment`, `verify:ui-theme`, `verify:rebrand` falham por condições legadas já conhecidas, sem mudança neste patch. Reaplicação do ZIP será registrada na entrega.

## Etapas que continuam pendentes e requisitos

1. **E07-B:** elaborar/validar contrato de snapshot SQLite com backup WAL consistente, ordem de carga de FKs, sequências, integridade referencial e reconciliação do destino. Um script de dry-run de importação para banco sintético somente após desenho e aprovações.
2. **Antes de E08:** revisar a falha potencial de pré-backup no fluxo preexistente de restauração; executar teste sintético sem restaurar dados reais. Avaliar segredos e dados sensíveis em backups históricos; a exclusão de `.env` em 8.4.1 não sanitiza os backups antigos.
3. **E08:** manutenção global e corte efetivo exigem autorização separada; migração ainda não implementada. **Não executar `npm run migrate` contra MariaDB**, nem copiar dados para `acerttapay_lab`.
4. **E09:** sessões, uploads, tarefas, webhooks, deduplicação, bloqueios e pareamento entre instâncias com janela administrativa de 30 minutos continuam no plano; sem endpoint de pareamento funcional nesta versão.
5. Alertas npm não auditados (21 no último `npm ci`, 2 críticos) exigem tratamento antes de promoção.

## Comando recomendado no Odroid — somente leitura

```bash
cd /opt/cartoes-jp-app
python3 scripts/mariadb-e07a-readonly-preflight.py \
  --source /opt/cartoes-jp-app/data/app.db \
  --output /tmp/acerttapay-e07a
```

A pasta de saída contém somente **contagens agregadas**; ainda assim, tratá-la como dado privado do Laboratório e não publicar no GitHub. Se retornar `E07A_BLOCKED`, não executar scripts de correção nem editar o banco: investigar o inventário primeiro.

**Estado:** E07-A implementada/testada localmente, aguardando execução/homologação no Odroid; SQLite operacional e MariaDB de destino intocados.
