# Auditoria de higiene técnica e segurança — AcerttaPay 8.0.78

Data: 21/12/2026 · Destino da primeira remediação: 8.0.79 · Situação: **auditoria estática e remediações delimitadas, homologação pendente**.

## Base e escopo

- Fonte analisada: pacote completo consolidado entregue para Pré-Produção, com `package.json` e `package-lock.json` na versão 8.0.78.
- Pacote: 638 entradas, 376 arquivos JavaScript, 78 EJS, 12 CSS, 89 documentos em `docs/` e 174 arquivos na árvore `tests/` (incluindo outros formatos).
- Conferidos: bootstrap, runtime, sessão, EJS/JS embutido, rotas de upload, restauração ZIP, verificadores, documentação, referências de assets e scripts legados.
- Inspeção por varreduras estruturais, rastreamento de referências e inspeção dirigida de partes sensíveis. **Isso não significa prova formal de que todas as linhas, fluxos de produção ou dependências externas estejam livres de defeitos.**
- Sem acesso ao banco de produção, às credenciais, às sessões nem à interface executada com autenticação real. Não foi realizada varredura ofensiva em sistema ativo.

## Correções incluídas na 8.0.79

1. **Dados em JavaScript gerado a partir de templates:** 30 interpoladores JSON em oito templates receberam escape explícito de `<`, impedindo que textos armazenados encerrem indevidamente um `<script>` HTML. `views/settings.ejs` já possuía o tratamento correto e foi preservado. Nenhuma regra financeira foi alterada.
2. **Uploads:** limites de 30 MiB por arquivo e no máximo dez arquivos no upload em memória; fotos de perfil restritas aos tipos/extensões JPG, PNG e WebP, com extensão gerada pelo servidor. Recomendado testar importações acima do limite e formatos diversos antes de homologar.
3. **Cabeçalhos HTTP:** remoção da identificação `X-Powered-By` e adição de `X-Content-Type-Options: nosniff`; nenhuma política CSP restritiva foi imposta a uma aplicação que ainda usa scripts inline e Tailwind em tempo de execução.
4. **Backup/ZIP:** caminhos absolutos, travessia de diretórios, nomes duplicados e formas incompatíveis de caminho passam por validação reforçada antes da extração. A cópia SQLite e o fluxo de restauração não foram modificados. O tratamento de links simbólicos e limites de descompressão precisa de uma auditoria dedicada antes de afirmar proteção completa de ZIPs não confiáveis.
5. **Verificador `verify:refactor`:** deixava de reconhecer o *shebang* de um script Node quando o encapsulava para compilação com `vm.Script`. Correção no verificador, sem alterar o script Pluggy, eliminando a falha de sintaxe indevidamente atribuída a ele desde versões anteriores.
6. **Operações legadas:** os scripts de limpeza da atualização 7.0.0 e upgrade de Pré-Produção 8.0.0 agora recusam versões posteriores antes de exclusões ou migrations. Permanecem no repositório para rastreabilidade histórica, mas não devem ser utilizados para o deploy atual.
7. **Código sem função:** removido um bloco `if` vazio do middleware de requisições.
8. **Documentação:** README inicia com informações do aplicativo, segurança e links de instalação; notas históricas ficaram agrupadas ao final, sem descarte de conteúdo. O número antigo de versão do badge e a referência consolidada desatualizada foram corrigidos.
9. **Arquivo realmente duplicado:** `public/docs/guia-backup-organizapay.pdf` era idêntico byte a byte ao `guia-backup-acerttapay.pdf` utilizado pelo painel Admin. Remoção explicitada em `DELETE_FILES_8.0.79.txt` (necessário `git rm` no alvo).
10. **Testes de releases anteriores:** critérios de alinhamento package/lock/service worker foram consolidados num helper comum, evitando falhas a cada mudança de PATCH que não afeta a funcionalidade testada; os asserts de rotas, UI e finanças permanecem.

## Achados que NÃO devem ser alterados de forma automática

| Risco/área | Evidência | Tratamento recomendado |
|---|---|---|
| **Alto: dependências vulneráveis** | `multer` ^1.4.5-lts.1 (resolvido em 1.4.5-lts.2) e `nodemailer` ^6.10.1 (resolvido em 6.10.1) no package/lock; avisos de segurança e linha Nodemailer 6.x sem suporte de correções | Fazer upgrade em pacote dedicado, com lockfile atualizado, npm audit e testes de upload, PDF, avatar, notificações por e-mail e SMTP. Limites de upload não substituem atualização de Multer. |
| **Alto: segredo de sessão legado** | Valor padrão estático em `src/appConfig.js` e fallback em `server.runtime.js`; está ligado à sessão e ao PIN pepper | Exigir segredo longo e aleatório por instalação, inventariar as sessões existentes e planejar rotação. Alteração não foi feita para não invalidar sessões ou o vínculo de PIN sem procedimento de migração. |
| **Alto: restauração de backups não confiáveis** | Extração via `unzip`, com inspeção inicial por nomes | Testar ZIPs com links simbólicos, arquivos excessivos e tamanho expandido extremo antes de aceitar backups de terceiros. Não alterar a restauração de bancos reais sem ensaio de rollback. |
| **Médio: arquivos extensos** | `server.runtime.js` com muitas responsabilidades, `views/month.ejs` e `views/detalhamento.ejs` muito grandes; `public/app.css` com cerca de 490 KB | Modularizar progressivamente por domínio, preservando API e EJS; criar testes de caracterização e homologação visual antes de excluir seletores CSS ou rotas históricas. |
| **Médio: scripts de manutenção históricos** | `scripts/preprod-upgrade.sh` e `scripts/cleanup-preprod.js` pertencem a upgrades passados | Usar somente a documentação de implantação atual. Remover os scripts históricos em outro ciclo, após revisar todas as referências e a política de recuperação. |
| **Médio: testes de integração dependentes de runtime** | Suíte base apresenta 95 falhas/1 ignorado, muitas relativas a expectativas históricas e dependências de teste | Classificar falhas por causa, separar casos de caracterização ainda válidos de asserts presos a versões antigas e executar testes com dependências instaladas numa base efêmera. |

### Referências públicas de avisos de segurança

- Multer (advisory da manutenção oficial): https://github.com/expressjs/multer/security/advisories/GHSA-g5hg-p3ph-g8qg
- Multer (lista de avisos por versão): https://security.snyk.io/package/npm/multer/1.4.5-lts.1
- Nodemailer (versões suportadas): https://github.com/nodemailer/nodemailer/security
- Nodemailer (advisory): https://github.com/advisories/GHSA-rcmh-qjqh-p98v
- Express (atualizações de segurança): https://expressjs.com/advanced/security-updates/

## Evidências de testes

- Baseline 8.0.78: 948 testes; 852 aprovados, 95 falhas, 1 ignorado.
- Versão 8.0.79: 955 testes; 859 aprovados, **as mesmas 95 falhas nominais**, 1 ignorado. Nenhum novo teste falhou.
- As sete regressões novas de segurança passaram. Os verificadores `verify:refactor`, `verify:deployment`, `verify:ui-theme`, `verify:rebrand`, `verify:summary`, `verify:summary-ui`, `verify:import-edit`, `verify:import-edit-route` e `verify:edit-modal` passaram.
- `npm audit` não foi executado com uma instalação completa das dependências; a identificação de avisos de dependências é preliminar, baseada nos manifests e bases públicas de avisos. Uma análise de `npm audit --omit=dev` sobre a árvore resolvida e testes de compatibilidade é pré-requisito para atualizar bibliotecas.

## Restrições da entrega

- O filtro de fotos verifica o MIME informado no upload e a extensão, mas **não verifica assinaturas binárias internas**; uma validação de conteúdo/decodificação de imagem é uma defesa pendente.

- Nenhuma migration ou operação em dados reais.
- Não removidos módulos Pluggy, compartilhamentos, migrations históricas, rotas financeiras ou CSS sem prova de não utilização.
- Não executados `npm run migrate`, limpeza de banco, restauração, scripts de manutenção destrutivos ou troca de secrets.
- `npm ci`, Playwright com dados reais e integração Google/Pluggy não fazem parte desta rodada; verificações estáticas e suíte Node estão registradas no release 8.0.79.
- Remoção do PDF legado quebra acesso a um eventual link direto antigo `/docs/guia-backup-organizapay.pdf`. O link oficial `/docs/guia-backup-acerttapay.pdf` continua intacto.

## Próxima trilha recomendada

1. Atualização controlada das dependências vulneráveis (separada da limpeza estrutural).
2. Segurança de sessão, setup limpo e rotação planejada de segredos.
3. Testes com SQLite temporário/HTTP real, backup de teste, importações e PWA.
4. Extração gradual de `server.runtime.js`, templates grandes e consolidação CSS por seletor comprovadamente usado.
5. Inventário de scripts de manutenção, migrations e compatibilidade de URLs antigas; nenhum DROP ou exclusão de histórico sem autorização específica.
