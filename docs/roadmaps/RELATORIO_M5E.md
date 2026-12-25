# M5-E — HTTPS de pareamento com consentimento (AcerttaPay 8.18.0 candidata)

**Baseline:** 8.17.0, commit `d927e02` publicado em `mariadb_implementar`. Laboratório `/downloads/acerttapay-recuperado`; SQLite operacional. **Candidata NÃO instalada.**

## Entrega implementada

- Novo transporte `mariadbPairingHttpsTransport` para `POST challenge`, `POST proof` e `POST bundle`, protegido por HTTPS/origem exata, tipo/tamanho do JSON, limitação por IP do peer e serviço MariaDB M5-C/M5-D com autorização, relógio do banco, consentimento e consumo único.
- Cliente `mariadbPairingHttpsClient` com IP **explicitamente fixado**, CA validada, hostname TLS validado, conexões sem proxy, sem cookies, sem redirects, timeout e resposta limitada; nós de loopback só no modo sintético de teste.
- Estado do nó novo `mariadbPairingNodeHandshake`: assinatura Ed25519 e abertura local do envelope, sem criar usuário/admin ou guardar chaves no navegador/URL.
- Montagem somente após `pairingAdminEnabled && pairingTransportEnabled && OAuth && publicOrigin HTTPS && pairingConfigProvider explícito`. Sem toggle de ambiente que ative o pareamento na operação SQLite.
- `mariadb-m5e-https-live.js`: HTTPS loopback real e certificado gerado no teste, MariaDB SCRATCH exclusivo, duas tabelas TEMPORARY e valores sintéticos. Nunca comunica com um segundo servidor real ou lê as credenciais da instalação.

## Limites e riscos

- **Não** habilita o runtime MariaDB integral, MariaDB em `/setup`, conexão do segundo nó real, aplicação de segredos no destino, load balance nem migração definitiva. O staging 8.13.0 é histórico e pode divergir do SQLite operacional.
- A identidade do segundo servidor, a persistência privada das chaves/configuração e testes de dois nós reais com arquivos/sessões/Pluggy/jobs coordenados devem ser concluídos antes da ativação. A segurança do proxy TLS deve ser revisada em topologia real.
- Nada escreve em MariaDB permanente nesta candidata. Nenhuma migration; DDL M5-C permanece manual e nunca aplicado no scratch ou staging histórico.

## Testes / gates

- Testes dirigidos TLS/HTTP real e defesa; regressão de persistência e notificações; suíte geral comparada com baseline; pacote aplicado sobre fonte consolidada limpa; no Odroid `--check` + `--exercise-temp` com prova de cleanup.
- Publicar somente após o ensaio MariaDB real e aprovação específica do operador. PM2 permanece SQLite.

## Continuidade

**Dois wizards** são contrato normativo: `/setup` SQLite novo/MariaDB novo/conexão a origem MariaDB, `/admin` SQLite somente migração. UI será refinada posteriormente a pedido do operador.
Próximo gargalo importante: equivalência integral de consumidores SQLite de `server.runtime.js`, operacionalização de vários nós (sessão, upload, jobs, webhooks), snapshot final reconciliado e rollback com manutenção. Não inferir homologação final do sucesso do transporte sintético.
