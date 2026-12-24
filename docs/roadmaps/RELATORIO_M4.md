# M4 — Transferencia duravel para banco de staging isolado

## Fonte de verdade

- 8.12.0: commit `8bd327b` publicado na branch Laboratorio. Odroid: persistencia 621/621, notificacoes 13/13; snapshot WAL consistente com **93 tabelas, 48.562 registros, 600.735 valores**; M3 `M3_FULL_93_TABLE_PARITY_PASS` para 1.556 lotes em TEMPORARY e limpeza, **0 writes permanentes**, PM2 SQLite online. Nenhum corte de motor.
- Nova candidata: 8.13.0 M4. Nao instalada e nao testada em MariaDB real nesta entrega.

## Implementacao

- SQL offline baseado nos geradores E04-A/B/C, fixo em `acerttapay_m4_stage` e nunca executado pelo app. Nao cria banco, usuario ou grants. Inclui guardas que recusam schema existente nao vazio e falha fechada em DDL parcial.
- O operador provisiona um banco stage vazio e permissao exclusiva de SELECT/INSERT para o usuario de carga (DDL realizado manualmente com credencial administrativa separada).
- `--check`: snapshot SQLite imutavel, plano E07-B, formatos exatos, schema, TLS, PK/FK/triggers/NO PAD, ausencia de linhas no stage; **sem escrita e sem remessa de payload**.
- `--apply-stage`: consentimento especifico, 2 sessoes e lock, InnoDB transacional, INSERT parametrizado em lotes, comparacao imediata de valores, zero linhas visiveis na segunda conexao antes do COMMIT, commit unico e verificacao duravel por PK e coluna apos o commit. Nao desliga FKs/checks/triggers.
- `--verify-stage`: comprovacao separada apos a carga, somente SELECT. Se houver falha, **nao repetir**; inspecionar e manter stage em quarentena, sem apagar dados.

## Limites

O stage esta sempre separado de `acerttapay_lab`, scratch e SQLite operacional. E um clone de um momento, nao substituto ativo. Para concluir migracao sera necessario manutencao, snapshot final, equivalencia dos repositories e runtime MariaDB, migracao idempotente dos artefatos nao SQLite (fotos, sessoes/segredos), ajustes de AUTO_INCREMENT, rotinas Pluggy/webhooks e retorno rapido ao SQLite se reprovado. A configuracao guiada sera apenas uma interface instrucional: SQL DDL, contas e GRANTs executados pelo operador no MariaDB externo, nao pela aplicacao.

## Regressoes

Rodar os testes da candidata e comparar com a baseline. Qualquer falha do destino real exige relatorio sanitizado e zero publicacao. A integridade do backup do SQLite e a copia externa permanecem condicoes obrigatorias do marco final.
