# Continuidade — AcerttaPay 8.16.8

**Baseline confirmada:** AcerttaPay 8.16.7 completa (package/lockfile consistentes). **PATCH 8.16.8:** somente apresentação de convite enviado em `/month`, teste de regressão, cache PWA e versão/documentação. **Status:** implementado/testado, aguardando instalação e homologação visual.

## Regra aprovada em 01/01/2027

Para participantes em `/month` com `friendship_state='pending_sent'`, `friendship_active=false` e que não estejam excluídos, exibir anel **laranja** de 4 px (claro `#EA580C`, escuro `#FB923C`) e título acessível `Nome · Convite enviado · Aguardando resposta`. É convite de amizade **enviado**, não pedido recebido ou pendência de entrega financeira. O estado já vem de `getPeopleAll()` por `resolvePeopleWithHistory()` / `getVisiblePeopleForMonth()`; nenhuma consulta ou migration adicional.

Precedência: próprio usuário verde; se existir `share_delivery_by_person` real com vermelho/amarelo/verde/roxo, preservar o status financeiro; em seguida, convite enviado laranja; senão cadastro estritamente local azul; depois neutro/histórico. Convite recebido, pessoa sem pedido e excluída não tornam laranja. Após aceitar o convite, passar ao estado de rede normalmente. Nenhum envio, rateio, parcela, cobrança ou alteração financeira neste PATCH.

## Instalação

ZIP incremental 8.16.8 sobre 8.16.7; Git diff/commit/push; `git pull --ff-only`, verificar package/lock em `8.16.8`, `pm2 restart acerttapay --update-env`. Sem `.env`, banco real, migration, dependências npm ou rebuild. CSS `/month-concept.css` e SW, `app.css`/`app.js`/analytics URLs revisados para v8.16.8 para prevenir cache misto; fechar/reabrir PWA. Rollback Git + reinício + renovação de cache.

## Testes e comparação com a baseline efetivamente empacotada

- **8.16.8:** 1.216 testes gerais; 1.091 aprovados, 124 falhas e 1 ignorado. **8.16.7 entregue:** 1.209 testes; 1.084 aprovados, 124 falhas e 1 ignorado. Mesmo conjunto de falhas após normalizar caminhos; nenhuma regressão nova.
- 7 testes novos de convite pendente/semântica social/status financeiro/cache. Grupo de 13/13, performance 25/25, compartilhamentos 23/23, reaplicação limpa 696/696 arquivos iguais e 15/15 testes dirigidos.
- Verificações de resumo, UI do resumo e edição de importadas passaram. Verificadores legados de refatoração, deployment, tema e rota de edição permanecem falhando também na baseline. Três falhas legadas dependem de `\n` literal e não aceitam CRLF de arquivos efetivamente entregues na 8.16.7; os testes antigos antes da normalização tinham relatório diferente.
- Sem renderização visual automatizada em navegador; confirmar círculo em temas claro/escuro, Desktop, Mobile e PWA.

## Continuidade

Manter [CONTINUIDADE_8.16.7.md](CONTINUIDADE_8.16.7.md) como histórico de ajustes já aplicados; investigação de desempenho 8.16.6 permanece pausada e documentada em [PERFORMANCE_CONCORRENCIA_CONTINUIDADE.md](PERFORMANCE_CONCORRENCIA_CONTINUIDADE.md), sem mudança de flags nesse PATCH. **Não considerar 8.16.8 homologada visualmente até validação pelo usuário**. Antes de novo desenvolvimento, localizar pacote consolidado mais atual.
