# AcerttaPay — 8.16.1

Aplicativo financeiro Node.js, Express, EJS, SQLite e PWA. **Versão 8.16.1** corrige a interpretação de transações Pluggy com horário artificial
`00:00:00Z`, preservando o dia bancário sem exceções por instituição. Outros instantes
continuam convertidos para São Paulo. A versão 8.16.0 havia ampliado as variáveis
da Central de Mensagens, mantendo os 60 modelos e os nomes personalizados.

**Base:** 8.16.0 (após a limpeza 8.15.2). Pré-Produção até homologação explícita.
Sem alteração de centavos, regras de competência, schema SQLite ou dependências npm.

### Pluggy — data bancária sem horário (8.16.1)

- Quando a data/hora de origem for exatamente `00:00:00Z`, preservar o dia informado.
- Demais horários UTC seguem a conversão `America/Sao_Paulo`, inclusive `00:00:00.001Z`.
- Importações novas usam a regra. Compras já importadas com dia anterior **não são corrigidas
  automaticamente** por esta versão; serão auditadas e tratadas em etapa separada.
- O ZIP 8.16.1 não altera assets PWA. `pwaAssetVersion` permanece 8.16.0.
- Ver [notas 8.16.1](docs/releases/8.16.1.md) e [continuidade 8.16.1](docs/CONTINUIDADE_8.16.1.md).

### Central de Mensagens — variáveis e CSV

- A coluna `Variáveis` do CSV exportado sempre representa o catálogo **da versão instalada**,
  nunca a lista de um arquivo previamente importado. Importar CSV só edita título/texto;
  a lista permitida é controlada pelo código.
- Ao editar um modelo, escolha uma variável disponível para inseri-la no campo ativo.
  Valores que não forem garantidos em todo evento são opcionais e podem estar vazios.
- Em mensagens agrupadas por várias contas/cartões, `{cartao}` só é definido quando
  **todas** as transações pertencem ao mesmo cartão local. `{cartoes}` pode mostrar uma lista
  quando todos estão identificados. Não deduzir vínculo apenas pelo final bancário.
- Para omitir um trecho cuja variável esteja vazia use `[Cartão: {cartao}]`.
- Títulos e textos personalizados existentes são preservados, assim como o histórico.
- Variáveis não reconhecidas são recusadas em novas edições e importações. Modelos já
  salvos permanecem preservados; exportações não alteram sua redação.
- As mensagens antigas já gravadas na Central de Notificações não são reescritas.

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

## Atualização na Pré-Produção — 8.16.1

1. Aplicar o ZIP incremental sobre **8.16.0**, conferir diff e versões `package.json`/lockfile;
   commit/push na branch `desenvolvimento`.
2. No servidor, após confirmar que não há sincronização/reconexão em andamento:

```bash
cd /opt/cartoes-jp-app
git pull --ff-only
sh scripts/install-preprod-8.16.1.sh --dry-run
sh scripts/install-preprod-8.16.1.sh --execute
```

O instalador verifica versão, sintaxe e regressões de data, faz backup SQLite consistente
em WAL e reinicia o PM2. Não há migration, `npm ci`, mudança de `.env` nem cache PWA novo.
Para atualizar o catálogo de mensagens, ver [notas 8.16.0](docs/releases/8.16.0.md).

## Testes e verificações

```bash
npm test
npm run verify:refactor
npm run verify:deployment
npm run verify:ui-theme
npm run verify:summary
npm run verify:summary-ui
node --test tests/deployment/v8-15-2-repo-cleanup.test.js
node --test tests/messages/v8-16-0-message-variables.test.js
node --test tests/pluggy/v8-16-1-date-normalization.test.js
node --test tests/pluggy/l4-finance.test.js tests/pluggy/l5-sync.test.js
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
