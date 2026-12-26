# Continuidade — AcerttaPay 8.8.0 (Acertta com consultas escolhidas pelo modelo)

**Status:** implementado e testado localmente; instalação e homologação da 8.8.0 dependem de confirmação. Não confundir entrega do pacote com deploy. A 8.7.0 foi a base de código reconstruída a partir do pacote completo 8.5.1 + incrementais 8.6.0 (e hotfix Node20), 8.6.1 e 8.7.0. O material React/Ionic foi descartado por decisão do usuário e não integra este pacote.

## Decisões

- O assistente chama-se **Acertta**. Modelo Ollama `qwen3:4b-instruct` no servidor principal (`127.0.0.1:11434`), sem acesso ao SQLite, shell, rede externa ou arquivos do host.
- **Não conceder acesso direto ao banco à IA com base em instruções de prompt.** O servidor controla identidade, permissão, parâmetros, limites, consultas SQL e formatação de valores; o modelo escolhe consultas financeiras tipadas e pode combinar resultados.
- As ferramentas do modelo são `consultar_financas` e `buscar_manual`. Qualquer ferramenta, campo, userId, tabela ou SQL não reconhecido falha sem executar consulta. O escopo sempre vem da sessão autenticada.
- Manual versionado em `docs/acertta/conhecimento/`: `MANUAL_FUNCIONAL_8.7.0.md`, `FAQ_8.7.0.md`, `MAPA_NAVEGACAO_8.7.0.md`, `trechos_conhecimento_8.7.0.jsonl`. O índice é lido localmente pelo módulo `src/acertta/knowledge.js`, que recupera no máximo dois trechos por busca.
- Sem novas migrations ou dependências npm. As mensagens e conversas continuam no SQLite do próprio usuário. Nenhuma escrita financeira. A rota continua `/acertta`, integrada ao Desktop e ao PWA EJS.

## Implementado

- `src/acertta/service.js`: o modelo interpreta a pergunta **antes** das consultas; suporte a até quatro ferramentas em dois ciclos e síntese natural; histórico somente da conversa autenticada, orçamento de requisições e saída financeira lastreada em valores do backend.
- `src/acertta/query.js`: ferramenta genérica de consulta financeira com seleção por assunto, mês/ano, pessoa, cartão, dia e intervalos de até 24 meses (categoria até 12), sem identificação de outro usuário nem SQL livre.
- `src/acertta/knowledge.js`: pesquisa do manual local, classificação de relevância, links internos pré-aprovados; links de administração restritos ao papel do usuário.
- `public/acertta.js`: links internos clicáveis com parsing seguro usando nós DOM (sem `innerHTML` da resposta da IA). `views/acertta.ejs`: sugestão de ajuda no início do chat.
- Validação pós-resposta rejeita valores monetários não presentes nos resultados financeiros e prefere dados confiáveis a números fabricados. Não é uma prova de correção semântica de todos os textos.

## Limitações e validação necessária

- O Qwen3 4B e o contexto inicial 2.048 tokens podem interpretar mal perguntas complexas. **Testar em ambiente real o tool calling** com janeiro/2027 após out–dez/2026, pagamentos de Rafael, descrição da tela Compras, links e resposta mista (valor + onde consultar).
- A camada financeira utiliza os cálculos de `getSummary`, `getAnalytics` e os repositórios existentes. Não expor SQL arbitrário para aumentar autonomia. Algumas dúvidas fora das ferramentas precisarão de esclarecimento.
- A carga de comparações grandes deve ser acompanhada para não bloquear o event loop do aplicativo. Verificar CPU/RAM/VRAM e a latência do Ollama, em especial quando houver execução concorrente de outros serviços.
- Testar com duas contas de dados fictícios e tentativas de injeção; confirmar isolamento de histórico, ferramentas, links e informações compartilhadas.
- Validar tema claro/escuro e campo de digitação Mobile/PWA de 320, 360 e 390 px. A presença da classe de CSS não equivale a homologação visual.

## Instalação

Após aplicar o incremental **sobre 8.7.0** na branch `desenvolvimento`, fazer backup e executar:

```sh
cd /opt/cartoes-jp-app
git pull --ff-only
sh scripts/install-preprod-8.8.0.sh
```

Sem `npm ci`, `npm install`, `npm run migrate` ou mudança `.env` neste pacote. Fechar e reabrir o PWA (cache atualizado). O instalador interrompe antes do restart se houver falha nos testes ou nos checks.

**Rollback:** reverter o commit da 8.8.0 para a 8.7.0 e reiniciar somente `acerttapay` no PM2. Nenhuma migração ou dado financeiro alterado pelo PATCH. O histórico de conversas persiste.

**Origem da verdade na retomada:** pacote completo consolidado mais atual disponível + incrementais efetivamente instalados; comparar com `package.json`/lock, README e docs; não utilizar os estudos React/Ionic como baseline.
