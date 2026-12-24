# RELATORIO M2-B — candidata AcerttaPay 8.7.0

**Estado:** implementada para verificacao local; pendente MariaDB real e homologacao visual.

## Escopo do incremento

- Novo repository `mariadbOperationalSharingOverview.repository.js` com elegibilidade apenas para conta vinculada, amizade ativa, sem conversao automatica de rateio, e consultas limitadas a 80 registros.
- Controller e rotas protegidos por identidade da sessao/CSRF; `req.body.user_id` nunca identifica titular.
- EJS com envio individual, familia (`one`, `following`, `all` explicitos), duplicidade (manter, ambas, substituir manual quando seguro), contestacao por destinatario, aceite/rejeicao por titular, eventos.
- Business rules mantidos no `purchaseSharingAsync.service.js`. Nao alterar centavos, competencia, natureza de compra, importacao, meses fechados ou dados bancarios.
- Jornada HTTP EJS **real a executar no Odroid** adiciona escopo das duas identidades, contestacao, resposta e familia. A massa sintetica preexistente do M1 alimenta os exemplos; nenhuma linha real migra.
- O app PM2 SQLite continua com `server.js`/`server.runtime.js`. Sem migrations/dependencias ou `.env`.

## Regras de seguranca

- MariaDB scratch fixo `acerttapay_e04c_scratch`, TLS verificado, 93 tabelas permanentes vazias; 35 TEMPORARY em sessao isolada e limpeza ao fim.
- Nao publicar nem ativar 8.7.0 sem prova de aceite no MariaDB real e inspecao visual da nova tela.
- Nao iniciar transferencia de dados nem ativar `ACERTTAPAY_DB_ENGINE=mariadb` nesta etapa.
- Nenhuma credencial, arquivo `.env`, banco, upload, sessao ou segredo no ZIP.

## Pendencias explicitas

Criacao de rateio vinculado em transacao atomica intercontas; sincronizacao de mudancas futuras; Pluggy Item/Account/Bill/Transaction/duplication + webhooks; autenticacao e sessoes persistentes para multi-instancia; jobs e idempotencia; backup/recovery; migracao integral validada em 93 tabelas; PWA completo.
