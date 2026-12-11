# AcerttaPay 5.0.0 - Instalação (pacote corrigido)

ATENÇÃO: Este pacote SUBSTITUI `AcerttaPay_5.0.0_Atualizacao.zip`.
Não instale o pacote anterior: ele removia indevidamente o Pix dos resumos por WhatsApp.

Esta atualização pressupõe a versão 4.14.16 **ainda não atualizada**. Se você já instalou o ZIP anterior, primeiro restaure **código e banco da versão 4.14.16** pelo mesmo backup, e só depois aplique este pacote.

## Instalação em pré-produção

1. Pare a aplicação (PM2, systemd ou Docker conforme seu ambiente).
2. Faça backup completo do diretório atual, incluindo `.env`, `data/app.db`, eventuais arquivos `-wal`/`-shm` e os arquivos de configuração. Nunca apague manualmente arquivos SQLite ativos.
3. A partir da raiz do projeto (onde está `package.json`):

```sh
unzip -o /caminho/AcerttaPay_5.0.0_Atualizacao_Corrigida.zip -d /caminho/do/acerttapay
cd /caminho/do/acerttapay
sh REMOVER_OBSOLETOS_V5.sh
npm test
npm run migrate
```

4. Reinicie o aplicativo e confira as operações abaixo em pré-produção.

`npm test` é uma verificação **estática** enquanto a suíte de caracterização estiver ausente. Não substitui teste real. A inicialização normal também roda migrações: nunca inicie a v5 sem backup completo.

## Checklist essencial

- Configurações > Pix: chave anteriormente cadastrada aparece e pode ser salva.
- Fechamento > Distribuição por pessoa > Enviar no WhatsApp: resumo da pessoa abre e mostra os lançamentos corretos.
- Com a chave Pix ativa, a prévia contém QR Code, quando a dependência estiver instalada, e código copia e cola.
- Via Evolution API, a imagem é enviada e a **segunda mensagem** contém o código Pix. Faça um teste para seu próprio número antes de enviar a terceiros.
- Compras, parcelas, faturas, pessoas, amizades e meses fechados permanecem acessíveis.
- A aba Acertos e as confirmações de cobranças entre usuários não aparecem.

O banco é migrado de forma destrutiva quanto aos **dados de cobranças compartilhadas**. A v5 preserva as colunas `people.pix_*`, modelos `whatsapp.summary.*`, compras, alocações e amizades. A restauração exige código e banco antigos **juntos**.

Se utiliza n8n em outro servidor, remova/desative o antigo workflow Acertos 4.1 nessa instalação separadamente; o ZIP não o altera remotamente.

## Limites da validação

Foram executados teste estrutural de JS/EJS/JSON, aplicação incremental sobre uma cópia do projeto, teste de geração EMV Pix e simulação SQLite da remoção de tabelas sociais usando cópia do backup. Não foram executados login real, interface no navegador nem envio efetivo pela Evolution API neste ambiente. Homologue antes de atualizar a produção.
