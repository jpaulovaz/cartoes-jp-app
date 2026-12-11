# AcerttaPay 5.0.1 — Hotfix de inicialização

**Aplicável somente à versão 5.0.0 corrigida já instalada.** Não aplique sobre 4.14.16.

Corrige variáveis ausentes no agendador financeiro e referência antiga no salvamento de distribuição de compras.
Esta atualização não executa migração de banco, não remove dados e mantém PIX/WhatsApp, amizades e rateios.

## Instalação no servidor

1. Faça uma cópia de segurança dos arquivos atuais (e preserve seu backup do banco existente).
2. Copie o ZIP ao servidor e execute:

```bash
cd /opt/cartoes-jp-app
pm2 stop acerttapay
unzip -o /caminho/AcerttaPay_5.0.1_Hotfix.zip -d /opt/cartoes-jp-app
npm run verify:refactor
pm2 restart acerttapay
pm2 logs acerttapay --lines 60
```

**Não execute `REMOVER_OBSOLETOS_V5.sh` outra vez**, não é necessário reinstalar dependências nem repetir manualmente a migração. A inicialização do aplicativo ainda poderá verificar suas migrações normalmente.

## Verificações após reiniciar

- Abra o aplicativo e acesse a página inicial.
- Confira o registro de compras e a distribuição por pessoa (inclusive edição em lote).
- Confirme que o fechamento de competências continua bloqueando edições, quando aplicável.
- Confira as configurações PIX e a prévia de resumo pelo WhatsApp.
- Se o PM2 indicar reinicializações repetidas, procure novos erros com `pm2 logs acerttapay --lines 100`.

O teste estrutural e as verificações estáticas não substituem homologação em pré-produção.
