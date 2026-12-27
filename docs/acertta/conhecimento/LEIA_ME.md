# Conhecimento oficial da Acertta — rascunho verificado por código

## Arquivos

- `MANUAL_FUNCIONAL_8.7.0.md`: explicações funcionais e caminhos das principais áreas.
- `MAPA_NAVEGACAO_8.7.0.md`: destinos internos, placeholders e limitações de acesso.
- `FAQ_8.7.0.md`: perguntas e respostas de ajuda; **não são regras de roteamento por texto**.
- `../PROPOSTA_ORQUESTRACAO_INTELIGENTE.md`: proposta para ampliar a capacidade de raciocínio e seleção de ferramentas financeiras sem SQL livre.

## Versão, fontes e limites

Documentado sobre o código **8.7.0 entregue, ainda não confirmado como homologado**. Referências: `views/*.ejs`, `views/partials/header.ejs`, `views/partials/footer.ejs`, `public/finance-quick-add-v820.js`, `src/routes/*.js`, `src/pluggy/routes.js`, `src/acertta/*.js` e `server.runtime.js`. O README contém seções antigas e não foi usado como única fonte para os fluxos atuais.

**Integração realizada no código 8.8.0:** o índice JSONL é lido por `src/acertta/knowledge.js`; o modelo pode chamar `buscar_manual` e receber até dois trechos relevantes, com links internos de destinos verificados. A autorização do usuário continua sendo imposta pelas rotas do AcerttaPay. Esse status é de implementação, não de homologação no PWA.

## Revisão 8.8.1

A busca em execução usa `trechos_conhecimento_8.8.1.jsonl`, com tópicos pesquisáveis (campo `keywords`) e distinção verificada entre rateio e parcelamento. Os manuais 8.7.0 permanecem como histórico; 8.8.1 é a referência ativa. Uma instrução que não tenha evidência no manual deve ser declarada não confirmada, e não improvisada.
