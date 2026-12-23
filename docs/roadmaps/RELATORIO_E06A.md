# AcerttaPay 8.4.0 — E06-A: configuração MariaDB pela interface administrativa

**Status da implementação:** implementada para a branch `mariadb_implementar` (Laboratório); validação no Odroid e homologação visual pendentes. **NÃO é migração de dados.**

## Escopo

- Em Configurações, somente o administrador designado vê o acesso a **Banco de dados**. A interface está na tela administrativa `Administração → Banco e manutenção`.
- `POST /admin/database/mariadb/save` registra um único host/porta/banco/usuário/senha e CA TLS opcional. `POST /admin/database/mariadb/test` abre somente conexão e executa duas consultas de leitura; ambas exigem autenticação, usuário `admin`, ID de operador designado por ambiente, CSRF existente, código administrativo adicional e limite de cinco tentativas por dez minutos.
- Criptografia AES-256-GCM com IV aleatório e autenticação de integridade; chave de 32 bytes **fora do SQLite e do repositório** (`ACERTTAPAY_MARIADB_SETTINGS_KEY`); caminho absoluto e pasta `0700` sob controle do usuário PM2 (`ACERTTAPAY_MARIADB_SETTINGS_FILE`), arquivo `0600`, gravação atômica.
- Senha nunca retornada à interface; CA não retornada após gravada; nenhum segredo em URL, status, logs, HTML, arquivos de migração ou cache. Somente resultado genérico da conexão aparece.
- A configuração é única da instalação, não por usuário financeiro; nenhuma segunda conta MariaDB é exigida pela interface.
- Teste usa conector `mariadb@3.5.6` já incluído no lockfile, `rejectUnauthorized: true`, leitura de `DATABASE(), VERSION(), Ssl_cipher`, e fecha a conexão/pool. Nenhuma ação é executada no MariaDB ao iniciar o aplicativo ou abrir a tela.
- Nenhuma rota de ativação, migração, troca de motor, criação de esquema ou gravação de dados MariaDB foi adicionada.

## Bloqueios intencionais

- O administrador da instalação deve ser designado expressamente via `ACERTTAPAY_MARIADB_ADMIN_USER_ID`. Sem essa variável, a UI e os POSTs ficam indisponíveis. A conta ainda deve ter papel `admin` no SQLite.
- O cofre só aceita chave Base64 de 32 bytes e diretório dedicado com permissão `0700`. Sem configuração, a tela mostra preparo pendente e não permite salvar/testar.
- O código de confirmação `ACERTTAPAY_MARIADB_SETUP_CODE` é exigido em **cada** tentativa de salvar ou testar. Não é a senha do banco nem a chave AES.
- Arquivos de segredo não ficam dentro do projeto, do webroot ou em pastas temporárias; link simbólico e permissões abertas são bloqueados.
- A segurança de E06-A opera sobre **uma instância** e armazenamento local. Compartilhamento de credenciais, rotação de chaves sem interrupção, failover e coordenação multi-instância ficam pendentes da E09. Perder a chave impede recuperar a configuração; providenciar backup seguro do segredo junto ao arquivo criptografado.
- A proteção contra SSRF é limitada por autorização elevada e validação de host; antes de uso fora do Lab revisar DNS, allowlist de destinos, proxy reverso, sessões, acesso ao operador e limites distribuídos.

## Validação na montagem

- **Persistência:** 170 testes, 165 aprovados, 0 falhas, 5 ignorados por driver SQLite nativo ausente nesta montagem.
- **Notificações:** 13/13 aprovados.
- **E06-A:** 13/13 testes próprios aprovados, incluindo AES-GCM, ciphertext adulterado, permissões 0600/0700, isolamento de administrador, confirmação adicional, TLS/banco divergente com conector simulado, ausência de segredos no render e limitador de tentativas.
- **Suíte geral:** 1.280 testes, 1.085 aprovados, 189 falhas, 6 ignorados. A quantidade 189 coincide com a versão 8.3.15, mas nesta rodada não houve comparação nominal de todas as falhas. A suíte completa **não está aprovada**.
- `verify:summary` e `verify:summary-ui` aprovados; `verify:refactor`, `verify:deployment`, `verify:ui-theme` e `verify:rebrand` falharam, com expectativas antigas/legadas já conhecidas (versões antigas, assets e serviços extintos). Os verificadores não foram alterados para ficar verdes.
- O teste E05-E continha uma expectativa fixa da versão 8.3.15; foi atualizado para validar que a versão informada pelo verificador coincide com o `package.json` e lockfile atuais, sem dispensar nenhuma verificação de integridade.
- **Limites:** não houve conexão real com MariaDB nesta montagem, nem homologação visual/interativa no Odroid. O servidor operacional e o banco não foram modificados.

## Próxima validação no Odroid

1. Instalar PATCH 8.4.0 sobre 8.3.15 **somente no Lab**, executar os testes e PM2.
2. Preparar ambiente no próprio Lab com chave, código administrativo, ID do responsável e pasta privada (sem divulgar credenciais, sem commitar `.env`). Reiniciar PM2 `--update-env`.
3. Entrar como operador designado, abrir Configurações → Banco de dados, conferir Mobile/desktop, tema claro/escuro. Testar credenciais do schema descartável ou usuário DML Lab, verificar TLS. Salvar configuração apenas após revisão e por decisão do usuário.
4. Confirmar ausência de ativação/migrations e que outros usuários recebem HTTP 403 ao POST.

## Continuidade

E06-B futura: avaliação de compatibilidade de schema por UI (somente leitura), revisão do cofre/rotação e UX, auditoria dos 21 alertas npm. E07 migrador dry-run e E08 corte seguem sem autorização de execução. SQLite permanece operacional.
