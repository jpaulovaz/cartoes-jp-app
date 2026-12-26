# Continuidade — AcerttaPay 8.6.0 (Acertta)

- **Baseline obrigatória:** pacote completo AcerttaPay 8.5.1 homologado, ZIP `cartoes-jp-app-current-baseline(2).zip`. Linha React/Ionic completamente ABANDONADA; não incorporá-la nem retomar POCs.
- **Motor disponível no host principal:** Ollama, `qwen3:4b-instruct`, 100% GPU GTX 1050 Ti, contexto 2048, API `127.0.0.1:11434`, `OLLAMA_NO_CLOUD=1`, serviço systemd. Confirmado por usuário, não verificado remotamente nesta execução.
- **Nome aprovado:** Acertta.
- **8.6.0 adiciona:** rota `/acertta`, histórico por usuário, consultas somente leitura reutilizando resumo/analytics, sem mudanças financeiras.
- **Modelo de segurança:** usuário obtido exclusivamente da sessão; nenhum parâmetro `user_id` proveniente do modelo; autorização em todas as rotas e CSRF; todas queries de chat escopadas; motor loopback; sem SQL livre. Testes de isolamento com dois usuários.
- **Integração:** `src/acertta/{schema,repository,purchasesRepository,finance,service,controller,routes}.js`; `views/acertta.ejs`; `public/acertta.{css,js}`; navegação `views/partials/{header,footer}.ejs`; migration em `scripts/migrate.js`.
- **Financeiro:** `buildMonthlyReviewViewModel` já existente é fonte de verdade. Periodicidade de competência e pagamentos em centavos, sem efeito no banco financeiro.
- **Deploy:** novo minor 8.6.0, incremental, `npm run migrate`, restart PM2 e reabrir PWA. Sem `npm install` e sem `.env` novo. Não afirmar pré-produção instalada até confirmação.
- **Riscos restantes:** testar modelo real, tempo de resposta GPU/CPU e chat no navegador; avaliar resultados e falsos positivos de intenção. Modelo compacto não responde qualquer pergunta sem ferramenta específica.
- **Rollback:** reverter código para 8.5.1; deixar tabelas aditivas no DB, nunca apagar histórico sem autorização.
- **Estado atual:** implementado no ambiente de desenvolvimento e testes locais executados. Instalação e homologação do usuário pendentes.

Consultar `docs/releases/8.6.0.md` para detalhes de segurança, testes e validação.
