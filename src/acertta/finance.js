'use strict';

const money = (cents) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(Number(cents || 0) / 100);
const clean = (text) => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').trim().replace(/\s+/g, ' ');
const months = ['janeiro','fevereiro','março','abril','maio','junho','julho','agosto','setembro','outubro','novembro','dezembro'];

function safePeriod(args, selected) {
  const month = args?.mes == null ? Number(selected.month) : Number(args.mes);
  const year = args?.ano == null ? Number(selected.year) : Number(args.ano);
  if (!Number.isSafeInteger(month) || month < 1 || month > 12 || !Number.isSafeInteger(year) || year < 2000 || year > 2100) {
    return null;
  }
  return { month, year, label: `${months[month - 1]} de ${year}` };
}

function selectByName(items, name, property) {
  const sought = clean(name);
  if (!sought) return { match: null, candidates: [] };
  const exact = items.filter(x => clean(x[property]) === sought);
  if (exact.length === 1) return { match: exact[0], candidates: [] };
  const partial = items.filter(x => clean(x[property]).split(' ').includes(sought) || clean(x[property]).startsWith(`${sought} `));
  if (partial.length === 1) return { match: partial[0], candidates: [] };
  return { match: null, candidates: (exact.length ? exact : partial).map(x => x[property]).slice(0, 8) };
}

// Os números vêm dos mesmos painéis de /summary e /analytics. Sem SQL nem cálculo de competência no modelo.
function createFinancialTools({ getSummary, getAnalytics, getPurchases }) {
  if (typeof getSummary !== 'function') throw new Error('ACERTTA_FINANCE_SUMMARY_REQUIRED');
  function snapshot(userId, period) {
    const result = getSummary(userId, period.month, period.year);
    if (!result || !Array.isArray(result.personPanel) || !Array.isArray(result.cardsPanel)) {
      throw new Error('ACERTTA_FINANCE_NOT_AVAILABLE');
    }
    return result;
  }
  function execute(name, args, context) {
    const period = safePeriod(args, context.period);
    if (!period) return { ok: false, response: 'Informe um mês e ano válidos para a consulta.' };
    const m = ['consultar_acertos','consultar_faturas','consultar_resumo'].includes(name) ? snapshot(context.userId, period) : null;
    if (name === 'consultar_compras') {
      if (typeof getPurchases !== 'function') return {ok:false,response:'A lista de compras ainda não está disponível.'};
      const description=String(args?.descricao||'').trim().slice(0,70);
      const rows=getPurchases(context.userId,period.month,period.year,description);
      return {ok:true,response:rows.length
        ? `Compras registradas na sua conta em ${period.label}${description ? ` contendo “${description}”` : ''} (até 12):\n${rows.map(r=>`${r.description} · ${r.card_name}: ${money(r.amount_cents)}${r.txn_date ? ` (${String(r.txn_date).slice(0,10)})` : ''}`).join('\n')}\n\nOs valores são das compras completas, não necessariamente apenas da sua parte do rateio.`
        : `Não encontrei compras na sua conta em ${period.label}${description ? ` contendo “${description}”` : ''}.`};
    }
    if (name === 'consultar_acertos') {
      const rows = m.personPanel.filter(x => Number(x.total_cents || 0) !== 0 || Number(x.paid_cents || 0) !== 0);
      const personName = String(args?.pessoa || '').slice(0, 80).trim();
      if (personName) {
        const {match, candidates} = selectByName(rows, personName, 'person_name');
        if (!match) return { ok: true, response: candidates.length
          ? `Encontrei mais de uma pessoa com esse nome na sua conta: ${candidates.join(', ')}. Qual delas?`
          : `Não encontrei acertos registrados para ${personName} na sua conta em ${period.label}.` };
        const owed = Number(match.total_cents || 0);
        const paid = Number(match.paid_cents || 0);
        return { ok: true, response: `${match.person_name}, em ${period.label}:\nTotal atribuído: ${money(owed)}\nRecebido registrado: ${money(paid)}\nFalta receber: ${money(Math.max(0, owed - paid))}${paid > owed ? `\nRecebimento acima do atribuído: ${money(paid - owed)}` : ''}\n\nEsses pagamentos são os valores registrados no AcerttaPay, não comprovantes bancários.`,
          evidence:{topic:'acertos',filters:{pessoa:match.person_name},periods:[{mes:period.month,ano:period.year}],
            metrics:[{name:'attributed',cents:owed},{name:'received',cents:paid},{name:'remaining',cents:Math.max(0,owed-paid)}]} };
      }
      if (!rows.length) return { ok: true, response: `Não há acertos registrados em ${period.label} na sua conta.` };
      const total = rows.reduce((sum, r) => sum + Number(r.total_cents || 0), 0);
      const paid = rows.reduce((sum, r) => sum + Number(r.paid_cents || 0), 0);
      const remaining = rows.reduce((sum, r) => sum + Math.max(0, Number(r.total_cents || 0) - Number(r.paid_cents || 0)), 0);
      return { ok: true, response: `Acertos de ${period.label}:\nTotal atribuído: ${money(total)}\nRecebido registrado: ${money(paid)}\nFalta receber: ${money(remaining)}\n\n${rows.slice(0, 12).map(r => `${r.person_name}: falta ${money(Math.max(0, Number(r.total_cents || 0) - Number(r.paid_cents || 0)))}`).join('\n')}${rows.length > 12 ? `\nMais ${rows.length - 12} pessoas no período.` : ''}` };
    }
    if (name === 'consultar_faturas') {
      const rows = m.cardsPanel.filter(x => Number(x.total_cents || 0) !== 0 || Number(x.paid_cents || 0) !== 0);
      const card = String(args?.cartao || '').slice(0, 80).trim();
      const selectedRows = card ? (() => { const found = selectByName(rows, card, 'card_name'); return found.match ? [found.match] : []; })() : rows;
      if (!selectedRows.length) return { ok: true, response: `Não encontrei ${card ? `a fatura de ${card}` : 'faturas'} em ${period.label} na sua conta.` };
      const total = selectedRows.reduce((sum,r) => sum+Number(r.total_cents || 0),0);
      const paid = selectedRows.reduce((sum,r) => sum+Number(r.paid_cents || 0),0);
      return { ok:true, response: `Faturas de ${period.label}${card ? ` — ${selectedRows[0].card_name}` : ''}:\nTotal: ${money(total)}\nPago: ${money(paid)}\nRestante: ${money(total - paid)}${!card ? `\n\n${selectedRows.slice(0,10).map(r=>`${r.card_name}: ${money(r.total_cents)} · pago ${money(r.paid_cents)}`).join('\n')}` : ''}` };
    }
    if (name === 'consultar_resumo') {
      const due = m.cardsPanel.reduce((sum,r)=>sum+Number(r.total_cents||0),0);
      const paid = m.cardsPanel.reduce((sum,r)=>sum+Number(r.paid_cents||0),0);
      const received = m.personPanel.reduce((sum,r)=>sum+Number(r.paid_cents||0),0);
      const pending = m.personPanel.reduce((sum,r)=>sum+Math.max(0,Number(r.total_cents||0)-Number(r.paid_cents||0)),0);
      return { ok:true, response: `Resumo de ${period.label}:\nFaturas: ${money(due)}\nFaturas pagas: ${money(paid)}\nRestante das faturas: ${money(due-paid)}\nRecebimentos registrados: ${money(received)}\nFalta receber dos acertos: ${money(pending)}\nCompetência ${m.isClosed ? 'fechada' : 'aberta'}.` };
    }
    if (name === 'consultar_gastos_pessoais') {
      if (typeof getAnalytics !== 'function') return { ok:false, response:'A consulta de gastos pessoais não está disponível no momento.' };
      const analytics = getAnalytics(context.userId, period.month, period.year);
      const total = analytics?.analyticsCharts?.kpis?.totalSpentCents;
      if (!Number.isSafeInteger(Number(total))) return {ok:false,response:'Não consegui consultar os gastos pessoais agora.'};
      return {ok:true, response:`Sua parte nos gastos dos cartões em ${period.label}: ${money(total)}.\nEsse valor considera as atribuições registradas para você, conforme a área Análises.`};
    }
    if (name === 'consultar_categorias') {
      if (typeof getAnalytics !== 'function') return { ok:false, response:'A consulta de categorias não está disponível no momento.' };
      const analytics = getAnalytics(context.userId, period.month, period.year);
      const categories = analytics?.analyticsCharts?.categories;
      if (!Array.isArray(categories)) return { ok:false, response:'Não foi possível consultar as categorias agora.' };
      const rows = categories.filter(x=>Number(x.total_cents||0)!==0).slice(0,12);
      return { ok:true, response: rows.length ? `Sua parte por categoria em ${period.label}:\n${rows.map(x=>`${x.label}: ${money(x.total_cents)}`).join('\n')}` : `Nenhum gasto categorizado em ${period.label}.` };
    }
    return { ok:false, response:'Esta consulta ainda não está disponível na Acertta.' };
  }
  const definitions = [
    { name: 'consultar_acertos', description: 'Consultar quanto uma pessoa pagou/recebeu, quanto deve, quanto falta receber nos acertos e rateios do usuário autenticado. Para pessoa especificada use pessoa.', properties: { pessoa:{type:'string',description:'Nome da pessoa no AcerttaPay; vazio para todas.'}, mes:{type:'integer'}, ano:{type:'integer'} } },
    { name: 'consultar_faturas', description: 'Consultar cartão, fatura, pago e restante de um ou de todos os cartões do usuário autenticado.', properties: { cartao:{type:'string'}, mes:{type:'integer'}, ano:{type:'integer'} } },
    { name: 'consultar_resumo', description: 'Consultar totais financeiros e saldo de faturas e acertos da competência do usuário autenticado.', properties: {mes:{type:'integer'}, ano:{type:'integer'} } },
    { name: 'consultar_gastos_pessoais', description: 'Consultar quanto o próprio usuário gastou nos cartões, considerando somente sua parte atribuída e a competência.', properties: {mes:{type:'integer'}, ano:{type:'integer'} } },
    { name: 'consultar_compras', description: 'Listar até 12 compras do usuário autenticado numa competência, opcionalmente pelo nome/descrição do estabelecimento. Os valores são da compra integral.', properties: {descricao:{type:'string'},mes:{type:'integer'}, ano:{type:'integer'} } },
    { name: 'consultar_categorias', description: 'Consultar gastos do próprio usuário por categoria em uma competência.', properties: {mes:{type:'integer'}, ano:{type:'integer'} } }
  ].map(({name,description,properties})=>({type:'function',function:{name,description,parameters:{type:'object',properties,additionalProperties:false}}}));
  return { execute, definitions };
}

module.exports = { createFinancialTools, safePeriod, money, selectByName };
