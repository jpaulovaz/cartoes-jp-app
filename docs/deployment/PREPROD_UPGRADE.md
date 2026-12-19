# AcerttaPay 8.0.4 — upgrade de Pré-Produção

## Incremental 8.0.3 → 8.0.4

1. Confirmar a instalação completa 8.0.3 e manter backup operacional consistente do SQLite (WAL) pela política de segurança habitual.
2. Aplicar somente o incremental 8.0.4 sobre 8.0.3; conferir diff, seguir fluxo Git e `git pull` no servidor.
3. Reiniciar Node/PM2 e fechar/reabrir o PWA para o cache `acerttapay-static-v8.0.4-summary-polish1` e `acerttapay-runtime-v8.0.4-summary-polish1`.
4. Sem nova migration, alteração de `.env`, `npm install`/`npm ci` ou rebuild de dependências.

## Homologação dirigida

- `/summary` Desktop em larguras ≥1366 px, claro/escuro: resumo com quatro indicadores e linha separadora, cabeçalhos sem faixas vazias nas três tabelas.
- Tabelas Desktop: valores longos alinhados e sem quebra em **Valor pago / Valor recebido**, lápis separado, datas e pagamentos editáveis, mês fechado protegido.
- Distribuição: rótulo **Compartilhar**, WhatsApp para administradores com contato, ícone universal para os demais; links e permissões intactos.
- Acertos por pessoa e Distribuição: miniatura local > foto vinculada somente com amizade ativa > iniciais; dois primeiros nomes na mesma linha na Distribuição, mantendo o título com o nome completo; confirmar com nomes longos em Desktop e rolagem horizontal no Mobile.
- Mobile/PWA: composição preservada em 320/360/390 px, rótulos financeiros atualizados, sem overflow ou mudança de fluxo.
- Atualização das métricas e progresso depois do salvamento confirmado, valor negativo com contraste em claro/escuro.
- Regressão `/bank-account`, compras, compartilhamento e Pluggy.

## Rollback

Restaurar arquivos da 8.0.3 e reiniciar Node/PM2; fechar e reabrir PWA. Banco não exige downgrade.
