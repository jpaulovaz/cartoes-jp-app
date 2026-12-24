# E08-I — Compartilhamentos entre contas: contrato transacional MariaDB isolado

**Versão candidata:** AcerttaPay 8.4.17; **baseline:** 8.4.16; **branch:** `mariadb_implementar`; **ambiente:** Laboratório.

**Estado:** implementado e testado localmente, **sem instalação/homologação no Odroid**. Não houve seleção de MariaDB como motor operacional, abertura de banco real ou migração de registros. `acerttapay_lab` continua intocado.

## Evidência da baseline

Log recebido em 24/12/2026 confirma commit `bf54336`, AcerttaPay 8.4.16 online no PM2 e 434/434 testes de persistência mais 13/13 de notificações aprovados (**447/447**). O log **não comprova** a execução dos ensaios MariaDB reais E08-E/F/G/H. A navegação/funcionalidade da 8.4.16 ainda não recebeu homologação abrangente neste chat.

## Entrega E08-I

- `src/repositories/purchaseSharingAsync.repository.js`: API de persistência MariaDB somente por injeção, SQL parametrizado, locks ordenados dos dois usuários via `SELECT ... FOR UPDATE` e escrita atômica em uma única transação/conexão. Integridade de IDs/centavos, escopo por `user_id` e falha fechada se a conexão/contrato não suportar transações assíncronas.
- `src/services/purchaseSharingAsync.service.js`: recorte **de compras locais simples e apenas ocorrência individual**: validar titular, destinatário, vínculo de pessoa, amizade, origem, competência e rateio; criar projeção, cartão virtual ou mapeamento já autorizado, categoria normalizada, compra recebida, rateio próprio, fatura sintética, evento e notificação no mesmo commit.
- Duplicidade é **decisão individual da destinatária**: manter compra existente, mostrar ambas ou substituir manual elegível com snapshot reversível. Compras importadas detectadas por `imports.month/year` entram na revisão, mas não podem ser substituídas. O `raw_json` do titular não é copiado.
- Retirada autorizada somente se o rateio tiver sido removido/zerado; destinatária com mês fechado mantém compra e cria pendência, nunca apaga histórico. Contestação individual e resposta do titular `accept/reject` ficam atômicas; aceite realoca apenas a parcela contestada ao próprio titular. Sem escopo futuro implícito.
- Tabelas de eventos e notificações são persistidas na **mesma transação** dos lançamentos; erros de SQL revertem tudo. Isso não é ainda despacho de push e não substitui a integração completa com o sistema de notificações/filas.
- `scripts/mariadb-e08i-sharing-parity.js`: `--check` apenas SELECT no scratch estrito, `--exercise-temp` opt-in com **22 tabelas TEMPORARY**, duas conexões, lock, fonte 100% inventada, contestação, aceite, rollback e limpeza, sem escrita permanente. A prova local usa conector **simulado**, não MariaDB real.

## Guardas e limites de negócio

- Continua **isolado do runtime SQLite**. Não modifica `server.runtime.js`, rotas ou services existentes; não habilita MariaDB, transferências, migração ou manutenção.
- Bloqueia importados/Pluggy na origem, vínculos bancários, cartões locais compartilhados, compras recebidas como nova fonte, recorrências, famílias/parcelas, projeções anteriores que requereriam atualização e bloqueios de contestação futura. Não implementa reenvio, contestação de múltiplas parcelas, projeção histórica, regras Pluggy ou notificações push distribuídas.
- Só aceita alteração de uma projeção ativa se os dados de origem ainda corresponderem exatamente ao recebimento; mudanças não implementadas são recusadas, jamais ignoradas ou aplicadas parcialmente.
- Não autoriza manutenção global, corte real, operação MariaDB ou duas instâncias. Locks locais MariaDB não coordenam rotinas SQLite remanescentes.
- As FKs do schema verdadeiro **não são reproduzidas** por `CREATE TEMPORARY TABLE ... LIKE`: validação de FKs/triggers reais permanece a da E07-E e será necessária prova integrada posterior.

## Resultados de testes

- **31 testes E08-I novos**, todos aprovados (27 de domínio + 4 de scratch simulado), com cenários de contas, centavos positivos e negativos, categorias, duplicidade importada, mês fechado, disputa, rollback, restauração e proteção de origem.
- Persistência direcionada: **465 casos, 460 aprovados, 5 ignorados, 0 falhas**; notificações: **13/13 aprovados**. O ambiente local não possui todas as dependências nativas do Odroid, por isso os cinco ignorados não são tratados como aprovados.
- Suíte geral local com `--test-concurrency=4`: **1.575 testes, 1.380 aprovados, 189 falhas, 6 ignorados**. As 189 falhas coincidem nominalmente com a suíte da baseline 8.4.16 (nenhuma nova identificada); a suíte geral **não está aprovada**. A execução sequencial padrão (`npm test`) ficou inconclusiva por limite de execução.
- `verify:summary` e `verify:summary-ui`: **aprovados**; `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand`: **falhas legadas ainda presentes**. Não houve correção oportunista desses verificadores.
- MariaDB real no Odroid: **pendente**. Não tratar simulação como homologação MariaDB.

## Próximas dependências

1. Validar ensaios E08-E/F/G/H/I no scratch verdadeiro, iniciando por `--check` em cada etapa e sem gravar dados permanentes.
2. Completar compartilhamentos de escopo futuro, recorrências e agendas, reenvios, respostas de duplicidade, projeções históricas, notificações/push e o ciclo Pluggy completo, mantendo decisões independentes.
3. Fechar adaptadores de rotas e operações financeiras para motor MariaDB; depois orquestração global de escrita/manutenção, snapshot WAL, carregamento real reconciliado, wizard e operação multi-instância.

**Resumo GitHub:** `AcerttaPay 8.4.17 — E08-I: compartilhamentos simples entre contas em transação MariaDB única, duplicidades independentes, contestação e histórico, com ensaio TEMPORARY seguro (Laboratório).`
