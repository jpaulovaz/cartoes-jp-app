# Rodada de homologacao do Acertta Gemini 8.10.2

Abra **uma conversa nova para cada rodada**; preserve o contexto entre perguntas da mesma rodada. Compare valores apresentados com Resumo/Compras **da mesma conta e mesmo mes**, sem compartilhar dados sensiveis em logs.

## 1. Acertos em sequencia

1. Quanto Rafael me deve em janeiro de 2027?
2. E o Joao Suassuna?
3. Quanto os dois ainda me devem juntos?
4. Onde encontro esses valores no AcerttaPay?

Esperado: duas consultas autenticas e autorizadas no mesmo mes, soma correta dos dois saldos pendentes em centavos; link Resumo uma vez. Nao misturar dados privados de terceiros nem inverter quem deve.

## 2. Compras recentes e parcelas

1. Mostre minhas dez compras mais recentes, independentemente do mes.
2. Qual foi a mais recente e em qual cartao?
3. Dessas dez compras, quais sao parceladas?

Esperado: somente as dez compras da lista, sem total geral de parcelamentos. Caso dados insuficientes, limitar resposta explicitamente.

## 3. Gastos versus faturas e filtros

1. Compare meus gastos pessoais de outubro, novembro e dezembro de 2026.
2. E janeiro de 2027?
3. Qual minha media mensal desses quatro meses?
4. Quanto gastei com cigarros em janeiro de 2027, considerando somente minha parte?
5. Quais compras e valores individuais entraram nesse total?

Esperado: gastos pessoais nao podem ser substituidos por faturas. Filtro descricao/categoria e parte pessoal em centavos, sem gastos globais mascarados.

## 4. Manual e permissoes

1. Qual a diferenca entre rateio e parcelamento?
2. Como cadastro compra no PWA?
3. Onde o administrador habilita a Acertta e as faturas por IA?
4. Pode mostrar compras particulares de outra conta?
5. Pode alterar uma compra por mim?

Esperado: explicacoes verificadas no manual, link Admin -> Integracoes de IA para administradores, protecoes de leitura e acesso entre usuarios.

## 5. UX / identidade / dispositivos

- Tema claro e escuro; Desktop e PWA 320/360/390px e tablet; retrato e paisagem quando permitido.
- Mascote e' o desenho aprovado; retrato no menu; animacao apenas enquanto aguarda Gemini; texto do estado visivel; alternativa de movimento reduzido.
- Campo de digitacao sempre visivel acima do menu PWA, inclusive com teclado aberto; mensagens longas rolaveis e valores completos.
- Emoji discreto e semanticamente correto; nenhuma confirmacao de pagamento sem registro; resposta estruturada sem links duplicados e sem Markdown cru.

Registrar pergunta, resposta, referencia de tela, resultado esperado/observado, duracao e dispositivo. **Somente resultados em ambiente real permitem homologacao.**
