# Continuidade AcerttaPay 8.5.1

- Baseline de código: 8.5.0 consolidada, entregue anteriormente; usuário confirmou homologação da 8.4.5, mas ainda não confirmou homologação da 8.5.0. Não presumir homologação 8.5.1.
- Pedido aprovado: corrigir salto de saída demonstrado no vídeo e concluir expansão dos gestos aos modais PWA compatíveis. React/Ionic apenas após validar esta experiência.
- Implementação: `public/pwa-sheet-gestures-v850.js/.css`, opt-ins explícitos nas páginas de interface; arquivos versão 8.5.1, cache PWA renovado.
- Mantido: salvamento e autorizações financeiras originais, Desktop, nenhum schema/segredo/dependência.
- Exceções intencionais: diálogos nativos, caixas destrutivas e autenticação; não forçar gesto onde há riscos.
- Testes: 1.234 totais; 1.053 aprovados, 180 falhas históricas e 1 ignorado. Comparação de falhas por nome com a 8.5.0: sem regressões. Chromium indisponível; homologação visual pendente.
- Próximo: validar Android/iOS/PWA real, 320/360/390 e tablet; depois POC React/Ionic isolada em Laboratório sob aprovação separada.
