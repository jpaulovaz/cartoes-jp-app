# Continuidade — 8.16.0

- Implementado, não instalado/homologado: Central de Mensagens variável por evento.
- Base: 8.15.2 reconstruída de ZIP completo 8.15.1 + patch incremental 8.15.2.
- 60 modelos originais preservados. Catálogo interno é única fonte de verdade das
  variáveis possíveis; CSV importa somente títulos e textos. Exportação sempre atual.
- `src/pluggy/notificationMessageContext.js`: resolve nome customizado/oficial e cartão
  por usuário, Item e Account; não agrega nomes como se fossem um único cartão.
- Ajustados eventos de novos lançamentos, webhook, compartilhamentos, WhatsApp, vencimentos.
- UI: botões de inserção contextual e exemplos; sem central paralela.
- `scripts/cleanup-repository-8.15.2.py`: protege hash exato e aceita checkout CRLF/LF
  equivalente; mantém dry-run, allowlist, backup e confirmação explícita.
- Não alterar contratos financeiros, Pluggy Item IDs, competência ou notificações antigas.
- Verificar em Pré-Produção mensagens personalizadas, exportações após CSV antigo,
  grupo com vários cartões e cartão sem vínculo, claro/escuro, Desktop/Mobile/PWA.
- No pacote 8.16.0 não são alteradas migrations, schema ou dependências npm.
