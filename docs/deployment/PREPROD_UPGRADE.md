# AcerttaPay 8.0.3 — upgrade de Pré-Produção

## Incremental 8.0.2 → 8.0.3

1. Confirmar baseline completa 8.0.2 em Pré-Produção e manter backup operacional consistente do SQLite (WAL).
2. Aplicar o incremental 8.0.3 somente sobre a versão 8.0.2, revisar diff e seguir o fluxo Git (commit/push → `git pull`).
3. Reiniciar Node/PM2 e fechar/reabrir o PWA para renovar os caches `acerttapay-static-v8.0.3-summary1` e `acerttapay-runtime-v8.0.3-summary1`.
4. Não executar migration específica, `npm install`/`npm ci`, mudar `.env` ou fazer rebuild — não houve alteração de schema ou dependências.

## Homologação dirigida

- `/summary` Desktop: mesmo card consolidado do Mobile, novas informações Já reunido/Saldo em caixa, sem card redundante de caixa.
- Mobile/PWA 320/360/390 px, retrato e paisagem: preservar as quatro informações das faturas, com vencimento e valor pago editáveis por lápis; acertos com Total à esquerda e Já entrou/Restante à direita.
- Edição aberta: lápis → campo → Salvar/Cancelar; testar erro de rede, confirmação e competência fechada sem permitir edição.
- Vencimento: alterar data, salvar e retornar à data automática; garantir preservação de pagamento existente.
- Alterações de pagamento: verificar atualização imediata de totais, progresso e saldo do resumo após confirmação do servidor.
- Valores negativos/pendentes: verificar vermelho legível em claro e escuro e após recálculo.
- Cartões vinculados Pluggy: logo da instituição; cartões locais/sintéticos: símbolo AcerttaPay; verificar fallback.
- Confirmar ausência de regressões em `/bank-account`, `/month`, Pluggy e compartilhamento.

## Rollback

Restaurar os arquivos completos da 8.0.2, reiniciar Node/PM2 e fechar/reabrir o PWA. Não há downgrade de banco.
