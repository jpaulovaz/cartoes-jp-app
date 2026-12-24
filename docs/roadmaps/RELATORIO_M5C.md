# M5-C — autorização de pareamento e transporte MariaDB seguro

## Estado, fonte e escopo

- **Baseline:** AcerttaPay **8.15.0** publicada no Laboratório, commit `8f97cb9`, branch `mariadb_implementar`, 652/652 testes persistência e 13/13 notificações no Odroid. PM2 SQLite em `/downloads/acerttapay-recuperado`.
- **Candidata:** **8.16.0**, ainda não instalada/publicada; teste real do MariaDB scratch pendente.
- Interface dos dois wizards 8.15.0 **funcional para o escopo instrucional**, porém operador pediu refinar UX mais tarde. Não alterar a decisão nem redesenhar agora.

## Implementado

1. Serviço MariaDB com transações assíncronas e singleton de janela, relógio de banco, no máximo **30 minutos**, sem `setTimeout` ou extensão por refrescar; negativa se origem SQLite.
2. Fluxo interno de desafio Ed25519 do destino: URL base HTTPS validada (sem fetch), identidade da chave, nonce, expiração de 5 min, tentativas limitadas e replay rejeitado.
3. Consentimento separado e explícito do admin autenticado (`AUTORIZO_ESTE_SERVIDOR`), revogação/fechamento, recusa de solicitantes comuns e concorrência serializada por `FOR UPDATE`.
4. Controlador e rotas administrativas opcionais no runtime Express/EJS MariaDB isolado. Nenhuma rota é montada por padrão. Quando explicitamente ativadas, requerem OAuth HTTPS externo, proxy de IP permitido, sessão com `Secure`/`HttpOnly` e CSRF nos POSTs.
5. DDL aditivo para futura base MariaDB, **não aplicado automaticamente**. Runner scratch de teste com duas tabelas TEMPORARY e limpeza obrigatória, sem nenhum dado real ou chamada remota.
6. Auditoria de código fonte (somente leitura) que identifica chamadas SQLite restantes como motivo de bloquear cutover.

## Gates NÃO concluídos

- O endpoint público de pedido, SSRF/DNS rebinding e verificação remota de certificado HTTPS, confirmação de identidade dos dois servidores, troca de configuração/segredos por canal seguro, instalação MariaDB nova e conexão de nó novo **não foram habilitados**. O método de exchange e o de cutover falham fechados.
- Sessões MariaDB possuem repositório compartilhável, mas cookies, rotação de segredos, uploads/arquivos, Google OAuth público, Pluggy e jobs distribuídos exigem testes de 2/3 instâncias reais.
- O runtime principal (`server.runtime.js`, 13.124 linhas) mantém numerosas operações síncronas SQLite. Um gateway EJS parcial não equivale ao aplicativo inteiro. A carga histórica M4 ainda não pode ser usada para ativação: M5-A identificou divergência de conteúdo.
- O wizard inicial MariaDB e o pareamento continuam bloqueados no backend; migrador `/admin` permanece informativo/assistido, sem cutover.

## Plano de validação

1. Verificar ZIP/commit baseline, isolamento e regressões, depois chamar `scripts/mariadb-m5c-runtime-gap.js --check` (somente leitura de código).
2. No Odroid com usuário do SCRATCH, validar `mariadb-m5c-pairing-live.js --check` (zero inserts), depois `--exercise-temp` com autorização local. Exigir `M5C_PAIRING_WINDOW_PASS` e `TEMP_ONLY_CLEANUP_COMPLETE`; 93 tabelas permanentes continuam vazias.
3. Publicação somente com aprovação posterior, sem instalar SQL de pareamento no staging, sem mudar `.env`, motor ou usuário MariaDB, sem refazer a carga M4.
4. Em próxima etapa: portar backend operacional completo antes de qualquer corte, e integrar pareamento servidor-servidor apenas após garantias de segurança e consentimento em produção MariaDB.

## Continuidade

A fonte de verdade é o pacote **COMPLETO consolidado** que contém 8.16.0 depois da publicação. Em novo chat, solicitar esse pacote, validar `package.json`, lockfile, `CONTRATO_WIZARDS_E_PAREAMENTO.md`, `PLANO_MARIADB_LABORATORIO.md` e este relatório. Não presumir promoção ou homologação a partir de testes locais.
