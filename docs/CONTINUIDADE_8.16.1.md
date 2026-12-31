# Continuidade — 8.16.1

- Versão criada sobre 8.16.0; Pré-Produção/Produção: instalação e homologação dependem do usuário.
- Conversão de datas Pluggy: `src/pluggy/dates-l4a.js`; `00:00:00Z` exatamente preserva o dia do calendário, os demais instantes seguem `America/Sao_Paulo`. Validação por dados reais nos cartões CSF e no Inter. Sem exceções por banco.
- Compras futuras importadas usam dia corrigido; `src/pluggy/sync-l5.js` impede correção silenciosa da data de compras antigas importadas sob a regra anterior, inclusive no fluxo de confirmação PENDING->POSTED. Não garante reescrita histórica.
- Datas bancárias, compras parceladas, competência e pagamentos mantêm contratos existentes; testar viradas e status.
- Próxima etapa **não autorizada nesta entrega**: gerar inventário de compras históricas afetadas, somente leitura, com `user_id`, Item/Account/Transaction ID, cartão local, data atual, data esperada e competência, distinguindo meses fechados e compartilhamentos; propor migração controlada após conferência e aprovação específica. Não editar dados históricos agora.
- Branch `desenvolvimento`; pacote incremental sem `.env`, banco, segredos, node_modules ou backups. `npm ci`/migration não necessários.
- `public/`, `views/` e PWA não foram alterados; `pwaAssetVersion = 8.16.0` preservado.
- Consultar `docs/releases/8.16.1.md` para testes, instalação e rollback. Testes Node22+ não são executáveis em Pré-Produção Node20; os testes puros de data são.
