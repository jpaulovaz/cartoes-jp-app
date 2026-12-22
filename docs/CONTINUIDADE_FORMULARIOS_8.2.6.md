# ACERTTAPAY — CONTINUIDADE 8.2.6 (novos chats)

## Leia primeiro

A versão **8.2.6** é um PATCH incremental de interface, aplicado sobre o **código completo consolidado da 8.2.5**. O pacote foi desenvolvido e testado parcialmente nesta conversa; **não presumir instalação ou homologação**. Sempre confirmar pacote completo mais atual, `package.json`/`package-lock`, migrations, README, testes e estado do servidor antes de qualquer nova modificação. Versão anterior homologada explicitamente da nova função financeira: **8.2.1**; a 8.2.5 recebeu aprovação visual parcial, mas o usuário relatou salto na abertura dos formulários no telefone, motivando a 8.2.6.

## Regras/decisões existentes, não reabrir sem motivo

- No **Desktop**, formulários preenchíveis aprovados abrem em sobreposições pela direita, sem remover funcionalidades.
- No **Mobile/PWA**, os mesmos formulários imitam o visual **Nova compra exclusivo PWA**: bottom sheets de altura de conteúdo, cantos 24 px, cabeçalho único, X, campos compactos e movimento vertical suave. Diferenciar menus inferiores de escolha e formulários preenchíveis.
- **Excluídos da migração:** `/import`, `/admin`, edições inline, filtros e pesquisas.
- Novo Controle Financeiro Recebimentos/Fixas/Variáveis preserva todas as regras homologadas: centavos, mês fechado, pagamento integral, recorrência, prazo calendárico, pausa, data efetiva, categorias e vínculo bancário informativo. Não modificar `/bank-account` ou backend Pluggy.
- As versões 8.2.2–8.2.5 fizeram migrações visuais; parte ainda pendente de homologação. Não atribuir 100% homologação à migração de formulários sem confirmação.

## Pedido aprovado na 8.2.6

1. Corrigir o efeito de 'susto' observado no vídeo gravado do Android: teclado abria automaticamente e redimensionava painel no meio da transição. **No Mobile/PWA, teclado somente ao tocar/selecionar um campo.** Preservar comportamento Desktop. Animar subida em 380 ms com deslocamento inicial curto; saída normal e backdrop suave.
2. Mostrar **tracinho visual superior** em todos os painéis inferiores, como já havia em `+` e `Mais`. Sem gesto de arrastar não aprovado.
3. Alterar a barra inferior para **Painel · Compras · Cartões · + · Resumo · Visão Mensal · Mais**, três atalhos de cada lado. Prévia aprovada antes de implementar; foco em 320/360/390, safe-area, textos inteiros, destaque correto sem marcar Mais quando Resumo ou Visão Mensal está ativa.

## Implementação 8.2.6

- `views/partials/footer.ejs` nova ordem de atalhos, links e condição da aba Mais.
- `public/rebrand.css`: CSS na origem da barra, 7 colunas, + na quarta e labels compactos; Desktop sem alteração.
- `public/app.js`: destaque específico da barra e sem foco automático no valor do cadastro de Nova compra Mobile.
- `public/form-sheet-v822.css`: handle de 40×4 px, transições mais suaves, limite adaptável, mantém movimento reduzido.
- `public/form-sheet-v823.js`: guard temporário, baseado na abertura do modal, para evitar foco programático inicial em editáveis, mas permitir toques e Tab. Preserva os handlers originais.
- `public/finance-control-v820.js`, `views/people.ejs`, `public/settings-prototype.js`, `views/pluggy.ejs`, `public/pluggy-institution-edit.js`: evitam foco em input ao abrir no Mobile/PWA, sem alterar no Desktop.
- `views/partials/header.ejs`, `public/sw.js`, package e lockfile: 8.2.6 e cache `v8.2.6-pwa-soft-nav7-1`.
- `tests/ui/v8-2-6-soft-sheets-nav-seven.test.js`: regressões direcionadas; `docs/releases/8.2.6.md` cobre instalação/rollback.

## Testes, limites e próxima ação

Executado: 18/18 testes novos; suíte 8.2.6 com 913 aprovados, 164 falhas e 1 ignorado, comparada com 8.2.5 (901 aprovados, 158 falhas e 1 ignorado); seis falhas extras de testes com expectativas antigas de versão/cache/animação/barra; verificadores de Resumo passaram e verificadores históricos de implantação/refatoração/tema falharam. Navegador Chromium em fixture isolada validou navegação e foco; verificar reaplicação ZIP na entrega. **No próximo chat, leia a seção de validação e os documentos de release antes de afirmar algo**. Browser isolado não testa teclado Android real; exigir homologação em Pré-Produção no aparelho. Reabrir o PWA para atualizar cache.

Não limpar `DELETE_FILES_*.txt` sem aprovação específica e revisão das dependências dos scripts; não executar operações destrutivas. Não armazenar `.env`, SQLite real, sessões ou uploads em ZIP. Em toda correção futura, confirmar se 8.2.6 foi instalada/homologada pelo usuário e trabalhar somente sobre baseline completa consolidada mais recente.
