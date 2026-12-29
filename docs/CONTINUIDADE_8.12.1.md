# Continuidade — AcerttaPay 8.12.1

Baseline usada: ZIP completo 8.11.1 enviado pelo usuário, acrescido do PATCH oficial 8.12.0; trabalho iniciado na cópia conferida 8.12.0. Reaplicação final deve ser validada contra 8.12.0.

Alteração aprovada: no `/month`, salvar/atualizar sem recarga de toda a página e usar aviso discreto próximo ao rodapé; também em Mobile/PWA, sem perda de filtros e rolagem. Todas as regras financeiras, percentuais, centavos, parcelamentos, recorrências, compartilhamentos, permissões e competências permanecem no backend.

Endpoints afetados: GET `/month/:year/:month/refresh` (parâmetro `visible_count`, JSON `currentEntries`); POST `/recurring/:id/state`, `/sharing/projections/:id/contest`, `/sharing/contests/:groupId/resend` (JSON apenas sob AJAX). Endpoints bulk e edição já retornavam JSON; somente o comportamento no cliente foi alterado.

Proteções de erros: somente o POST confirmado atualiza o estado; GET de refresh subsequente não repete o POST, nem anuncia falha de gravação. Browser sem JS ainda usa formulários clássicos onde previstos.

Pendências de homologação: comparar saldos e distribuição em usuários diferentes, filtros `f_category=none`, cartões e participantes, categorias novas, parcelas futuras, rodapé do PWA, edição e exclusão em lote, contestação e reenvio, recorrência no mês atual, scroll em 320/360/390/1366 e claro/escuro. Não afirmar homologação em Produção.
