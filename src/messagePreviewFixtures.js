const BASE_MESSAGE_PREVIEW_FIXTURES = {
  'whatsapp.summary.open.caption': { pessoa: 'Maria', periodo: '12/2026', valor_restante: 'R$ 150,00' },
  'whatsapp.summary.auto.second.pix_only': { pix_payload: '000201PIX-EXEMPLO' },
  'notification.monthly_finance.income.single': {
    descricao: 'freela da semana',
    valor: 'R$ 280,00'
  },
  'notification.monthly_finance.expense.single.pay': {
    descricao: 'internet de casa',
    valor: 'R$ 119,90'
  },
  'notification.monthly_finance.expense.single.due': {
    descricao: 'academia',
    valor: 'R$ 89,90'
  },
  'notification.monthly_finance.income.multi': {
    n_entradas: '2 entradas',
    valor_total: 'R$ 850,00',
    previsao_descricoes: 'freela e reembolso'
  },
  'notification.monthly_finance.expense.multi': {
    n_saidas: '3 saidas',
    valor_total: 'R$ 420,70',
    previsao_descricoes: 'internet, academia e mercado'
  },
  'push.card_due_today.single.first.partial': {
    cartao: 'Nubank',
    valor_restante: 'R$ 320,45'
  },
  'push.card_due_today.single.first.expected': {
    cartao: 'Nubank',
    valor_total: 'R$ 780,45'
  },
  'push.card_due_today.single.repeat.partial': {
    cartao: 'Nubank',
    valor_restante: 'R$ 320,45'
  },
  'push.card_due_today.single.repeat.expected': {
    cartao: 'Nubank',
    valor_total: 'R$ 780,45'
  },
  'push.card_due_today.multi.first': {
    n_faturas: '3 faturas',
    previsao_cartoes: 'Nubank, Inter e mais 1',
    valor_total_pendente: 'R$ 1.420,15'
  },
  'push.card_due_today.multi.repeat': {
    n_faturas: '3 faturas',
    previsao_cartoes: 'Nubank, Inter e mais 1',
    valor_total_pendente: 'R$ 1.420,15'
  },
  'email.admin_access.welcome': {
    app: 'AcerttaPay',
    nome: 'Mari',
    admin_ou_sistema: 'Caio',
    perfil: 'Usuário do app',
    link_login: 'https://app.acerttapay.com.br/login',
    recado_admin: 'Qualquer dúvida, me chama por aqui que eu te ajudo.'
  },
  'email.admin_access.test': {
    app: 'AcerttaPay',
    nome: 'Mari',
    admin_ou_time: 'Caio',
    link_login: 'https://app.acerttapay.com.br/login'
  }
};


const ADDITIONAL_MESSAGE_PREVIEW_FIXTURES = {
  "notification.friendship.request_received": {
    pessoa: "Mari",
  },
  "notification.friendship.request_accepted": {
    pessoa: "Mari",
  },
  "notification.friendship.request_rejected": {
    pessoa: "Mari",
  },
  "notification.friendship.ended": {
    pessoa: "Mari",
  },
  "notification.statement_pdf.ready": {
    arquivo: "fatura-santander-marco.pdf",
    cartao: "Santander Free",
    competencia: "03/2026",
    status_resumo: "42 lancamentos ficaram prontos para revisao.",
  },
  "notification.pluggy.new.single": {
    descricao: "Mercado do bairro",
    valor: "R$ 92,00",
    instituicao: "Banco Inter",
    acao: "Há item novo para revisar.",
  },
  "notification.pluggy.new.multi": {
    n_transacoes: "4",
    n_movimentos: "4",
    valor_total: "R$ 286,40",
    instituicao: "Banco Inter",
    acao: "As transações elegíveis foram processadas automaticamente.",
  },
  "notification.pluggy.item.created": { instituicao: "Banco Inter" },
  "notification.pluggy.item.deleted": { instituicao: "Banco Inter" },
  "notification.pluggy.duplicate.single": { descricao: "Mercado do bairro", valor: "R$ 92,00" },
  "notification.pluggy.duplicate.multi": { n_novas: "3", n_pendentes: "5" },
  "notification.pluggy.duplicate.reminder.single": { descricao: "Mercado do bairro", valor: "R$ 92,00" },
  "notification.pluggy.duplicate.reminder.multi": { n_pendentes: "5" },
  "notification.purchase.unassigned.new.single": { descricao: "Farmácia", valor: "R$ 61,98", competencia: "01/2027" },
  "notification.purchase.unassigned.new.multi": { n_compras: "4" },
  "notification.purchase.unassigned.reminder.single": { descricao: "Farmácia", valor: "R$ 61,98", competencia: "01/2027" },
  "notification.purchase.unassigned.reminder.multi": { n_pendentes: "4" },
  "dashboard.pluggy.duplicates": { n_pendentes: "3" },
  "notification.pluggy.share.invite": { pessoa: "João", cartao: "Inter BLACK" },
  "notification.pluggy.share.accepted": { pessoa: "Maria", cartao: "Inter BLACK" },
  "notification.pluggy.share.rejected": { pessoa: "Maria", cartao: "Inter BLACK" },
  "notification.pluggy.share.revoked": { pessoa: "João", cartao: "Inter BLACK" },
  "notification.pluggy.share.left": { pessoa: "Maria", cartao: "Inter BLACK" },
  "notification.pluggy.share.assigned.single": { tipo_minusculo: "compra", descricao: "Mercado do bairro", valor: "R$ 92,00", cartao: "Inter BLACK" },
  "notification.pluggy.share.assigned.multi": { quantidade: "3", cartao: "Inter BLACK", valor_total: "R$ 286,40" },
  "notification.pluggy.share.removed.single": { tipo: "Compra", descricao: "Mercado do bairro", valor: "R$ 92,00", cartao: "Inter BLACK" },
  "notification.pluggy.share.removed.multi": { quantidade: "2", cartao: "Inter BLACK" },
  "notification.pluggy.share.reassigned.single": { tipo: "Compra", descricao: "Mercado do bairro", valor: "R$ 92,00", cartao: "Inter BLACK" },
  "notification.pluggy.share.reassigned.multi": { quantidade: "2", cartao: "Inter BLACK", valor_total: "R$ 184,00" },
  "notification.pluggy.update.owner.single": { tipo: "Compra", descricao: "Mercado do bairro", cartao: "Inter BLACK", alteracoes: "Valor alterado de R$ 92,00 para R$ 97,50." },
  "notification.pluggy.update.owner.multi": { quantidade: "3", cartao: "Inter BLACK" },
  "notification.pluggy.update.shared.single": { tipo: "Compra", tipo_minusculo: "compra", cartao: "Inter BLACK", alteracoes: "Seu valor passou de R$ 46,00 para R$ 48,75." },
  "notification.pluggy.update.shared.multi": { quantidade: "2", cartao: "Inter BLACK" },
  "notification.pluggy.update.protected": { tipo: "Compra", descricao: "Mercado do bairro" },
  "dashboard.friendship.pending.single": {
    pessoa: "Mari",
  },
  "dashboard.friendship.pending.multi": {
    n_pedidos: "3 pedidos",
  },
  "dashboard.friendship.unread": {
    titulo_reaproveitado: "Hoje entra freela da semana",
    body_reaproveitado: "freela da semana está no radar de hoje com R$ 280,00.",
  },
  "dashboard.monthly_finance.today": {
    titulo_reaproveitado: "Hoje entra freela da semana",
    body_reaproveitado: "freela da semana está no radar de hoje com R$ 280,00.",
  },
  "dashboard.cards.closing_today": {
    titulo_radar: "Fatura vencida com pendência",
    descricao_radar: "Nubank (10/04) ainda tem R$ 240,00 pendente.",
  },
  "dashboard.cards.due_soon": {
    descricao_radar: "Nubank (10/04) ainda tem R$ 240,00 pendente.",
  },
  "dashboard.month.unassigned": {
    n_itens: "5 itens",
  },
  "dashboard.cards.overdue": {
    titulo_radar: "Fatura vencida com pendência",
    descricao_radar: "Nubank (10/04) ainda tem R$ 240,00 pendente.",
  }
};

const MESSAGE_PREVIEW_FIXTURES = {
  ...BASE_MESSAGE_PREVIEW_FIXTURES,
  ...ADDITIONAL_MESSAGE_PREVIEW_FIXTURES
};

function getMessagePreviewFixture(messageKey) {
  const safeKey = String(messageKey || '').trim();
  return safeKey && MESSAGE_PREVIEW_FIXTURES[safeKey]
    ? { ...MESSAGE_PREVIEW_FIXTURES[safeKey] }
    : {};
}

module.exports = {
  MESSAGE_PREVIEW_FIXTURES,
  getMessagePreviewFixture
};
