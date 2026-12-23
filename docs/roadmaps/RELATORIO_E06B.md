# E06-B — Backup seguro e inspeção estrutural MariaDB (AcerttaPay 8.4.1)

**Situação:** implementada no pacote incremental 8.4.1, para validação no Laboratório. Não instalada/homologada no Odroid no momento da entrega. Branch `mariadb_implementar`. Baseline 8.4.0 confirmada por versão e 23/23 arquivos do incremental anterior.

## Evidências de entrada

- E06-A instalada na 8.4.0, 170/170 testes persistência + 13/13 notificações no Odroid, PM2 online imediatamente após o restart.
- Administrador da instalação ID 1 confirmado; os IDs 1 e 2 são contas distintas. Credenciais administrativas foram configuradas no Lab.
- Usuário confirmou **salvamento** e **teste de TLS** no navegador: `Conexão MariaDB validada com TLS (11.8.9-MariaDB)`. É uma prova de conectividade, não de compatibilidade ou migração.
- `acerttapay_lab` permanece banco de destino ainda sem migração; SQLite `data/app.db` é o banco operacional.

## Mudanças funcionais

1. `server.runtime.js` deixa de copiar `.env` ao criar backups; `src/security/backupFilePolicy.js` contém uma *allowlist* explícita `data/app.db` e arquivos `sessions.sqlite*` conhecidos, validada antes de montar o ZIP. Outras entradas são recusadas.
2. A restauração mantém suporte a backups legados `acerttapay-backup-v1`, mas **nunca** substitui o `.env` atual, mesmo que o ZIP antigo contenha `files/.env`. A lista de arquivos restauráveis de SQLite e sessões foi preservada, mas **não houve teste de restauração** nem mudança do fluxo destrutivo preexistente. A revisão local identificou um potencial bloqueio anterior no backup de segurança de pré-restauração (ver pendências). Backup anterior à 8.4.1 pode conter `.env`: precisa ser considerado sensível e tratado separadamente; não houve limpeza automática, rotação nem exclusão de backups.
3. `POST /admin/database/mariadb/compatibility`: exige sessão autenticada, administrador designado, CSRF, código de confirmação e limite de tentativas. Utiliza a configuração **salva**, TLS obrigatório, SELECT/SHOW e `information_schema`; fecha pool. Verifica 93 tabelas e nomes, 1.018 colunas, 85 FKs, 38 CHECK, três triggers e collations `utf8mb4_nopad_bin`. Relata vazio/candidato/divergente; não executa `CREATE`, `ALTER`, `INSERT`, DML ou migração. **Não comprova equivalência financeira integral.** A visibilidade de triggers e constraints depende das permissões da conta, podendo indicar estrutura incompleta sem provar ausência de objetos.
4. UI adiciona **Verificar estrutura** na área de Banco, somente quando há configuração salva. Em Mobile/PWA, botões têm largura integral. Retornos são mensagens genéricas de domínio, sem expor senha, chave, host ou SQL.

## Arquitetura aprovada para wizard/pareamento (não implementada)

- Wizard na instalação terá escolhas: SQLite novo; MariaDB novo/direto ou migração posterior via admin; ingressar em uma instalação MariaDB existente por URL.
- A instância de origem deverá permitir pareamento **somente se** administrador autenticado o habilitar explicitamente. Desligado por padrão; janela absoluta de 30 minutos; expiração automática do lado servidor, mesmo sem acesso ao painel; botão de desativação manual. Após expirar, recusará emissão/resgate de solicitações.
- O novo servidor provará posse da solicitação com desafio, autorização curta de uso único e troca de segredos somente entre servidores em canal criptografado verificado, jamais via URL, HTML, localStorage ou navegador. O administrador faz login na origem; a nova instância recebe configuração segura para conexão **direta** ao mesmo MariaDB.
- E09 exige sessões comuns, uploads compartilhados, coordenação de tarefas, locks e deduplicação durável. Até lá, **nenhum pareamento operacional é oferecido**. Nenhuma ampliação silenciosa de autorização.

## Instalação / rollback / limites

- Aplicar PATCH 8.4.1 somente na baseline 8.4.0 do Laboratório. Sem npm ci (dependências sem mudança), migrations, alteração `.env` ou DDL MariaDB. Reiniciar PM2 e reabrir PWA.
- Confirmar novos backups **não** contendo `files/.env` e que backups antigos não restauram `.env` atual, somente em ensaio isolado/autorizado de restauração. **Não executar restauração real como teste** em banco ativo.
- A primeira verificação de estrutura em `acerttapay_lab` deve retornar banco vazio se esse esquema ainda tiver 0 tabelas. Banco descartável `acerttapay_e04c_scratch` com 93 tabelas é referência validada anteriormente; **não substituir o destino configurado nem alterar esquema** para forçar verde.
- Rollback 8.4.1 → 8.4.0 por código/PM2, **sem dados de banco para reverter**. Atenção: rollback reintroduz a inclusão/restauração de `.env` na rotina de backup; suspenda backups antigos em caso de rollback até reaplicar a proteção.
- Validar sem navegador automatizado conectado: testes de código não substituem homologação visual e funcional real.

## Alerta adicional encontrado na revisão (não corrigido neste escopo)

`restoreServerBackupFromZip()` define `backupRestoreRunning = true` e então chama `createServerBackup({ triggerKind: 'before_restore' })`. O início de `createServerBackup()` recusa chamadas enquanto `backupRestoreRunning` estiver ativo. Isso sugere que a restauração existente pode falhar antes de gravar dados, independentemente da mudança do `.env`. **Não foi realizado ensaio destrutivo, nem alterado esse contrato preexistente.** Precisa de correção isolada e teste sintético de restauração/backup de segurança **antes de E07/E08**, com autorização específica para qualquer restauração real.

## Pendências bloqueantes antes de E07/E08

- Auditoria dos 21 alertas npm (2 críticos) e da rotina de backup legado; gestão de credenciais/chaves separada de arquivos e cópias de infraestrutura.
- Contrato de migração completa SQLite→MariaDB (tabelas, índices, triggers, collation, usuários, centavos, sessões e arquivos), dry-run, reconciliação, manutenção e rollback antes do corte.
- Implementar de verdade wizard dos três modos e pareamento 30 minutos; **nada disso fica habilitado neste pacote**.

## Verificações executadas na montagem

- Baseline 8.4.0: package/lockfile iguais; 23/23 arquivos do incremental E06-A correspondem à árvore completa verificada.
- Persistência: **180 testes / 175 aprovados / 0 falhas / 5 ignorados** por ausência do driver SQLite nativo nesta montagem. Os dez casos novos E06-B passaram.
- Notificações: **13/13 aprovados**, nenhuma falha/ignorado.
- `node --check` dos arquivos JS alterados: aprovado; `verify-mariadb-e05e-dependency.js --check`: aprovado para driver `mariadb@3.5.6` e versão 8.4.1, sem carregar driver.
- `verify:summary` e `verify:summary-ui` passaram; `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand` falharam por verificações históricas de versões/assets/módulos descontinuados não tratadas aqui.
- Suíte geral executada com runner sequencial, mas **não concluiu** no limite de 150s: 400 casos tinham sido percorridos antes da interrupção. Não há totais completos nem comparação nominal integral nesta entrega; **suíte geral não aprovada**.
- Sem dependência npm nova, migrations ou alteração de banco em montagem. Sem teste visual em navegador real nem conexão real ao MariaDB desta instalação, a validar no Odroid.
