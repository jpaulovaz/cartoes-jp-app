## AcerttaPay 5.0.2 - Hotfix de resumo mensal

### Corrigido
- Resolvido o erro HTTP 500 ao abrir o resumo mensal (`/summary/ANO/MES`).
- Restaurado o retorno do modelo de analises e resumo, evitando acesso a `analyticsCharts` antes da inicializacao.
- Adicionado teste de regressao do modelo de resumo, executado tambem em `npm run verify:refactor`.
- Atualizada a versao do aplicativo e os nomes dos caches da PWA.

### Preservado
- Dados de compras, cartoes, faturas e distribuicao local por pessoa.
- Amizades, PIX e envio de resumo por WhatsApp.

**Instalacao:** hotfix incremental sobre 5.0.1, sem migracao de banco e sem novas dependencias.
