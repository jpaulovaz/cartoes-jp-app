# M5-A — Pré-corte MariaDB: auditoria de defasagem e assistente técnico

## Fonte de verdade e status

- **8.13.0 instalada no Laboratório**, commit `f6f9e79`, com 93 tabelas e 48.562 registros carregados e reconciliados no schema M4 permanente isolado. SQLite ainda é o motor do PM2.
- **8.14.0 implementada nesta candidata, não instalada nem homologada no Odroid.** Baseline reconstruída do ZIP completo 8.11.0, seguida dos incrementais aprovados 8.12.0 e 8.13.0; 956 arquivos versionados idênticos (excluindo `env.minimal`, que contém configuração privada e não integra a entrega).

## Nova verificação operacional (somente leitura)

A carga M4 validou o snapshot no instante da exportação. O SQLite operacional continua ativo e pode ter mudado desde então. Antes de qualquer corte deve ser feita uma **nova cópia WAL-consistente**, criada por `scripts/mariadb-e07b-snapshot.py` em pasta privada 0700 fora do Git, seguida por inventário e plano E07-B.

`node scripts/mariadb-m5-readiness.js --compare-stage --source ... --plan ...` usa os mesmos guardas de caminho, banco **exatamente `acerttapay_m4_stage`**, TLS com verificação e catálogos da M4. Executa apenas SELECT/SHOW, compara 93 contagens e, se iguais, todos os 48 mil+ registros em lotes com tipos, PK e conteúdo exatos, mais 56 tabelas de AUTO_INCREMENT. Nunca emite valores ou hashes sensíveis em log. Não altera o stage, não executa migrations, não cria locks nem muda o motor.

- `M5_STAGE_PARITY_READONLY_PASS`: a cópia atual coincide com o stage **no instante do snapshot**; **não autoriza cutover**, pois pode haver escritas novas depois do snapshot.
- `M5_STAGE_STALE`: dados divergentes por contagem ou conteúdo. **Não repetir `--apply-stage`** da M4, não apagar o stage e não iniciar o runtime MariaDB. Preparar transferência final em destino isolado/reconciliação após manutenção, com autorização específica.
- `M5_FAIL`: estrutura, TLS, origem ou leitura falhou — não presumir que stage está atualizado. Diagnóstico sanitizado.

## Wizard administrativo

- Disponível na área técnica existente em `/admin?section=database` **somente para o administrador de instalação designado**, aproveitando a proteção atual.
- Quatro telas instrucionais, três modos: instalação nova, pareamento de instância limpa a MariaDB existente, migração SQLite/MariaDB.
- Demonstra SQL de referência para execução **manual e externa**, incluindo banco, opção de usuário dedicado, privilégios mínimos e CA/TLS. Reutiliza o formulário atual e sua confirmação administrativa para salvar/testar credenciais.
- **Não há endpoint novo de DDL, grants, ativação de motor, pareamento ou importação.** Não oferece botão falso de migração concluída. A equivalência do runtime/multi-instância ainda não está implementada.

## Bloqueios para o marco final

- Migrar runtime Express/EJS completo, Controllers/Services/Repositories, Pluggy e agendamentos da persistência síncrona SQLite para as interfaces assíncronas MariaDB.
- Autorizar manutenção pré-bootstrap, congelar todas as escritas/webhooks/jobs, backup externo consistente, migração FINAL, reconciliação com o snapshot pós-freeze e rollback testado.
- Sessões compartilhadas, uploads, credenciais, notificações, idempotência e controles de concurrency multi-instância; validação mobile/PWA e jornada financeira completa antes do cutover.
- Revisar 181 falhas históricas da suíte geral; não afirmar homologação integral por aprovação dos testes dirigidos.

## Segurança e reversibilidade

Nenhuma migração destrutiva, SQL administrativo remoto, sincronização real, alteração de `.env`, cache sensível ou engine switch. Relatórios e snapshots permanecem na pasta privada do Odroid. Se a auditoria acusar diferença, nenhuma ação de atualização do stage é automática. O SQLite ativo continua no HDD `/downloads/acerttapay-recuperado`; antigo `/opt` permanece fora de uso por corrupção no MMC.
