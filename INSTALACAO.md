# AcerttaPay 5.0.3 - Restauracao da interface e pagamentos manuais

## Compatibilidade

**Instalar somente sobre a versao 5.0.2**. Nao instalar diretamente sobre 4.14.16, 5.0.0 ou 5.0.1.
O pacote e incremental: substitui apenas arquivos de codigo e adiciona scripts. **Nao contem dados pessoais nem banco de dados**.

## Antes de comecar

1. Mantenha a copia de seguranca anterior a versao 5.0.0 e o backup atual da pre-producao.
2. Tenha no servidor uma copia do ZIP original `acerttapay-backup-20261210-233356-manual.zip` (o backup fornecido antes da atualizacao 5.0.0); ele sera utilizado somente para recuperar os pagamentos manuais historicos. Nao substitua o banco atual pelo banco antigo.
3. Verifique se a versao instalada e 5.0.2: `node -p "require('./package.json').version"`.

## Aplicar

```bash
cd /opt/cartoes-jp-app
pm2 stop acerttapay

# Faca tambem um snapshot do banco ATUAL, mesmo que ja exista um backup anterior.
python3 - <<'PY'
import datetime, sqlite3
src = sqlite3.connect('data/app.db')
name = f"data/app.db.before-5.0.3-{datetime.datetime.now():%Y%m%d-%H%M%S}.bak"
with sqlite3.connect(name) as backup:
    src.backup(backup)
print('Backup atual salvo em:', name)
PY

# Substitua /caminho pelo local do pacote.
unzip -o /caminho/AcerttaPay_5.0.3_Hotfix_Interface_Pagamentos.zip -d /opt/cartoes-jp-app

# Recria a estrutura de pagamentos locais perdida na migracao 5.0.0.
npm run migrate

# Simulacao SEM gravacao. Ajuste o caminho do backup original pre-5.0.0.
python3 scripts/restore-local-payments.py \
  --backup /caminho/acerttapay-backup-20261210-233356-manual.zip \
  --db data/app.db

# Somente se a simulacao corresponder aos registros esperados:
python3 scripts/restore-local-payments.py \
  --backup /caminho/acerttapay-backup-20261210-233356-manual.zip \
  --db data/app.db --apply

npm run verify:refactor
pm2 restart acerttapay
pm2 logs acerttapay --lines 60
```

O recuperador preserva pagamentos atuais que ja existam. Insere somente competencias/pessoas ausentes, valida se o banco original e o atual sao compativeis e cria mais uma copia de seguranca antes de escrever.
Se ele recusar a recuperacao, **nao restaure o banco inteiro** nem force a gravacao: preserve o ambiente e examine a mensagem de erro.

## Homologacao da interface

- `/summary/2026/12`: confirmar paineis de cartoes e pessoas, caixa das faturas e matriz de distribuicao, no mesmo layout de 4.14.16.
- Em mes aberto: registrar um **pagamento parcial manual por pessoa**, recarregar a tela e conferir 'Ja entrou', 'Ainda falta', totais e caixa.
- Em mes fechado: os campos de pagamento e vencimento devem ficar desabilitados.
- `/detalhamento`: confirmar KPIs, saude dos cartoes, entradas, saidas, calculadora e anotacoes no layout original; somente Acertos sociais deixam de existir.
- Confirmar que o resumo enviado por WhatsApp ainda gera imagem e PIX, e que amizades/convites permanecem.

## Reversao e limites

Para reverter o codigo, retorne os arquivos da instalacao 5.0.2 a partir do backup de codigo. **Nao substitua o banco corrente pelo backup de antes da 5.0.0**, pois isso eliminaria possiveis compras novas. Conserve a copia de `data/app.db` feita antes deste hotfix e a copia automatica criada pelo recuperador.

Foram validados sintaxe, templates, rotas e modelo de resumo, renderizacao de elementos da interface e recuperacao em copia do SQLite. **Nao houve teste de navegador autenticado ou envio real pela Evolution API**. Homologue em pre-producao antes de promover a producao.
