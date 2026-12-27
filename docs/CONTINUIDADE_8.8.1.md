# Continuidade — AcerttaPay 8.8.1

**Baseline de implementação:** AcerttaPay 8.8.0, reconstruída e conferida a partir da 8.5.1 consolidada e incrementais efetivos. Código/lock alinhados na 8.8.1. **Status:** correção implementada e empacotada; instalação e homologação dependem de confirmação. As provas React/Ionic foram abandonadas e não são referência.

## Origem da correção

Conversas reais da Acertta mostraram: (1) “Quanto Rafael pagou nos últimos seis meses?” recusado incorretamente como acesso à conta de Rafael; (2) “E janeiro?” após outubro–dezembro/2026 com ano errado ou resposta truncada; (3) ajuda de rateio inventando financiamento/parcelas; (4) Markdown bruto e links de gastos pessoais sempre para Análises. O usuário pediu privilegiar **Resumo** quando consultar pagamentos, rateios e valores individuais.

## Implementado

- O modelo continua escolhendo entre `consultar_financas` e `buscar_manual`. O backend **não** passa o banco, SQL, `userId` escolhido pelo modelo ou qualquer permissão de escrita.
- `src/acertta/service.js`: orientação diferenciando acertos por pessoa da conta do usuário versus contas privadas de terceiros; exigência de evidência financeira; recuperação do manual para dúvidas de uso; detecção de respostas interrompidas e síntese curta com fatos; mensagens mais naturais sem jargão.
- `src/acertta/conversationContext.js`: referência mensal implícita baseada na conversa recente; um nome de mês sem ano usa o mês mais próximo do último intervalo explícito; ano explicitado na pergunta prevalece.
- `src/acertta/query.js`: mantém validação de ferramenta, parâmetros e identidade no servidor; links financeiros para `/summary/AAAA/MM` quando os dados dizem respeito a gastos pessoais, acertos e comparativos, exceto categorias (Análises), compras (Compras) e faturas individuais (Cartões e faturas).
- `docs/acertta/conhecimento/`: manual/FAQ 8.8.1 com diferença explícita entre rateio e parcelamento e índice versão 8.8.1; termos de busca são metadados de conhecimento, **não regras por frase**. O código limita respostas do modelo a evidências e utiliza uma restrição declarativa do manual para evitar tratar rateio como financiamento.
- `public/acertta.js` e `.css`: Markdown limitado (parágrafos, listas, negrito, links internos autorizados) por DOM seguro, sem `innerHTML` de mensagens da IA.
- Cache PWA e links de assets versionados. Sem novas migrations, dependências npm nem alterações do banco financeiro.

## Testes e limitações

- Testes dirigidos: `node --test tests/acertta/*.test.js tests/ui/v8-6-1-acertta-pwa.test.js`.
- Regressões para recusa sobre pessoa, janeiro após dezembro, consultas de seis meses, rateio versus parcelamento, truncamento, links e renderização segura.
- Validar ao vivo com Qwen3 4B local (GPU 4 GB, contexto por requisição 3072 tokens; verificar se permanece 100% na GPU), pois um modelo pode ainda decidir incorretamente ou responder de modo incompleto. **Não garantir que toda resposta em linguagem natural seja semanticamente correta.** Testar duas contas, revisão financeira contra `/summary`, e desempenho sob carga.
- Sem acesso direto do modelo ao SQLite e sem ação financeira de escrita.

## Instalação e rollback

Após publicar pacote incremental sobre 8.8.0 na branch `desenvolvimento`:

```sh
cd /opt/cartoes-jp-app
git pull --ff-only
sh scripts/install-preprod-8.8.1.sh
```

O instalador interrompe antes de reiniciar o PM2 se a verificação falhar. Não exige migration, `npm install`, `npm ci` nem `.env`. Fechar e reabrir PWA para cache atualizado.

Rollback: reverter o commit da 8.8.1, reiniciar apenas PM2 `acerttapay`. Conversas e dados financeiros são preservados.

**Continuidade:** sempre solicitar pacote completo consolidado mais recente e confirmar `package.json`/lockfile; documentação não substitui o código instalado.
