'use strict';
const { resolveMessage } = require('./messageResolver');
const { COLORS, paragraphs, safeHttpUrl, renderEmailLayout } = require('./emailLayout');

function buildRoleLabel(role) {
  return String(role || '').trim().toLowerCase() === 'admin'
    ? 'Administrador(a)'
    : 'Usuário do app';
}

// The catalog (including administrator overrides) remains authoritative for
// subject and body. Only a duplicated stand-alone login URL is omitted from
// HTML, since the same address is already available through a CTA/fallback.
function bodyForHtml(bodyText, loginUrl) {
  const url = safeHttpUrl(loginUrl);
  if (!url) return String(bodyText || '');
  return String(bodyText || '').split(/\r?\n/).filter((line) => {
    const trimmed = line.trim();
    if (trimmed === url) return false;
    return !(/^(?:entrar no\b|acessar\b|link (?:de entrada|atual de entrada)\b)/i.test(trimmed) && trimmed.endsWith(url));
  }).join('\n');
}

function buildWelcomeEmailTemplate({
  appName = 'AcerttaPay',
  recipientName = '',
  adminName = '',
  loginUrl = '',
  role = 'user',
  customMessage = '',
  subject = ''
} = {}) {
  const safeAppName = String(appName || 'AcerttaPay').trim() || 'AcerttaPay';
  const safeRecipientName = String(recipientName || '').trim();
  const safeAdminName = String(adminName || '').trim();
  const safeLoginUrl = String(loginUrl || '').trim();
  const safeCustomMessage = String(customMessage || '').trim();
  const safeSubject = String(subject || '').trim();
  const roleLabel = buildRoleLabel(role);
  const fallbackSubject = safeSubject || `Seu acesso ao ${safeAppName} foi liberado`;
  const fallbackBody = [
    safeRecipientName ? `Olá, ${safeRecipientName}!` : 'Olá!',
    '',
    safeAdminName
      ? `${safeAdminName} liberou seu acesso ao ${safeAppName}.`
      : `Seu acesso ao ${safeAppName} está disponível.`,
    `Perfil: ${roleLabel}.`,
    'Entre com a conta Google associada a este e-mail.',
    safeLoginUrl ? `Acessar: ${safeLoginUrl}` : '',
    safeCustomMessage ? `Recado do administrador: ${safeCustomMessage}` : ''
  ].filter(Boolean).join('\n');

  const resolved = resolveMessage('email.admin_access.welcome', {
    app: safeAppName,
    nome: safeRecipientName,
    admin_ou_sistema: safeAdminName || 'O administrador',
    perfil: roleLabel,
    link_login: safeLoginUrl || '(link não informado)',
    recado_admin: safeCustomMessage
  }, {
    fallbackTitle: fallbackSubject,
    fallbackBody
  });

  const bodyText = resolved.body || fallbackBody;
  const subjectLine = safeSubject || resolved.title || fallbackSubject;
  const preview = `Seu acesso ao ${safeAppName} está disponível. Entre com sua conta Google.`;
  const html = renderEmailLayout({
    appName: safeAppName,
    appUrl: safeLoginUrl,
    eyebrow: 'Boas-vindas',
    heading: 'Seu acesso foi liberado',
    preheader: preview,
    contentHtml: `<div style="padding-top:7px;">${paragraphs(bodyForHtml(bodyText, safeLoginUrl))}</div>`,
    ctaHref: safeLoginUrl,
    ctaLabel: `Acessar ${safeAppName}`,
    footer: 'Esta mensagem informa a liberação de acesso. Se você não reconhece o convite, entre em contato com o responsável.'
  });

  return { subject: subjectLine, html, text: bodyText, preview };
}

function buildTestEmailTemplate({
  appName = 'AcerttaPay',
  recipientName = '',
  adminName = '',
  loginUrl = ''
} = {}) {
  const safeAppName = String(appName || 'AcerttaPay').trim() || 'AcerttaPay';
  const safeRecipientName = String(recipientName || '').trim();
  const safeAdminName = String(adminName || '').trim();
  const safeLoginUrl = String(loginUrl || '').trim();
  const fallbackSubject = `Teste de envio de e-mail do ${safeAppName}`;
  const fallbackBody = [
    safeRecipientName ? `Olá, ${safeRecipientName}!` : 'Olá!',
    '',
    safeAdminName ? `${safeAdminName} solicitou um teste de envio pelo ${safeAppName}.` : `Este é um teste de envio do ${safeAppName}.`,
    'O recebimento desta mensagem confirma que o envio de e-mails está funcionando.',
    safeLoginUrl ? `Acessar: ${safeLoginUrl}` : ''
  ].filter(Boolean).join('\n');

  const resolved = resolveMessage('email.admin_access.test', {
    app: safeAppName,
    nome: safeRecipientName,
    admin_ou_time: safeAdminName || 'O administrador',
    link_login: safeLoginUrl || '(link não informado)'
  }, {
    fallbackTitle: fallbackSubject,
    fallbackBody
  });

  const bodyText = resolved.body || fallbackBody;
  const preview = 'Esta mensagem confirma a entrega de um e-mail de teste do AcerttaPay.';
  const html = renderEmailLayout({
    appName: safeAppName,
    appUrl: safeLoginUrl,
    eyebrow: 'Teste administrativo',
    heading: 'Teste de envio realizado',
    preheader: preview,
    contentHtml: `<div style="padding-top:7px;">${paragraphs(bodyForHtml(bodyText, safeLoginUrl))}</div>
      <div style="margin-top:12px;padding:14px 16px;border:1px solid ${COLORS.line};border-radius:10px;background:${COLORS.surface};font-size:13px;line-height:1.5;color:${COLORS.primary};font-weight:700;">
        Nenhuma ação é necessária.
      </div>`,
    ctaHref: safeLoginUrl,
    ctaLabel: safeLoginUrl ? `Abrir ${safeAppName}` : '',
    footer: 'Mensagem de teste enviada pelo recurso de e-mail transacional do AcerttaPay.'
  });

  return { subject: resolved.title || fallbackSubject, html, text: bodyText, preview };
}

module.exports = { buildRoleLabel, buildWelcomeEmailTemplate, buildTestEmailTemplate };
