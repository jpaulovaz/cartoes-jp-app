# AcerttaPay 7.6.2 — upgrade consolidado de Pre-Prod

Referência atual: AcerttaPay 7.6.2 consolidado em 16/12/2026.
Destino: Pre-Prod atualizado a partir de pacote incremental validado contra essa referência.


## Upgrade incremental 7.6.1 -> 7.6.2

1. Confirmar a instalação atual em **7.6.1** e fazer o backup habitual do código e do SQLite.
2. Aplicar o ZIP incremental 7.6.2 na raiz da aplicação. Não há migration, dependência nova ou alteração de `.env`.
3. Confirmar `package.json` e `package-lock.json` em **7.6.2** e reiniciar o processo Node/PM2.
4. Fechar completamente e reabrir o PWA para ativar `acerttapay-static-v7.6.2-polish2` e `acerttapay-runtime-v7.6.2-polish2`.
5. Homologar `/month`: o título **Lançamentos do período** e **Selecionar em lote** devem estar fora do card da tabela.
6. Homologar `/pluggy/items/:itemId/accounts/:accountId`: em Desktop largo os cartões devem ter a mesma densidade/grade de `/cards`; Tipo, Pessoa e Detalhes permanecem abaixo.
7. Homologar o modal **Possíveis transações repetidas**: sem o texto auxiliar no rodapé e, no Desktop, três botões lado a lado na ordem Manter todas as existentes, Importar / mostrar todas e Importar e sobrescrever todas.

**Rollback:** reaplicar os arquivos da baseline 7.6.1, reiniciar o processo e fechar/reabrir o PWA. Não há rollback de banco.

## Upgrade incremental 7.6.0 -> 7.6.1

1. Confirmar a instalação atual em **7.6.0** e fazer o backup habitual do código e do SQLite.
2. Aplicar o ZIP incremental 7.6.1 na raiz da aplicação. Não há migration, dependência nova ou alteração de `.env`.
3. Confirmar `package.json` e `package-lock.json` em **7.6.1** e reiniciar o processo Node/PM2.
4. Fechar completamente e reabrir o PWA para ativar `acerttapay-static-v7.6.1-polish1` e `acerttapay-runtime-v7.6.1-polish1`.
5. Homologar `/detalhamento`: títulos de Pontos de atenção, Entradas, Saídas, Conta rápida e Anotações devem ficar fora da superfície de dados, sem faixa de fundo legada.
6. Homologar `/month`: `Lançamentos do período` e `Selecionar em lote` devem ficar fora da superfície da tabela, sem gradiente/faixa de cabeçalho.
7. Homologar `/people`: em Desktop/tablet a barra de atalhos deve terminar junto aos botões; em celulares continua ocupando a largura adequada ao toque.
8. Homologar `/settings`: os cards acompanham a largura útil da página; no Desktop o conteúdo interno é reorganizado para evitar campos excessivamente alongados; no Mobile permanece vertical.
9. Homologar `/pluggy/items/:itemId/accounts/:accountId`: cada final identificado usa a mesma frente física de cartão da carteira, mantendo logo, bandeira, número mascarado e, abaixo, os controles atuais de Tipo, Pessoa, compartilhamento e Detalhes.

**Rollback:** reaplicar os arquivos da baseline 7.6.0, reiniciar o processo e fechar/reabrir o PWA. Não há rollback de banco.

## Upgrade incremental 7.5.0 -> 7.6.0

1. Confirmar que a instalação atual está em **7.5.0** e fazer backup consistente do código e do SQLite.
2. Aplicar o ZIP incremental 7.6.0 sobre a pasta da aplicação. O pacote não contém `.env`, banco, sessões, uploads, backups ou `node_modules`.
3. Confirmar `package.json` e `package-lock.json` em **7.6.0**. Esta versão não altera schema; não executar `npm run migrate` por causa deste incremento.
4. Reiniciar o processo Node/PM2. Não há dependências novas, portanto não é necessário `npm install` ou `npm ci`.
5. Fechar completamente e reabrir o PWA para ativar `acerttapay-static-v7.6.0-design1` e `acerttapay-runtime-v7.6.0-design1`.
6. Homologar o design system global em `/detalhamento`, `/summary`, `/month`, `/cards`, `/analytics`, `/people`, `/settings`, `/pluggy`, importação, compartilhamento/WhatsApp e Administração. Títulos, subtítulos, superfícies, controles e tipografia devem seguir a mesma linguagem; nenhum painel antigo deve reaparecer.
7. Em celulares, validar 320/360/390 px e paisagem, preservando barra inferior, densidade mobile e ausência de overflow. Em tablet/2 em 1 e Desktop, validar o shell Desktop e o maior respiro sem voltar ao layout mobile.
8. Conferir temas claro/escuro, foco, hover, disabled, modais, alertas semânticos e cartão bancário visual. Estes componentes mantêm tratamento próprio sem recuperar sombras/cards decorativos de página.
9. Antes de Produção, validar aparelhos reais e os fluxos funcionais existentes; esta versão é visual e não altera cálculos, autosave, permissões, Pluggy, rateios ou compartilhamentos.

**Rollback:** reaplicar os arquivos da baseline 7.5.0, reiniciar o processo e fechar/reabrir o PWA. Não há rollback de banco.

## Upgrade incremental 7.4.2 -> 7.5.0

1. Confirmar que a instalação atual está em **7.4.2** e fazer backup consistente do código e do SQLite antes da troca.
2. Aplicar o ZIP incremental 7.5.0 sobre a pasta da aplicação. O pacote não contém `.env`, banco, sessões, uploads, backups ou `node_modules`.
3. Confirmar `package.json` e `package-lock.json` na versão **7.5.0**. Não executar migration: esta versão não altera o schema.
4. Reiniciar o processo Node/PM2. Não há dependências novas, portanto não é necessário `npm install`, `npm ci` ou rebuild de módulos para este incremento.
5. Fechar e reabrir o PWA para ativar `acerttapay-static-v7.5.0-layout1` e `acerttapay-runtime-v7.5.0-layout1`.
6. Validar a interface Mobile/PWA em 320/360/390 px e em paisagem 667×375, 740×360, 844×390 e 932×430. Confirmar barra inferior, `/detalhamento`, `/cards-overview`, `/month` e `/summary`, sem hero/KPIs antigos, textos soltos ou overflow.
7. Validar a interface Desktop em tablet/iPad/Windows touch nas dimensões 800×1280 e 1280×800 e em desktop ≥1366 px. A presença de toque não deve ativar o shell mobile.
8. Em `/pluggy?duplicidades=1`, verificar alvo único sem picklist, caso ambíguo com picklist, botões não destrutivos padronizados, confirmações vermelhas individual/em lote e permanência na fila dos casos não elegíveis.
9. Homologar temas claro/escuro e navegador/PWA em aparelhos reais antes de promover para Produção.

**Rollback:** reaplicar os arquivos da baseline 7.4.2, reiniciar o processo e reabrir o PWA. Não há rollback de banco porque a 7.5.0 não executa migration nem altera schema.

## Upgrade incremental 7.4.1 -> 7.4.2

1. Aplicar o ZIP incremental 7.4.2 sobre a 7.4.1.
2. Confirmar `package.json` **7.4.2**, reiniciar a aplicação e fechar/reabrir o PWA (cache `v7.4.2-whatsapp1`).
3. No PWA em retrato (320/360/390 px), verificar os três botões em `/whatsapp` com pessoa que possua telefone; sem telefone, devem permanecer Resumo e Baixar imagem.
4. Conferir atalhos neutros no menu Mais e na lateral desktop. Validar que usuários não administradores não enviam via WhatsApp e continuam podendo gerar imagem.
5. Sem `npm install`, `npm ci`, `npm run migrate`, alterações de `.env` ou rebuild de dependências.

## Upgrade incremental 7.4.0 -> 7.4.1

1. Confirmar `package.json` na versão **7.4.0** e aplicar o ZIP incremental.
2. Conferir `package.json` **7.4.1**, reiniciar a aplicação e fechar/reabrir o PWA (cache `v7.4.1-summary1`).
3. Validar `/summary` em 320/360/390 px: Fatura/Restante acima, Vencimento/Pago com inputs de mesma altura (44 px), e Já entrou/Restante alinhados à direita em Acertos por pessoa. Confirmar autosave e tema claro/escuro.
4. Conferir o Resumo desktop sem mudanças de largura ou comportamento.

**Não requer** `npm ci`, `npm install`, migration, `.env` ou rebuild.

## Upgrade incremental 7.3.4 -> 7.4.0

1. Fazer backup consistente de Pré-Produção e confirmar versão **7.3.4** no `package.json` antes de aplicar o ZIP.
2. Aplicar o pacote incremental via Git e confirmar `package.json` **7.4.0**.
3. Executar **`npm run migrate`** (novas tabelas aditivas de compartilhamento local e auditoria de sobrescrita).
4. Reiniciar o aplicativo. Não requer novas dependências nem alteração de `.env`.
5. Fechar/reabrir o PWA para renovar o cache `v7.4.0-share1`.
6. Homologar duas contas: convite por cartão local, aceite, rateio, histórico, parcelas, duplicidade com sobrescrita e categorias Pluggy.
7. O reset Pluggy permanece **separado** e só deve ser executado após dry-run, backup e parada dos processos de sincronização. Não limpa cartões locais nem credenciais.

## Upgrade incremental 7.3.3 -> 7.3.4

1. Aplicar ZIP incremental, fazer commit/push e `git pull` no Pre-Prod.
2. Confirmar `package.json` 7.3.4 e executar a suíte e os verificadores obrigatórios.
3. Executar `npm run migrate` para criar o índice aditivo de identidade bancária e reiniciar a aplicação. Nenhuma alteração de `.env` ou nova dependência. O PWA atualiza o cache `v7.3.4-pluggy1`.
4. Homologar migração entre Items Pluggy: mesmo Account ID e Transaction ID deve reaproveitar a compra se a conexão antiga foi removida e os dados coincidem; divergências devem ficar retidas para revisão.
5. Para reinicialização Pluggy, **pare o processo antes**, execute `node scripts/reset-pluggy-preprod.js --db /caminho/app.db --user-id N` em dry-run, confira os números e só então execute `--apply --preprod --confirm RESET-PLUGGY-N --backup /caminho/backup-novo.db`. Se houver projeções de outros usuários, revisar o impacto e autorizar `--include-shared` explicitamente.

O reset remove apenas compras originadas no Pluggy e seus dados técnicos, **não** apaga compras manuais/PDF/CSV, cartões locais, pessoas, categorias ou Client ID/Secret. Depois, recrie os vínculos de conta/cartão e reimporte pelo Passaporte.

## Upgrade incremental 7.3.2 -> 7.3.3

1. Aplicar o ZIP incremental sobre a 7.3.2, realizar commit/push e `git pull` em Pre-Prod.
2. Confirmar `package.json` 7.3.3, executar `npm test`, `npm run verify:refactor`, `npm run verify:deployment`, `npm run verify:ui-theme`, `npm run verify:summary`, `npm run verify:summary-ui` e `npm run verify:rebrand`.
3. Reiniciar a aplicação. Fechar e reabrir o PWA para atualizar o cache `v7.3.3-polish1`.
4. Homologar Resumo (edição de vencimento/pagamento em 320/390 px e desktop), Compras (largura e filtros em claro/escuro), Pluggy (seta alinhada) e Passkey automática no PWA Android. Testar cancelamento e desbloqueio alternativo por PIN.
5. Não há migration, novas dependências ou alterações de `.env`.

## Upgrade incremental 7.3.1 -> 7.3.2

1. Aplicar o ZIP incremental 7.3.2 sobre o repositório 7.3.1, commit/push e `git pull` no Pre-Prod.
2. Confirmar `package.json` 7.3.2, executar `npm test`, `npm run verify:refactor`, `npm run verify:deployment`, `npm run verify:ui-theme` e `npm run verify:rebrand`.
3. Reiniciar o processo e fechar/reabrir o PWA (cache `v7.3.2-theme1`).
4. Homologar claro/escuro e ações editáveis em `/detalhamento`, `/geral`, `/summary`, `/month`, importação, Pluggy, configurações e páginas de autenticação.

Sem migration, `.env`, novas dependências ou rebuild de dependências.

## Upgrade incremental 7.3.0 -> 7.3.1

1. Aplicar apenas os arquivos do ZIP 7.3.1 sobre o repositório 7.3.0, fazer commit/push e `git pull` no Pre-Prod.
2. Conferir `package.json` = `7.3.1` e os assets da carteira (incluindo favicons e PWA).
3. Reiniciar a aplicação. **Sem** `npm install`, `npm ci`, migration ou alteração de `.env` por esta atualização.
4. Fechar/reabrir o PWA para renovar o cache `v7.3.1-polish1`.
5. Homologar Desktop/Mobile/PWA: Home (parte do titular), controles no card financeiro, resumo/WhatsApp, vencimento/pagamentos, rolagem horizontal e gráfico inicial em 12 meses.

## Upgrade incremental 7.2.1 -> 7.3.0

1. Aplicar o ZIP incremental sobre o codigo 7.2.1 ja validado em Pre-Prod.
2. Confirmar `package.json` 7.3.0 e arquivos `public/rebrand.css` e `public/brand-mark.svg`.
3. Reiniciar o processo Node/PM2 conforme o deploy habitual.
4. Fechar/reabrir o PWA para ativar o cache `v7.3.0-rebrand1` e os novos icones.
5. Validar Home, Compras, Cartoes, Resumo, WhatsApp/imagem, Minha Rede, Pluggy, importacao, Configuracoes e Admin nos temas claro/escuro e no desktop/mobile.

Sem migration, instalacao de dependencias, alteracao de `.env` ou mudanca de regras financeiras nesta versao.

## Upgrade incremental 7.2.0 → 7.2.1

A 7.2.1 refina somente a Home Mobile/PWA: exibe o saldo previsto, entradas, despesas fora dos cartões, parte do titular nos cartões, total comprometido e acompanhamento de pagamentos dos cartões. Não altera a regra financeira, banco, dependências ou configuração.

1. Aplique o ZIP incremental sobre a **7.2.0**.
2. Reinicie o processo da aplicação.
3. Feche e reabra o PWA para ativar o cache `v7.2.1-mobile1` (ou atualize a página no navegador).

**Não é necessário** executar `npm install`, `npm ci`, `npm run migrate` ou alterar `.env` exclusivamente por esta atualização.

## Upgrade incremental 7.1.0 → 7.2.0

A 7.2.0 reorganiza somente a experiência Mobile/PWA e não altera o schema do banco nem adiciona dependências. Para um ambiente já em 7.1.0:

1. aplique o pacote incremental;
2. reinicie o processo da aplicação;
3. feche e reabra o PWA instalado (ou faça atualização completa no navegador) para carregar o novo cache do Service Worker.

Neste salto **não é necessário** executar `npm ci`, `npm install`, `npm run migrate` ou alterar `.env`. A trilha completa abaixo continua válida quando o ambiente está vindo de uma versão anterior e precisa ser consolidado integralmente.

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
4. Execute `node scripts/remove-v7-legacy-automation.js` para remover os arquivos aposentados da 7.0.0.
5. Execute `bash scripts/preprod-upgrade.sh`. O script repete a limpeza de forma idempotente.
6. Reinicie o PM2 e homologue.

O script executa:

- limpeza idempotente dos arquivos da antiga automação N8N/WhatsApp;
- `npm ci` para alinhar dependências ao lockfile final;
- `npm run migrate` (schema principal + Pluggy consolidado);
- `node scripts/cleanup-preprod.js` (arquivos/tabelas legados conhecidos);
- testes e verificadores finais.

## Observação sobre Nodemailer

A base recebida de Pre-Prod possuía `node_modules/nodemailer 9.0.3`, mas o `package.json` final usa `^6.10.1`. O `package-lock.json` consolidado fixa 6.10.1; por isso `npm ci` faz parte do upgrade.

## Limpeza

A limpeza é deliberadamente explícita. Na 7.0.0 ela remove também todos os arquivos versionados da antiga automação N8N/WhatsApp, além dos legados já conhecidos. A migration remove as tabelas `automation_*`, configurações `AUTOMATION_*` e staging técnico correspondentes. Dados de runtime, uploads, sessões, `.git`, banco e backups são preservados.

As tabelas `pluggy_card_shares` e `pluggy_share_baseline` não são removidas: permanecem como compatibilidade/histórico da migração para compartilhamento por final.

## Categorização Pluggy da 7.1.0

A migration adiciona `category_name` e `category_id` ao snapshot `pluggy_transactions`. Depois de subir a 7.1.0:

1. sincronize novamente as conexões Pluggy pela interface;
2. execute `npm run pluggy:backfill-categories` para revisar o dry-run;
3. se o resultado estiver correto, execute `npm run pluggy:backfill-categories -- --apply`.

O backfill atua somente em compras Pluggy com `purchase_category_id IS NULL`, cobre projeções diretas e compartilhadas e preserva categorias já escolhidas manualmente. Transações cuja categoria remota seja nula são ignoradas.
