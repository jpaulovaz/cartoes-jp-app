# M5-D — provisionamento criptografado de nó MariaDB (8.17.0)

## Estado

- **Baseline confirmada por log do usuário:** 8.16.0, commit `61a58c6`, PM2 no HDD `/downloads/acerttapay-recuperado`, 670/670 persistência + 13/13 notificações, ensaio M5-C de 2 tabelas TEMPORARY aprovado no SCRATCH. SQLite segue operacional.
- **Candidata 8.17.0:** implementação/validação local; ensaio real MariaDB SCRATCH, publicação e homologação pendentes.

## Critérios implementados

1. Após prova M5-C Ed25519 e consentimento do admin, o nó novo assina a chave X25519 que receberá o segredo. A origem verifica a assinatura com a chave vinculada ao pedido e ao destino HTTPS.
2. O payload segue contrato estrito: banco MariaDB, sessão distribuída, storage compartilhado e jobs coordenados; OAuth e Pluggy opcionais. Campos desconhecidos, configurações de storage local, SQLite e timer local são recusados.
3. O envelope usa X25519+HKDF-SHA256+AES-256-GCM, contexto autenticado com request/window/destino/chaves/prazo; validade até 60 segundos. A chave privada do nó não sai dele.
4. A origem consome solicitação e fecha a janela em uma única transação MariaDB. Replay, dupla aprovação/uso e divergência de destino são bloqueados; erro antes do COMMIT faz rollback. **Erro após COMMIT é ambíguo e não permite nova entrega automática.**
5. No ensaio real, nenhuma senha local ou .env é lida: somente strings sintéticas. Esquema M5-C é criado em duas tabelas `TEMPORARY`, com verificação de vazamento para conexão secundária.

## Não pronto / riscos

- O serviço **não está montado em HTTP**, não navega na rede, não descobre nem autentica servidores remotos e não grava config no segundo nó. A origem não pode oferecer transferência efetiva até HTTPS autenticado/pinado, defesa contra SSRF/rebinding, autenticação administrativa e confirmação de consentimento completa.
- `server.runtime.js` e grande parte da aplicação habitual ainda acessam SQLite síncrono; o gateway EJS MariaDB continua parcial. O staging M4 é snapshot histórico divergente e não será usado como banco vivo.
- Estratégia de callback Google OAuth de cada nó, compartilhamento físico de uploads e coordenação real dos jobs precisam ser definidas/testadas antes do failover.
- O contrato dos **dois wizards** permanece inalterado. Refinamento visual continua adiado a pedido do operador.

## Próximos gates

1. Testes dirigidos e persistência, notificações, suite geral com comparação de falhas antigas; reaplicação do ZIP sobre 8.16.0 limpa.
2. `--check` scratch TLS + 93 permanentes vazias + zero tabelas M5-C permanentes; `--exercise-temp` opt-in com limpeza total e nenhuma ação real.
3. Somente após aprovação do teste real: publicar ZIP incremental na branch `mariadb_implementar` e reiniciar PM2 em SQLite.
4. Para sair da fase preparatória: canal HTTPS confiável, runtime MariaDB integral, diagnóstico/correção de defasagem staging e corte com backup/rollback, testes em dois nós.

## Estimativa

A contagem de pacotes NÃO representa uma garantia de data ou de cutover. Após M5-D, estimar **2–3 macroentregas funcionais**, sujeitas à extensão da conversão dos consumidores SQLite, do HTTPS/SSRF e do multi-nó. Corrigir uma candidata dentro da mesma versão.
