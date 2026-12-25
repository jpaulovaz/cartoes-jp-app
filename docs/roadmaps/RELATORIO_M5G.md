# Marco 5-G — Contas bancárias no runtime MariaDB isolado

Baseline completa reconstruída e confirmada: AcerttaPay 8.19.0, commit `13584a9`, branch `mariadb_implementar`; publicada/homologada no escopo testado pelo operador. Candidata 8.20.0 ainda não instalada.

## Mudança funcional

- Novo repository assíncrono `mariadbOperationalBankAccounts.repository.js`, com `user_id` obrigatório nas leituras, joins e mutações; filtro por `item_id/account_id`, SQL parametrizado e IDs validados.
- Novo service que calcula saldos e somas de movimentações com `BigInt` exato; limita resultados e identifica explicitamente totais referentes somente às movimentações visíveis (300 por filtro), sem apresentar saldo parcial como saldo global.
- Nova tela EJS `/bank-account`: consulta de contas (incluindo pausadas), extrato mensal, filtro, estados de origem, saldos desconhecidos; confirmações CSRF para pausar, sem excluir histórico, categorias ou vínculos e sem API Pluggy.
- Pausa atômica/idempotente, por usuário/Item/Account, com `FOR UPDATE` e atualização apenas de `enabled`, `disabled_at`, `next_sync_at` e `updated_at`.
- Integração ao ensaio `mariadb-m2-operational-web.js` no **scratch**: fixture de conta fictícia habilitada somente em tabela TEMPORARY, verificação HTTP/EJS, privacidade entre usuários e preservação de movimentos após pausar.

## Segurança e limites

**Não é port integral da área bancaria.** A ativação/recoleta/importação permanece bloqueada; `/bank-account` do PM2 SQLite não é substituído. Nenhum script altera o staging permanente nem `.env`. Nada faz CREATE DATABASE, GRANT, chamada real à Pluggy, pareamento de nós, job periódico ou cutover.

## Evidência e gates

Testes locais e auditorias ficam documentados em `docs/releases/8.20.0.md` e no procedimento externo. No Odroid, somente publicar após `M5G_OPERATIONAL_BANK_ACCOUNTS_PASS ... TEMP_ONLY_CLEANUP_COMPLETE`, os testes de persistência/notificações sem skips/falhas e inspeção visual. Se houver falha, não aplicar ZIP ao repositório operacional.

## Pendências normativas

Manter os dois wizards distintos e o pareamento real desabilitado. O Marco M5-G é uma migração de parte do **runtime isolado**, não autoriza a troca do SQLite. Exigir equivalência dos demais módulos, snapshots atualizados em manutenção, sessão/arquivos/jobs distribuídos, rollback real e homologação antes do corte.
