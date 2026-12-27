# Continuidade tecnica - AcerttaPay 8.10.2

**Baseline de origem:** 8.10.1 consolidada (8.8.1 completa + 8.9.0 + 8.10.0 + 8.10.1). Validar `package.json`/lockfile em todo novo chat. Instalacao e homologacao 8.10.2 no servidor **nao confirmadas**.

**Decisoes:** Acertta e' o mascote masculino inspirado livremente em foto do usuario, estilo desenho/cartoon em verde/branco. Abertura com personagem estatico, consulta com avatar animado (somente rosto) e duas linhas de texto. Personalidade Gemini mais simpática e com emojis moderados, mas com disciplina financeira absoluta. Outros provedores locais nao retornam ao runtime; importacao de faturas Gemini permanece independente.

**Implementado no PATCH:** assets e CSS/JS da interface, cache, prompt Gemini, recuperacao de contexto da conversa, verificacao de proveniencia (pessoa/mes/metrica), indice de manual ativo para Admin/IA, regressões em mocks. Nao ha migrations, nova dependencia, mudanca `.env` ou escrita financeira.

**Pendente de homologacao:** testar conversas reais encadeadas com duas pessoas, compras recentes versus parceladas, filtros de compras, gastos x faturas em janeiro, orientacoes de manual/Admin; comparar com Summary. Fazer QA em Desktop e Mobile/PWA 320/360/390px, ambos temas, teclado visivel e `prefers-reduced-motion`. Verificar cache atualizado e carga dos assets com rede lenta. Ver `docs/acertta/HOMOLOGACAO_GEMINI_8.10.2.md`.

**Seguranca:** perfil do usuario autenticado e computo em centavos continuam no backend. Nenhum SQL livre ao modelo, nenhuma alteracao financeira. A chave Gemini e' somente no backend. Remocao de Ollama do SO **nao faz parte** da instalacao e continua restrita ao script opcional de dry-run e confirmacao.

**Proxima etapa:** receber homologacao real, coletar resposta e consulta que falhou, corrigir estruturalmente com autorizacao explicita. Nao presumir sucesso de simulacoes em producao.

**Ultima verificacao local de entrega:** 94/94 testes dirigidos aprovados; 1.328 testes gerais, 1.136 aprovados, 191 falhas preexistentes e 1 ignorado; verificadores summary/summary-ui aprovados; refactor/deployment/ui-theme/rebrand com pendencias anteriores. Previa Chromium em 320 escuro reduced-motion, 390 claro e 1366 claro; nao e homologacao autenticada.
