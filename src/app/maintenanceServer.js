'use strict';

// E08-D: Node HTTP only. Never import Express, SQLite, sessions or schedulers.
const http = require('node:http');

const PAGE = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>AcerttaPay | Manuten&ccedil;&atilde;o</title>
<style>html{color-scheme:light dark}*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f5f7fa;color:#182534;font:16px/1.5 system-ui,-apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;padding:24px}main{max-width:480px;padding:36px 32px;background:white;border:1px solid #dbe2e8;border-radius:18px}h1{font-size:24px;line-height:1.25;margin:0 0 14px}p{margin:0;color:#526374}@media(prefers-color-scheme:dark){body{background:#111820;color:#eef2f6}main{background:#1b2631;border-color:#354453}p{color:#b7c5d2}}</style></head>
<body><main><h1>AcerttaPay em manuten&ccedil;&atilde;o</h1><p>O aplicativo est&aacute; temporariamente indispon&iacute;vel. Tente novamente mais tarde.</p></main></body></html>`;
const PAGE_BYTES = Buffer.byteLength(PAGE, 'utf8');
const HEADERS = Object.freeze({
  'Content-Type': 'text/html; charset=utf-8',
  'Content-Length': String(PAGE_BYTES),
  'Cache-Control': 'no-store, max-age=0',
  'Pragma': 'no-cache',
  'Retry-After': '120',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'X-Robots-Tag': 'noindex, nofollow',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
});

function createApp() {
  return (_request, response) => {
    response.writeHead(503, HEADERS);
    if (_request.method === 'HEAD') return response.end();
    return response.end(PAGE);
  };
}

function validatePort(port, allowZero) {
  if (!/^(0|[1-9][0-9]{0,4})$/.test(String(port))) throw new Error('E08D_INVALID_LISTEN_PORT');
  const parsed = Number(port);
  if ((!allowZero && parsed === 0) || parsed > 65535) throw new Error('E08D_INVALID_LISTEN_PORT');
  return parsed;
}

function startServer(options = {}) {
  const customPort = Object.prototype.hasOwnProperty.call(options, 'port');
  const port = validatePort(customPort ? options.port : (process.env.PORT || '3000'), customPort);
  const host = typeof options.host === 'string' && options.host.trim() ? options.host.trim() : undefined;
  const handler = createApp();
  const server = http.createServer(handler);
  // Do not acknowledge uploads/webhooks with interim 100 Continue during maintenance.
  server.on('checkContinue', handler);
  // CONNECT and WebSocket upgrades bypass normal request handlers in Node.
  const refuseSocket = (_request, socket) => {
    socket.end('HTTP/1.1 503 Service Unavailable\r\nRetry-After: 120\r\nCache-Control: no-store\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
  };
  server.on('upgrade', refuseSocket);
  server.on('connect', refuseSocket);
  const listening = () => {
    console.log('[maintenance] AcerttaPay HTTP 503 (prebootstrap)');
    if (typeof options.onListen === 'function') options.onListen(server);
  };
  if (host) server.listen(port, host, listening);
  else server.listen(port, listening);
  return server;
}

function startSchedulers() {
  const error = new Error('E08D_SCHEDULERS_DISABLED');
  error.code = 'E08D_SCHEDULERS_DISABLED';
  throw error;
}

function stopSchedulers() { /* No schedulers exist in maintenance mode. */ }

module.exports = { createApp, startServer, startSchedulers, stopSchedulers };
