# AcerttaPay 5.0.4 — correção das bordas

**Compatibilidade:** instalar somente sobre a versão **5.0.3**. Pacote incremental, sem banco ou migração.

## Instalação

```bash
cd /opt/cartoes-jp-app
node -p "require('./package.json').version"  # deve mostrar 5.0.3
pm2 stop acerttapay
cp views/partials/header.ejs views/partials/header.ejs.bak-5.0.3
cp package.json package.json.bak-5.0.3
cp public/sw.js public/sw.js.bak-5.0.3
unzip -o /caminho/AcerttaPay_5.0.4_Hotfix_Bordas.zip -d /opt/cartoes-jp-app
npm run verify:ui-theme
npm run verify:refactor
pm2 restart acerttapay
pm2 logs acerttapay --lines 30
```

Troque `/caminho/` pelo diretório onde o ZIP foi salvo. Não execute `npm run migrate`: não há alteração de banco.

## Conferência visual

Abra `/summary/2026/12` e `/detalhamento` e confirme que os contornos dos painéis voltaram ao **cinza claro** original, inclusive em “Pontos de atenção”, tabelas e “Caixa disponível para faturas”. O conteúdo deve continuar igual à 5.0.3.

Atualize com `Ctrl+F5` no navegador. Para PWA instalada, feche e abra novamente após a atualização dos arquivos em cache.

## Reversão

Caso haja qualquer regressão visual, pare o PM2, restaure as três cópias `.bak-5.0.3` feitas acima e reinicie o processo. Não restaure o banco: este hotfix não o altera.

## Limitação da validação

A correspondência das cores foi verificada em navegador Chromium com o CSS original e o CSS da 5.0.3; não foi executado o aplicativo autenticado contra o banco real.
