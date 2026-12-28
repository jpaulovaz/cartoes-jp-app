# Continuidade AcerttaPay 8.12.0 — mudança do Item ID Pluggy

**Status:** implementado na árvore de trabalho sobre o pacote completo 8.11.1; instalação/homologação externa pendente.

## Decisões

- Usuário aprovou fazer a operação no **modal do lápis da instituição**, e não em página nova. Edições simples de nome/instituição oficial permanecem separadas.
- Identidade local estável `(user_id,item_id)` é fonte de vinculação de compras, importações, parcelas, rateios, compartilhamentos, contas e históricos. ID remoto ativo `remote_item_id` pode mudar; nunca reescrever automaticamente relações antigas.
- Troca automática apenas se provada equivalência por conector/titular e mesmos IDs de contas, transações e faturas presentes. Caso contrário bloquear em vez de adivinhar.
- Antes da troca: prévia leitura, controle de execução concorrente, revalidação, backup SQLite WAL, confirmação textual, transação e histórico auditável. Sem exclusões/desvinculações.

## Arquivos principais

- `src/pluggy/item-id-replacement.js`: prévia, comparação, backup e commit.
- `src/pluggy/schema-v812.js` + `migrations.js`: colunas e histórico de mudança.
- `src/pluggy/routes.js`: endpoints protegidos no modal.
- `src/pluggy/collector.js`, `src/pluggy/repository.js`, `src/services/bankAccounts.service.js`: consulta remota usando ID ativo sem modificar ID local.
- `src/repositories/pluggyWebhook.repository.js`, `src/services/pluggyWebhook.service.js`, `src/services/pluggyItemLifecycle.service.js`: associação do ID remoto ao local e eventos antigos ignorados.
- `views/partials/pluggy/institution-edit-modal.ejs`, `public/pluggy-institution-edit.js`: validação/confirmacão no modal.
- `scripts/backup-sqlite-before-pluggy812.js`, `scripts/install-preprod-8.12.0.sh`: backup e migração protegida.
- `tests/pluggy/v8-12-item-id-replacement.test.js`: regressões com dados fictícios.

## Pendências de homologação

- API Pluggy real, casos de novos Item IDs que mantenham ou alterem os IDs de contas/transações, no contexto de Meu Pluggy/Passaporte.
- Conferência de vínculos de compras e compartilhamentos após uma substituição permitida; webhooks e fila de jobs sob carga real.
- Mobile/PWA e Desktop, acessibilidade, claro/escuro e cache.
- Caso a Pluggy crie IDs novos, **não insistir**: projetar uma segunda fase de correspondência de contas/transações, baseada em evidências fortes, com revisão manual de ambiguidades e novo consentimento do usuário; não implementada.

A 8.12.0 é implementação compatível, não prova de segurança/homologação em dados reais. Não instalar em Produção sem teste na Pré-Produção.
