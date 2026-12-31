const BASE_MESSAGE_CATALOG = [
  {
    catalogId: 'WPP-004',
    messageKey: 'whatsapp.summary.open.caption',
    channel: 'WhatsApp (legenda da imagem)',
    previewRenderer: 'whatsapp',
    category: 'Resumo mensal por pessoa',
    flow: 'Resumo do mês enviado pelo WhatsApp',
    purpose: 'Legenda da imagem de compras atribuídas',
    defaultTitle: 'Legenda do resumo do mês',
    defaultBody: 'Oi, {pessoa}! Separei o resumo de {periodo}. O valor atribuído é {valor_restante}. Os detalhes estão na imagem.',
    variables: [
      { name: 'pessoa', required: true, fields: ['body'] },
      { name: 'periodo', required: true, fields: ['body'] },
      { name: 'valor_restante', required: true, fields: ['body'] }
    ]
  },
  {
    catalogId: 'WPP-006',
    messageKey: 'whatsapp.summary.auto.second.pix_only',
    channel: 'WhatsApp (segunda mensagem)',
    previewRenderer: 'whatsapp',
    category: 'Resumo mensal por pessoa',
    flow: 'Resumo do mês com Pix',
    purpose: 'Código Pix copia e cola enviado após a imagem',
    defaultTitle: 'Código Pix depois do resumo',
    defaultBody: '{pix_payload}',
    variables: [ { name: 'pix_payload', required: true, fields: ['body'] } ]
  },
  {
    catalogId: 'PUSH-001A',
    messageKey: 'push.card_due_today.single.first.partial',
    channel: 'Push automático (somente push)',
    previewRenderer: 'push',
    category: 'Cartões',
    flow: 'Vencimento de fatura no dia',
    purpose: 'Lembrete inicial de fatura única vencendo hoje com pagamento parcial',
    defaultTitle: 'Hoje vence sua fatura',
    defaultBody: '{cartao} vence hoje. Ainda faltam {valor_restante} para fechar essa conta.',
    variables: [
      { name: 'cartao', required: true, fields: ['body'] },
      { name: 'valor_restante', required: true, fields: ['body'] }
    ]
  },
  {
    catalogId: 'PUSH-001B',
    messageKey: 'push.card_due_today.single.first.expected',
    channel: 'Push automático (somente push)',
    previewRenderer: 'push',
    category: 'Cartões',
    flow: 'Vencimento de fatura no dia',
    purpose: 'Lembrete inicial de fatura única vencendo hoje sem pagamento informado',
    defaultTitle: 'Hoje vence sua fatura',
    defaultBody: '{cartao} vence hoje. O valor previsto é {valor_total}.',
    variables: [
      { name: 'cartao', required: true, fields: ['body'] },
      { name: 'valor_total', required: true, fields: ['body'] }
    ]
  },
  {
    catalogId: 'PUSH-001C',
    messageKey: 'push.card_due_today.single.repeat.partial',
    channel: 'Push automático (somente push)',
    previewRenderer: 'push',
    category: 'Cartões',
    flow: 'Vencimento de fatura no dia',
    purpose: 'Lembrete repetido de fatura única vencendo hoje com pagamento parcial',
    defaultTitle: 'Lembrete: sua fatura vence hoje',
    defaultBody: '{cartao} vence hoje. Ainda faltam {valor_restante} para fechar essa conta.',
    variables: [
      { name: 'cartao', required: true, fields: ['body'] },
      { name: 'valor_restante', required: true, fields: ['body'] }
    ]
  },
  {
    catalogId: 'PUSH-001D',
    messageKey: 'push.card_due_today.single.repeat.expected',
    channel: 'Push automático (somente push)',
    previewRenderer: 'push',
    category: 'Cartões',
    flow: 'Vencimento de fatura no dia',
    purpose: 'Lembrete repetido de fatura única vencendo hoje sem pagamento informado',
    defaultTitle: 'Lembrete: sua fatura vence hoje',
    defaultBody: '{cartao} vence hoje. O valor previsto é {valor_total}.',
    variables: [
      { name: 'cartao', required: true, fields: ['body'] },
      { name: 'valor_total', required: true, fields: ['body'] }
    ]
  },
  {
    catalogId: 'PUSH-002A',
    messageKey: 'push.card_due_today.multi.first',
    channel: 'Push automático (somente push)',
    previewRenderer: 'push',
    category: 'Cartões',
    flow: 'Vencimento de faturas no dia',
    purpose: 'Lembrete inicial de múltiplas faturas vencendo hoje',
    defaultTitle: 'Hoje tem fatura vencendo',
    defaultBody: '{n_faturas} vencem hoje. Entre elas: {previsao_cartoes}. Ainda faltam {valor_total_pendente} para quitar tudo no resumo.',
    variables: [
      { name: 'n_faturas', required: true, fields: ['body'] },
      { name: 'previsao_cartoes', required: true, fields: ['body'] },
      { name: 'valor_total_pendente', required: true, fields: ['body'] }
    ]
  },
  {
    catalogId: 'PUSH-002B',
    messageKey: 'push.card_due_today.multi.repeat',
    channel: 'Push automático (somente push)',
    previewRenderer: 'push',
    category: 'Cartões',
    flow: 'Vencimento de faturas no dia',
    purpose: 'Lembrete repetido de múltiplas faturas vencendo hoje',
    defaultTitle: 'Lembrete: tem fatura vencendo hoje',
    defaultBody: '{n_faturas} vencem hoje. Entre elas: {previsao_cartoes}. Ainda faltam {valor_total_pendente} para quitar tudo no resumo.',
    variables: [
      { name: 'n_faturas', required: true, fields: ['body'] },
      { name: 'previsao_cartoes', required: true, fields: ['body'] },
      { name: 'valor_total_pendente', required: true, fields: ['body'] }
    ]
  },
  {
    catalogId: 'EML-001',
    messageKey: 'email.admin_access.welcome',
    channel: 'E-mail',
    previewRenderer: 'email',
    category: 'E-mail',
    flow: 'Admin / convite',
    purpose: 'Boas-vindas / acesso liberado',
    defaultTitle: 'Seu acesso ao {app} foi liberado',
    defaultBody: 'Oi[, {nome}]!\n\n{admin_ou_sistema} liberou o seu acesso ao {app}.\nSeu perfil entrou como {perfil}.\n\nPara entrar, use a mesma conta Google deste e-mail.\nNada de senha por e-mail nem código temporário: é só entrar com a conta Google certa.\n\nEntrar no {app}: {link_login}[\n\nRecado do admin:\n{recado_admin}]',
    variables: [
      { name: 'app', required: true, fields: ['title', 'body'] },
      { name: 'nome', required: false, fields: ['body'] },
      { name: 'admin_ou_sistema', required: true, fields: ['body'] },
      { name: 'perfil', required: true, fields: ['body'] },
      { name: 'link_login', required: true, fields: ['body'] },
      { name: 'recado_admin', required: false, fields: ['body'] }
    ]
  },
  {
    catalogId: 'EML-002',
    messageKey: 'email.admin_access.test',
    channel: 'E-mail',
    previewRenderer: 'email',
    category: 'E-mail',
    flow: 'Admin / teste SMTP',
    purpose: 'Teste técnico de e-mail',
    defaultTitle: 'Teste de e-mail do {app}',
    defaultBody: 'Oi[, {nome}]!\n\n{admin_ou_time} acabou de testar a trilha de e-mail do {app}.\n\nSe esta mensagem chegou, o SMTP já está pronto para mandar os boas-vindas do Admin.[\n\nLink atual de entrada: {link_login}]',
    variables: [
      { name: 'app', required: true, fields: ['title', 'body'] },
      { name: 'nome', required: false, fields: ['body'] },
      { name: 'admin_ou_time', required: true, fields: ['body'] },
      { name: 'link_login', required: false, fields: ['body'] }
    ]
  }
];

const ADDITIONAL_MESSAGE_CATALOG = [
  {
    catalogId: "NTF-038",
    messageKey: "notification.friendship.request_received",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Amizades",
    flow: "Rede de contatos",
    purpose: "Pedido de amizade recebido",
    defaultTitle: "Chegou um pedido de amizade",
    defaultBody: "{pessoa} quer virar seu contato de confiança no AcerttaPay.",
    variables: [
      { name: "pessoa", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-039",
    messageKey: "notification.friendship.request_accepted",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Amizades",
    flow: "Rede de contatos",
    purpose: "Pedido aceito",
    defaultTitle: "Amizade ativada",
    defaultBody: "{pessoa} aceitou seu pedido de amizade.",
    variables: [
      { name: "pessoa", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-040",
    messageKey: "notification.friendship.request_rejected",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Amizades",
    flow: "Rede de contatos",
    purpose: "Pedido recusado",
    defaultTitle: "Pedido não aceito",
    defaultBody: "{pessoa} preferiu não ativar a amizade agora.",
    variables: [
      { name: "pessoa", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-041",
    messageKey: "notification.friendship.ended",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Amizades",
    flow: "Rede de contatos",
    purpose: "Amizade encerrada",
    defaultTitle: "Amizade desfeita",
    defaultBody: "{pessoa} encerrou a amizade no AcerttaPay. Seu histórico financeiro não foi alterado.",
    variables: [
      { name: "pessoa", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-042",
    messageKey: "notification.statement_pdf.ready",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Importacao de fatura",
    flow: "PDF com IA",
    purpose: "Job pronto para revisao",
    defaultTitle: "Seu PDF ja ficou pronto para conferir",
    defaultBody: "{arquivo} no {cartao} ({competencia}) está pronto para revisão. {status_resumo}",
    variables: [
      { name: "arquivo", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
      { name: "competencia", required: true, fields: ["body"] },
      { name: "status_resumo", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-043",
    messageKey: "notification.pluggy.new.single",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Novas transações encontradas",
    purpose: "Uma nova transação descoberta em uma sincronização Pluggy",
    defaultTitle: "Nova transação via Pluggy",
    defaultBody: "{descricao} · {valor} em {instituicao}. {acao}",
    variables: [
      { name: "descricao", required: true, fields: ["body"] },
      { name: "valor", required: true, fields: ["body"] },
      { name: "instituicao", required: true, fields: ["body"] },
      { name: "acao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-044",
    messageKey: "notification.pluggy.new.multi",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Novas transações encontradas",
    purpose: "Várias transações novas descobertas na mesma sincronização Pluggy",
    defaultTitle: "{n_transacoes} novas transações via Pluggy",
    defaultBody: "Foram encontradas {n_transacoes} novas transações, somando {valor_total} em {instituicao}. {acao}",
    variables: [
      { name: "n_transacoes", required: true, fields: ["title", "body"] },
      { name: "valor_total", required: true, fields: ["body"] },
      { name: "instituicao", required: true, fields: ["body"] },
      { name: "acao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-045",
    messageKey: "notification.pluggy.share.invite",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Compartilhamento de cartão",
    purpose: "Convite para visualizar transações atribuídas ao usuário",
    defaultTitle: "Cartão compartilhado com você",
    defaultBody: "{pessoa} compartilhou o cartão {cartao} com você.",
    variables: [
      { name: "pessoa", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-046",
    messageKey: "notification.pluggy.share.accepted",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Compartilhamento de cartão",
    purpose: "Aceite do compartilhamento Pluggy",
    defaultTitle: "Compartilhamento aceito",
    defaultBody: "{pessoa} aceitou o compartilhamento do cartão {cartao}.",
    variables: [
      { name: "pessoa", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-047",
    messageKey: "notification.pluggy.share.rejected",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Compartilhamento de cartão",
    purpose: "Recusa do compartilhamento Pluggy",
    defaultTitle: "Compartilhamento não aceito",
    defaultBody: "{pessoa} não aceitou o compartilhamento de {cartao}.",
    variables: [
      { name: "pessoa", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-048",
    messageKey: "notification.pluggy.share.revoked",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Compartilhamento de cartão",
    purpose: "Revogação do compartilhamento Pluggy",
    defaultTitle: "Compartilhamento encerrado",
    defaultBody: "{pessoa} encerrou o compartilhamento do cartão {cartao} com você.",
    variables: [
      { name: "pessoa", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-051",
    messageKey: "notification.pluggy.share.left",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Compartilhamento de cartão",
    purpose: "Destinatário removeu um compartilhamento Pluggy já aceito",
    defaultTitle: "Compartilhamento encerrado",
    defaultBody: "{pessoa} deixou de acompanhar o cartão {cartao}.",
    variables: [
      { name: "pessoa", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-049",
    messageKey: "notification.pluggy.duplicate.single",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Possíveis duplicidades",
    purpose: "Uma nova transação Pluggy parece já existir no AcerttaPay",
    defaultTitle: "Possível transação duplicada",
    defaultBody: "Encontramos uma possível duplicidade em {descricao}, no valor de {valor}. Revise antes de incluí-la no seu controle.",
    variables: [
      { name: "descricao", required: true, fields: ["body"] },
      { name: "valor", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-050",
    messageKey: "notification.pluggy.duplicate.multi",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Possíveis duplicidades",
    purpose: "Várias novas transações Pluggy parecem já existir no AcerttaPay",
    defaultTitle: "{n_novas} transações precisam de revisão",
    defaultBody: "Encontramos novas possíveis transações repetidas. Você tem {n_pendentes} pendência(s) para revisar.",
    variables: [
      { name: "n_novas", required: true, fields: ["title"] },
      { name: "n_pendentes", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-063",
    messageKey: "notification.pluggy.duplicate.reminder.single",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Possíveis duplicidades",
    purpose: "Lembrete diário de uma possível duplicidade Pluggy ainda pendente",
    defaultTitle: "Ainda temos uma compra para analisar",
    defaultBody: "Oi! {descricao}, no valor de {valor}, ainda está esperando sua análise.",
    variables: [
      { name: "descricao", required: true, fields: ["body"] },
      { name: "valor", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-064",
    messageKey: "notification.pluggy.duplicate.reminder.multi",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Possíveis duplicidades",
    purpose: "Lembrete diário de várias possíveis duplicidades Pluggy ainda pendentes",
    defaultTitle: "Ainda temos {n_pendentes} compras para analisar",
    defaultBody: "Oi! Ainda existem {n_pendentes} compras aguardando sua revisão.",
    variables: [
      { name: "n_pendentes", required: true, fields: ["title", "body"] },
    ]
  },
  {
    catalogId: "NTF-065",
    messageKey: "notification.purchase.unassigned.new.single",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Compras",
    flow: "Distribuição das compras",
    purpose: "Uma nova compra ficou sem pessoa definida",
    defaultTitle: "Compra sem pessoa definida",
    defaultBody: "{descricao} · {valor} ({competencia}) ainda está sem pessoa definida.",
    variables: [
      { name: "descricao", required: true, fields: ["body"] },
      { name: "valor", required: true, fields: ["body"] },
      { name: "competencia", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-066",
    messageKey: "notification.purchase.unassigned.new.multi",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Compras",
    flow: "Distribuição das compras",
    purpose: "Várias novas compras ficaram sem pessoas definidas",
    defaultTitle: "{n_compras} compras sem pessoas definidas",
    defaultBody: "Encontramos {n_compras} compras que ainda precisam ser distribuídas entre as pessoas.",
    variables: [
      { name: "n_compras", required: true, fields: ["title", "body"] },
    ]
  },
  {
    catalogId: "NTF-067",
    messageKey: "notification.purchase.unassigned.reminder.single",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Compras",
    flow: "Distribuição das compras",
    purpose: "Lembrete diário de uma compra que continua sem pessoa definida",
    defaultTitle: "Ainda temos uma compra sem pessoa",
    defaultBody: "{descricao} · {valor} ({competencia}) continua sem pessoa definida.",
    variables: [
      { name: "descricao", required: true, fields: ["body"] },
      { name: "valor", required: true, fields: ["body"] },
      { name: "competencia", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-068",
    messageKey: "notification.purchase.unassigned.reminder.multi",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Compras",
    flow: "Distribuição das compras",
    purpose: "Lembrete diário de várias compras que continuam sem pessoas definidas",
    defaultTitle: "Ainda temos {n_pendentes} compras sem pessoas",
    defaultBody: "Oi! Ainda existem {n_pendentes} compras sem pessoas definidas.",
    variables: [
      { name: "n_pendentes", required: true, fields: ["title", "body"] },
    ]
  },
  {
    catalogId: "NTF-069",
    messageKey: "notification.pluggy.item.created",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Ciclo de vida da instituição",
    purpose: "Nova instituição cadastrada automaticamente a partir de item/created",
    defaultTitle: "Nova instituição adicionada",
    defaultBody: "{instituicao} foi adicionada automaticamente pela Pluggy. Revise os vínculos e as configurações antes de ativar a importação automática.",
    variables: [
      { name: "instituicao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-070",
    messageKey: "notification.pluggy.item.deleted",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Ciclo de vida da instituição",
    purpose: "Instituição desativada localmente após item/deleted, preservando o histórico",
    defaultTitle: "Instituição desativada na Pluggy",
    defaultBody: "{instituicao} deixou de estar disponível na Pluggy. O AcerttaPay interrompeu as sincronizações e preservou o histórico. Se você criar um novo acesso no Passport, ele será tratado como uma nova conexão.",
    variables: [
      { name: "instituicao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-071",
    messageKey: "notification.purchase_share.received.single",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Compartilhamentos",
    flow: "Compras recebidas",
    purpose: "Uma compra foi recebida de um amigo",
    defaultTitle: "Compra recebida",
    defaultBody: "{descricao} · {valor} · {pessoa}",
    variables: [
      { name: "descricao", required: true, fields: ["body"] },
      { name: "valor", required: true, fields: ["body"] },
      { name: "pessoa", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-072",
    messageKey: "notification.purchase_share.received.multi",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Compartilhamentos",
    flow: "Compras recebidas",
    purpose: "Várias compras foram recebidas na mesma operação",
    defaultTitle: "{n_compras} compras recebidas",
    defaultBody: "{pessoa}: {valor}.",
    variables: [
      { name: "n_compras", required: true, fields: ["title"] },
      { name: "pessoa", required: true, fields: ["body"] },
      { name: "valor", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-073",
    messageKey: "notification.purchase_share.closed_month",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Compartilhamentos",
    flow: "Compras recebidas",
    purpose: "Compra aguarda reabertura do mês",
    defaultTitle: "Compra aguardando reabertura",
    defaultBody: "{pessoa} enviou uma compra para {competencia}.",
    variables: [
      { name: "pessoa", required: true, fields: ["body"] },
      { name: "competencia", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-074",
    messageKey: "notification.purchase_share.duplicate",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Compartilhamentos",
    flow: "Duplicidade",
    purpose: "Compra recebida precisa de revisão",
    defaultTitle: "Compra recebida precisa de revisão",
    defaultBody: "{pessoa} enviou {descricao} de {valor}.",
    variables: [
      { name: "pessoa", required: true, fields: ["body"] },
      { name: "descricao", required: true, fields: ["body"] },
      { name: "valor", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-075",
    messageKey: "notification.purchase_share.removed",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Compartilhamentos",
    flow: "Compras recebidas",
    purpose: "Compra recebida foi retirada pela origem",
    defaultTitle: "Compra retirada",
    defaultBody: "{descricao} de {pessoa} foi retirada.",
    variables: [
      { name: "descricao", required: true, fields: ["body"] },
      { name: "pessoa", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-076",
    messageKey: "notification.purchase_share.contested",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Compartilhamentos",
    flow: "Contestação",
    purpose: "Destinatário contestou uma compra",
    defaultTitle: "Compra contestada",
    defaultBody: "{pessoa} contestou {descricao} de {valor}.",
    variables: [
      { name: "pessoa", required: true, fields: ["body"] },
      { name: "descricao", required: true, fields: ["body"] },
      { name: "valor", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-077",
    messageKey: "notification.purchase_share.resend",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Compartilhamentos",
    flow: "Reenvio",
    purpose: "Compra foi reenviada para aprovação",
    defaultTitle: "Compra reenviada",
    defaultBody: "{pessoa} enviou novamente {descricao}.",
    variables: [
      { name: "pessoa", required: true, fields: ["body"] },
      { name: "descricao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-078",
    messageKey: "notification.purchase_share.resend_answer",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Compartilhamentos",
    flow: "Reenvio",
    purpose: "Destinatário respondeu ao reenvio",
    defaultTitle: "Reenvio {status}",
    defaultBody: "{pessoa} {acao} a compra reenviada.",
    variables: [
      { name: "status", required: true, fields: ["title"] },
      { name: "pessoa", required: true, fields: ["body"] },
      { name: "acao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-052",
    messageKey: "notification.pluggy.share.assigned.single",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Compartilhamento de cartão",
    purpose: "Uma transação elegível passou a ser atribuída ao destinatário",
    defaultTitle: "Nova {tipo_minusculo} atribuída a você",
    defaultBody: "{descricao}, no valor de {valor}, foi atribuída a você no cartão {cartao}.",
    variables: [
      { name: "tipo_minusculo", required: true, fields: ["title"] },
      { name: "descricao", required: true, fields: ["body"] },
      { name: "valor", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-053",
    messageKey: "notification.pluggy.share.assigned.multi",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Compartilhamento de cartão",
    purpose: "Várias transações elegíveis passaram a ser atribuídas ao destinatário",
    defaultTitle: "Novas transações atribuídas a você",
    defaultBody: "{quantidade} transações do cartão {cartao} foram atribuídas a você, totalizando {valor_total}.",
    variables: [
      { name: "quantidade", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
      { name: "valor_total", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-054",
    messageKey: "notification.pluggy.share.removed.single",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Compartilhamento de cartão",
    purpose: "Uma transação deixou de estar atribuída ao destinatário",
    defaultTitle: "{tipo} retirada do seu controle",
    defaultBody: "{descricao}, no valor de {valor}, não está mais atribuída a você no cartão {cartao}.",
    variables: [
      { name: "tipo", required: true, fields: ["title"] },
      { name: "descricao", required: true, fields: ["body"] },
      { name: "valor", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-055",
    messageKey: "notification.pluggy.share.removed.multi",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Compartilhamento de cartão",
    purpose: "Várias transações deixaram de estar atribuídas ao destinatário",
    defaultTitle: "Transações retiradas do seu controle",
    defaultBody: "{quantidade} transações do cartão {cartao} não estão mais atribuídas a você.",
    variables: [
      { name: "quantidade", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-056",
    messageKey: "notification.pluggy.share.reassigned.single",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Compartilhamento de cartão",
    purpose: "Uma transação anteriormente retirada voltou a ser atribuída ao destinatário",
    defaultTitle: "{tipo} atribuída novamente a você",
    defaultBody: "{descricao}, no valor de {valor}, voltou a ser atribuída a você no cartão {cartao}.",
    variables: [
      { name: "tipo", required: true, fields: ["title"] },
      { name: "descricao", required: true, fields: ["body"] },
      { name: "valor", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-062",
    messageKey: "notification.pluggy.share.reassigned.multi",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Compartilhamento de cartão",
    purpose: "Várias transações anteriormente retiradas voltaram a ser atribuídas ao destinatário",
    defaultTitle: "Transações atribuídas novamente a você",
    defaultBody: "{quantidade} transações do cartão {cartao} voltaram a ser atribuídas a você, totalizando {valor_total}.",
    variables: [
      { name: "quantidade", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
      { name: "valor_total", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-057",
    messageKey: "notification.pluggy.update.owner.single",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Transação atualizada pelo banco",
    purpose: "Uma transação já importada sofreu alteração financeira relevante no banco",
    defaultTitle: "{tipo} atualizada pelo banco",
    defaultBody: "O banco atualizou {descricao} no cartão {cartao}. {alteracoes}",
    variables: [
      { name: "tipo", required: true, fields: ["title"] },
      { name: "descricao", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
      { name: "alteracoes", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-058",
    messageKey: "notification.pluggy.update.owner.multi",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Transações atualizadas pelo banco",
    purpose: "Várias transações já importadas sofreram alterações financeiras relevantes no banco",
    defaultTitle: "Transações atualizadas pelo banco",
    defaultBody: "{quantidade} transações do cartão {cartao} foram atualizadas pelo banco.",
    variables: [
      { name: "quantidade", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-059",
    messageKey: "notification.pluggy.update.shared.single",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Transação compartilhada atualizada",
    purpose: "Uma transação atribuída ao destinatário sofreu alteração financeira relevante no banco",
    defaultTitle: "{tipo} compartilhada atualizada",
    defaultBody: "Uma {tipo_minusculo} atribuída a você no cartão {cartao} foi atualizada pelo banco. {alteracoes}",
    variables: [
      { name: "tipo", required: true, fields: ["title"] },
      { name: "tipo_minusculo", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
      { name: "alteracoes", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-060",
    messageKey: "notification.pluggy.update.shared.multi",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Transações compartilhadas atualizadas",
    purpose: "Várias transações atribuídas ao destinatário sofreram alterações financeiras relevantes no banco",
    defaultTitle: "Transações compartilhadas atualizadas",
    defaultBody: "{quantidade} transações atribuídas a você no cartão {cartao} foram atualizadas pelo banco.",
    variables: [
      { name: "quantidade", required: true, fields: ["body"] },
      { name: "cartao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "NTF-061",
    messageKey: "notification.pluggy.update.protected",
    channel: "Central de avisos do app + Push",
    previewRenderer: "notification",
    category: "Pluggy",
    flow: "Alteração protegida",
    purpose: "O banco alterou uma transação, mas o período protegido impediu a aplicação automática",
    defaultTitle: "{tipo} precisa de revisão",
    defaultBody: "O banco alterou {descricao}, mas o AcerttaPay não aplicou a mudança automaticamente porque o período está protegido. Revise a alteração.",
    variables: [
      { name: "tipo", required: true, fields: ["title"] },
      { name: "descricao", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "GER-019",
    messageKey: "dashboard.pluggy.duplicates",
    channel: "Card de alerta na visão geral",
    previewRenderer: "dashboard_alert",
    category: "Aba Geral / alertas",
    flow: "Possíveis duplicidades Pluggy",
    purpose: "Atalho persistente enquanto houver possíveis transações repetidas",
    defaultTitle: "{n_pendentes} transação(ões) precisam de revisão",
    defaultBody: "Encontramos possíveis transações repetidas. Revise antes de decidir o que entra.",
    variables: [
      { name: "n_pendentes", required: true, fields: ["title"] },
    ]
  },
  {
    catalogId: "GER-001",
    messageKey: "dashboard.friendship.pending.single",
    channel: "Card de alerta na visão geral",
    previewRenderer: "dashboard_alert",
    category: "Aba Geral / alertas",
    flow: "Rede de contatos",
    purpose: "Pedido de amizade pendente (1 pedido)",
    defaultTitle: "{pessoa} quer entrar na sua rede",
    defaultBody: "Você pode aceitar ou recusar esse pedido.",
    variables: [
      { name: "pessoa", required: true, fields: ["title"] },
    ]
  },
  {
    catalogId: "GER-002",
    messageKey: "dashboard.friendship.pending.multi",
    channel: "Card de alerta na visão geral",
    previewRenderer: "dashboard_alert",
    category: "Aba Geral / alertas",
    flow: "Rede de contatos",
    purpose: "Pedidos de amizade pendentes (vários)",
    defaultTitle: "Pedidos de amizade esperando resposta",
    defaultBody: "{n_pedidos} te esperando na sua rede.",
    variables: [
      { name: "n_pedidos", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "GER-003",
    messageKey: "dashboard.friendship.unread",
    channel: "Card de alerta na visão geral",
    previewRenderer: "dashboard_alert",
    category: "Aba Geral / alertas",
    flow: "Rede de contatos",
    purpose: "Novidade de amizade não lida",
    defaultTitle: "{titulo_reaproveitado}",
    defaultBody: "{body_reaproveitado}",
    variables: [
      { name: "titulo_reaproveitado", required: true, fields: ["title"] },
      { name: "body_reaproveitado", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "GER-012",
    messageKey: "dashboard.cards.closing_today",
    channel: "Card de alerta na visão geral",
    previewRenderer: "dashboard_alert",
    category: "Aba Geral / alertas",
    flow: "Cartões",
    purpose: "Cartão fecha hoje",
    defaultTitle: "{titulo_radar}",
    defaultBody: "{descricao_radar}",
    variables: [
      { name: "titulo_radar", required: true, fields: ["title"] },
      { name: "descricao_radar", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "GER-013",
    messageKey: "dashboard.cards.due_soon",
    channel: "Card de alerta na visão geral",
    previewRenderer: "dashboard_alert",
    category: "Aba Geral / alertas",
    flow: "Cartões",
    purpose: "Vencimento em até 2 dias",
    defaultTitle: "Vencimento em até 2 dias",
    defaultBody: "{descricao_radar}",
    variables: [
      { name: "descricao_radar", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "GER-017",
    messageKey: "dashboard.month.unassigned",
    channel: "Card de alerta na visão geral",
    previewRenderer: "dashboard_alert",
    category: "Aba Geral / alertas",
    flow: "Distribuição das compras",
    purpose: "Itens sem distribuição",
    defaultTitle: "Itens sem distribuição",
    defaultBody: "{n_itens} deste mês ainda não foi/foram dividido(s) entre as pessoas.",
    variables: [
      { name: "n_itens", required: true, fields: ["body"] },
    ]
  },
  {
    catalogId: "GER-018",
    messageKey: "dashboard.cards.overdue",
    channel: "Card de alerta na visão geral",
    previewRenderer: "dashboard_alert",
    category: "Aba Geral / alertas",
    flow: "Cartões",
    purpose: "Fatura vencida com pendência",
    defaultTitle: "{titulo_radar}",
    defaultBody: "{descricao_radar}",
    variables: [
      { name: "titulo_radar", required: true, fields: ["title"] },
      { name: "descricao_radar", required: true, fields: ["body"] },
    ]
  }
];

// Receipt reminders belong to the editable Central de Mensagens, not to a
// hard-coded notification string in the daily scheduler.
const FINANCE_RECEIPT_MESSAGE = {
  catalogId: 'NTF-079',
  messageKey: 'notification.finance.receipt.today',
  channel: 'Central de avisos do app + Push',
  previewRenderer: 'notification',
  category: 'Controle financeiro',
  flow: 'Recebimentos futuros',
  purpose: 'Aviso no dia do recebimento cadastrado antecipadamente',
  defaultTitle: 'Recebimento previsto para hoje',
  defaultBody: '{descricao} · {valor} · {data}',
  variables: [
    {name:'descricao',required:true,fields:['body']},
    {name:'valor',required:true,fields:['body']},
    {name:'data',required:true,fields:['body']}
  ]
};

// Source of truth for optional tokens available from event producers. This is
// deliberately independent of any previously imported CSV or cached DB metadata.
// A variable belongs here only when its runtime producer actually supplies it.
const EXTRA_MESSAGE_VARIABLES = Object.freeze({
  'whatsapp.summary.open.caption': ['valor_total', 'valor_pago'],
  'push.card_due_today.single.first.partial': ['valor_total', 'valor_pago', 'competencia', 'vencimento', 'final_cartao'],
  'push.card_due_today.single.first.expected': ['valor_restante', 'valor_pago', 'competencia', 'vencimento', 'final_cartao'],
  'push.card_due_today.single.repeat.partial': ['valor_total', 'valor_pago', 'competencia', 'vencimento', 'final_cartao'],
  'push.card_due_today.single.repeat.expected': ['valor_restante', 'valor_pago', 'competencia', 'vencimento', 'final_cartao'],
  'push.card_due_today.multi.first': ['quantidade', 'n_cartoes', 'valor_total', 'competencia', 'vencimento'],
  'push.card_due_today.multi.repeat': ['quantidade', 'n_cartoes', 'valor_total', 'competencia', 'vencimento'],
  'notification.pluggy.new.single': [
    'instituicao_original', 'banco', 'cartao', 'cartoes', 'final_cartao', 'conta',
    'n_cartoes', 'data_atualizacao', 'data_transacao', 'quantidade', 'tipo_origem',
    'valor_total', 'n_transacoes'
  ],
  'notification.pluggy.new.multi': [
    'instituicao_original', 'banco', 'cartao', 'cartoes', 'final_cartao', 'conta',
    'n_cartoes', 'data_atualizacao', 'data_transacao', 'quantidade', 'tipo_origem',
  ],
  'notification.pluggy.item.created': ['instituicao_original', 'banco'],
  'notification.pluggy.item.deleted': ['instituicao_original', 'banco'],
  'notification.purchase_share.received.single': ['cartao', 'final_cartao', 'competencia', 'n_compras'],
  'notification.purchase_share.received.multi': ['descricao_primeira', 'cartao', 'final_cartao', 'competencia'],
  'notification.purchase_share.closed_month': ['cartao', 'final_cartao', 'descricao'],
  'notification.purchase_share.duplicate': ['cartao', 'final_cartao', 'competencia'],
  'notification.purchase_share.removed': ['cartao', 'final_cartao', 'competencia'],
  'notification.purchase_share.contested': ['cartao', 'final_cartao', 'competencia'],
  'notification.purchase_share.resend': ['cartao', 'final_cartao', 'competencia'],
  'notification.pluggy.share.assigned.single': ['quantidade', 'valor_total', 'competencia'],
  'notification.pluggy.share.assigned.multi': ['competencia'],
  'notification.pluggy.share.removed.single': ['quantidade', 'valor_total', 'competencia'],
  'notification.pluggy.share.removed.multi': ['valor_total', 'competencia'],
  'notification.pluggy.share.reassigned.single': ['quantidade', 'valor_total', 'competencia'],
  'notification.pluggy.share.reassigned.multi': ['competencia'],
  'notification.pluggy.update.owner.single': ['quantidade', 'competencia'],
  'notification.pluggy.update.owner.multi': ['competencia'],
  'notification.pluggy.update.shared.single': ['quantidade', 'competencia'],
  'notification.pluggy.update.shared.multi': ['competencia']
});
function extendMessageVariables(entry) {
  const editablePluggyKeys = new Set([
    'notification.pluggy.new.single', 'notification.pluggy.new.multi',
    'notification.pluggy.item.created', 'notification.pluggy.item.deleted'
  ]);
  const current = (Array.isArray(entry.variables) ? entry.variables : [])
    .map(variable => editablePluggyKeys.has(entry.messageKey)
      ? { ...variable, required: false }
      : variable);
  const names = new Set(current.map(variable => variable.name));
  const extra = (EXTRA_MESSAGE_VARIABLES[entry.messageKey] || [])
    .filter(name => !names.has(name))
    .map(name => ({ name, required: false, fields: ['title', 'body'] }));
  return { ...entry, variables: [...current, ...extra] };
}
const MESSAGE_CATALOG = [...BASE_MESSAGE_CATALOG, ...ADDITIONAL_MESSAGE_CATALOG, FINANCE_RECEIPT_MESSAGE]
  .map(extendMessageVariables);

const MESSAGE_CATALOG_BY_KEY = new Map(MESSAGE_CATALOG.map((entry) => [entry.messageKey, entry]));
const MESSAGE_CATALOG_BY_ID = new Map(MESSAGE_CATALOG.map((entry) => [entry.catalogId, entry]));

function nowIso() {
  return new Date().toISOString();
}

function normalizeVariableSpec(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => {
      const name = String(item?.name || '').trim();
      if (!name) return null;
      const fields = Array.isArray(item?.fields)
        ? item.fields.map((field) => String(field || '').trim()).filter(Boolean)
        : [];
      return {
        name,
        required: Number(item?.required || 0) !== 0 || item?.required === true,
        fields: fields.length ? Array.from(new Set(fields)) : ['title', 'body']
      };
    })
    .filter(Boolean);
}

function getMessageCatalog() {
  return MESSAGE_CATALOG.slice();
}

function getMessageCatalogByKey(messageKey) {
  const safeKey = String(messageKey || '').trim();
  return safeKey ? (MESSAGE_CATALOG_BY_KEY.get(safeKey) || null) : null;
}

function getMessageCatalogById(catalogId) {
  const safeId = String(catalogId || '').trim();
  return safeId ? (MESSAGE_CATALOG_BY_ID.get(safeId) || null) : null;
}

function ensureMessageTemplateTables(db) {
  if (!db) return;

  db.exec(`
    CREATE TABLE IF NOT EXISTS message_templates (
      message_key TEXT PRIMARY KEY,
      catalog_id TEXT NOT NULL UNIQUE,
      channel TEXT NOT NULL,
      category TEXT NOT NULL,
      flow TEXT NOT NULL,
      purpose TEXT NOT NULL,
      preview_renderer TEXT NOT NULL DEFAULT 'notification',
      variables_json TEXT,
      default_title TEXT,
      default_body TEXT,
      custom_title TEXT,
      custom_body TEXT,
      is_active INTEGER NOT NULL DEFAULT 1,
      updated_at TEXT NOT NULL,
      updated_by_user_id INTEGER,
      FOREIGN KEY (updated_by_user_id) REFERENCES users(id)
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS message_template_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      message_key TEXT NOT NULL,
      catalog_id TEXT NOT NULL,
      previous_custom_title TEXT,
      next_custom_title TEXT,
      previous_custom_body TEXT,
      next_custom_body TEXT,
      changed_at TEXT NOT NULL,
      changed_by_user_id INTEGER,
      source TEXT NOT NULL DEFAULT 'system',
      FOREIGN KEY (changed_by_user_id) REFERENCES users(id)
    )
  `);

  db.exec(`
    CREATE TABLE IF NOT EXISTS message_template_import_batches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL,
      created_by_user_id INTEGER,
      source_filename TEXT,
      total_rows INTEGER NOT NULL DEFAULT 0,
      changed_rows INTEGER NOT NULL DEFAULT 0,
      unchanged_rows INTEGER NOT NULL DEFAULT 0,
      error_rows INTEGER NOT NULL DEFAULT 0,
      summary_json TEXT,
      FOREIGN KEY (created_by_user_id) REFERENCES users(id)
    )
  `);

  const historyColumns = db.prepare(`PRAGMA table_info(message_template_history)`).all().map((row) => row.name);
  if (!historyColumns.includes('import_batch_id')) {
    db.exec(`ALTER TABLE message_template_history ADD COLUMN import_batch_id INTEGER REFERENCES message_template_import_batches(id)`);
  }

  db.exec(`CREATE INDEX IF NOT EXISTS idx_message_templates_category ON message_templates(category, channel, catalog_id)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_message_templates_updated_at ON message_templates(updated_at DESC)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_message_template_history_message_key ON message_template_history(message_key, changed_at DESC)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_message_template_history_batch ON message_template_history(import_batch_id, changed_at DESC)`);
  db.exec(`CREATE INDEX IF NOT EXISTS idx_message_template_import_batches_created_at ON message_template_import_batches(created_at DESC)`);
}

function syncMessageCatalogWithDatabase(db) {
  if (!db) return { inserted: 0, updated: 0 };
  ensureMessageTemplateTables(db);

  const selectExisting = db.prepare(`
    SELECT message_key, catalog_id, custom_title, custom_body, is_active, updated_at, updated_by_user_id
    FROM message_templates
    WHERE message_key = ?
    LIMIT 1
  `);

  const insertRow = db.prepare(`
    INSERT INTO message_templates (
      message_key,
      catalog_id,
      channel,
      category,
      flow,
      purpose,
      preview_renderer,
      variables_json,
      default_title,
      default_body,
      custom_title,
      custom_body,
      is_active,
      updated_at,
      updated_by_user_id
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  const migrateLegacyPluggyCountPlaceholder = db.prepare(`
    UPDATE message_templates
       SET custom_title = ?,
           custom_body = ?
     WHERE message_key = ?
  `);

  const updateRow = db.prepare(`
    UPDATE message_templates
       SET catalog_id = ?,
           channel = ?,
           category = ?,
           flow = ?,
           purpose = ?,
           preview_renderer = ?,
           variables_json = ?,
           default_title = ?,
           default_body = ?
     WHERE message_key = ?
  `);

  let inserted = 0;
  let updated = 0;
  const stamp = nowIso();

  const runSync = db.transaction(() => {
    MESSAGE_CATALOG.forEach((entry) => {
      const variablesJson = JSON.stringify(normalizeVariableSpec(entry.variables));
      const existing = selectExisting.get(entry.messageKey);
      if (!existing) {
        insertRow.run(
          entry.messageKey,
          entry.catalogId,
          entry.channel,
          entry.category,
          entry.flow,
          entry.purpose,
          entry.previewRenderer || 'notification',
          variablesJson,
          entry.defaultTitle || '',
          entry.defaultBody || '',
          null,
          null,
          1,
          stamp,
          null
        );
        inserted += 1;
        return;
      }

      if (entry.messageKey === 'notification.pluggy.new.multi') {
        const nextCustomTitle = String(existing.custom_title || '').replace(/\{n_movimentos\}/g, '{n_transacoes}') || null;
        const nextCustomBody = String(existing.custom_body || '').replace(/\{n_movimentos\}/g, '{n_transacoes}') || null;
        if (nextCustomTitle !== (existing.custom_title || null) || nextCustomBody !== (existing.custom_body || null)) {
          migrateLegacyPluggyCountPlaceholder.run(nextCustomTitle, nextCustomBody, entry.messageKey);
        }
      }

      updateRow.run(
        entry.catalogId,
        entry.channel,
        entry.category,
        entry.flow,
        entry.purpose,
        entry.previewRenderer || 'notification',
        variablesJson,
        entry.defaultTitle || '',
        entry.defaultBody || '',
        entry.messageKey
      );
      updated += 1;
    });
  });

  runSync();
  return { inserted, updated };
}

module.exports = {
  MESSAGE_CATALOG,
  EXTRA_MESSAGE_VARIABLES,
  getMessageCatalog,
  getMessageCatalogByKey,
  getMessageCatalogById,
  ensureMessageTemplateTables,
  syncMessageCatalogWithDatabase,
  normalizeVariableSpec
};
