# Continuidade — AcerttaPay 8.3.3, Pré-Produção

- **Fonte de verdade:** pacote completo consolidado, confirmado por `package.json` e lockfile. Versão alvo 8.3.3 sobre 8.3.2 (quando instalado). Não confundir com a linha MariaDB do Laboratório, suspensa.
- **Decisão aprovada:** celular = Mobile/PWA em retrato e paisagem; tablet Android/iPad/Windows 2-em-1 touch = Mobile/PWA em retrato, Desktop em paisagem; desktop convencional = Desktop mesmo em retrato; transição automática sem reload, usando os dois shells atuais.
- **Mudanças:** detecção em `views/partials/header.ejs`, sincronização em `public/app.js`, CSS de shell e sheets, cache PWA. Nenhuma migration/SQL nem mudança financeira/Pluggy.
- **Riscos:** alguns dispositivos Windows/ChromeOS não expõem informações suficientes para identificação perfeita; homologar em hardware real. A interface móvel de tablets mantém as mesmas rotas e handlers, sem uma terceira interface.
- **Preservar:** 8.3.1 recebimentos futuros e notificação editável NTF-079; 8.3.2 seletor Banco/Categoria; cálculos e rateios intactos. Homologação visual Desktop/Mobile/PWA depende do usuário.
- **Instalação:** aplicar ZIP incremental só sobre 8.3.2 comprovada, com Git limpo. Verificar testes, publicar na branch de Pré-Produção, pull, reiniciar apenas processo correspondente, reabrir PWA para limpar cache. Sem `npm install`, migration, nem `.env`.
- **Rollback:** restaurar código 8.3.2, sem alterar SQLite. Não destruir dados.
