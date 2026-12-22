# Continuidade: migracao de formularios - AcerttaPay 8.2.2

## Baseline e decisao

O usuario homologou 100% o novo Controle Financeiro na 8.2.1 e aprovou a migracao dos modais preenchiveis selecionados para painel lateral no Desktop e painel de tela cheia animado no Mobile/PWA. **Aplicar alteracoes futuras somente depois de confirmar a baseline completa disponivel.**

O escopo de migracao e a lista de excecoes estao em `docs/releases/8.2.2.md`.

## Interface

- Desktop: painel no lado direito, padrao 495 px, opcao ampla para alguns editores complexos.
- Mobile/PWA: painel 100vw x 100dvh, abertura lateral animada; respeita safe-area superior; reduz animacao conforme preferencia de acessibilidade.
- Em ambos os temas: usar `--ap-surface` e os demais tokens do design system. Essa regra vale igualmente para os novos cards, formularios, e o menu global `+`.
- Menu `+` Mobile: entradas Compra, Recebimento, Despesa Fixa e Despesa Variavel; cada uma com iconografia uniforme, fundo opaco e alinhamento correto.
- Nao migrar formularios de `/import`, `/admin` e edicoes inline.

## Limites e riscos

- Nenhum service, controller, repository, migration ou rota foi alterado. A implementacao concentra-se nos templates, CSS, JS de configuracoes e menu rapido.
- A selecao de participantes, rateios, permissao e meses fechados permanece regida pelo backend existente; nao redesenhar as regras por motivo visual.
- O video especifico da animacao Mobile/PWA nao estava disponivel entre os arquivos consultados; a transicao implementada reproduz a proposta aprovada de formulario em tela cheia que entra lateralmente, sem afirmar fidelidade a um video inacessivel.
- O fixture visual de Chromium nao simula toda a autenticacao/Pluggy/compartilhamentos reais: necessidade de homologacao funcional em Pre-Producao.
- Se algum modal ficar estreito demais, adaptar somente o painel correspondente, sem restaurar os modais centralizados e sem mudar os dados.

## Estado

8.2.1: homologada (confirmacao do usuario). 8.2.2: implementada e entregue para homologacao, nao homologada. Sem implantacao ou mudanca no banco realizada por este pacote.
