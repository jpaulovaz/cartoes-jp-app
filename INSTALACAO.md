# AcerttaPay 5.1.1 - Instalação incremental

**Base obrigatória:** versão 5.1.0 instalada e funcionando.
Este ZIP atualiza apenas o modal de edição de compras.

## Antes

1. Faça backup do aplicativo e do banco pelo método habitual.
2. Não aplique este pacote sobre 5.0.x sem passar antes pela 5.1.0.
3. Confira se há alterações locais nos arquivos listados.

## Instalar

Envie o ZIP para o servidor e substitua `/caminho/` pelo local do arquivo.

```bash
cd /opt/cartoes-jp-app
pm2 stop acerttapay

tar -czf ../acerttapay-codigo-5.1.0-antes-5.1.1.tar.gz package.json public/sw.js views/month.ejs views/txn.ejs scripts/verify-refactor.js

unzip -o /caminho/AcerttaPay_5.1.1_Hotfix_Modal_Edicao.zip -d /opt/cartoes-jp-app

npm run verify:edit-modal
npm run verify:import-edit
npm run verify:refactor
npm run verify:ui-theme

pm2 restart acerttapay
pm2 logs acerttapay --lines 40
```

## Conferir no navegador

- Abra uma compra em `/month/ANO/MES` e outra em `/txn/ID`.
- Confira que o modal tem os campos e botões, sem as caixas de explicação no topo ou rodapé.
- Ao editar uma compra importada, somente a parcela escolhida pode ser alterada.
- Ao editar uma compra manual parcelada, a pergunta sobre o alcance futuro continua aparecendo quando necessária.
- Ao mudar a atribuição por pessoa, a escolha de aplicar ao mês ou aos meses seguintes continua existindo.
- Verifique que faturas fechadas continuam bloqueadas.
- Se necessário, atualize com Ctrl+F5 para limpar a página anterior do cache.

## Reverter

1. Pare o aplicativo com `pm2 stop acerttapay`.
2. Restaure os arquivos do TAR criado antes da instalação.
3. Remova `scripts/verify-edit-modal-v5-1-1.js` se não existia antes.
4. Inicie com `pm2 restart acerttapay`.

**Não existe migração de banco.** Nenhuma tabela ou dado financeiro é alterado por este pacote.
