# AcerttaPay + MariaDB — E02-B (8.3.2)

**Ambiente:** exclusivamente Laboratorio, branch `mariadb_implementar`.
**Baseline:** pacote completo AcerttaPay 8.3.0 + PATCH E02-A 8.3.1 (reaplicado).
**Versao resultante:** 8.3.2. **Estado:** implementado e testado localmente; aguardando instalacao e homologacao no Odroid.

## Gate anterior E02-A

O usuario executou `node --test tests/persistence/*.test.js` no Odroid N2:
10/10 aprovados, zero falhas e zero ignorados, incluindo `better-sqlite3` real.
`pm2 status` exibiu 8.3.1 online apos 88 s, `git status --short` sem alteracoes;
a navegacao foi homologada pelo usuario. Uma excecao `ERR_HTTP_HEADERS_SENT`
existia no historico do PM2, mas a linha citada ja nao corresponde a um
`res.redirect` na 8.3.0/8.3.1; por nao haver timestamp no trecho, sua origem
nao foi atribuida a E02-A. Reavaliar separadamente caso se repita.

## Alteracoes E02-B

- `src/repositories/notifications.repository.js`: primeira consulta **real**
  de repository ligada a `src/persistence`: busca de notificacao pelo `href`
  **e `user_id`**, mais recente primeiro. Somente SELECT.
- `server.runtime.js`: injeta `createPersistence({ connection: db })` no
  registro das rotas de notificacoes. O adaptador nao abre outro banco.
- `src/services/notifications.service.js`: cria `openLegacyNotificationAsync`
  somente para este caminho; preserva a API sincrona anterior, restricoes de
  links e decisao de marcar lido no fluxo existente.
- `src/controllers/notifications.controller.js`: aguarda a consulta na rota
  `/notifications/legacy/open` e trata rejeicoes, sem resposta dupla em
  Express 4. Nenhuma alteracao de outros endpoints.
- `src/persistence/TRANSACTIONS.md`: contrato de transacoes futuras,
  expressamente NAO implementado para nao confirmar transacoes `better-sqlite3`
  antes de Promises/awaits.
- `tests/persistence/e02b-notifications.test.js`: integracao com SQLite
  sintetico, verificando isolamento, links maliciosos, desconhecidos, ordem,
  nao-escrita e erros. Regressao sincrona mantida.
- `public/sw.js`: nomes dos caches atualizados para 8.3.2 (a 8.3.1 usava
  nomes 8.3.0). Sem alterar arquivos visuais ou recursos precacheados.
- `package.json`/lockfile, README e plano de continuidade atualizados.

## Escopo inalterado

O banco operacional permanece SQLite. Nao houve DDL, migration ou alteracao de
schema, regra financeira, importacao, categoria, PIN, Pluggy, backup, sessoes,
schedulers ou arquivos de dados. O MariaDB nao esta habilitado, nenhuma tabela
foi criada nele, nenhum dado foi transferido.

## Testes e homologacao — resultados da execucao local

| Escopo | Total | Aprovados | Falhas | Ignorados |
|---|---:|---:|---:|---:|
| Direcionados persistencia E02-A+B e notificacoes | 32 | **30** | **0** | 2 |
| Suite geral — baseline 8.3.1 limpa | 1.120 | 918 | 200 | 2 |
| Suite geral — 8.3.2 E02-B | 1.129 | 937 | 189 | 3 |

O comparativo dos **nomes normalizados dos testes que falharam** mostra **zero falhas novas** e 11 falhas antigas que deixaram de ocorrer depois do alinhamento dos identificadores do cache PWA. A suite geral continua com 189 falhas historicas e **nao pode ser declarada aprovada**. O teste nativo E02-A e o novo E02-B ficaram ignorados **apenas neste ambiente**, por ausencia de `better-sqlite3`; ambos devem executar no Odroid.

Verificadores executados: `verify:summary` e `verify:summary-ui` aprovados;
`verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand`
falharam com verificacoes historicas de arquivos legados/expectativas de design.
Sintaxe `node --check` dos quatro arquivos JavaScript operacionais alterados
aprovada. Sem teste integrado de navegador autenticado neste ambiente.

### Validacao no Odroid N2

```bash
cd /opt/cartoes-jp-app
git branch --show-current
node --test tests/persistence/*.test.js
node --test tests/notifications/v8-0-66-contextual-navigation.test.js tests/notifications/v8-0-75-notification-delete.test.js
pm2 status
pm2 logs acerttapay --lines 30 --nostream
git status --short
```

No navegador do Laboratorio, autenticar, testar notificacoes comuns e,
se houver um aviso legado de teste, abri-lo; nao criar avisos financeiros
artificiais no SQLite operacional apenas para testar esse caminho.

**Rollback:** preferencialmente `git revert` do commit E02-B na branch de Laboratorio (revisar o diff antes de aplicar) ou restaurar uma copia limpa 8.3.0 + incremental 8.3.1. **Nao basta sobrepor o ZIP 8.3.1 na arvore 8.3.2**, pois arquivos alterados somente pela 8.3.2 nao seriam revertidos. Reiniciar PM2 e reabrir PWA. Nenhuma reversao de banco necessaria.

**Proxima fase proposta:** E02-C, design/implementacao cuidadosa de limites
transacionais e migracao de mais um SELECT real antes de converter escritas.
Exige revisao e aprovacao do escopo antes de operacoes sensiveis.
