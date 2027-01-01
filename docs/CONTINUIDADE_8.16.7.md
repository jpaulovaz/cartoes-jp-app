# Continuidade — AcerttaPay 8.16.7 (refinamentos e resultado de desempenho)

**Baseline confirmada:** 8.16.6 consolidada, `package.json` e lockfile iguais em versão; cópia completa de 688 arquivos verificada. **Pacote:** 8.16.7 (PATCH incremental). **Estado:** implementado e testado localmente, **não instalado/homologado** pelo usuário até nova confirmação.

## Decisões aprovadas em 01/01/2027

- `/month`: verde para próprio usuário registrado (`Registrada`), azul para pessoa apenas local (`Cadastro local`), anel de 4 px em ambos. Entrega real verde/amarela/roxa/vermelha tem prioridade nos destinatários; sem envio fictício, sem redefinir status de rede. Neutro/histórico continua distinguível.
- `/analytics`: opção focada da lista rolável recebe contorno verde interno de 2 px; gatilho do seletor continua com foco externo; nenhuma mudança no estado de seleção.
- `/bank-account`: “Posição após cartões” vira “Saldo previsto após compromissos”. UMA linha “Fixas e variáveis a pagar” soma `summary.fixed.pending` e `summary.variables.pending` do Controle Financeiro na competência selecionada. Fórmula: saldo atual − cartões em aberto + valores a receber − despesas pendentes. Confirmação expressa do usuário: gastos do Controle Financeiro são **independentes** de cartões (sem dupla contagem). Centavos inteiros; pagamentos, pausas e fechamento seguem as regras existentes; valor anterior após cartões preservado no service para compatibilidade interna.
- `/pluggy`: remover somente o parágrafo redundante de explicação na troca de Item ID do modal da instituição. Preservar confirmação/backup e fluxos originais.
- Atualizar `docs/PERFORMANCE_CONCORRENCIA_CONTINUIDADE.md` com a homologação da 8.16.6 no cenário sem compras alteradas, mudanças reais de SQL/latência, `PRAGMA quick_check=ok`, lacunas e desativação temporária de telemetria pelo operador. A 8.16.7 **não** altera mais o motor Pluggy/sharing.

## Arquivos e instalação

Os arquivos alterados estão no manifesto do ZIP incremental. Arquivos de entrada: `src/services/bankAccounts.service.js`, `server.runtime.js`, `views/bank-account.ejs`, `views/partials/month-ledger-rows.ejs`, `views/partials/pluggy/institution-edit-modal.ejs`, `public/analytics-v813.css`, `public/month-concept.css`, `views/month.ejs`, `views/partials/header.ejs`, `public/sw.js`, `package.json`/lockfile, README, documentos e testes.

- **Sem migrations, mudança de dependências, `.env`, escrita no banco real nem rebuild de bundles.** `pwaAssetVersion=8.16.7`: o SW invalida cache anterior e os dois CSS e as referências a `app.css`/`app.js` recebem query v8.16.7, conforme o cache revisado; reabrir/recarregar PWA.
- Instalar sobre **8.16.6**, não sobre 8.16.5; Git commit/push, no servidor `git pull --ff-only`, conferir `package.json`/lockfile, `pm2 restart acerttapay --update-env`.
- **Rollback:** reverter o commit e reiniciar PM2, reabrindo o PWA para atualizar cache. Sem reversão de banco nem execução de script destrutivo.
- **Pontos de homologação:** avatares self/local/destinatários, contorno de foco/rolagem acessível, valores da projeção usando despesas pendentes reais no mês, temas claro/escuro e layout 320/360/390 px + desktop, troca Item ID sem textos extras. Suíte de testes não homologa visualmente o navegador.

## Testes e limites desta entrega

Na suíte geral: 1.209 totais, 1.087 aprovados, 121 falhas, 1 ignorado. A 8.16.6, executada no mesmo ambiente, apresentou 1.200 totais, 1.073 aprovados, 126 falhas, 1 ignorado; **zero nomes novos de falha** após normalizar caminhos de arquivos. As 121 falhas preexistentes incluem verificações legadas e limitações de dependências locais. Testes específicos 25/25 de desempenho, 23/23 de compartilhamento e 57/57 das funcionalidades afetadas. Verificações de resumo e edição de importadas passam; refactor/deployment/tema/rota de edição permanecem inconsistentes como na baseline. Sem captura visual automatizada (Chromium headless indisponível).

## Continuidade da investigação de desempenho

Em 01/01/2027 a versão 8.16.6 foi testada por sincronização manual e o usuário percebeu melhora. `acerttapay-8.16.6-report.json` filtrado desde `2027-01-01T17:27:29.535Z` mostra 3 reconciliações `targeted / pluggy.sync`, 0 SQL, máximo 0,04 ms; 4 jobs `background.handler` até 1.326,46 ms; Event Loop máximo 464,78 ms; 0 `SQLITE_BUSY`. A coleta 8.16.5 havia capturado 6 reconciliações de ~6 s/53,7 mil SQL cada. `sqlite3 -readonly ... "PRAGMA quick_check;"` retornou `ok`. **Homologado somente o cenário sem compras alteradas**; falta observar compra com rateio alterada e POST mutável em uso real. O usuário pretende desligar a instrumentação temporariamente e reativar se notar lentidão. Não reivindicar homologação ampla.

**Próxima baseline:** sempre localizar pacote completo consolidado mais recente, e não reconstruir a partir de incremental isolado ou de memória. Leia as decisões do release, este arquivo e `docs/PERFORMANCE_CONCORRENCIA_CONTINUIDADE.md` antes de alterar performance ou cálculos.
