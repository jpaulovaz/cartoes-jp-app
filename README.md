# AcerttaPay — 8.15.2

Aplicativo financeiro em **Node.js, Express, EJS, SQLite e PWA**, com cartões, competências,
compras, parcelas, despesas e recebimentos, distribuições por pessoa e integração Pluggy/Open Finance.

**Situação:** 8.15.2 é um PATCH de higiene do repositório, destinado à Pré-Produção.
A versão 8.15.1 é a baseline consolidada deste pacote. Nenhum deploy ou homologação é presumido.
Não há alterações de regras financeiras, imports, migrations, schema, endpoints, ativos PWA ou dependências npm.

## Arquitetura

- `server.js` e `server.runtime.js`: bootstrap e composição do runtime existente.
- `src/routes/`: contratos HTTP; `src/controllers/`: handlers.
- `src/services/`: regras financeiras e orquestração; `src/repositories/`: SQLite.
- `src/pluggy/`, `src/sharing/` e `src/bank-accounts/`: fluxos especializados.
- `views/` + `public/`: interfaces Desktop/Mobile/PWA, estilos e assets.
- `scripts/migrate.js`: trilha oficial de migrations.
- `tests/`: regressões mantidas no Git, sobretudo finanças, Pluggy, rateios, segurança e fluxos atuais.
- `docs/`: documentação operacional, continuidade e notas recentes.

**Contratos:** fechamento (`close_day`) e vencimento (`due_day`) são dias do mês; competência,
pagamentos, parcelas, centavos e rateios são calculados pelo backend. Mudanças em meses fechados
exigem respeito aos bloqueios existentes. IDs Pluggy locais/remotos e decisões de duplicidade
exigem rastreabilidade. Não deduplicar compras somente por igualdade de descrição/valor.

## Instalação nova

Requisitos: Node.js compatível com `better-sqlite3`, npm, SQLite e acesso aos provedores
configurados. Recomenda-se Node.js 20 LTS ou superior compatível com as dependências.

```bash
npm ci
cp .env.example .env
# Preencha .env fora do Git com segredos próprios e seguros.
npm run migrate
npm start
```

Consulte [instalação completa](docs/deployment/FULL_INSTALL.md) e `.env.example` para
configuração inicial, autenticação, diretórios e permissões. Nunca versionar `.env`, bancos,
uploads, sessões, segredos, WAL/SHM ou backups reais.

## Atualização na Pré-Produção

1. Aplicar o PATCH 8.15.2 sobre **8.15.1**, revisar o diff e executar em cópia limpa.
2. Na cópia Git, executar `python3 scripts/cleanup-repository-8.15.2.py` (dry-run padrão);
   revisar a lista e então `python3 scripts/cleanup-repository-8.15.2.py --execute --confirm LIMPAR_8_15_2`.
   O script cria uma cópia dos arquivos retirados em `data/backups/repository-cleanup-v8152/`.
3. Conferir `git status`, fazer commit das inclusões, alterações e remoções e publicar na branch
   `desenvolvimento`. Com Git, o `git pull` no servidor aplica também as exclusões versionadas.
4. No servidor: `git pull --ff-only`, `sh scripts/install-preprod-8.15.2.sh --dry-run` e,
   após revisar o resultado, `sh scripts/install-preprod-8.15.2.sh --execute`.
5. Conferir `pm2 describe acerttapay` e as rotas principais. Não há migration, `npm ci`, `.env`
   ou limpeza de cache PWA nesta atualização: os arquivos servidos pelo navegador não mudaram.
   Por isso `package.json` usa `pwaAssetVersion: 8.15.1` nesta versao 8.15.2;
   os testes validam a revisao real dos assets sem exigir que ela seja igual ao PATCH.

Leia [procedimento de upgrade](docs/deployment/PREPROD_UPGRADE.md),
[notas 8.15.2](docs/releases/8.15.2.md) e [continuidade](docs/CONTINUIDADE_8.15.2.md).
O instalador da 8.15.1 foi mantido apenas para referência e rollback de código.

## Testes e verificações

```bash
npm test
npm run verify:refactor
npm run verify:deployment
npm run verify:ui-theme
npm run verify:summary
npm run verify:summary-ui
node --test tests/deployment/v8-15-2-repo-cleanup.test.js
```

O nome de versão em um teste **não torna o teste descartável**: a suíte mantém regressões
financeiras, Open Finance, segurança, distribuição, notificações e interfaces recentes.
Somente testes antigos de interface e asserts ligados exclusivamente à documentação histórica
foram aposentados nesta atualização. Existe um ZIP histórico separado com os arquivos retirados.

Os verificadores legados anteriores a 8.15.2 já continham expectativas obsoletas e podem
apresentar falhas preexistentes: registrar resultados, **não** alterar asserts financeiros para
forçar testes verdes. Teste automatizado não substitui homologação visual Desktop/Mobile/PWA.

## Operação e segurança

- **Ambientes:** Pré-Produção para validação; Produção somente após homologação. Laboratório
  não é baseline. SQLite permanece o backend de referência.
- **Backup:** antes de ações financeiras destrutivas, usar snapshot SQLite consistente em WAL;
  validar integridade e plano de rollback. A limpeza 8.15.2 atua **somente em arquivos de código
  e documentação enumerados**, sem abrir o banco, migrar ou editar transações.
- **Restauro de arquivos:** reverter commit via Git ou recuperar da cópia ZIP criada pelo
  script, antes de reiniciar o processo. Nunca restaurar um backup inteiro do banco para
  reverter esta limpeza: o banco não foi alterado.
- **Pluggy:** reconexões e importações dependem do vínculo por cartão local e da política do
  usuário; não reativar consultas automaticamente nem apagar histórico financeiro.
- **Assets:** imagens e CSS/JS usados pelo aplicativo (inclusive a imagem da Acertta) foram
  preservados, assim como ícones, manifest, service worker e PDFs públicos em uso.

## Histórico

Notas recentes: [`docs/releases/`](docs/releases/). Releases, instaladores e testes mais
antigos continuam recuperáveis pelo histórico Git e pelo ZIP histórico fornecido na limpeza
8.15.2; não são necessários para executar o app. Não executar scripts de migração ou remoção
anteriores sem avaliar a versão e os dados da instalação atual.
