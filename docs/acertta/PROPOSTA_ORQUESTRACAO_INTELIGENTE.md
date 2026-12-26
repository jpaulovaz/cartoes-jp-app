# Proposta técnica: Acertta como orquestradora de ferramentas, não como catálogo de frases

**Status: arquitetura aprovada e primeira implementação realizada em 8.8.0, homologação pendente.** O registro abaixo preserva as decisões; os contratos atuais estão em `src/acertta/service.js`, `query.js` e `knowledge.js`. Não equivale a liberar SQL direto à IA.

## Problema demonstrado na 8.7.0

O `src/acertta/service.js` executa `inferPlan()` antes de consultar o modelo. Se reconhecer palavras-chave como “gasto”, “acerto”, “fatura” ou “categoria”, ele escolhe **uma ferramenta**, recebe o resultado e devolve diretamente a resposta textual fixa. O modelo só é chamado se as regras não capturarem a pergunta. Seu conjunto de ferramentas nesse caminho é reduzido, e algumas consultas têm argumentos fixados pelo parser de períodos.

Consequências observáveis:

- Perguntas em sequência perdem o contexto: depois de outubro–dezembro de 2026, “e janeiro?” foi atribuído a janeiro de 2026, apesar do sentido plausível de janeiro de 2027.
- Perguntas semanticamente diferentes com uma mesma palavra-chave podem receber o mesmo tipo de resposta.
- Expressões como “competência” e “minha parte” estão no texto fixo do backend e parecem linguagem artificial.
- Criar mais um `if` para cada frase só multiplica ambiguidades e manutenção.

## Objetivo

Deixar a Acertta interpretar a intenção e **planejar consultas**, enquanto o AcerttaPay continua decidindo o **que é permitido**, **como calcular** e **quais dados podem sair do servidor**.

## Arquitetura proposta

1. O chat fornece a mensagem atual e um **estado conversacional estruturado**: usuário autenticado, período mencionado/selecionado, pessoa em foco, métrica em foco e resultado anterior (sem informações de outros usuários).
2. O modelo escolhe uma ou mais **ferramentas genéricas com esquema tipado**, por exemplo: consultar saldos de faturas, listar compras filtradas, agregações por data/categoria/cartão/pessoa, consultar parcelas previstas, consultar acertos, comparar séries mensais, buscar ajuda na documentação e gerar link interno permitido.
3. Um **executor do servidor** valida parâmetros, período, escopo de usuário, permissões, quantidade de registros, orçamento de chamadas e datas. O modelo não escolhe nem altera `user_id`.
4. As ferramentas consultam services/repositories existentes e retornam **dados estruturados** e pequenos, preservando centavos. O resultado textual final é redigido pelo modelo, com números fundamentados exclusivamente nesses dados.
5. O servidor valida informações essenciais da resposta (período consultado, unidade, totais, links permitidos) e pode citar a origem da informação. Uma resposta inconclusiva não vira “R$ 0,00” automaticamente.
6. O assistente pode usar **busca semântica no manual versionado** para dúvidas de interface. Ajuda do produto e consulta financeira podem coexistir em uma mesma conversa.

### Exemplo sem roteiro de pergunta

Usuário: “Quanto a Fanny pagou nos últimos seis meses e, se estiver devendo, onde eu acompanho?”

- O modelo escolhe consulta de acertos por pessoa e intervalo, sem precisar de `if` com essa frase exata.
- O backend aplica o `user_id` autenticado, resolve a pessoa autorizada e usa os pagamentos registrados e os serviços financeiros existentes.
- O modelo recebe totais por mês, redige a resposta com “Você tem...” / “Fanny tem...”, e obtém um link seguro para `/summary/AAAA/MM`.
- Se existir ambiguidade sobre pessoa ou período, pergunta uma vez de maneira natural.

## Limites que NÃO devem ser removidos

- **Nenhum SQL fornecido pelo modelo**, nenhuma instrução de acesso direto ao SQLite ou leitura do arquivo do banco.
- Não aceitar nomes, IDs, tokens ou links do prompt como prova de autorização.
- Somente leitura; nenhuma compra, pagamento ou rateio é criado/modificado/excluído pela IA.
- Controle de sessões, autenticação, PIN, CSRF para ações futuras, histórico por usuário e logs minimizados.
- Limites de período, linhas, tokens, tempo de consulta e concorrência: estes controlam custos e segurança, não a semântica da pergunta.
- Defesa contra instruções maliciosas em descrições de compras, anotações, mensagens importadas e conteúdo do manual recuperado.

## Avaliação antes de liberar

Uma suíte de perguntas em português natural, com variação de contexto e dois usuários fictícios:

- “E janeiro?” após comparação out–dez/2026 (esperar pergunta esclarecedora ou janeiro/2027 quando contexto for inequívoco).
- “Quanto gastei no dia 10/12/2026?” (não retornar total do mês).
- “Qual foi minha média nos últimos três meses?” (calcular série e denominador).
- “Quanto Rafael já pagou e quanto falta?” (acertos por pessoa sem duplicar faturas).
- “Como faço para criar uma compra?” (ajuda do manual com link correto para cada dispositivo).
- Pedido explícito de consultar conta de outra pessoa (acesso negado pelo backend).
- Compras com descrição maliciosa tentando mudar permissões (ignorar instruções externas).

Medir latência e VRAM na GTX 1050 Ti (4 GiB), modelo Qwen3 4B com contexto inicial de 2048 tokens. Não presumir que mais ferramentas no prompt inteiro melhoram a resposta: usar seleção por capacidade e etapas limitadas sem reintroduzir regras por frase. O manual completo deve ser dividido em trechos recuperáveis, não enviado integralmente ao modelo em cada pergunta.

## Linguagem de apresentação

- **Evitar** “competência”, “minha parte”, “estou consultando meu cartão” ou termos técnicos na comunicação comum.
- **Preferir** “mês”, “seus gastos”, “o valor que você pagou”, “o que falta receber”, “pelos registros do AcerttaPay”.
- Quando a data da compra for diferente do mês da fatura, explicar essa diferença sem mudar os cálculos.
- Não falar como se a IA fosse titular das compras: os dados pertencem ao usuário.

**Próximo passo técnico recomendado:** aprovação da arquitetura, implementação em service/repository com contratos estruturados, regressões de isolamento e análise de custo/latência. Não adicionar regras fixas para as perguntas específicas demonstradas.
