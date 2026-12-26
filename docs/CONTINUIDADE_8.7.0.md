# Continuidade — AcerttaPay 8.7.0

- **Baseline:** pacote completo consolidado AcerttaPay 8.5.1 + 8.6.0 Acertta + hotfix de Node20 + incremental 8.6.1, homologado pelo usuário. Próximo pacote 8.7.0 não instalado até nova confirmação.
- **React/Ionic abandonados** por decisão expressa; não usar branches/POCs/arquivos dessa experiência.
- Ollama `qwen3:4b-instruct`, endpoint local `127.0.0.1:11434` e GTX 1050 Ti com 2.048 tokens de contexto. Serviço no host principal independente do Node.js. Não fazer manutenção destrutiva de dados.
- **Código novo:** `src/acertta/periods.js`, `src/acertta/insightsRepository.js`, `src/acertta/advancedFinance.js` e integração de ferramentas em `src/acertta/routes.js`, nova orquestração em `src/acertta/service.js`. `controller.js` apresenta primeiro nome; `views/acertta.ejs` e `public/acertta.{css,js}` corrigem PWA. Sem migration.
- **Capacidades:** datas relativas usam o calendário de São Paulo, sem confundir com a competência selecionada; consulta histórica, comparação de até 24 competências, categorias até 12, médias/diárias, parcelas futuras registradas e perguntas simples de continuação. O modelo não tem acesso livre ao SQLite nem escreve dados.
- **Limite de interpretação:** referências fora das ferramentas e perguntas muito ambíguas podem exigir esclarecimento; não prometer qualquer pergunta respondida corretamente. Diferenciar competência de data efetiva/compra e total integral de participação do usuário.
- **Testes:** `node --test tests/acertta/*.test.js tests/ui/v8-6-1-acertta-pwa.test.js`. Ampliar regressões em produção apenas com autorização. Homologação visual em dispositivos reais obrigatória.
- **Deploy:** `git pull --ff-only && sh scripts/install-preprod-8.7.0.sh` na branch `desenvolvimento`. Reabrir PWA; sem migration/npm install/env.
- **Rollback:** reverter ao commit 8.6.1, reiniciar PM2, manter SQLite e histórico. Não afirmar instalação ou homologação sem confirmação.
