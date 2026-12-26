# Continuidade — AcerttaPay 8.6.1

## Baseline e escopo
- Baseline inicial verificada: pacote completo `cartoes-jp-app-current-baseline(2).zip` 8.5.1 + incremental 8.6.0 Acertta + hotfix Node 20.
- Versionamento 8.6.0 -> 8.6.1, mantendo backend Express/EJS/SQLite; sem React/Ionic. Branch `desenvolvimento` para Pre-Producao.
- 8.6.0 ja aparece na captura PWA enviada pelo usuario, mas a 8.6.1 permanece pendente de instalacao e homologacao.
- Assistente IA **Acertta** aprovado, com logo original da imagem gerada: letra A em degradê verde com balao de conversa branco e ponto superior direito.

## Correcoes da 8.6.1
- Menu **Mais**: corrigir corte lateral observado em Android. Unificar a referencia X do painel com margens automaticas e largura limitada. Entrada/saida/gestos apenas com movimento vertical; nao aplicar translateX(-50%).
- Menu **+**: incluir "Conversar com a Acertta", preservar as quatro acoes financeiras, e alterar o titulo para "O que deseja fazer?". Tirar Acertta do menu Mais. Desktop continua com atalho lateral.
- Icones `public/acertta-mark-{128,512}.png` (PNG original aprovado, transparente) e `public/acertta-mark.svg` (desenho vetorial complementar).
- Atualizar `public/sw.js` e URLs de assets para v8.6.1. Sem migracao, dados financeiros alterados ou dependencias novas.

## Validacao e instalacao
- `tests/ui/v8-6-1-acertta-pwa.test.js` e `tests/acertta/*.test.js`.
- Fixture Chromium isolada testou alinhamento em 320/360/390/800; e o botao + nos temas claro/escuro. Nao afirmar homologacao no PWA sem o usuario confirmar.
- Instalar com `sh scripts/install-preprod-8.6.1.sh` apos `git pull --ff-only`.
- Rollback: voltar o codigo ao commit 8.6.0; nenhum rollback DB.

Consultar `docs/CONTINUIDADE_8.6.0.md` para os detalhes de Ollama, isolamento e regras da Acertta.
