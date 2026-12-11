# AcerttaPay 5.1.0 - Instalação incremental

**Base obrigatória:** versão 5.0.4 já instalada e funcionando. Este arquivo contém apenas os arquivos alterados.

## Antes de instalar

1. Faça um backup completo pelo próprio AcerttaPay, incluindo o banco de dados, e guarde-o fora do diretório do app.
2. Não reutilize os ZIPs 5.0.0 a 5.0.3 nesta atualização.
3. Verifique se não há modificações locais nesses mesmos arquivos que precisem ser preservadas.

## No servidor

Substitua `/caminho/` pelo diretório onde você enviou o ZIP.

```bash
cd /opt/cartoes-jp-app
pm2 stop acerttapay

# Segurança adicional: snapshot do código alterado antes da substituição.
tar -czf ../acerttapay-codigo-5.0.4-antes-de-5.1.0.tar.gz server.runtime.js package.json public/sw.js views/txn.ejs views/month.ejs views/import.ejs src/repositories/import.repository.js scripts/verify-refactor.js

unzip -o /caminho/AcerttaPay_5.1.0_Edicao_Importadas.zip -d /opt/cartoes-jp-app

npm run verify:import-edit
npm run verify:refactor
npm run verify:ui-theme

pm2 restart acerttapay
pm2 logs acerttapay --lines 50
```

**Não há migração de banco nem novas dependências.** O aplicativo grava, nas próximas edições de compras importadas, um registro da identidade original no `raw_json` da própria compra.

## Homologação antes de produção

- Em um mês aberto, edite R$ 3,33 para R$ 3,34 em uma parcela importada. Confira que as demais parcelas não mudaram.
- Reimporte a mesma fatura. O lançamento corrigido deverá aparecer como compra já encontrada, com **Deixar de fora** como padrão. Não aceite duplicidade.
- No detalhamento ou na lista mensal, atribua uma compra parcelada a uma pessoa. Confirme que a pergunta sobre aplicar apenas este mês ou as parcelas futuras continua existindo.
- Verifique a edição de uma compra manual e um mês fechado.
- Abra `/summary` e `/detalhamento` e confira que os layouts originais permanecem iguais.
- Se uma fatura tiver parcelas previamente projetadas com valor diferente, a prévia da importação deve sinalizar possível coincidência para você conferir; não sobrescreve automaticamente.

O teste adicional `npm run verify:import-edit-route` executa uma gravação em SQLite isolado se o Node instalado suportar `node:sqlite` (Node 22+); em versões anteriores é ignorado.

## Reversão

1. Pare o processo do PM2.
2. Extraia `../acerttapay-codigo-5.0.4-antes-de-5.1.0.tar.gz` no diretório `/opt/cartoes-jp-app`.
3. Remova apenas os três arquivos novos (`src/importEditIdentity.js`, `scripts/verify-import-edit-v5-1.js`, `scripts/verify-import-edit-route-v5-1.js`) se não forem necessários.
4. Inicie novamente o PM2.

Como não há migração estrutural, o banco não precisa ser restaurado em uma reversão normal. Guarde o backup mesmo assim.

## Observações

O reconhecimento de uma compra corrigida usa a identidade original capturada a partir desta versão. Compras importadas cuja origem já havia sido modificada **antes** da 5.1.0 podem precisar de revisão manual na primeira reimportação. Nunca confie apenas em uma mensagem de sucesso: confira os totais da fatura e os lançamentos.
