# E07-B — Planejamento de carga e snapshot SQLite privado

**Versão:** 8.4.3, branch `mariadb_implementar`. **Baseline:** 8.4.2 conferida por package/lockfile e incremental 10/10. **Pré-requisito homologado:** E07-A no Odroid com 193/193 persistência + 13/13 notificações; relatório `E07A_PASS`, sem bloqueios, 93 tabelas, 1.016 colunas, 47.788 registros, 85 FKs, 191 índices, 3 triggers e valores `_cents` íntegros.

## Implementação

1. `scripts/mariadb-e07b-transfer-plan.py` só lê JSON do inventário E07-A e snapshot **estático** de esquema do repositório. Confere versão/referência, contagens e campos de integridade; rejeita inventário com bloqueios ou diferenças. Ordena tabelas topologicamente por chaves estrangeiras para carregamento futuro; acusa ciclos e autorrelacionamentos. Em 8.4.2, o plano calculado tem 93 tabelas/85 FKs e 0 ciclos. Gera `E07B_Planejamento_Readonly.json` e `E07B_Resumo.md`, sem dados de linhas nem segredos.
2. `scripts/mariadb-e07b-snapshot.py` **não executa por padrão**. Exige `--acknowledge-private-lab-backup`, caminhos absolutos, destino inédito fora do repositório, pasta privada do usuário (0700) e arquivo 0600. Abre a origem por URI SQLite `mode=ro`, usa `sqlite3.Connection.backup()` para registrar dados confirmados inclusive em WAL, em arquivo temporário privado. Valida a cópia usando E07-A e só depois publica o arquivo com link atômico sem substituir existentes. Em caso de falha descarta apenas o temporário criado pelo script. Não acessa MariaDB.
3. Uma cópia de SQLite **contém todos os dados e credenciais da origem**; backups `.env` antigos também são sensíveis. Não enviar snapshot ao chat, e-mail ou Git; não reproduzir dados em relatórios. O script do snapshot protege o destino, mas não substitui controles de backup criptografado, armazenamento e descarte seguro. Ele não copia sessões/arquivos externos nem produz backup de recuperação completo do aplicativo.
4. Ordem de tabelas não basta para garantir equivalência da migração: respeitar IDs/seqs, BLOB, UTF-8/collations, valores monetários inteiros, históricos fechados, categorias, projeções de compartilhamentos, Pluggy, triggers, migrações e chaves de segurança. `FOREIGN_KEY_CHECKS=0` não é usado nem recomendado como atalho; testar estratégia com dados sintéticos antes da primeira transferência.
5. Em E08, bloquear writers, webhooks/jobs e dispositivos ativos antes do snapshot definitivo e manter backup recuperável. Um snapshot feito com o app ativo pode ficar defasado após novas transações. **Não há migração, corte, manutenção global ou DDL nesta versão.**

## Comandos seguros para o Odroid

### Planejamento — apenas relatório, sem conexão SQLite ou MariaDB

```bash
cd /opt/cartoes-jp-app
PYTHONDONTWRITEBYTECODE=1 python3 scripts/mariadb-e07b-transfer-plan.py \
  --inventory /tmp/acerttapay-e07a/E07A_Inventario_Readonly.json \
  --output /tmp/acerttapay-e07b-plan
```

Esperado `E07B_PLAN_PASS tables=93 rows=47788 ordered=93 cycles=0`; o total de registros é da coleta E07-A, pode variar em auditorias posteriores. A saída contém apenas metadados.

### Snapshot opcional — NÃO necessário para aprovar o plano

Crie uma pasta 0700 fora do Git **se desejar** uma cópia integral para ensaio no Laboratório. Nunca envie ou publique o arquivo:

```bash
mkdir -p "$HOME/.local/share/acerttapay-lab/e07b-snapshots"
chmod 700 "$HOME/.local/share/acerttapay-lab/e07b-snapshots"
PYTHONDONTWRITEBYTECODE=1 python3 scripts/mariadb-e07b-snapshot.py \
  --source /opt/cartoes-jp-app/data/app.db \
  --destination "$HOME/.local/share/acerttapay-lab/e07b-snapshots/E07B_LAB_snapshot.sqlite" \
  --acknowledge-private-lab-backup
```

O destino deve estar ausente; o programa não substitui snapshots preexistentes. O SQLite **não** entra em manutenção e nenhum dado é enviado ao MariaDB. A opção de cópia não é necessária para validar E07-B; testar primeiro o planejamento e as regressões.

## Testes e estado

As regressões sintéticas E07-B cobrem bloqueios de esquema, ciclos, metadados, privacidade, symlinks, diretórios públicos, destinos preexistentes, cópia de WAL confirmado e recusa de publicar cópia com FK violada. Testes reais no MariaDB, plano de loader, verificação de dados, restauração de segurança e operação multi-instância permanecem pendentes.

**Testes na montagem 8.4.3:** 15/15 casos novos E07-B passaram; seleção dirigida 208 persistência (203 aprovados, 5 ignorados pela ausência do driver SQLite nativo, 0 falhas) + 13/13 notificações; verificadores `verify:summary` e `verify:summary-ui` passaram, os de refatoração, implantação, tema e rebrand continuam com falhas legadas. A suíte geral foi iniciada e interrompida pelo limite de execução após 385 casos exibidos, sem resultado conclusivo; **não foi homologada**. A reaplicação do incremental sobre baseline 8.4.2 limpa será conferida no empacotamento.

**Estado:** E07-B implementada/testada localmente, aguardando ensaio no Odroid; E07-A homologada. Nenhuma transferência real de dados, nenhuma alteração em `acerttapay_lab`.
