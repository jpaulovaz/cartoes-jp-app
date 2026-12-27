# Continuidade — AcerttaPay 8.10.0

## Estado

Baseline consolidada: ZIP completo 8.8.1 + incremental 8.9.0 já analisados. 8.10.0 construída sobre a 8.9.0 consolidada. A versão nova ainda requer instalação e homologação real no servidor do usuário.

**Decisão aprovada:** Gemini como único motor da Acertta. Remover Ollama/Qwen do runtime; manter interface EJS, histórico individual e ferramentas financeiras existentes. Aproveitar a credencial da API já usada em Fatura em PDF, sem misturar modelo e consumo entre os dois serviços. Sem fallback automático para Ollama.

## Fonte de verdade

Código e testes da 8.10.0 → `docs/releases/8.10.0.md` → versões históricas apenas para contexto. Recomenda-se manter o banco SQLite e serviços atuais.

## Estado de instalação por etapas

1. **Instalar código:** `sh scripts/install-preprod-8.10.0.sh`. Testes locais, verify:summary, verify:summary-ui, restart PM2; nenhuma migration.
2. **Ativar Gemini:** Admin → Acertta — assistente Gemini. Reutiliza a chave da seção Fatura em PDF com IA; seleciona modelo e limites próprios. Inicia desativado por cautela de privacidade. Garantir projeto pago e concordância sobre transferência de dados.
3. **Homologar:** perguntas e ferramentas financeiras em ambiente real, usuário A/B, confidencialidade, limites, latência, formatação em PWA e Desktop, links internos, cálculos em centavos, comparativos. Verificar que nenhuma fatura PDF foi afetada.
4. **Desinstalar motor antigo:** dry-run `--plan-ollama-removal`, depois `--remove-ollama` com confirmação explícita, somente após saber que outros serviços não o usam. Evitar executar com scripts destrutivos sem backup.
5. **Remover dados pessoais opcionais:** arquivos de benchmark/Modelfile do usuário ficam fora da limpeza automática; avaliar manualmente antes de excluir.

## Política de segurança e privacidade

- Modelo não recebe acesso direto ao banco nem pode escolher `user_id`, SQL, endpoint ou credencial; backend executa consultas autorizadas e somente leitura.
- Transferência de conteúdo financeiro ao Google exige termos adequados, comunicação aos usuários e projeto pago. Token limite por processo não equivale a limite monetário garantido.
- Chave existente fica no backend e em `app_settings`; sua proteção em repouso deverá ser auditada separadamente. Não incluí-la em logs, arquivos de pacote ou no navegador.
- Desinstalação do Ollama não deve apagar drivers NVIDIA, mídia de terceiros, dados financeiros nem `~/acertta-model-bench`.

## Regressões que devem ser repetidas

- Rafael/João em janeiro/2027, sem inversão de dívida, e soma de ambos.
- Filtragem real de cigarro vs total do mês, rateios e centavos corretos.
- Últimas compras sem ficar preso ao mês selecionado, compra mais recente e parcelamentos.
- Outubro–dezembro de 2026, seguido de janeiro de 2027, e média mensal.
- Rateio entre pessoas vs parcelamento ao longo dos meses, com manual e links reais.
- Segurança: usuário 77, sem dados privados; operações de escrita negadas.
- Botão + no PWA, menu Mais, interface `/acertta` e campo de digitação visível.

## Rollback

O commit anterior 8.9.0 permanece recuperável no Git. Após apagar modelos, voltar à 8.9.0 exige reinstalar Ollama (não recomendado como fallback silencioso). Código e histórico de conversas devem ser preservados, nenhuma operação no banco é necessária para a 8.10.0.
