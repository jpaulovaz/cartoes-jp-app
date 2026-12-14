# AcerttaPay 6.1.0 — upgrade consolidado de Pre-Prod

Referência atual: AcerttaPay 6.1.0 consolidado em 14/12/2026.
Destino: Pre-Prod atualizado a partir de pacote incremental validado contra essa referência.

## O que é preservado

O pacote de upgrade não contém e não substitui:

- `.env`
- `data/app.db` e backups
- `storage/`
- `public/uploads/`
- `sessions.sqlite*`
- `.git/`

## Fluxo recomendado

1. Faça o backup integral do Pre-Prod.
2. Pare o PM2.
3. Aplique os arquivos do pacote incremental sobre a pasta da aplicação.
4. Execute `bash scripts/preprod-upgrade.sh`.
5. Reinicie o PM2 e homologue.

O script executa:

- `npm ci` para alinhar dependências ao lockfile final;
- `npm run migrate` (schema principal + Pluggy consolidado);
- `node scripts/cleanup-preprod.js` (arquivos/tabelas legados conhecidos);
- testes e verificadores finais.

## Observação sobre Nodemailer

A base recebida de Pre-Prod possuía `node_modules/nodemailer 9.0.3`, mas o `package.json` final usa `^6.10.1`. O `package-lock.json` consolidado fixa 6.10.1; por isso `npm ci` faz parte do upgrade.

## Limpeza

A limpeza é deliberadamente conservadora. Ela remove apenas arquivos legados conhecidos e as tabelas antigas do módulo de Acertos já aposentado. Dados de runtime, uploads, sessões, `.git`, banco e backups são preservados.

As tabelas `pluggy_card_shares` e `pluggy_share_baseline` não são removidas: permanecem como compatibilidade/histórico da migração para compartilhamento por final.
