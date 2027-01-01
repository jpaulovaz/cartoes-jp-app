'use strict';

// HTML for e-mail clients, not a copy of the app CSS. Avoid JS, remote CSS,
// flex/grid layouts and relying on images for essential information.
const COLORS = Object.freeze({
  primary: '#066c5d',
  accent: '#078c78',
  ink: '#142128',
  muted: '#586b67',
  surface: '#f3f7f5',
  line: '#dce8e2',
  positive: '#147d55',
  attention: '#9d5b0b'
});

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function safeHttpUrl(value) {
  const raw = String(value || '').trim();
  try {
    const url = new URL(raw);
    if (!['https:', 'http:'].includes(url.protocol) || url.username || url.password) return '';
    return url.href;
  } catch (_error) {
    return '';
  }
}

function brandLogoUrl(appUrl) {
  const base = safeHttpUrl(appUrl);
  if (!base) return '';
  return new URL('/logo.png', base).href;
}

function paragraphs(text) {
  return String(text || '').trim().split(/\n\s*\n/).filter(Boolean)
    .map(part => `<p style="margin:0 0 14px;font-size:15px;line-height:1.7;color:${COLORS.ink};">${escapeHtml(part).replace(/\n/g, '<br>')}</p>`)
    .join('');
}

function labelValueRows(rows = []) {
  return rows.map((row, index) => {
    const color = row.color || COLORS.ink;
    const border = index ? `border-top:1px solid ${COLORS.line};` : '';
    return `<tr><td style="${border}padding:12px 0;font-size:13px;line-height:1.5;color:${COLORS.muted};vertical-align:top;word-break:break-word;">${escapeHtml(row.label)}</td><td align="right" style="${border}padding:12px 0 12px 12px;font-size:14px;line-height:1.5;font-weight:700;color:${color};vertical-align:top;white-space:nowrap;">${escapeHtml(row.value)}</td></tr>`;
  }).join('');
}

function panel(title, rows = [], { subtitle = '' } = {}) {
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;border:1px solid ${COLORS.line};border-radius:12px;background:#ffffff;">
    <tr><td style="padding:15px 17px 3px;">
      <div style="font-size:16px;line-height:1.35;font-weight:700;color:${COLORS.ink};">${escapeHtml(title)}</div>
      ${subtitle ? `<div style="margin-top:4px;font-size:12px;line-height:1.5;color:${COLORS.muted};">${escapeHtml(subtitle)}</div>` : ''}
    </td></tr>
    <tr><td style="padding:0 17px 5px;"><table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="width:100%;border-collapse:collapse;">${labelValueRows(rows)}</table></td></tr>
  </table>`;
}

function section(title, body, subtitle = '') {
  if (!String(body || '').trim()) return '';
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;margin-top:22px;">
    <tr><td style="padding:19px 0 12px;border-top:1px solid ${COLORS.line};">
      <div style="font-size:17px;line-height:1.35;font-weight:700;color:${COLORS.ink};">${escapeHtml(title)}</div>
      ${subtitle ? `<div style="margin-top:4px;font-size:12px;line-height:1.55;color:${COLORS.muted};">${escapeHtml(subtitle)}</div>` : ''}
    </td></tr>
    <tr><td>${body}</td></tr>
  </table>`;
}

function renderEmailLayout({ appName = 'AcerttaPay', appUrl = '', eyebrow = '', heading = '', preheader = '', contentHtml = '', ctaHref = '', ctaLabel = '', footer = '' } = {}) {
  const logoUrl = brandLogoUrl(appUrl);
  const safeCta = safeHttpUrl(ctaHref);
  const cta = safeCta && ctaLabel
    ? `<table role="presentation" cellspacing="0" cellpadding="0" border="0" style="margin-top:24px;" class="ap-mail-cta"><tr><td align="center" bgcolor="${COLORS.primary}" style="border-radius:9px;background:${COLORS.primary};"><a href="${escapeHtml(safeCta)}" style="display:block;padding:14px 22px;color:#ffffff;text-decoration:none;font-size:14px;line-height:1.35;font-weight:700;">${escapeHtml(ctaLabel)}</a></td></tr></table>`
    : '';
  const fallbackLink = safeCta
    ? `<p style="margin:18px 0 0;font-size:11px;line-height:1.55;color:${COLORS.muted};word-break:break-all;">Se o botão não abrir, acesse: <a style="color:${COLORS.primary};word-break:break-all;" href="${escapeHtml(safeCta)}">${escapeHtml(safeCta)}</a></p>`
    : '';
  const brand = logoUrl
    ? `<img src="${escapeHtml(logoUrl)}" width="156" height="58" alt="${escapeHtml(appName)}" border="0" style="display:block;width:156px;height:auto;max-width:100%;font-size:17px;font-weight:700;color:${COLORS.primary};">`
    : `<span style="font-size:22px;line-height:1.3;font-weight:800;color:${COLORS.primary};">${escapeHtml(appName)}</span>`;

  return `<!doctype html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="color-scheme" content="light">
  <meta name="supported-color-schemes" content="light">
  <title>${escapeHtml(heading || appName)}</title>
  <style>
    @media screen and (max-width:620px) {
      .ap-mail-outer { padding:12px !important; }
      .ap-mail-content { padding:20px 17px !important; }
      .ap-mail-header { padding:12px 17px !important; }
      .ap-mail-header-tag { display:none !important; }
      .ap-mail-col { display:block !important; width:100% !important; padding:0 0 10px !important; }
      .ap-mail-cta, .ap-mail-cta table { width:100% !important; }
    }
  </style>
</head>
<body style="margin:0;padding:0;width:100%;background:${COLORS.surface};color:${COLORS.ink};font-family:Arial,Helvetica,sans-serif;">
  <div style="display:none!important;font-size:1px;line-height:1px;color:${COLORS.surface};max-height:0;max-width:0;opacity:0;overflow:hidden;mso-hide:all;">${escapeHtml(String(preheader || "").slice(0, 180))}</div>
  <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" bgcolor="${COLORS.surface}" style="width:100%;background:${COLORS.surface};border-collapse:collapse;">
    <tr><td align="center" class="ap-mail-outer" style="padding:26px 16px;">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="600" bgcolor="#ffffff" style="width:100%;max-width:600px;background:#ffffff;border:1px solid ${COLORS.line};border-collapse:separate;border-spacing:0;border-radius:12px;">
        <tr><td class="ap-mail-header" style="padding:15px 26px;border-bottom:3px solid ${COLORS.accent};">
          <table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="width:100%;"><tr>
            <td align="left" style="vertical-align:middle;">${brand}</td>
            <td align="right" class="ap-mail-header-tag" style="vertical-align:middle;font-size:10px;line-height:1.4;letter-spacing:.06em;font-weight:700;text-transform:uppercase;color:${COLORS.primary};">${escapeHtml(eyebrow)}</td>
          </tr></table>
        </td></tr>
        <tr><td class="ap-mail-content" style="padding:26px;">
          <h1 style="margin:0 0 10px;font-size:25px;line-height:1.25;font-weight:700;color:${COLORS.ink};">${escapeHtml(heading)}</h1>
          ${contentHtml}
          ${cta}
          ${fallbackLink}
        </td></tr>
        <tr><td style="padding:18px 26px;border-top:1px solid ${COLORS.line};background:#f8faf9;font-size:11px;line-height:1.6;color:${COLORS.muted};text-align:center;">${escapeHtml(footer || 'Mensagem enviada pelo AcerttaPay. Consulte o aplicativo para informações atualizadas.')}</td></tr>
      </table>
    </td></tr>
  </table>
</body>
</html>`;
}

module.exports = { COLORS, escapeHtml, safeHttpUrl, paragraphs, labelValueRows, panel, section, renderEmailLayout };
