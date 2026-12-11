# Automações do AcerttaPay — versão 5.0.0

A API e os fluxos de WhatsApp podem lançar ou consultar compras e finanças. Todas as operações de gravação passam pelas validações do AcerttaPay.

## Famílias mantidas

| Família | Uso |
| --- | --- |
| 0.0 | Entrada e classificação de mensagens |
| 1.1 a 1.4 | Compras, correções, distribuição local e comprovantes |
| 2.1 | Consultas financeiras, cartões e pessoas |
| 3.1 e 3.2 | Lembretes |
| 5.1 | Finanças mensais |
| 6.1 | Fechamento mensal (desativado no WhatsApp) |
| 7.1 | Importação de PDF |
| 8.1 e 8.2 | Categorias, análises e resumos (desativados no WhatsApp) |
| 99.1 | Tratamento de erros |

A família 4.1 foi descontinuada. Não deve ser executada nem registrada como destino no n8n.

## Regra da distribuição por pessoa

Uma compra pode ser atribuída a uma ou várias pessoas. A divisão permanece **local**, com partes iguais ou valores específicos. O vínculo de amizade não é exigido para distribuir valores e não gera qualquer ação adicional.

## Contrato de respostas

```json
{
  "ok": true,
  "code": "RESULT_CODE",
  "data": {},
  "conversation": {},
  "whatsapp": { "text": "Resposta pronta para o usuário" }
}
```

## Regras de operação

1. A IA interpreta as mensagens; o backend é a fonte de verdade financeira.
2. Operações críticas precisam de validação de usuário, cartão, competência e duplicidade.
3. O bloqueio de competência fechada continua obrigatório.
4. Ações de escrita precisam ser idempotentes e deixar registro para auditoria.
5. Integrações externas exigem autenticação; segredos não devem ficar nos workflows exportados.
6. Mensagens para o usuário devem ser curtas e em linguagem natural.

## Como atualizar os workflows

Importe as versões do diretório `n8n/` no seu servidor de automações e confira as credenciais/conexões existentes antes de ativar. Não reutilize workflows antigos que tenham sido removidos do pacote. Reinicie as rotas apenas depois de conferir as operações com uma compra de teste.

A integração futura via Open Finance ainda não foi implementada nesta versão.
