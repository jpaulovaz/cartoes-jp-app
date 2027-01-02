# CONTINUIDADE — AcerttaPay 8.17.0

**Base homologada:** 8.16.9, consolidada a partir do pacote completo + incrementais, `package.json` e lockfile verificados. **Atual:** 8.17.0 MINOR implementada/testada localmente; ainda sem confirmação de instalação ou homologação. Escopo foi aprovado pelo usuário em 01/01/2027.

## Decisões aprovadas e implementadas

1. Em `/cards`, exibir **Total / Utilizado / Disponível** e uma barra compacta dos limites de cartões com vínculo Pluggy verdadeiro. Retirar a informação redundante “Limite disponível” da grade Fechamento/Vencimento/Status. Preservar o layout atual de quatro cartões por linha no Desktop e a versão adaptada a Mobile/PWA.
2. Mostrar vinculados à Pluggy primeiro, manuais depois e cartões especiais de compartilhamento em grupo próprio. Repetir ordenação no JS do cliente para filtros e recarregamentos; não modificar faturas nem outras listas.
3. Retorno Pluggy: `account.creditData.creditLimit` e `creditData.availableCreditLimit`, campos opcionais por instituição. Guardar total na coluna aditiva SQLite `pluggy_accounts.credit_limit_cents` (centavos inteiros); disponível já existia em `available_credit_limit_cents`. Usado = diferença apenas quando ambos conhecidos/coerentes; ausência não é zero; incoerência não vira barra. Não misturar com `balance`, `Bill.totalAmount`, limite de modalidades sobrepostas, nem fatura do AcerttaPay.
4. Normalizar textos visíveis para evitar termos banidos pelo usuário (“rateio”, “competência” no sentido de mês), substituindo conforme contexto, sem reescrever chaves técnicas, códigos de ferramentas nem `{competencia}` de `src/messageCatalog.js`. Descrições visíveis do editor de mensagens falam “Mês da fatura” sem trocar o placeholder. Preservar textos personalizados do SQLite (não auditados).

## Contratos e riscos

- `src/pluggy/schema-v817.js` registra migration aditiva/idempotente em `src/pluggy/migrations.js`. **Obrigatório `npm run migrate` após backup SQLite consistente e antes de subir a versão.** Rollback de código não precisa reverter a coluna; nunca remover dados em rollback simples.
- Somente um `pluggy_account_links` real da mesma conta, Item e usuário identifica cartão vinculado. Não inferir associação pelo final de quatro dígitos; cartão sintético deve permanecer independente.
- A integração atual já obtinha limite disponível. O total só será gravado no próximo snapshot Pluggy concluído depois da migration; não significa que a Dashboard Pluggy sempre publica o campo na API Development/Passaporte. Verificar JSON real pelo próprio fluxo, sem alterar conexão e sem revelar IDs/segredos.
- Os valores dos cartões no app seguem as compras manuais/importadas, fechamentos, vencimentos, pagamentos, parcelas, meses fechados e divisões de valores existentes. Nenhuma reconciliação da fatura da Pluggy.
- CSS/JS de `/cards` e SW com `pwaAssetVersion=8.17.0`; reabrir PWA após atualização. Testar tema claro/escuro, 320/360/390 px e Desktop ≥1366 px, legibilidade de valores completos, scrollbar, seleção de filtros, estados ativos/inativos e cartões com limites parciais.

## Instalação e continuidade

Apenas ZIP incremental 8.17.0 sobre 8.16.9 consolidada. Commit/push → `git pull --ff-only` → backup SQLite transacional/WAL → `npm run migrate` → `pm2 restart acerttapay --update-env` → reabrir PWA → sincronização normal por instituição e homologação financeira/visual. Sem npm novo, nova flag `.env`, rebuild ou dados reais no ZIP.

### Testes locais e pendências

- Suite geral 8.17.0: 1.233/1.105 aprovados/127 falhas/1 ignorado versus 8.16.9 baseline: 1.225/1.096 aprovados/128 falhas/1 ignorado. Zero falhas novas por nome normalizado. Verificar o manifesto para teste do ZIP reaplicado. Testes unitários e integrados: `tests/pluggy/v8-17-0-card-limits.test.js` e `tests/ui/v8-17-0-language.test.js`.
- Não houve acesso ao JSON real do usuário. Campos opcionais nulos e dados inconsistentes foram simulados. Necessário confirmar instituições reais, inclusive limites compartilhados e cartões adicionais.
- Auditoria de linguagem cobre código estático disponível, não substituições persistidas em banco; diagnóstico de personalizações permanece aberto sem alteração destrutiva.
- Investigação de desempenho 8.16.6 continua em `docs/PERFORMANCE_CONCORRENCIA_CONTINUIDADE.md`. Mailcow/Brevo homologados independentemente, sem alterações nesta release.
