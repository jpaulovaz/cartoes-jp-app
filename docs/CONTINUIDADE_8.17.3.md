# Continuidade — AcerttaPay 8.17.3

**Baseline:** 8.17.1 ZIP completo fornecido pelo usuário + 8.17.2 incremental previamente entregue. Confirmados `package.json` e lockfile. Próxima versão **8.17.3** PATCH, referente à rotina Pluggy/Item ID. Não usar 8.18.0 (evolução descartada de identidade de cartões).

## Diagnóstico da substituição do Item Inter

- Na consulta de Produção/Pré-Produção fornecida pelo usuário, Item local com prefixo `9a50e31a`, remoto com prefixo `5f5e8e90`, política `auto`, `auto_sync_enabled=1`, `replacement_review_required=1`, Item `next_sync_at=NULL`, conta BANK com próximo horário +6h; o histórico exibia `scheduled SUCCESS` a cada cinco minutos.
- `pluggy_item_replacement_holds`: 100 registros, 88 com revisão técnica, 12 sem: seis cartões já importados (`include`, link `active`), cinco cartões retidos no snapshot para decisão individual, um Pix bancário não presente no snapshot por retenção. Os 12 não são 12 compras sem decisão do usuário.
- Causa raiz: legado do coletor bancário reativava a flag global; o L5 gravava próximo horário NULL durante pausa financeira, repetindo a coleta.

## Implementado em 8.17.3

- Removeu-se apenas a reativação indevida da flag no coletor bancário; retém os holds. Não liberar o Pix sem investigação específica nem importar as cinco transações de cartão à força.
- Reagendamento do Item financeiramente pausado segue seis horas quando auto-sync/policy estão ativos; modo manual/pausado permanece sem agenda.
- Aviso textual no painel já existente da instituição Pluggy para distinguir sucesso da coleta de conciliação financeira pausada.
- Ferramenta `scripts/repair-pluggy-replacement-schedule-v8173.js`: diagnóstica por padrão e valida Item/credencial/política/ponte/operações; somente com `--apply --confirm-item UUID_LOCAL_COMPLETO` e backup SQLite consistente altera `replacement_review_required` e `next_sync_at` do Item identificado. Não roda automaticamente em Inicialização/migration/`git pull`/`pm2 restart`.
- Sem migrations, dependências novas, alterações de `.env`, mudança de regras financeiras ou dados reais incorporados ao ZIP.

## Instalação e homologação

Instalar incremental 8.17.3 sobre 8.17.2, commit/push, `git pull --ff-only`, verificar `8.17.3`, reiniciar PM2 e atualizar a página; nenhum asset/cache PWA foi modificado. Diagnóstico Inter: `node scripts/repair-pluggy-replacement-schedule-v8173.js --item 9a50e31a`. Para aplicação no servidor, com Item confirmado, parar apenas o processo AcerttaPay durante o procedimento, executar o mesmo script com `--apply --confirm-item UUID_LOCAL_COMPLETO`, conferir backup e relatório, reiniciar. Não apagar hold, forçar datas, importações ou alterar SQLite por fora. Validação: Inter não deve mostrar mais `não informado` após reparo, o histórico não deve gerar `scheduled` de cinco em cinco minutos, e Importação/Duplicidades devem manter decisões. Conta bancária conserva seu próprio agendamento. Registrar horários exatos, não considerar `SUCCESS` garantia de importação ou homologação.

Rollback: reverter o código e reiniciar PM2; estado de SQLite alterado operacionalmente exige rollback de dados planejado (não simples `git checkout`). Backup do banco com WAL consistente obrigatório antes do reparo e não deve ir ao repositório.

**Pendência:** execução em SQLite real e homologação pela pessoa operadora, caso as validações permitam. Suíte sintética não substitui validação de Pré-Produção. Testes detalhados e comandos em `docs/releases/8.17.3.md`.

## Verificações para continuidade

Suíte completa 8.17.3: 1.258 testes, 1.128 aprovados, 129 falhos (mesmos nomes da 8.17.2), um ignorado; 11 novos testes aprovados, conjunto Pluggy alvo 51/51. Verificadores summary, summary-ui, import-edit e edit-modal aprovados; refactor, deployment, ui-theme e import-edit-route continuam falhando como na baseline. Não homologado em servidor. Ver documento da release.
