# CONTINUIDADE — AcerttaPay 8.17.1

**Baseline instalada:** 8.17.0 (MINOR), aplicada pelo usuário e com teste real de limites da Pluggy, mas ainda sem homologação completa devido ao defeito do Inter. **Atual proposta:** 8.17.1 PATCH implementada/testada localmente, aguardando instalação e homologação. Nenhuma outra funcionalidade foi autorizada nesta correção.

## Bug real e decisão aprovada

- O usuário informou que, após sincronizar, os cartões de outros bancos exibem total/usado/disponível, mas o Inter exibia apenas o total. Diagnóstico SQL somente leitura mostrou um limite total positivo e limite disponível negativo na conta Inter; a informação já estava no SQLite. Valores e identificadores reais foram omitidos desta documentação.
- Causa confirmada em `src/services/cards.service.js` da 8.17.0: validação `creditAvailable >= 0`. A UI ocultava o valor negativo. Usuário aprovou explicitamente exibir o negativo e preencher barra em 100%, mantendo consistência.
- Correção: permitir limite disponível negativo, calcular o utilizado **total menos disponível** com centavos válidos. Em exemplo fictício, **R$ 10.525,00 utilizados / 105,25%**, **−R$ 525,00 disponíveis**, **R$ 525,00 acima do limite**. Barra é limitada a 100% visual, com estado de atenção. Nunca usar `balance`, faturas Pluggy ou faturas locais para inferir o utilizado.
- Limite total `null`, disponível `null`, dados incoerentes/overflow continuam sem cálculo fictício; limite total zero com disponível negativo não gera divisão por zero. Vínculos Pluggy e ordenação permanecem inalterados.

## Instalação e homologação

Somente ZIP incremental 8.17.1 sobre 8.17.0. Commit/push → `git pull --ff-only` → `pm2 restart acerttapay --update-env` → reabrir PWA. CSS e Service Worker revisionados; **sem migration, sem npm, sem alteração em `.env`, sem novas chamadas Pluggy nem banco**. Homologar a apresentação em `/cards` do Inter e demais bancos, Desktop e Mobile/PWA, temas claro/escuro; verificar valor e barra sem overflow ou dupla interpretação.

Rollback por reversão do commit 8.17.1, restart, reabertura do PWA; sem restaurar banco. Histórico de 8.17.0 e regras de fatura local continuam intactos. Falhas legadas de testes da baseline devem ser relatadas sem atribuí-las ao PATCH. Não declarar Produção/homologação sem confirmação do usuário.

## Testes da versão

Suíte geral: 1.240 totais, 1.113 aprovados, 126 falhas preexistentes, 1 ignorado; comparação com 8.17.0 no mesmo ambiente: 1.233/1.105 aprovados/127 falhas/1 ignorado, **zero falhas novas**. 7/7 regressões novas, 25/25 desempenho e 23/23 compartilhamentos passaram. Verificadores legados com falhas reproduzidas na baseline. QA visual isolado com CSS real em Chromium (320/360/390/1366/1536 px, claro/escuro), sem overflow nem transbordamento da barra; validar a aplicação real após instalação.
