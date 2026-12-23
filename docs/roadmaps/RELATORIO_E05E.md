# E05-E — Integração da dependência oficial MariaDB (8.3.14)

**Ambiente:** apenas Laboratório, branch `mariadb_implementar`. **Implementada e testada na montagem, NÃO instalada/homologada pelo usuário nesta versão.**

## Evidência e origem do lockfile

- Fonte fornecida pelo responsável: `AcerttaPay_E05E_NPM.tar.gz`, contendo somente `package.json` e `package-lock.json` criados por `npm install --package-lock-only --ignore-scripts --save-exact mariadb@3.5.6` no Odroid.
- Baseline: 8.3.13 reconstruída, versões de `package.json` e lockfile iguais e 11/11 arquivos do incremental 8.3.13 coincidentes.
- O pacote npm fornecido também contém versão 8.3.13 nos dois arquivos. As versões foram alinhadas para 8.3.14 nos manifestos e cache PWA, preservando os demais metadados npm.
- Comparação com o lockfile 8.3.13: **327 → 334** entradas de pacote; adicionadas `mariadb`, `@types/geojson`, `@types/node`, `denque`, `mariadb/node_modules/iconv-lite`, `mariadb/node_modules/lru-cache` e `undici-types`. Nenhuma entrada preexistente removida ou alterada, além da entrada raiz.
- Todas as sete novas entradas têm campos de versão, URL de resolução em `registry.npmjs.org` e `integrity` SHA-512. Não foi fabricada nenhuma entrada.

## Alterações de implementação

- `mariadb: 3.5.6` em `dependencies`, lockfile npm v3 coerente.
- Novo verificador somente local `scripts/verify-mariadb-e05e-dependency.js`, modos `--check` (offline) e `--installed` (após `npm ci`, sem abrir pool).
- Testes de regressão do verificador, incluindo versão exata, hashes de integridade, URLs de origem e engine SQLite como padrão.
- Atualização de README, plano mestre, notas de release e cache PWA.
- **Nenhuma** migration, alteração de dados, nova tabela, conexão automática, rota, financeiro, Pluggy ou troca de engine. Banco `acerttapay_lab` permanece intocado.

## Segurança npm — pendência explícita

O npm no Odroid reportou **21 vulnerabilidades**: 3 low, 4 moderate, 12 high, 2 critical. O log não contém nomes de pacotes, advisories ou cadeias de dependência; portanto **não é possível atribuir risco individual ou afirmar que foram introduzidas pelo MariaDB**. Não foram efetuados upgrades nem correções forçadas. Solicitar relatório `npm audit` do Laboratório para classificar exposição, urgência e plano de correção independente. Não promover a outras branches antes da revisão de segurança adequada.

## Critérios de aceite no Odroid

1. Publicar incremento, `git pull --ff-only origin mariadb_implementar`.
2. `node scripts/verify-mariadb-e05e-dependency.js --check` deve retornar `E05E_LOCKFILE_PASS`.
3. Em janela controlada, `npm ci` (sem `--ignore-scripts` porque o app usa driver SQLite nativo). Conferir compatibilidade Node e recompilação nativa, se ocorrer.
4. `node scripts/verify-mariadb-e05e-dependency.js --installed` deve retornar `E05E_LOCAL_DRIVER_PASS` com versão 3.5.6, sem criar pool.
5. Executar testes de persistência e notificações, conferir PM2 e navegação.
6. Somente se desejar confirmar o driver integrado com MariaDB real, reexecutar `scripts/mariadb-e05d-repository-parity.js --check` no scratch com as variáveis E05B, **agora sem `NODE_PATH`**; nunca no `acerttapay_lab`.
7. Executar `npm audit` para obter advisories. O comando pode retornar código não-zero devido às vulnerabilidades já reportadas; não misturá-lo com os testes funcionais e não executar `npm audit fix --force`.

**Rollback:** voltar à 8.3.13 e restaurar dependências da respectiva versão com `npm ci` durante janela do Laboratório, reiniciar apenas o PM2. Sem reversão SQL.

## Resultados da validação nesta montagem

- `node scripts/verify-mariadb-e05e-dependency.js --check`: `E05E_LOCKFILE_PASS` (aplicação 8.3.14, MariaDB 3.5.6, 334 entradas de pacote, 7 novas entradas validadas).
- Testes específicos E05-E: **11/11 aprovados**.
- Testes de persistência: **155 no total, 150 aprovados, 0 falhas, 5 ignorados** (driver `better-sqlite3` nativo ausente na montagem).
- Testes de notificações: **13/13 aprovados**.
- Suíte geral: **1.265 testes, 1.070 aprovados, 189 falhas e 6 ignorados**. Não aprovada. Comparação nominal das 189 falhas com o log disponível da 8.3.13 demonstrou **os mesmos 189 casos**, sem falhas adicionais identificadas.
- `verify:summary` e `verify:summary-ui` passaram. `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand` falharam também na baseline 8.3.13 por expectativas antigas de código/assets; os scripts não foram modificados para forçar aprovação.
- `npm ci` e `--installed` **não executados nesta montagem**, pois não há acesso verificado ao registry para as dependências npm; dependência instalada e integração real dependem do ensaio no Odroid.

## Complemento pós-instalação — PATCH 8.3.15

O usuário aplicou a 8.3.14 no Odroid, validou `E05E_LOCKFILE_PASS` e concluiu `npm ci` (328 pacotes instalados). O PM2 iniciou a versão 8.3.14. O modo `--installed` e um dos 155 testes de persistência falharam com `Cannot find module '/opt/cartoes-jp-app/node_modules/mariadb'`, embora o próprio teste tenha constatado a existência de `node_modules/mariadb/package.json` (seguindo o ramo de pacote presente). Outros 154/155 testes e 13/13 de notificações passaram.

**Causa comprovada:** o `mariadb@3.5.6` usa `exports` condicionais e não possui campo `main`; `require()` direto da pasta não seleciona a entrada CommonJS `dist/promise.cjs`. A correção 8.3.15 usa `createRequire()` contextualizado no repositório e `require('mariadb')`, conferindo que a resolução se encontra sob o diretório instalado localmente. Testes adicionais reproduzem um pacote com `exports` e sem `main`, além da ausência do driver local.

A 8.3.15 não altera dependências, driver, tabelas, migrations, dados financeiros ou modo de conexão. O ensaio real `--installed` no Odroid permanece pendente.
