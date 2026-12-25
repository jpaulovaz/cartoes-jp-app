# Contrato aprovado — instalação, migração e pareamento de instâncias

**Decisão do operador em 24/12/2026. Documento normativo vigente** para o desenho dos wizards AcerttaPay; prevalece sobre descrições históricas de um “wizard com três fluxos” em `/admin`. Atualizar somente se houver nova decisão aprovada. **Status de execução: parcialmente implementado na candidata 8.15.0; pareamento, MariaDB desde o primeiro acesso e cutover ainda não implementados.**

## I. Wizard de primeira instalação (`/setup`), somente instalação sem dados prévios

Trata-se do wizard inicial já existente, ampliado com **três escolhas mutuamente exclusivas**:

1. **SQLite novo:** continuar configuração COMPLETA da instalação do zero, incluindo Google OAuth (Client ID, Client Secret, callback autorizado), administrador inicial, configurações obrigatórias já previstas pelo app e validações. Criar somente banco local novo, sem importação.
2. **MariaDB novo:** continuar a mesma configuração COMPLETA de uma instalação nova (Google OAuth, primeiro administrador e demais requisitos aplicáveis), mais os passos de escolha do MariaDB: microtutorial para o operador criar banco, opcionalmente usuário dedicado e os GRANTs mínimos no próprio servidor MariaDB, informar host, porta, nome do banco, usuário, segredo e CA/TLS, validar conexão, esquema/migrations compatíveis, permissões e integridade antes de liberar a conclusão. O aplicativo não executa `CREATE DATABASE`, `CREATE USER` nem `GRANT` por conta própria. Não há migração porque não existem dados prévios.
3. **Conectar a uma instância existente:** este servidor está **sem dados e sem identidade própria** e deverá ser um segundo nó de uma instalação que **JÁ roda em MariaDB**. A primeira pergunta específica será a **URL HTTPS da instância existente**. Não pedir de novo Google Client ID/Secret ou criar novo administrador: a configuração necessária será obtida da origem **após login e consentimento administrativo**. Não aceitar origem SQLite.

**Fluxo obrigatório do item 3:**

- No `/admin` da **instância MariaDB existente**, administrador autenticado ativa **Permitir solicitações de conexão de nova instância**. Controle começa **desligado**, é temporário, só pode ser ativado por administrador e **vence automaticamente após no máximo 30 minutos**; também pode ser desativado manualmente. Se nenhuma conexão for recebida, desliga sozinho ao expirar. Para pareamento bem-sucedido, consumir/desligar a autorização; não deixá-la permanentemente aberta. O servidor impõe expiração independentemente do navegador, reinício ou fechamento de aba.
- Na **nova instalação**, selecionar **Conectar a uma instância existente**, informar URL da origem e verificar HTTPS, identidade do servidor, versão/schema compatíveis e disponibilidade da janela. **Janela fechada/expirada, origem SQLite ou autorização inexistente: bloquear**, sem criar SQLite/MariaDB local como fallback.
- A nova instalação abre o login **da própria origem** com segurança, e **somente administrador autenticado na origem** pode aprovar o pedido identificado (servidor e URL de destino, escopo, instante e validade). Login e consentimento são atos separados; não inferir autorização da mera sessão de login. A aprovação deve ser explícita, auditável, de uso único e de curto prazo, vinculada ao nó solicitante.
- Com aprovação e verificação mútua, os **servidores**, por canal autenticado com TLS, fornecem ao novo nó **apenas as configurações estritamente necessárias** para operar e acessar o **MESMO banco MariaDB** (incluindo segredos aplicáveis protegidos e configuração de serviços comuns, sem enviar credenciais em URL, log ou navegador). A instância secundária não recebe uma cópia dos dados bancários: ambos os nós enxergam o mesmo conjunto de registros pelo banco compartilhado.
- A instalação só se declara concluída após conferir conexão ao mesmo banco, chaves/segredos necessários, sessões distribuídas, uploads/arquivos acessíveis pelos dois nós, autenticação/Google callback, Pluggy/webhooks, locks/jobs com único processamento, notificações, versão/schema e health checks. **Dois processos com o mesmo banco não bastam para failover/espelhamento funcional.** Requer estratégia de armazenamento compartilhado e coordenação de sessões, arquivos e agendamentos; validar também roteamento por balanceador e remoção/rotação de nó.

## II. Wizard de migração de uma instalação já em SQLite (`/admin` → Banco)

- Aparece **somente** para uma instalação EXISTENTE que roda SQLite e quer migrar os dados para MariaDB. Não pode oferecer “instalação do zero” ou “conectar nova instância”.
- Orienta o operador por etapas: verificar pré-requisitos e backup consistente SQLite/WAL + teste de restauração; guia de criação MANUAL do MariaDB/usuário dedicado/GRANTs/TLS no console; coleta segura dos dados de conexão **dentro** do wizard; teste de privilégios/schema; modo manutenção com pausa de escritas/jobs; snapshot final, transferência, reconciliação integral; confirmação e corte explícito; teste funcional e rollback.
- As configurações do banco **não ficam editáveis fora do migrador**. Fora dele, `/admin` pode exibir somente motor atual, diagnóstico, alertas, último teste, estado e ações autorizadas de abrir o wizard. Salvar configuração não ativa motor, não migra dados e não cria bancos/contas automaticamente.
- Não misturar a autorização de **pareamento de novos nós** com o wizard de migração: em uma instalação **MariaDB já operacional**, `/admin` pode disponibilizar a chave temporária “Permitir solicitações de conexão” como operação administrativa separada, **não** como migrador ou edição livre de conexão.

## Segurança, limites e gates

- URLs remotas: permitir origem HTTPS validada, sem seguir redirecionamentos arbitrários; proteger contra SSRF, DNS rebinding, substituição de host e certificados incorretos, inclusive em topologias LAN. Vincular a solicitação ao destino verificado. Não transferir cookies de sessão, tokens OAuth, Google secrets, chaves de cifragem ou senha SQL pelo browser/redirect, query string ou logs.
- Exigir consentimento humano do administrador da origem, CSRF, desafio de uso único e duração curta, checagem de identidade entre servidores, auditoria sem segredos, limite de tentativas e revogação; não permitir autorização ampla por padrão.
- Segredos de cada nó devem ser armazenados em cofre/arquivo privado e ter estratégia de rotação e restauração; definir explicitamente quais chaves comuns precisam ser compartilhadas e quais devem ser individuais. Não transmitir o `.env` inteiro indiscriminadamente.
- Antes do corte de SQLite para MariaDB: compatibilidade completa do runtime assíncrono, banco sem divergência, manutenção, snapshot WAL e backup restaurável, reconciliação de centavos/FKs/rateios, estado de Pluggy, sessões/uploads/jobs/locks, rollback ensaiado e homologação Desktop/Mobile/PWA. Stage `acerttapay_m4_stage` é snapshot histórico: não ativá-lo nem recarregá-lo automaticamente.
- **Nesta 8.15.0:** a UI do `/setup` explica os modos mas conclui somente SQLite; MariaDB inicial e pareamento têm bloqueio real no backend e frontend. `/admin` permite somente preparar conexão para migração, não executar cutover. A janela de 30 minutos, consentimento e transferência entre servidores estão **aprovados como especificação, não implementados**. Não anunciar servidores gêmeos ou failover homologado.

## Testes de aceitação futuros obrigatórios

1. `/setup` SQLite cria nova instalação com todos os campos obrigatórios; MariaDB novo só conclui após criação/validação externa de banco e configuração completa; conexão a existente não solicita novo Google Client ID nem cria administrador local.
2. Origem MariaDB sem janela, SQLite, sem permissão do admin ou janela expirada em 30 minutos **recusa** solicitação. Expiração ocorre sozinha mesmo sem novo acesso à UI.
3. Janela aberta por admin e login como usuário sem papel admin **não autoriza**; login admin sem consentimento **não autoriza**; consentimento aprova somente o nó solicitado e consome a permissão.
4. Comunicação de origem/destino é HTTPS, sem vazamento de segredo em URL, logs, HTML ou redirecionamentos; rejeita origem enganosa/redirecionada e versão/schema incompatíveis.
5. Dois nós compartilham o mesmo banco sem duplicar usuários, compras, rateios, agendamentos ou notificações; sessões e uploads permanecem disponíveis; falha de um nó não causa perda de sessão nem execução dupla de jobs/webhooks; rollback/despareamento preservam dados.
6. `/admin` em SQLite oferece apenas wizard de migração e bloqueia edição livre das credenciais; `/admin` em MariaDB não exibe migrador SQLite, mas oferece toggle temporário de pareamento para administradores.


## Adendo M5-C — backend preparatório, sem pareamento completo (8.16.0 candidata)

- A autorização MariaDB será persistida em banco compartilhado e limitada a **30 minutos pelo relógio do MariaDB**, sem depender de timer do navegador; só `role=admin` pode abrir/revogar e janela começa desligada. A solicitação utiliza desafio **Ed25519** de 5 minutos, prova de posse da chave ligada à URL HTTPS e à janela, com no máximo 3 provas inválidas. Consentimento do administrador da origem é separado da autenticação e não pode ser reutilizado.
- **Ainda não é possível conectar uma segunda instância.** Não há endpoint público do nó, validação remota de certificado e IP/DNS para descoberta, transferência de segredos por servidor, vínculo compartilhado ou habilitação MariaDB no wizard. Mesmo aprovado internamente, consentimento não autoriza cutover: `exchangeConfiguration` e `completePairing` permanecem bloqueados.
- A futura API administrativa só poderá ser ativada expressamente no runtime MariaDB OAuth+HTTPS, com cookie Secure e CSRF; não será montada na operação SQLite. Não instalar automaticamente o DDL no estágio histórico `acerttapay_m4_stage`, nem mexer nas suas 93 tabelas. No ensaio Laboratório, 2 tabelas exclusivamente TEMPORARY são criadas no scratch.
- O refinamento visual dos dois wizards foi adiado a pedido do operador. **O desenho normativo de dois wizards é mantido.**

## Adendo M5-D — envelope aprovado (8.17.0 candidata)

- Após `approved`, prova Ed25519 adicional vincula uma chave de cifragem X25519 gerada no nó novo ao mesmo destino HTTPS. A origem cifra uma **configuração mínima explicitamente autorizada**, com AES-256-GCM e prazo máximo de 60 segundos. A transação MariaDB consome a solicitação e encerra a janela para impedir replay.
- A lista de configuração permitida exclui o `.env` inteiro, callbacks OAuth do servidor de origem e parâmetros locais. É obrigatório informar sessão MariaDB, armazenamento compartilhado e jobs coordenados. Transferência de segredos **não ocorre** na 8.17.0: só material sintético em memória, sem endpoint público ou rede.
- Antes do pareamento REAL: autenticação HTTPS e IP/DNS/certificado pinados, transporte servidor-servidor, permissões de admin, consentimento no navegador, armazenamento privado no novo nó, sessões/upload/jobs compartilhados e validação de saúde. Só então liberar `/setup` e considerar modo MariaDB completo.

## Adendo M5-E — transporte HTTPS entre serviços (8.18.0 candidata)

- Implementada a **interface de transporte de pareamento de uso estritamente opt-in**, exclusiva de runtime MariaDB OAuth+HTTPS real e com provedor explícito de configuração mínima. A instalação SQLite e o wizard de `/setup` **não ligam esses endpoints**. O controle administrativo da janela e consentimento continua nos POST autenticados e protegidos por CSRF na origem.
- Novo nó pede desafio, prova a assinatura Ed25519 e aguarda a aprovação do administrador; somente depois requisita o bundle criptografado X25519/AES-256-GCM do M5-D. O cliente HTTPS exige **CA confiável, validação do hostname, endereço IP fixado e nenhuma política de redirect/fallback**. Não utiliza cookie de login do browser, credenciais em URL ou desativa TLS. A autorização continua limitada à janela de 30 minutos; o envelope não pode ser reaproveitado.
- **Teste somente com duas identidades fictícias em um único Odroid:** HTTPS real em 127.0.0.1 com CA descartável, duas tabelas TEMPORARY no scratch, nenhum segredo operacional. Isso **não** comprova comunicação entre dois servidores, deploy de chaves, compartilhamento de arquivos/sessões, health dos dois nós nem failover.
- **Permanece bloqueado:** fluxo real de `/setup` até a ativação final, transferência/aplicação de credenciais reais, migração SQLite para MariaDB, jobs/Pluggy distribuídos e conclusão de pareamento. Não exportar `.env` completo, não abrir rede entre servidores, não criar GRANTs automaticamente.


## Adendo M5-F — Google OAuth entre nós e identificação de instância (8.19.0 candidata)

- **Uma única URL pública HTTPS no balanceador.** Nunca registrar callbacks individuais de cada host como estratégia de failover. O callback Google deve ser o da origem canônica e pode ser entregue pelo balanceador a qualquer nó apenas se o `state` OAuth puder ser recuperado da mesma sessão distribuída.
- Para os dois nós, Client ID/Secret Google, assinatura de sessão, banco MariaDB de sessões, cookie e callback canônico precisam ser idênticos. Proxy de confiança é uma configuração local validada, não um cabeçalho global aceito de qualquer IP. Uma inspeção de compatibilidade que compara dados em memória é **necessária, mas não suficiente** para afirmar que ambos alcançam a mesma instância MariaDB ou que os uploads são compartilhados.
- `/admin` migrador continua exclusivo de SQLite; `/setup` continua com as três opções de instalação NOVA. O pareamento administrativo temporário (30 minutos) continua distinto do migrador. Não há mudança nesta decisão.
- `ACERTTAPAY_INSTANCE_LABEL` permite identificar cada nó na sidebar Desktop (padrão: hostname curto). Identidade é **somente apresentação**, não credencial, identificador de banco, nó de lock ou prova de saúde. Um carregamento de página mostra o nó que a renderizou; requisições posteriores podem cair em outros nós.
- O runtime SQLite atual usa `app_settings` para uma parte das configurações, `sessions.sqlite` local para sessões, e arquivo/ambiente para outras informações. **Não há garantia de que toda configuração necessária está no MariaDB.** É obrigatório homologar a centralização/transferência segura de configurações, sessões, arquivos/upload, jobs/Pluggy e cookies antes do pareamento REAL.
- M5-F inclui teste HTTP sintético com Strategy OAuth real e token/profile trocados por mocks locais. Nenhuma chamada ao Google, credencial real, criação de usuário, conexão entre dois servidores ou ativação do MariaDB ocorre nesta candidata.
