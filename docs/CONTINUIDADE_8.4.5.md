# Continuidade AcerttaPay 8.4.5

Baseline integral 8.4.4. PATCH de UI/UX autorizado: proteção da seleção múltipla em `/month` no Android PWA (seleção de texto, última compra, barra de ações), operações internas da Central sem navegação/toasts, botão contextual PWA e versão dinâmica no rodapé do menu Mais. Backend de notificações continua em `routes → controllers → services → repositories`, com leitura e exclusão por usuário e CSRF para POSTs. Nova partial `views/partials/notification-center-items.ejs` compartilhada pelo HTML inicial e preview autenticado.

Nenhuma regra financeira, parcela, rateio, competência ou tabela SQLite modificada. Continuar a homologação em Mobile 320/360/390, tablets em retrato, Desktop ≥1366, PWA cache renovado, claro/escuro; testar long-press do último item, seleção contínua com carregamento em lotes, marcação de uma/todas, exclusão individual, limpeza de todos os avisos lidos, múltiplos avisos não mostrados na prévia e botão "Abrir". Não declarar instalação/homologação antes da confirmação.

A Fase 3 de operações assíncronas financeiras em lote permanece separada e pendente de projeto. Os verificadores gerais têm falhas preexistentes; conferir `docs/releases/8.4.5.md` para os resultados e limitações.
