# Continuidade — AcerttaPay 8.13.1

**Baseline verificada:** 8.13.0 consolidada em `/mnt/data/_analytics_8130_reapply_clean`, versões package/lock coincidentes. Sem alterações fora da aba Fluxo de `/analytics`, seus serviços de consulta e versionamento do app.

- Aprovado: corrigir resultado pessoal que descontava faturas integrais de terceiros e aproximar a apresentação do conceito visual aprovado.
- Implementado: série de gastos nas faturas `ownCardMonthlyTrend` para a pessoa “Você” calculada por `getPersonShareMonthlyTrend`, independentemente do filtro de participantes. Combinador `combineAnalyticsFlow`: recebimento CF por data efetiva - despesas pagas CF por data efetiva - gastos do titular por competência. Faturas pagas integrais e acertos manuais exibidos separadamente sem entrar no resultado. Compromissos pendentes incluem faturas integrais + despesas fixas/variáveis, com denominações explícitas. Valores em centavos, nenhum SQL livre.
- Interface: três painéis, gráfico mensal destacado e responsivo, comparação de valores negativos e positivos, histórico coerente. Cache CSS/JS/SW atualizado para 8.13.1.
- Limitações: resultado indicativo, não fluxo de caixa puro nem saldo disponível. Acertos manuais podem duplicar recebimentos lançados no CF; não somar sem conciliação. Faturas pagas podem não conter a data real do pagamento. Compras sem atribuição não são automaticamente pessoais. Validar no banco real após instalar.
- **Sem** migration, npm install/ci ou .env. Aplicar ZIP incremental sobre 8.13.0, `git rm scripts/install-preprod-8.13.0.sh`, `sh scripts/install-preprod-8.13.1.sh [--dry-run]`, PM2/cache. Reverter Git/PM2/cache para 8.13.0 como rollback.
- Consulte `docs/releases/8.13.1.md` para contratos e testes. Instalação/homologação na Pré-Produção não foram efetuadas neste chat.
