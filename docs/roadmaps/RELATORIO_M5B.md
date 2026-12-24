# M5-B — Dois wizards separados e auditoria de defasagem identificável

## Fonte da verdade / status

- **Baseline comprovada pelo operador:** 8.14.0, commit `deb1c95`, branch `mariadb_implementar`, `/downloads/acerttapay-recuperado`, PM2 em SQLite. 645/645 persistência e 13/13 notificações aprovados no Odroid.
- **8.15.0 é candidata implementada localmente, ainda não instalada, publicada ou homologada.** Reconstruída a partir do código 8.11.0 consolidado mais incrementais aprovados 8.12.0/8.13.0/8.14.0. Confirmar versão e lockfile na reaplicação.

## Decisão do operador: duas experiências, não três modos no mesmo admin

1. **Primeira instalação em `/setup`**, apenas quando o aplicativo ainda não tiver configuração/usuários: escolher SQLite, MariaDB novo, ou conectar o nó a uma instância MariaDB existente. Não há importação de dados, pois a instalação é nova. No estágio atual, somente o ramo SQLite tem runtime plenamente implementado; o POST rejeita **antes de qualquer persistência** os outros ramos, sem fallback silencioso para SQLite. Painéis dos outros modos explicam SQL administrativo externo, TLS, autorização de pareamento e pendências para habilitar.
2. **Instalação existente em `/admin?section=database`:** somente wizard SQLite → MariaDB. Painel externo mostra SQLite ativo, conexão preparada e alertas, **sem campos editáveis**. Todos os parâmetros (host, porta, banco, usuário, senha e CA) ficam na etapa 3 do wizard; rotas POST exigem marcador do fluxo, administrador designado, CSRF, confirmação adicional, limite de tentativas e cofre criptografado.
3. **SQL administrativo não executado pelo aplicativo.** O wizard apresenta manual com CREATE DATABASE, opção de CREATE USER dedicado e GRANTs revisáveis; o operador executa separadamente. Conexão salva não ativa motor ou copia dados.

## Contrato revisto de conexão a instância MariaDB existente

A opção de `/setup` **não é criação de novo banco nem novo administrador**: pede URL HTTPS da instância existente, exige que o administrador da origem tenha ativado uma **janela de pareamento de 30 minutos** em `/admin`, abre **login da origem + consentimento administrativo explícito**, recebe entre servidores somente configuração necessária e liga o segundo nó ao **mesmo MariaDB**. Sem autorização válida, rejeitar. O controle é desligado por padrão, expira automaticamente, desliga após pareamento e não aparece como wizard de migração. `/setup` SQLite/MariaDB novos exigem dados completos de Google e primeiro administrador. Testar sessão, uploads, jobs, webhooks, segredo e failover antes de prometer espelhamento. **Implementação: pendente/bloqueada; contrato aprovado**. Fonte: [`CONTRATO_WIZARDS_E_PAREAMENTO.md`](./CONTRATO_WIZARDS_E_PAREAMENTO.md).

## Auditoria de staging

A M5-A mostrou 93 tabelas e 48.562 linhas de cada lado, 0 divergências de contagem e diferença de conteúdo. O relatório antigo tinha `comparedRows:0` mesmo após ler tabelas, porque não informava progresso parcial ao capturar o erro. M5-B agrega `comparedTables`, `comparedRows` de tabelas **totalmente reconciliadas** e `firstDifferentTable` proveniente exclusivamente do catálogo permitido; não publica valores, IDs, hashes de registros ou SQL. `countDriftTableNames` fica limitado a dez nomes de tabelas do catálogo. Sempre é SELECT/SHOW; nenhum reprocessamento ou carga M4.

## Verificações / limites

- Tests dirigidos e persistência, notificações, suíte geral e verificadores devem ser executados/revistos após montagem; números constam em `docs/releases/8.15.0.md`.
- Sem migration, `npm install`, alteração de `.env`, API Pluggy, DDL, upload de bancos/snapshots, mudança do engine ou reinício do PM2 para validar a candidata isolada.
- Não anunciar MariaDB inicial, multi-instância ou migração concluídos: server.runtime.js e módulos financeiros/Pluggy/agendamentos ainda têm operações SQLite síncronas. Corte só após portar runtime, bloquear escritas, backup restaurável, snapshot atualizado, reconciliação, sessões/jobs/arquivos distribuídos e rollback homologado.
- Ao mudar de chat, solicitar o **ZIP completo consolidado mais atual**, confirmar `package.json`/lockfile/commit, ler este relatório e plano. Um incremental isolado não é baseline.
