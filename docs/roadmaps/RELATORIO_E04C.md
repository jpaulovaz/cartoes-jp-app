## Atualização pós-ensaio (23/12/2026)

Usuário executou o SQL no MariaDB 11.8.9 no scratch exclusivo `acerttapay_e04c_scratch`. A introspecção retornou **93 tabelas, 1.018 colunas, 85 FKs, 38 CHECKs, 3 triggers, 0 colunas textuais fora de `utf8mb4_nopad_bin`**. Retornos de testes: `E04C_REFERENCE_29_PASS` (29) e `E04C_NOPAD_PARITY_PASS` (16), ambos `ROLLBACK_COMPLETE`. A E04-C foi **validada nos casos sintéticos**, sem homologação global do aplicativo no MariaDB.

# E04-C — Equivalência estrutural NO PAD em MariaDB (8.3.8)

**Estado:** IMPLEMENTADA e testada localmente; ensaio no MariaDB 11.8.9 do usuário ainda pendente. Exclusivamente Laboratório, branch `mariadb_implementar`.

## Contexto comprovado

E04-B 8.3.7: 91/91 testes Node no Odroid; criação de 3 triggers em `acerttapay_e04_scratch`, 29/29 ensaios sintéticos com `ROLLBACK_COMPLETE` e 93 tabelas, 1.018 colunas, 85 FKs, 38 CHECKs. O ensaio demonstrou que `utf8mb4_bin` trata espaços finais como iguais, divergindo de `BINARY` do SQLite; `utf8mb4_nopad_bin` os distingue.

## Implementação E04-C

A ferramenta `scripts/mariadb-e04c-candidate.js` reutiliza os geradores auditados E04-A e E04-B para **produzir somente arquivos locais**; NÃO conecta ao banco. Muda exclusivamente o esquema candidato de destino para `acerttapay_e04c_scratch` (outro banco descartável) e collation de texto/índices gerados para `utf8mb4_nopad_bin`.

Produz 5 SQLs: DDL de 93 tabelas e 85 FKs, três triggers, ensaio original de 29 casos, ensaio NO PAD com 16 casos adicionais e consulta readonly. Inclui preflight para impedir DDL quando banco padrão ou contagem não coincidir; cada ensaio usa transação, tratamento de falha e `ROLLBACK`. O gerador não contém `DROP` de tabelas ou bancos, não seleciona `acerttapay_lab`, não configura engine MariaDB e não modifica o SQLite.

Os 16 casos novos incluem diferença de espaços finais e caixa, unicidade de e-mail e de chave de categoria, `DEFAULT` de usuário, 70.000 bytes no cache de logos e centavos em `BIGINT`. **Esses casos só estarão confirmados após execução em MariaDB 11.8.9.**

## Limitações não resolvidas

- Candidato NO PAD não prova a semântica SQLite inteira; seguem pendentes os comprimentos VARCHAR, todos os `CHECK`/`DEFAULT`/UNIQUE, comparações Unicode de composição, afinidade, valores futuros e Unicode não BMP.
- `DOUBLE` permanece destinado a campos não financeiros já identificados; `_cents` usa `BIGINT`.
- Comparação de triggers E04-B usa `CAST(... AS BINARY)` para imutabilidade com `NULL` seguro; não foi alterada.
- **DDL MariaDB é não transacional:** se SQL falhar parcialmente, isolar e analisar antes de reexecutar qualquer coisa. Não reverter com DROP sem autorização específica.
- Não há driver, migração, pool, sessão compartilhada ou transação MariaDB no runtime. SQLite permanece ativo.
- Banco `acerttapay_lab`, scratch E04-B, dados, sessões e uploads permanecem sem alteração por esta implementação local.

## Testes e homologação

Os testes novos são `tests/persistence/e04c-nopad-schema.test.js` e devem ser executados no Odroid junto da suíte anterior. Registre totais reais e compare os casos historicamente falhos da suíte geral. A E04-C não é homologada por geração de SQL; aguarda aplicação manual em `acerttapay_e04c_scratch` e relatórios de introspecção e ensaios de 29+16 casos.

## Próximo marco

Após validação do novo scratch, confrontar os limites/UNIQUE e corrigir diferenças, definir migrations MariaDB de inicialização separadas dos scripts SQLite e planejar E05 adaptador assíncrono transacional. Manter E00 segurança TLS/PM2 como gates prévios a dados reais.

## Evidencia de instalacao recebida depois do PATCH 8.3.8 (23/12/2026)

Usuario confirmou 86/86 testes de persistencia e 13/13 de notificacoes aprovados no Odroid, Git limpo e PM2 8.3.8 inicializado. `acerttapay_e04c_scratch` foi criado com `utf8mb4_nopad_bin`, mas o log recebido ainda NAO contempla a aplicacao do esquema SQL, as tres triggers, a introspeccao nem os ensaios de 29 + 16 casos. E04-C nao esta homologada estruturalmente no MariaDB ate receber esses resultados. Nenhuma inferencia de ativacao MariaDB no aplicativo.
