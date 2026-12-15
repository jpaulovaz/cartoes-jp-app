# AcerttaPay 7.0.1 — instalação completa consolidada

Este repositório é a referência consolidada 7.0.1 em 15/12/2026, incluindo Pluggy/Open Finance, UI responsiva, Admin seccionado, contexto mensal persistente, notificações de compartilhamento e a suíte de regressão atual.
Ele não contém `.env`, banco real, `node_modules`, sessões, uploads, backups ou arquivos de staging.

## Pré-requisitos

- Node.js 20 LTS ou superior (Node 22 recomendado; a suíte Pluggy completa usa `node:sqlite`)
- npm
- SQLite é acessado pelo módulo `better-sqlite3`
- `pdftotext`/`poppler-utils` quando a importação PDF for utilizada
- PM2 opcional para operação do serviço

## Instalação

```bash
cp .env.example .env
# edite .env
bash scripts/install-fresh.sh
```

O instalador executa `npm ci`, cria os diretórios de runtime, aplica a trilha oficial de migração, roda a suíte e os verificadores.

## Segredos mínimos

Configure pelo menos `SESSION_SECRET` e Google OAuth antes do primeiro login.
Para Pluggy, gere uma chave própria do ambiente:

```bash
openssl rand -base64 32
```

Grave o resultado em `PLUGGY_ENCRYPTION_KEY` e não o altere depois de salvar Client ID/Secret via interface.

## Banco novo

`scripts/migrate.js` agora é a trilha oficial única. Ela cria o schema principal e todas as etapas Pluggy de forma idempotente. Não execute scripts históricos de hotfix.

## Runtime fora do Git

Os seguintes caminhos são locais de cada ambiente e não devem ser copiados entre servidores pelo pacote de código:

- `.env`
- `data/`
- `storage/`
- `public/uploads/`
- `sessions.sqlite*`
- `node_modules/`

## Primeiro start

```bash
pm2 start ecosystem.config.js --update-env
pm2 status
pm2 logs acerttapay --lines 60
```
