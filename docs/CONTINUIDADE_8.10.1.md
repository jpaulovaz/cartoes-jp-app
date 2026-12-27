# Continuidade técnica — AcerttaPay 8.10.1

**Baseline de origem:** pacote completo 8.8.1 + incrementais 8.9.0 e 8.10.0. Conferir sempre a versão efetiva no pacote futuro.

**Decisão aprovada:** Gemini como único provedor de conversação da Acertta; não manter Qwen/Ollama como fallback. Interface, controles financeiros, manual e histórico individual preservados. Credencial Gemini compartilhada com faturas, mas ativação, modelos e limites independentes. Remoção do Ollama do computador fica separada e explícita após homologação.

**Implementado:** única seção Admin `ai`, campos reunidos, aliases de navegação antigos, proteção contra POST antigo e campos faltantes, paleta do Admin, manual/index ativos sem referência ao motor anterior, atualização de cache e instalador. A importação de faturas continua com seus mesmos nomes de settings, lógica e modelos configurados.

**Pendente de homologação:** interface real (Desktop, 320/360/390px Mobile/PWA, claro/escuro), salvamento com chave real mascarada, respostas e custos reais do Gemini e uso em conta adicional para autorização. Não confundir testes simulados com a homologação física.

**Segurança:** autorização de usuário e cálculos em services/repos existentes; a IA não executa SQL livre. Não expor chave a EJS/PWA. O envio de dados ao Google exige revisão de privacidade e projeto pago com controle de consumo. Não executar exclusão do serviço nem apagar pesos sem confirmação e verificação de dependências externas.

**Próxima validação funcional:** executar as rodadas de `docs/acertta/HOMOLOGACAO_GEMINI_8.10.1.md`; coletar respostas que falharem e diagnosticar ferramenta, parâmetros, evidências, contexto e UI antes de aprovar outra correção. Não treinar respostas fixas por frase.
