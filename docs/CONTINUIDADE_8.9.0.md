# Continuidade — AcerttaPay 8.9.0

**Baseline consolidada:** ZIP completo 8.8.1 disponibilizado pelo usuário em 27/12/2026 (`package.json` e lockfile coerentes). **Entrega:** 8.9.0 incremental. Instalação/homologação em Pré-Produção ainda não confirmadas.

## Decisões preservadas

- Manter Express/EJS/SQLite/Ollama Qwen3 4B Instruct (endpoint loopback). Nada de React/Ionic ou MariaDB.
- O modelo escolhe ferramentas, mas **não** acessa SQLite, não pode executar SQL livre, não seleciona usuário e não altera compras, pagamentos ou rateios.
- Backend protege centavos, autorizações, mês financeiro, compartilhamentos e registros por usuário. Resumo é referência para acertos; Compras para itens e buscas por descrição.
- Separar implementado/testado de instalado/homologado. Não elevar para Produção sem homologação do usuário.

## 8.9.0: problemas endereçados

- Cigarros em janeiro/2027: o total geral não serve de evidência para descrição/categoria. Novo `gastos_filtrados` com busca por descrição, categoria ou cartão e soma de `allocations.share_cents` do próprio perfil; valor integral exibido separadamente. O filtro plural simples encontra descrições no singular.
- “Quais minhas últimas compras?”: `compras_recentes` de toda a conta, com ordenação pela data da compra, sem limitar a dezembro por causa do mês selecionado.
- “Quanto Rafael me deve?” → “E o João Suassuna?”: persistência contextual do mês implícito e verificação de pessoa/escopo antes de exibir afirmação monetária.
- Inversão “Rafael você deve” e confusão entre total atribuído, recebido e restante têm fallback fundamentado na consulta, com tentativas limitadas de correção pela própria IA.
- Remoção de links externos gerados pelo modelo e deduplicação dos links internos fornecidos pelo servidor. Respostas Markdown mais legíveis, sem interpretar HTML arbitrário.

## Validação pendente em ambiente real

1. Confirmar data do evento e mês financeiro no Resumo/Compras; conferir valor de Rafael e João em janeiro de 2027 para **a conta autenticada**. Registrar discrepâncias sem expor dados de outros usuários.
2. Perguntar “Quanto gastei com cigarros em janeiro de 2027?” e comparar com compras filtradas e rateios. Verificar categorias, descrições e múltiplos meses. Não assumir que R$ 5.524,89 seja gasto com cigarros.
3. “Quais são minhas últimas compras?” deve trazer datas recentes de todos os meses e jamais sugerir que ausência em janeiro implica ausência de compras mais recentes.
4. Validar respostas naturais, formatação, links únicos e campo de digitação em 320/360/390 px e Desktop; claro/escuro; 100% GPU e latência no Ollama.
5. Repetir com duas contas fictícias para provar isolamento de históricos, compras, parcelas, categorias e rateios. Verificar tempo de resposta em meses volumosos; ajustes de índices devem ser discutidos antes de qualquer migration.
6. Executar a suíte completa e os verificadores históricos no ambiente provisionado, analisar falhas pré-existentes em relação à 8.8.1.

## Pacote e instalação

ZIP com somente arquivos novos/modificados, sem `.env`, bancos, node_modules, logs ou segredos. Branch `desenvolvimento`; aplicar script `scripts/install-preprod-8.9.0.sh` após Git pull. Não exige migration nem dependências npm. Rollback via reversão do commit + restart PM2; sem restauração do banco.

## Resultados da execução local

- Acertta/PWA: 68/68 aprovados. Suíte geral: 1302 totais, 1110 aprovados, 191 falhas preexistentes, 1 ignorado.
- Na baseline 8.8.1 limpa: 1291 totais, 1099 aprovados, exatamente as mesmas 191 falhas e 1 ignorado.
- Verificadores de Resumo aprovados; os quatro verificadores legados falham tanto na baseline quanto no pacote novo.
- Node 20 do servidor, Qwen3 real, desempenho e interface PWA física ainda dependem da homologação do usuário.
