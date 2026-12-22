# ACERTTAPAY — CONTINUIDADE DO PATCH 8.2.8

Baseline desta implementação: **8.2.7 consolidada**; pacote incremental 8.2.8 não substitui ZIP completo. Em novo chat, localizar e confirmar o pacote consolidado mais atual antes de codificar, inclusive `package.json` e lockfile.

Decisões do usuário:
1. Menu Mais Mobile/PWA deve subir de baixo para cima e fechar descendo; sua forma já tinha sido aprovada, mas a animação não.
2. Ícone de alternância de tema no menu Mais deve ser apenas lua ou sol, conforme ação disponível.
3. Central de Notificações somente Mobile/PWA deve ter o mesmo painel inferior dos formulários, com cantos arredondados, tracinho superior, título + X, sem Voltar, transições suaves e rolagem interna.
4. Desktop integralmente preservado. Não afetar filtros/ações/swipe/push das notificações nem backend.

O patch 8.2.8 corrige CSS/DOM e ciclo de abertura sem alteração de dados. Todos os arquivos novos/modificados aparecem no manifesto externo do ZIP. Documentação técnica em `docs/releases/8.2.8.md`. A versão só será homologada após teste do usuário em Pré-Produção. Para rollback restaurar 8.2.7, reiniciar e limpar/reabrir cache do PWA. Qualquer futura mudança deve investigar primeiro o código da baseline e respeitar aprovações explícitas.
