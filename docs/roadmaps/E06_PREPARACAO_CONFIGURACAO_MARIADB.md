# E06 — Desenho da configuração administrativa MariaDB (E06-A implementada no Lab)

**Status:** desenho inicial aprovado em 23/12/2026; E06-A implementada na 8.4.0, ainda aguardando testes/homologação no Odroid. Integração da engine permanece bloqueada. Branch `mariadb_implementar` (Laboratório). **Não concede autorização para migrar dados nem ativar MariaDB.**

## Objetivo e experiência do usuário

- A instalação inicia em **SQLite**, sem exigir configurações do MariaDB. O SQLite continua opção permanente para quem quiser mantê-lo.
- Em **Configurações → Banco de dados** (seção administrativa restrita ao responsável da instalação, não configuração individual de usuário financeiro), permitir registrar **uma configuração de conexão**: servidor/hostname, porta, banco, usuário, senha e CA TLS opcional. A senha é campo oculto e nunca devolvida ao HTML/API; configurações exibem somente estado "configurado".
- A interface oferece **Testar conexão** (somente leitura e com verificação TLS/identidade), **Verificar compatibilidade** (estrutura, collation, índices e permissões) e, somente em etapa posterior, **Migrar** (prévia/dry-run e confirmação individual).
- **Não exigir que o usuário configure duas contas permanentes no formulário.** Separar, na arquitetura, permissões de operação (DML) das de instalação do esquema (DDL). A instalação estrutural pode requerer uma credencial administrativa *temporária* fornecida em etapa protegida, sem persistência, ou provisionamento externo do esquema, ainda a decidir. A aplicação cotidiana deve funcionar com conta de privilégios mínimos.
- A senha/secret **não pode ser armazenada em texto puro no SQLite**, nem ficar em logs, URL, cache PWA, Service Worker, HTML renderizado ou arquivos exportados. Definir chave de criptografia independente do banco, rotação e política de recuperação antes de implementar persistência das credenciais; não prometer criptografia sem desenho testado.
- A configuração pertence à **instância/instalação**, não ao `user_id` de um usuário comum; as operações de cadastro e testes exigem autorização administrativa, CSRF, limitação de tentativas e auditoria sem segredos.

## Estados previstos (a discutir com o responsável)

1. **SQLite ativo / MariaDB não configurado:** experiência existente sem alterações.
2. **MariaDB configurado / ainda SQLite:** conexão validada, nenhuma troca de engine; botão "Migrar" ainda bloqueado.
3. **Prévia da migração:** apresentar totais de tabelas/registros, dependências, imagens, conflitos e validações; execução dry-run, **sem escrever ou bloquear o app**.
4. **Manutenção solicitada:** em implementação futura, bloquear acessos e gravações em **todas** instâncias e workers, incluindo webhooks, jobs, n8n e notificações, com autorização confirmada.
5. **Migração confirmada:** backup consistente do SQLite (incluindo WAL), cópia com rastreabilidade/checksums e reconciliação, mudança de engine somente após validação completa e registro de checkpoint.
6. **MariaDB ativo:** sem retorno automático a SQLite, conforme decisão já aprovada; migrações futuras e controle de acesso precisam ser externos ao bootstrap SQLite.
7. **Falha antes do corte:** liberar manutenção somente após verificar o SQLite intacto e realizar rollback seguro das alterações do destino. Falha após corte exige procedimento próprio de recuperação, **não reversão silenciosa para SQLite**.

## Critérios obrigatórios antes da E06 operacional

- Aprovar a fronteira do usuário administrador, destino e titularidade da configuração; não reutilizar contas pessoais do AcerttaPay como administradores do servidor.
- Definir onde a chave mestra vive, acesso por PM2/processos, criptografia em repouso, backups e mascaramento.
- Comprovar privilégios da conta operacional e evitar DDL no startup normal.
- Garantir teste de conexão read-only sem vazar segredos e com CA/hostname validados.
- Definir revogação, falhas de rede, alteração de senha e testes de compatibilidade com o esquema consolidado.
- Fazer revisão e aprovação explícitas da UI/UX e dos fluxos de manutenção antes de implementar formulário, migration de configuração ou persistência de credenciais.

## Relação com E05-D

E05-D testa **as cinco consultas SQL já usadas nos repositories reais** de Notificações e Pessoas/Perfil no MariaDB, mas não muda a engine nem grava dados permanentes. `scripts/mariadb-e05d-repository-parity.js --check` é leitura; `--exercise-temp` usa somente três tabelas `TEMPORARY` no scratch, com dados sintéticos e `DROP TEMPORARY TABLE`. Esse teste não habilita nenhuma opção da interface acima.

## Implementação E06-A

O recorte realizado está documentado em `RELATORIO_E06A.md`. Nem todos os estados finais deste desenho estão implementados: verificar compatibilidade do esquema, migrar, ativar, manutenção coordenada e rotação ainda são futuros. O E06-A permite apenas salvar uma configuração protegida e testar TLS por comandos somente leitura, com administrador designado e confirmação adicional.

## Decisão aprovada para instalação e pareamento (23/12/2026; desenho, sem endpoints)

O wizard deve oferecer três caminhos: **instalação SQLite**; **MariaDB direto ou migração de um SQLite existente pelo módulo administrativo**; **conectar à instância AcerttaPay já operando em MariaDB**, informando URL, realizando autenticação administrativa na origem e autorizando a associação. No servidor de origem, a opção **Permitir pareamento** estará sempre desativada por padrão, só poderá ser ativada por um administrador e **expira 30 minutos após habilitação**, podendo ser desativada antecipadamente. Checagem de validade será no servidor, não somente em JavaScript visual. O canal de pareamento será autenticado e criptografado entre servidores, sem envio de segredo MariaDB no navegador; credenciais recebidas irão para cofre próprio. Após pareamento, a nova instância conecta-se diretamente ao mesmo MariaDB, não faz proxy via instância original. Necessário compartilhar sessões, uploads e coordenar jobs em E09. Sem nenhum botão/endpoint fictício antes de implementação e testes.

## E06-B — Etapa de proteção e inspeção (8.4.1)

Instalada E06-A e validada pelo operador: 183/183 testes dirigidos, salvar e testar conexão TLS MariaDB 11.8.9. Na E06-B foram implementados backup sem `.env`, restauração que ignora `.env` legado e inspeção estrutural somente leitura. Não confundir inspeção de metadados com autorização de migração. Detalhes `RELATORIO_E06B.md` e plano mestre.
