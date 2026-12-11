# AcerttaPay 5.0.2 - Hotfix do Resumo

## Aplicabilidade

Este pacote e **incremental** e deve ser aplicado sobre o AcerttaPay 5.0.1.
Nao o aplique diretamente sobre 4.14.16 ou 5.0.0.

Corrige o erro HTTP 500 em `/summary/2026/12`: `Cannot access 'analyticsCharts' before initialization`.
A falha ocorria porque o objeto de analises nao era encerrado antes do retorno do modelo de resumo.

**Nao ha alteracao no banco de dados**, migracao, remocao de tabelas ou necessidade de reinstalar dependencias.

## Instalacao

Copie o arquivo ZIP para o servidor, substitua o caminho abaixo e execute:

```bash
cd /opt/cartoes-jp-app
pm2 stop acerttapay
cp server.runtime.js server.runtime.js.bak-5.0.1
unzip -o /caminho/AcerttaPay_5.0.2_Hotfix_Resumo.zip -d /opt/cartoes-jp-app
npm run verify:refactor
npm run verify:summary
pm2 restart acerttapay
pm2 logs acerttapay --lines 50
```

Se o verificador falhar, interrompa a atualizacao e mantenha o backup de `server.runtime.js`.
Nao execute novamente scripts de exclusao, migracao ou restauracao do banco.

## Verificacao funcional

1. Abra `/summary/2026/12` (ou outro mes com dados) e confirme que carrega normalmente.
2. Abra `/analytics/2026/12` e confira os graficos do mes.
3. Confira que os totais por cartao e por pessoa continuam presentes.
4. Se algum erro 500 aparecer, compartilhe a mensagem nova e seu stack trace.

## Reversao emergencial

Caso seja necessario reverter este hotfix, restaure a versao 5.0.1 dos arquivos modificados
(nao apenas `server.runtime.js`), ou aplique novamente o pacote 5.0.1 sobre uma copia de
arquivos da instalacao correspondente. **Nao reverta o banco** para este hotfix.

## Limites dos testes

O modelo de resumo foi executado com dados simulados, sem abrir a base real. A verificacao
estrutural dos arquivos foi aprovada. A renderizacao EJS e o acesso autenticado na
instalacao real ainda precisam de homologacao em pre-producao.
