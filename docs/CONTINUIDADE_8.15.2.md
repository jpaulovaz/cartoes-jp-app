# Continuidade AcerttaPay 8.15.2

- Fonte: ZIP consolidado 8.15.1 enviado pelo usuário, package e lock 8.15.1, 966 arquivos.
- Escopo aprovado: varredura e limpeza de arquivos antigos sem função no runtime, script
  reversível, preservação de testes e módulos sensíveis; nenhuma alteração financeira.
- Este pacote é incremental; listas de exclusão estão embutidas no script com SHA-256.
  O ZIP por si só não remove arquivos na cópia alvo. Execute o script (dry-run por padrão)
  na cópia Git, revise e registre exclusões. Git pull aplica exclusões depois do commit.
- Não remover `src/**`, `views/**`, CSS/JS/assets ativos de `public/**`, `server*.js`,
  migrations, `.env.example`, `env.minimal`, package-lock, configurações de PWA,
  testes críticos de finanças/Pluggy/compartilhamentos e segurança.
- Os scripts antigos de upgrade 7.0/8.0 ficam recuperáveis no Git e no ZIP histórico
  separado, não no runtime corrente. Não executar em banco 8.15.x.
- `scripts/verify-refactor.js`, `scripts/verify-deployment.js` e suites de UI mais antigas
  continham verificações fixadas em arquivos e versões anteriores; só as referências a
  arquivos efetivamente retirados foram eliminadas. Falhas restantes devem ser registradas,
  não ocultadas por mudanças de assert para passar.
- Não mexer nas 6 compras já recuperadas, na reconexão do Item ID, na política Pluggy,
  nas duplicidades nem em SQLite. A limpeza não exige migration, alteração .env ou cache PWA.
- Pendente: validação no checkout Git e homologação Desktop/Mobile/PWA se houver atualização
  visual posterior. Não afirmar instalação/homologação sem confirmação real.

- Metadados PWA: o PATCH 8.15.2 nao altera assets. `pwaAssetVersion` permanece 8.15.1;
  `tests/helpers/releaseMetadata.js` verifica a coerencia de package/lock e dos
  caches/URLs de assets independentemente da versao de release.
