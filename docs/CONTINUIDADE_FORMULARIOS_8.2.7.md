# ACERTTAPAY — CONTINUIDADE 8.2.7

## Baseline e estado

- Arquivo de entrega: `AcerttaPay_8.2.7_incremental.zip`, **PATCH incremental sobre 8.2.6 consolidada**; não é pacote completo. Confirmar instalação/último pacote consolidado em novo chat, `package.json`, lock, README, migrations e testes.
- 8.2.1: nova função financeira homologada funcionalmente pelo usuário. Depois foram entregues diversos patches visuais; **não atribuir automaticamente homologação a 8.2.7**.
- 8.2.6 trouxe animação suave no PWA e barra inferior com sete atalhos, sem foco automático dos inputs.
- 8.2.7 é um PATCH restrito para corrigir aparência de datas e sobreposição dos formulários financeiros nas duas interfaces.

## Decisões aprovadas — não alterar sem motivo

- Campos Recebimentos e Despesas Variáveis retornam ao `input type="date"` nativo; o navegador controla ícone e aparência. Dispensa-se a possibilidade de colar data textual nesse controle. Data de pagamento compartilha o calendário nativo.
- Os três drawers financeiros e as confirmações devem cobrir as barras Desktop e Mobile/PWA. O overlay é movido para `document.body` e tem `z-index` acima da navegação; a confirmação acima do drawer.
- **Desktop:** drawer financeiro do lado direito, formulário igual ao homologado. **Mobile/PWA:** bottom sheet arredondado com animação suave, sem teclado automático, indicador superior e altura adaptável.
- Barra inferior PWA 8.2.6: Painel · Compras · Cartões · + · Resumo · Visão Mensal · Mais.
- Não modificar `/bank-account`, regras financeiras, backend Pluggy, migrations, banco real ou arquivos `.env`.
- Não remover `DELETE_FILES_*.txt` neste patch; há referências históricas a um deles no verificador de implantação.

## Código alterado e verificação

- `public/finance-control-v820.js`: data nativa, preservação da lógica de validação de data e montagem dos overlays no `body` (eventos existentes mantidos).
- `public/finance-control-v820.css`: remove aparência personalizada de data, corrige camadas 10110/10111; contempla modo escuro.
- `views/partials/header.ejs`, `public/sw.js`: busting de assets e cache atualizado.
- `package.json`/`package-lock.json`/README, testes, docs da release.
- Nova suíte direcionada: 8/8. Playwright com CSS/JS reais e cabeçalho/barra simulados: 25 cenários. Suite geral continua com testes legados falhando; conferir `docs/releases/8.2.7.md`.
- Instalação, manutenção do cache, testes e rollback detalhados em `docs/releases/8.2.7.md` e documento externo de instalação.

## Próximo passo

Aplicar somente sobre a 8.2.6 consolidada e homologar em **Pré-Produção** nos dispositivos reais; testar datas, formulários e confirmações, incluindo abertura pelo botão `+` do Mobile e menu de listagem no Desktop. Não afirmar Produção ou homologação sem retorno do usuário.
