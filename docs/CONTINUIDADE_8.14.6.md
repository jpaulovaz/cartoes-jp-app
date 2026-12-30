# Continuidade — AcerttaPay 8.14.6

- Baseline confirmada: 8.14.5 (reconstruída a partir da base completa 8.11.1 e incrementais, package e lock em acordo).
- Pedido: eliminar completamente da página da instituição o banner/painel `Compras autorizadas na reconexão`; usuário confirmou que PicPay R$ 115,49 foi importada. Não reimportar nem alterar registros existentes.
- 8.14.6 remove apenas a UI paralela, seus assets, testes antigos de UI e atualiza versões/cache. Não modifica `src/pluggy`, migrations, políticas, links, compras ou decisões.
- Permanecem acessíveis a aba **Importação** e a central de **Duplicidades**, e a revisão de pendências genuínas no modal do lápis somente quando necessária.
- Backend 8.14.5 (serviço/rotas) permanece por compatibilidade/auditoria. Atenção a operações antigas ainda em andamento (instalador bloqueia).
- Limite: a política auto/next NÃO é ampliada e compras históricas explicitamente aprovadas fora do intervalo usual podem necessitar integração futura com o fluxo normal. Não presumir importação automática.
- Para empacotar incremental: arquivos novos/modificados mais remoções explícitas via `git rm` do JS de UI e teste obsoleto. Não excluir tabelas de banco.
- Testes e homologação: conferir não existência do painel após recarregar HTML no Desktop/PWA, SW atualizado, importação/duplicidades habituais disponíveis, compras existentes preservadas e nenhuma rotina de importação executada pela instalação.
- Próxima discussão arquitetural (não implementada aqui): consolidação segura de importações históricas dentro do fluxo normal, evitando UI e decisões paralelas; investigar diretamente na baseline antes de desenvolver.
