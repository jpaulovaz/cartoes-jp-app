# Continuidade AcerttaPay 8.15.0

- Fonte baseline: repositorio 8.11.1 completo com overlays ate 8.14.6; package e lock 8.14.6 conferidos antes da modificacao. Destino 8.15.0 com package e lock iguais.
- Usuario rejeitou expressamente o painel e o processo paralelo de reconexao. Em 8.14.6 somente o banner foi removido, **nao** a otimizacao. Agora a Importacao e Duplicidades originais passam a tratar registros do novo Item.
- Fluxo: Item ID novo > mapeamento auditavel > snapshot original Pluggy > importacao normal. Ignorar continua efetivo; desconhecido historico so na revisao nativa; futuro pode importar conforme politica quando owner habilitar sync.
- Nenhuma tabela apagada; nao remover aliases, holds, decisoes antigas, itens local/remote nem dados financeiros. Compativel com historico ja importado (ex. PicPay 115,49 informado como importado).
- Backend excepcional 8.14.5 ainda tem rotas internas por compatibilidade com auditoria e jobs historicos, mas nenhuma UI paralela. Investigar antes de removê-lo no futuro.
- Testes novos com SQLite real ficticio em Node22. Testes estaticos UI compativeis com Node20; pacote e runtime compativeis com Node20. Homologacao com banco e Pluggy reais pendente.
- Nao ha migration ou dependencia nova. Installer dry-run padrao, antes de execute confere operacoes e backup WAL consistente; atualizacao PWA deve ser recarregada.
- Item anterior 8.14.4 UI test aposentado intencionalmente; substituido por novos testes do fluxo nativo, e deve ser removido do Git.
- Status da versao implementado/testado localmente; nao declarar instalada em Producao nem homologada.
