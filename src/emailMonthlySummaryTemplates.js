'use strict';
const { formatBRLFromCents } = require('./utils');
const { COLORS, escapeHtml, safeHttpUrl, panel, section, renderEmailLayout } = require('./emailLayout');

function toSafeNumber(value) {
  const parsed = Number(value || 0);
  return Number.isFinite(parsed) ? parsed : 0;
}

function monthLongLabel(month, year) {
  try {
    const date = new Date(Date.UTC(Number(year), Number(month) - 1, 1));
    const label = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' });
    return label.charAt(0).toUpperCase() + label.slice(1);
  } catch (_error) {
    return `${String(month).padStart(2, '0')}/${year}`;
  }
}

function shortMonthLabel(month, year) {
  return `${String(month).padStart(2, '0')}/${year}`;
}

function formatDateBR(value) {
  const raw = String(value || '').trim();
  if (!raw) return '-';
  const match = raw.match(/^(\d{4})-(\d{2})-(\d{2})/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : raw;
}

function formatPct(value) {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? `${Math.round(parsed)}%` : '';
}

function summarizeCards(cardsPanel = []) {
  const cards = Array.isArray(cardsPanel) ? cardsPanel : [];
  const totalCents = cards.reduce((acc, item) => acc + toSafeNumber(item.total_cents), 0);
  const paidCents = cards.reduce((acc, item) => acc + toSafeNumber(item.paid_cents), 0);
  return {
    totalCents,
    paidCents,
    remainingCents: Math.max(0, totalCents - paidCents),
    count: cards.length
  };
}

function summarizePeople(personPanel = []) {
  const people = Array.isArray(personPanel) ? personPanel : [];
  const totalCents = people.reduce((acc, item) => acc + toSafeNumber(item.total_cents), 0);
  const paidCents = people.reduce((acc, item) => acc + toSafeNumber(item.paid_cents), 0);
  return { totalCents, paidCents, remainingCents: Math.max(0, totalCents - paidCents) };
}

function row(label, value, note = '') {
  return `<tr>
    <td style="padding:11px 0;border-bottom:1px solid ${COLORS.line};font-size:13px;line-height:1.5;color:${COLORS.ink};overflow-wrap:anywhere;word-break:break-word;vertical-align:top;">
      ${escapeHtml(label)}${note ? `<div style="font-size:11px;color:${COLORS.muted};">${escapeHtml(note)}</div>` : ''}
    </td>
    <td align="right" style="padding:11px 0 11px 12px;border-bottom:1px solid ${COLORS.line};font-size:13px;line-height:1.5;font-weight:700;color:${COLORS.ink};white-space:nowrap;vertical-align:top;">${escapeHtml(value)}</td>
  </tr>`;
}

function compactRows(rows, empty = 'Nenhum lançamento neste período.') {
  if (!rows.length) return `<p style="margin:2px 0 8px;font-size:13px;color:${COLORS.muted};">${escapeHtml(empty)}</p>`;
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border-collapse:collapse;">${rows.join('')}</table>`;
}

function financialControlSummary(financeControl, month, year) {
  const correctMonth = `${year}-${String(month).padStart(2, '0')}`;
  if (!financeControl || financeControl.month !== correctMonth) return null;
  // Month totals are calculated by the financial service, not the e-mail HTML.
  const cents = (value) => {
    const number = Number(value);
    if (!Number.isSafeInteger(number) || number < 0) throw new Error('INVALID_MONTHLY_EMAIL_FINANCE_CENTS');
    return number;
  };
  return {
    receiptsCents: cents(financeControl.receiptsCents),
    pendingCents: cents(financeControl.pendingCents)
  };
}

function buildMonthlySummaryEmailTemplate({ viewModel = {}, financeControl = null, sections = {}, attachments = {}, recipientName = '', appUrl = '', analyticsUrl = '', generatedAt = new Date(), csvMeta = null } = {}) {
  const month = Number(viewModel.month || 0);
  const year = Number(viewModel.year || 0);
  const monthLabel = monthLongLabel(month, year);
  const shortLabel = shortMonthLabel(month, year);
  const analytics = viewModel.analyticsCharts || {};
  const kpis = analytics.kpis || {};
  const cards = summarizeCards(viewModel.cardsPanel);
  const people = summarizePeople(viewModel.personPanel);
  const personalSpentCents = toSafeNumber(kpis.totalSpentCents);
  const personalRemainingCents = toSafeNumber(kpis.totalRemainingCardsCents);
  const controls = financialControlSummary(financeControl, month, year);
  const periodStatus = viewModel.isClosed ? 'Mês fechado' : 'Mês aberto';
  const subject = `Seu resumo financeiro de ${shortLabel} chegou`;
  const preview = `Resumo de ${shortLabel}: sua parte nas compras, cartões e compromissos do mês.`;
  const generatedLabel = generatedAt instanceof Date && !Number.isNaN(generatedAt.getTime())
    ? generatedAt.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' })
    : '';
  const enabled = {
    overview: sections.overview !== false,
    cards: sections.cards !== false,
    analytics: sections.analytics !== false,
    people: sections.people !== false
  };
  const csvAttached = attachments.transactionsCsv === true && !!csvMeta;

  const intro = `<p style="margin:0 0 17px;font-size:13px;line-height:1.65;color:${COLORS.muted};">${escapeHtml(monthLabel)} · ${escapeHtml(periodStatus)}${generatedLabel ? ` · Atualizado em ${escapeHtml(generatedLabel)}` : ''}</p>`;
  const hero = `<table role="presentation" cellspacing="0" cellpadding="0" border="0" width="100%" bgcolor="#e9f5ef" style="width:100%;border-radius:12px;background:#e9f5ef;border:1px solid #d2e9dc;">
    <tr><td style="padding:18px 20px;">
      <div style="font-size:12px;font-weight:700;color:${COLORS.primary};">Sua parte nas compras e rateios</div>
      <div style="margin-top:5px;font-size:29px;line-height:1.25;font-weight:800;color:${COLORS.primary};">${escapeHtml(formatBRLFromCents(personalSpentCents))}</div>
      <div style="margin-top:6px;font-size:12px;line-height:1.5;color:${COLORS.muted};">${escapeHtml(formatBRLFromCents(personalRemainingCents))} pendente na sua parte</div>
    </td></tr>
  </table>`;

  const cardsOverview = panel('Cartões do período', [
    { label: 'Total das faturas', value: formatBRLFromCents(cards.totalCents) },
    { label: 'Já pago', value: formatBRLFromCents(cards.paidCents), color: COLORS.positive },
    { label: 'Ainda em aberto', value: formatBRLFromCents(cards.remainingCents), color: COLORS.attention }
  ], { subtitle: 'Valores integrais dos cartões, não apenas sua parte.' });
  const controlsOverview = controls ? panel('Controle financeiro', [
    { label: 'Recebimentos do mês', value: formatBRLFromCents(controls.receiptsCents), color: COLORS.positive },
    { label: 'Fixas e variáveis a pagar', value: formatBRLFromCents(controls.pendingCents), color: COLORS.attention }
  ], { subtitle: 'Despesas fora dos cartões.' }) : '';
  const overview = enabled.overview ? hero + `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;margin-top:14px;"><tr>
    <td class="ap-mail-col" width="50%" style="width:50%;vertical-align:top;padding-right:6px;">${cardsOverview}</td>
    <td class="ap-mail-col" width="50%" style="width:50%;vertical-align:top;padding-left:6px;">${controlsOverview || panel('Seu mês', [{ label: 'Pendente na sua parte', value: formatBRLFromCents(personalRemainingCents) }])}</td>
  </tr></table>` : '';

  const cardRows = (Array.isArray(viewModel.cardsPanel) ? viewModel.cardsPanel : [])
    .filter(item => toSafeNumber(item.total_cents) > 0 || toSafeNumber(item.paid_cents) > 0)
    .slice(0, 8)
    .map(item => {
      const total = toSafeNumber(item.total_cents);
      const paid = toSafeNumber(item.paid_cents);
      const due = formatDateBR(item.due_date);
      return row(item.card_name || 'Cartão', formatBRLFromCents(Math.max(0, total - paid)), `Total ${formatBRLFromCents(total)} · Pago ${formatBRLFromCents(paid)}${due !== '-' ? ` · Vence ${due}` : ''}`);
    });
  const cardsHtml = enabled.cards ? section('Compras por cartão', compactRows(cardRows, 'Sem faturas neste período.'), 'Valor pendente por cartão. O total inclui todas as partes da fatura.') : '';

  const categories = (Array.isArray(analytics.categories) ? analytics.categories : [])
    .filter(item => toSafeNumber(item.total_cents) > 0).slice(0, 5);
  const categoryRows = categories.map(item => row(item.label || 'Categoria', formatBRLFromCents(item.total_cents), item.share_pct == null ? '' : `${formatPct(item.share_pct)} dos gastos`));
  const trend = (Array.isArray(analytics.monthlyTrend) ? analytics.monthlyTrend : []).slice(-5);
  const trendRows = trend.map(point => row(point.label || shortMonthLabel(point.month, point.year), formatBRLFromCents(point.total_cents), point.is_current ? 'Mês selecionado' : 'Histórico'));
  const analyticsBody = `${compactRows(categoryRows, 'Sem categorias com gastos neste mês.')}${trendRows.length ? `<div style="margin-top:14px;font-size:12px;color:${COLORS.muted};font-weight:700;">Últimos períodos</div>${compactRows(trendRows)}` : ''}`;
  const analyticsHtml = enabled.analytics ? section('Categorias e histórico de gastos', analyticsBody, 'Categorias principais e tendência dos últimos períodos.') : '';

  const peopleRows = (Array.isArray(viewModel.personPanel) ? viewModel.personPanel : [])
    .filter(item => toSafeNumber(item.total_cents) > 0).slice(0, 10)
    .map(item => row(item.person_name || 'Pessoa', formatBRLFromCents(item.total_cents)));
  const peopleHtml = enabled.people ? section('Distribuição por pessoa', compactRows(peopleRows, 'Sem valores distribuídos neste período.'), 'Valores atribuídos nas compras; não representam recebimentos.') : '';

  const csvHtml = csvAttached
    ? `<p style="margin:18px 0 0;font-size:12px;line-height:1.5;color:${COLORS.muted};">CSV de compras anexado: ${escapeHtml(csvMeta.filename || 'compras.csv')} · ${escapeHtml(csvMeta.rowCount)} linha(s).</p>`
    : '';
  const html = renderEmailLayout({
    eyebrow: 'Resumo mensal',
    heading: `Seu resumo de ${monthLabel.toLocaleLowerCase('pt-BR')}`,
    preheader: preview,
    appUrl,
    ctaHref: safeHttpUrl(analyticsUrl) || safeHttpUrl(appUrl),
    ctaLabel: 'Abrir resumo no AcerttaPay',
    contentHtml: intro + overview + cardsHtml + analyticsHtml + peopleHtml + csvHtml,
    footer: 'Resumo automático do AcerttaPay. Consulte o aplicativo para detalhes e valores atualizados.'
  });

  const text = [
    `Seu resumo de ${monthLabel}`,
    `${periodStatus}${generatedLabel ? ` · Atualizado em ${generatedLabel}` : ''}`,
    ...(enabled.overview ? [
      '', 'Visão geral',
      `Sua parte nas compras e rateios: ${formatBRLFromCents(personalSpentCents)}`,
      `Pendente na sua parte: ${formatBRLFromCents(personalRemainingCents)}`,
      `Total das faturas: ${formatBRLFromCents(cards.totalCents)}`,
      `Já pago: ${formatBRLFromCents(cards.paidCents)}`,
      `Faturas em aberto: ${formatBRLFromCents(cards.remainingCents)}`,
      ...(controls ? [
        `Recebimentos do mês (fora dos cartões): ${formatBRLFromCents(controls.receiptsCents)}`,
        `Fixas e variáveis a pagar: ${formatBRLFromCents(controls.pendingCents)}`
      ] : [])
    ] : []),
    ...(enabled.cards ? ['', 'Compras por cartão', ...cardRows.map((_, i) => {
      const item = (viewModel.cardsPanel || []).filter(card => toSafeNumber(card.total_cents) > 0 || toSafeNumber(card.paid_cents) > 0)[i];
      return `${item?.card_name || 'Cartão'}: total ${formatBRLFromCents(item?.total_cents)}, pago ${formatBRLFromCents(item?.paid_cents)}, pendente ${formatBRLFromCents(Math.max(0, toSafeNumber(item?.total_cents) - toSafeNumber(item?.paid_cents)))}`;
    })] : []),
    ...(enabled.analytics ? ['', 'Categorias', ...categories.map(item => `${item.label}: ${formatBRLFromCents(item.total_cents)}`),
      'Últimos períodos', ...trend.map(point => `${point.label || shortMonthLabel(point.month, point.year)}: ${formatBRLFromCents(point.total_cents)}`)] : []),
    ...(enabled.people ? ['', 'Distribuição por pessoa', ...peopleRows.map((_, i) => {
      const item = (viewModel.personPanel || []).filter(p => toSafeNumber(p.total_cents) > 0)[i];
      return `${item?.person_name || 'Pessoa'}: ${formatBRLFromCents(item?.total_cents)}`;
    })] : []),
    ...(csvAttached ? ['', `CSV anexado: ${csvMeta.filename} (${csvMeta.rowCount} linha(s)).`] : []),
    ...(safeHttpUrl(analyticsUrl) ? ['', `Abrir resumo: ${analyticsUrl}`] : []),
    ...(safeHttpUrl(appUrl) ? [`Abrir aplicativo: ${appUrl}`] : [])
  ].join('\n');

  return {
    subject,
    preview,
    html,
    text,
    audit: {
      month, year, statusLabel: periodStatus,
      cardsTotalCents: cards.totalCents,
      cardsPaidCents: cards.paidCents,
      peopleTotalCents: people.totalCents,
      personalSpentCents,
      financeReceiptsCents: controls?.receiptsCents ?? null,
      financePendingCents: controls?.pendingCents ?? null,
      csvAttached,
      csvRowCount: csvAttached ? Number(csvMeta.rowCount || 0) : 0,
      sections: enabled
    }
  };
}

module.exports = { buildMonthlySummaryEmailTemplate, monthLongLabel, shortMonthLabel };
