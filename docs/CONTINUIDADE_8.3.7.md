# Continuidade - AcerttaPay 8.3.7 (Pre-Producao)

**Fonte de verdade:** ZIP completo consolidado 8.3.6 fornecido em 25/12/2026; confirmar versoes 8.3.7 de package e lock na entrega. MariaDB suspenso. Nao extrapolar estado instalado, homologado ou Producao.

## Diagnostico do incidente

Todas as 5 conexoes Pluggy apresentaram `UPDATED/SUCCESS` remoto e `RECONCILE_FAILED` local. Log PM2 informou `FOREIGN KEY constraint failed`; `PRAGMA foreign_key_check` zero erros persistentes. Projecao 168 ainda ativa com `replace_manual`, destino 3351 ausente, origem 3779 valida, rateio e amizade ativos; registro previo do destino no evento `updated`. A terceira parcela manual da familia 3349 preservou `parent_txn_id=3349` apos substituicao; segunda e terceira parcelas agora ausentes da familia consultada. Origem exata da exclusao historica nao comprovada. Outras 18 projecoes substituidas permanecem ligadas a 3 familias (2563: 5 de 10; 3704: 1 de 3; 4268: 12 de 12).

## Decisao aprovada para 8.3.7

Parte A **implementada no codigo**: prevenir exclusoes/edicoes/movimentos indiretos, restaurar snapshots integralmente, materializar de forma atomica, detectar vinculo invalido antes de rateios e diferenciar falha local da coleta Pluggy; evitar retries por falha estrutural pausando a consulta automatica. Parte B **somente diagnostico/dry-run**, sem alterar o banco real. Refinamentos visuais aprovados incluidos: botao Olho no cabecalho e circulo translucido 15% nos icones verdes. Nenhuma alteracao estrutural de banco. **Nao mudar `parent_txn_id` das 18 compras existentes sem estudo de familia.**

## Riscos e validacao

Na primeira sincronizacao real apos aplicar o patch, um item ainda inconsistente pode ser pausado automaticamente. Nao reativar antes de reparar o incidente. Diagnostico `python3 scripts/diagnose-share-projections-837.py --db <db> --projection 168`. Qualquer recuperacao exige nova aprovacao especifica, dry-run, backup SQLite consistente WAL, transacao e rollback. Ver docs/releases/8.3.7.md e testes novos.

## Operacao

ZIP incremental 8.3.7 sobre 8.3.6; sem npm install/ci, sem migration, sem .env; restart Pre-Prod, fechar/reabrir PWA. Testes e homologacao devem constar no relatorio de entrega. Nao anunciar producao ou homologacao sem confirmacao do usuario.

## Testes e status de entrega

`npm test`: 1.159, 977 aprovados, 181 falhas historicas, 1 ignorado; baseline 8.3.6: 1.148, 965 aprovados, 182 falhas, 1 ignorado. Nenhum teste anteriormente aprovado regrediu. Diagnostico Python 2/2. `verify:summary` e `verify:summary-ui` aprovados. Refactor/deployment/theme/rebrand continuam falhando na baseline e nesta versao. Nao executados: testes autenticados em Pre-Prod, hardware real. Patch nao instalado nem homologado; 3351 nao reparada.
