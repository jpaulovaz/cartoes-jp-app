# Continuidade — AcerttaPay 8.3.4 (Pré-Produção)

- Baseline: 8.3.3 consolidada; incremental 8.3.4 corrige rotação de tablet ao vivo, cuja lógica 8.3.3 funcionava somente após reabrir a página no tablet real.
- Regra mantida: celular Mobile/PWA em ambas as orientações; tablet Android/iPad/Windows touch Mobile/PWA em retrato, Desktop em paisagem; computadores comuns sempre Desktop.
- Mudanças de JS: `views/partials/header.ejs` observa orientação por media query e eventos nativos, atualiza HTML e BODY imediatamente e após atraso curto; `public/app.js` oferece sincronização de métricas. Nada é persistido nem recarregado na troca.
- Testes: detector estático e navegador real com troca de viewport na MESMA página, mantendo formulário em edição, CSS de navegação, sem recarregar. Não confundir teste simulado com homologação em tablet físico.
- Sem migrations, dependências novas, segredos, dados reais ou alteração financeira. Instalar somente na Pré-Produção 8.3.3, atualizar Service Worker e reabrir PWA uma vez. Rollback 8.3.3.
- Decisões e pendências prévias preservadas: NTF-079 recebimentos futuros 8.3.1; seletor Banco/Categoria 8.3.2; refinamentos 8.3.3; linha MariaDB suspensa.
