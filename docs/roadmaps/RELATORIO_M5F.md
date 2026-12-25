# Relatório M5-F — OAuth entre nós e identidade de instância

## Baseline e limites

AcerttaPay 8.18.0 foi confirmada no GitHub, commit `ac7b6b8`. O pacote 8.19.0 só é candidato. Operação habitual permanece SQLite em `/downloads/acerttapay-recuperado`; o histórico `/opt/cartoes-jp-app` sofreu corrupção e não é alvo de upgrade.

## Diagnóstico de load balance

A aplicação SQLite usa connect-sqlite3 (arquivo `sessions.sqlite`) e lê opções de Google OAuth de `app_settings`; logo não se pode presumir que callback recebido em outro servidor reconstitua a mesma sessão. A composição MariaDB isolada usa `express-session` + `app_http_sessions`, cookie Secure sob HTTPS e `passport-google-oauth20` com `state:true`. Compartilhar o DB, o segredo da sessão e a URL canônica possibilita recuperar a sessão no callback, desde que as duas instâncias estejam com configurações coerentes.

## Implementação

- `src/services/instanceIdentity.service.js`: rótulo de nó estável e sanitizado, sem depender do banco nem expor `.env`.
- `views/partials/header.ejs` e `server.runtime.js`: footer Desktop com versão e instância; CSS local de origem em `public/app.css`.
- `src/services/mariadbClusterAuthReadiness.service.js`: validação fechada em configuração divergente; comparação de segredos em memória, sem log nem hash público; não abre conexão.
- Dois testes de login HTTP reais no código de autenticação MariaDB: Passport/GoogleStrategy reais, chamadas externas simuladas; prova A → B, ausência de cookie/replay e host inválido.

## Pendências explícitas

A prova HTTP usa armazenamento MariaDB **simulado em memória** com dois objetos de repository: ela não substitui ensaio entre dois MariaDB de produção, nem valida transferência de secrets e uploads. Antes do load balance real, validar sessão em banco persistente compartilhado, OAuth e callback no domínio público, credenciais seguras, uploads, jobs/locks, webhook e retorno a modo manutenção/rollback.

## Correção na mesma candidata 8.19.0 (OAuth HTTP)

O ensaio inicial foi bloqueado corretamente no Odroid (HTTP 403, redirecionamento 302 esperado na primeira etapa do OAuth; caso reproduzido isoladamente com 1 falha/2 testes): `fetch()` de Node/undici substituía o cabeçalho `Host` pelo endereço de destino `127.0.0.1`, embora o teste tentasse enviá-lo como `pay.example.test`. A verificação de origem HTTPS do aplicativo respondeu corretamente 403, antes de iniciar OAuth. O fixture foi corrigido para `node:http.request`, preservando o `Host` canônico e `X-Forwarded-Proto: https` no cenário de proxy confiável. Foi incluído um teste independente da biblioteca Express que comprova os retornos 302 (Host correto) e 403 (Host errado). **Não houve relaxamento de validação HTTPS nem alteração no runtime operacional.** A prova Express/Passport real precisa passar sem skips no Odroid antes da publicação.

### Gate da candidata revisada — ainda pendente no Odroid

- ZIP corrigido substitui integralmente a candidata anterior; não se trata de nova versão nem de código já publicado.
- O validador revisado exige primeiro os **3 testes HTTP OAuth/Host aprovados, 0 ignorados**, depois toda a persistência e as 13 notificações, também sem falhas ou skips no Odroid.
- Localmente: 689/698 testes de persistência aprovados, 9 ignorados pela ausência de dependências nativas/HTTP, 0 falhas; 13/13 notificações aprovadas. **Não afirmar homologação HTTP local.**
- Continua proibida qualquer ativação de MariaDB operacional, compartilhamento de segredos reais, segundo nó ou troca de engine nesta candidata.
