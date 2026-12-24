# Relatório E07-E — Transações sintéticas com constraints reais (8.4.6)

## Estado

- **E07-D validada no MariaDB 11.8.9 do Odroid**: 240/240 persistência e 13/13 notificações (253/253), esquema 93 tabelas/1.018 colunas, 605 entradas de índices em clones TEMPORARY, 12 linhas de teste e limpeza confirmada. PM2 8.4.5 iniciou.
- **E07-E implementada e testada apenas com simulações locais**; ensaio real no Odroid **pendente**. A versão entregue permanece experimental.

## Contrato de execução

1. `--check`: MariaDB TLS e schema fixo `acerttapay_e04c_scratch`, 93 tabelas realmente vazias por `COUNT(*)`, `foreign_key_checks = 1`, três triggers esperadas, plano E07-B privado validado. Não abre transação nem executa DML ou DDL.
2. `--exercise-rollback`: exige opção explícita + código `--confirm E07E_SCRATCH_ROLLBACK_ONLY`. `GET_LOCK` na mesma conexão física impede ensaios simultâneos do mesmo script. Reconfere vazio e salva AUTO_INCREMENT para nove tabelas antes da operação.
3. Insere **18 linhas 100% inventadas** em dez tabelas verdadeiras do scratch, todas as PKs automáticas explicitamente negativas. Verifica dois usuários, três cartões, três pessoas, três compras (centavos), dois rateios (total 12.345 centavos), categoria, cartão compartilhado, vínculo Pluggy, uma recorrência e um evento. Usa placeholders SQL e valida rejeições por errno/mensagem.
4. Comprova FK órfã/única, trava de exclusão de cartão compartilhado, imutabilidade e exclusão de compra Pluggy vinculada, categoria manual, guarda de edição, reversão da guarda, compra não vinculada e unicidade `people/self`.
5. `ROLLBACK` sempre, mesmo após erro, nunca `COMMIT`. Depois confere novamente todas as 93 tabelas vazias e que AUTO_INCREMENT não mudou. Libera o lock e a conexão. Qualquer falha interrompe com status diferente de zero, sem autorizar `--force` ou correção manual.

## Limitações e riscos

- **Não são tabelas temporárias**: para testar FK/trigger reais são usadas tabelas permanentes *exclusivamente do scratch descartável*. O ROLLBACK deve impedir persistência, mas falha de conexão/rollback exige inspeção manual. Nunca apontar a `acerttapay_lab` ou dados reais.
- AUTO_INCREMENT InnoDB não é inteiramente transacional; evitamos consumir a sequência normal com PKs negativas e verificamos o metadado. Este ensaio não comprova todos os casos de incremento de IDs após carga real.
- A matriz cobre dez de 93 tabelas; nem dados sensíveis reais, nem 47.788 registros, migração, concorrência distribuída, recuperação de queda de energia no meio do corte ou privilégios administrativos finais foram ensaiados.
- Somente `acerttapay_e04c_scratch`, TLS certificado, conta de laboratório e plano agregado privado na pasta persistente do Odroid. O SQLite operacional segue ativo.
- Não execute o modo de escrita sem ter confirmado novamente que o banco selecionado é descartável e sem dados; os 93 `COUNT(*)` são precondição obrigatória.
- Avaliar o bug preexistente na restauração de backups e os 21 alertas npm em trilhas antes de E08.

## Testes e continuidade

Na montagem foram executados **15/15 novos testes E07-E aprovados**, sem contato com MariaDB real. Regressão direcionada final: **255** de persistência (250 aprovados/0 falhas/5 ignorados pela ausência de `better-sqlite3` nativo) e **13/13 notificações aprovadas**. Esperado no Odroid: **268/268**, condicionado à presença do SQLite nativo. Verificadores `verify:summary` e `verify:summary-ui` passaram; `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand` continuam com falhas preexistentes.

Suíte geral executada antes do último reforço de validação da engine/trigger: **1.365 casos, 1.170 aprovados, 189 falhas e 6 ignorados**; os mesmos 189 nomes da última execução disponível de 8.4.5, sem nova falha. A suíte não está aprovada. A regressão dirigida foi repetida e passou após o último reforço.

E07-E continua **IMPLEMENTADA E TESTADA LOCALMENTE, NÃO HOMOLOGADA no MariaDB real**. Nenhum DML foi executado contra `acerttapay_e04c_scratch` a partir do ambiente de montagem. Próximo E07-F: equivalência por lotes/matriz, uso de IDs explícitos/seqs e planejamento de dry-run sem migração real. Wizard e pareamento administrativo de 30 minutos continuam especificados, não construídos.
