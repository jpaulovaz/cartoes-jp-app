# Continuidade — AcerttaPay 8.16.3

- **Baseline confirmada:** 8.16.1 completa + 8.16.2 incremental, com `package.json`/lockfile 8.16.2. PATCH novo: **8.16.3**.
- **Aprovação:** usuário autorizou seguir com correção de reconciliação após logs reais; não autorizou mudança de banco, alteração de contratos financeiros ou execução em Produção.
- **Implementado:** escopo por IDs nas rotas locais conhecidas após commit; não duplicar sincronização já executada de rateio; limpar projeções de transações deletadas por ID; pular eventos e gravações sem alterações relevantes, preservando recalcular extrato quando vencimento mudar; lote de até 250 IDs nas queries. Demais rotas mantêm fallback global.
- **Logs motivadores:** nove `sharing.postResponse` entre ~10,7 e 20,9 segundos; 68 mil operações SQL por chamada, `SQLITE_BUSY` zero nas amostras. `/month.refresh` chega a ~12 segundos ao disputar Event Loop.
- **Riscos:** `finish` não é outbox durável; handlers Pluggy/cartões/importação ainda acionam varredura global; mudança na mesma compra por múltiplas abas ainda precisa de controle de conflito; `syncForOwner` não pode ser removido, pois preserva órfãos e efeitos de compartilhamento.
- **Próximos passos:** instalar/homologar somente em Pré-Produção, coletar `sharing.postResponse.targeted/global`, `sqlCount`/`postSqlCount`, `eventloop.maxMs`, erros, revisar rateios e notificações reais; usar dados fictícios para alterações e concorrência. Depois priorizar outros trabalhos bloqueantes e consistência pós-commit, sem antecipar migration.
- **Instalação:** somente ZIP incremental, sem npm ci, migration, novo `.env` ou PWA. Reiniciar PM2. **Rollback:** reverter commit do PATCH e reiniciar.
- **Validação:** usar os números reais dos testes executados no relatório de entrega; não inferir aprovação dos verificadores antigos. Node 22 oferece `node:sqlite` para testes sintéticos; Pré-Produção com Node 20 precisa do teste funcional manual adicional.
