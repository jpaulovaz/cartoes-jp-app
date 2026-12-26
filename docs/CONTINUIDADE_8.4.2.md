# Continuidade - AcerttaPay 8.4.2

Baseline para a mudança: 8.4.1 aplicada pelo usuário na Pré-Produção.
Após diagnóstico de 338 compras e HTML descompactado de 3 MB, a 8.4.2
altera apenas a carga de linhas da /month e seu comportamento visual,
preservando consultas financeiras e seleção. Ver docs/releases/8.4.2.md.

**Pendente:** validar ganho de tempo real no Desktop/PWA, compras carregadas
no final da lista, filtros/ordem, modais e seleção com múltiplos lotes.
As etapas 3 de operações financeiras assíncronas continuam não implementadas.
Não afirmar homologação antes da confirmação do usuário.
