# AcerttaPay 8.3.0 — Continuidade

- Baseline de implementação: **8.2.9 consolidada**; PATCH incremental **8.3.0** pronto para Pré-Produção, **não homologado nem instalado por confirmação do usuário**.
- P02: textos e avisos existentes reescritos, nenhum removido/centralizado; revisão de termo "competência" nos textos visíveis. IDs A001–A239 preservados. O usuário dispensou devolução de planilha; a revisão textual foi aprovada.
- P09: header usa navegador mensal em `/share` e `/whatsapp`, preservando pessoa, mês, ordem e reset de logo. `/bank-account` preservado.
- P10: Desktop CSS/JS novo `desktop-drawer-v830`, animação entrada/saída com movimento reduzido, sem alterar sheets Mobile/PWA.
- Código, testes e documentação descritos em `docs/releases/8.3.0.md`. Sem migration nova, dependências alteradas ou segredo. Atenção: 8.2.9 exigia sua própria migration.
- Testes: direcionados 12/12, Chromium isolado 10/10. Geral 943/186/1 de 1130; baseline 939/182/1 de 1122, quatro novas falhas esperadas por texto/versão antiga. Instalador npm indisponível neste ambiente; sem teste integrado autenticado.
- Homologar especialmente: telas de imagem com pessoa e mês preservados, virada de ano e mês vazio, banco com mês independente; drawers de cada área Desktop e Mobile; mensagens com contexto financeiro correto.
- Rollback de código: restabelecer 8.2.9 e reiniciar/atualizar cache. Não mexer em banco para reverter v8.3.0.
