# Continuidade AcerttaPay 8.15.1

- Baseline completa confirmada: 8.15.0, 964 arquivos, package e lock iguais. Sem uso de Laboratorio como base.
- Escopo aprovado pelo usuario: 1) orientacao e acao reativar consultas no bloqueio da politica; 2) loading Play/Pause so spinner dentro do icone 40x40; 3) feedback imediato e estado vazio de Ver lancamentos para conferir.
- O usuario ja recuperou seis compras anteriormente marcadas `ignored` usando script independente, e confirmou que apareceram na Importacao. **Nao** rodar recuperacao novamente, nao reimportar as seis e nao alterar IDs, banco, holds, duplicidades ou politica durante instalacao.
- O Item Pluggy local `9a50e31a-...` aponta ao remoto novo `5f5e8e90-...`. Em uma verificacao anterior item `auto_sync_enabled=0`, policy `auto / next`, review flag `0`. Depois o usuario reativou a conexao manualmente, portanto nao presumir que ela continua pausada. Validar sempre no banco/app atual.
- Correcao de politica: verificar pausa/revisao ANTES de `savePolicy`, nunca gravar metade; o endpoint POST `/sync/toggle` existente recebe retorno restrito `return_to=importacao` sem open redirect.
- Nenhuma camada de importacao paralela deve voltar. A 8.15.0 preserva a Importacao nativa e a central de Duplicidades, mantendo historico/aliases/hold internos.
- Testes locais nao substituem homologacao Desktop/PWA. Conferir modal da instituicao, Importacao, feedback do link com zero e varios registros, layout claro/escuro, 320/360/390/1366px e cache do SW.
- Nenhuma nova migration nem nova dependencia; o instalador deve ter `--dry-run` sem efeito e `--execute` protegido por backup SQLite.
