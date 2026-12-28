# Continuidade — AcerttaPay 8.11.1

**Baseline:** 8.11.0 reconstruída a partir do pacote completo 8.8.1 e incrementais entregues até 8.11.0; conferida versão package/lock. **Instalação/homologação da 8.11.1:** pendentes até confirmação do usuário.

## Escopo aprovado

Corrigir rolagem do chat ao enviar pergunta, exibir a animação completa e, ao chegar a resposta, mostrar o conteúdo sem encobrir início/final; não rolar a página inteira nem retomar scroll se usuário estiver lendo histórico. Priorizar Desktop e aplicativo no celular, inclusive teclado virtual.

Atualizar instruções do Gemini e índice de manual: o campo Valor total (R$) do cadastro manual recebe a compra inteira; número de parcelas informado separadamente. Confirmado em `server.runtime.js` e formulários de Desktop/celular. Exemplo R$ 1.000 em 10 vezes = 10 x R$ 100. Em casos de centavos, a última parcela recebe a diferença. Não alterar código financeiro.

Linguagem voltada ao usuário: "aplicativo no celular", "no computador, pelo navegador", "divisão da compra entre pessoas". Entender "rateio" como sinônimo, sem exibir jargão desnecessariamente. Não confundir compra dividida entre pessoas com compra parcelada em meses.

## Implementação

- `public/acertta.js` / `views/acertta.ejs`: scroll após DOM e cache-bust; `public/sw.js` cache da 8.11.1.
- `src/acertta/service.js`: prompt e apresentação textual. `src/acertta/knowledge.js`: índice ativo versionado `8.11.1`.
- Novo manual e índice em `docs/acertta/conhecimento/`. Mantidos manuais anteriores para auditoria; sem novas rotas, cálculos, migrações, dados ou permissões.

## Verificação em Pré-Produção

Abrir chat Desktop e aplicativo no celular (320/360/390 px). Testar pergunta, indicador de consulta, resposta curta, resposta longa, rolagem manual enquanto consulta e teclado virtual. Para documentação, perguntar "Como cadastro uma compra parcelada?", verificar Valor total (R$) com exemplo completo e vocabulário sem jargão. Comparar com formulário real sem criar compras fictícias em banco com dados reais.

Rollback simples para 8.11.0 via commit/PM2/cache. Preservar Gemini e a chave compartilhada; Ollama não deve voltar ao aplicativo. Desinstalação do host continua operação separada com confirmação.
