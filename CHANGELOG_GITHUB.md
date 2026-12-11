# AcerttaPay 5.0.0 — Controle financeiro mais simples

- Removida a Central de Acertos: cobranças entre contas, aceite/recusa, contestação e confirmações de pagamento.
- Removidas projeções de gastos compartilhados, ajustes e bloqueios associados ao envio de cobranças.
- Preservados os vínculos e convites de amizade, as compras, faturas e a **distribuição local por pessoa**.
- Mantidos os resumos de compras por pessoa, com **imagem e envio automático pelo WhatsApp, incluindo Pix copia e cola**.
- Preservados os campos de chave Pix do perfil, sua configuração e as mensagens configuráveis de resumo.
- Simplificados fechamento, relatórios e notificações das cobranças descontinuadas.
- Atualizadas rotas, interface, serviços e esquema do SQLite; cache PWA atualizado.

**Atualização major:** requer backup e migração com remoção definitiva dos registros de cobranças sociais. Validação inicial obrigatória em pré-produção. A integração Pluggy/Open Finance permanece fora deste lançamento.
