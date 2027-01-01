'use strict';
// Offline-only parser for opt-in [ap-perf] events. Does not open the application DB.
const fs = require('node:fs');

let input = null;
let since = null;
for (const arg of process.argv.slice(2)) {
  if (arg.startsWith('--since=')) {
    const raw = arg.slice('--since='.length);
    const stamp = Date.parse(raw);
    if (!Number.isFinite(stamp) || !/[zZ]|[+-]\d\d:\d\d$/.test(raw)) {
      console.error('Use --since=YYYY-MM-DDTHH:MM:SSZ (UTC).');
      process.exit(2);
    }
    since = new Date(stamp).toISOString();
  } else if (!input && !arg.startsWith('--')) input = arg;
  else {
    console.error('Uso: node scripts/perf-report.js [--since=YYYY-MM-DDTHH:MM:SSZ] [logs.txt]');
    process.exit(2);
  }
}
if (input && (!fs.existsSync(input) || !fs.statSync(input).isFile())) {
  console.error('Arquivo de log não encontrado.');
  process.exit(2);
}
const source = input ? fs.createReadStream(input, { encoding: 'utf8' }) : process.stdin;
source.setEncoding('utf8');

const requestGroups = new Map(), spanGroups = new Map(), sharingGroups = new Map();
const eventLoop = [];
const seen = new Set();
let buffer = '', read = 0, rejected = 0, aborted = 0, duplicates = 0, filteredByDate = 0;
const number = (value) => Number.isFinite(Number(value)) ? Number(value) : 0;
const pick = (values, p) => values.length ? values[Math.max(0, Math.ceil(values.length * p / 100) - 1)] : null;
function summary(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return { count: 0 };
  return { count: sorted.length, p50: pick(sorted, 50), p95: pick(sorted, 95), p99: pick(sorted, 99), max: sorted.at(-1) };
}
function append(map, key, row) {
  if (!map.has(key)) map.set(key, []);
  map.get(key).push(row);
}
function parseLine(line) {
  const index = line.indexOf('[ap-perf] ');
  if (index < 0) return;
  try {
    const record = JSON.parse(line.slice(index + '[ap-perf] '.length));
    if (!record || typeof record !== 'object' || typeof record.event !== 'string') throw new Error('invalid');
    if (since && (!record.at || String(record.at) < since)) { filteredByDate++; return; }
    // Duplicate lines from pasted overlapping `pm2 logs` commands must not skew percentiles.
    const fingerprint = [record.event, record.at, record.requestId, record.stage,
      record.route, record.mode, record.origin, record.durationMs, record.httpMs, record.maxMs].join('|');
    if (seen.has(fingerprint)) { duplicates++; return; }
    seen.add(fingerprint);
    if (record.event === 'http' && /^[a-z0-9.-]{1,42}$/.test(record.route || '') && typeof record.httpMs === 'number') {
      const method = ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'].includes(record.method) ? record.method : 'OTHER';
      append(requestGroups, `${method} ${record.route}`, record); read++;
    } else if (record.event === 'work' && /^[a-z0-9.-]{1,64}$/.test(record.stage || '')) {
      append(spanGroups, record.stage, record);
    } else if (record.event === 'sharing' && ['global', 'targeted'].includes(record.mode)
      && /^[a-z0-9.-]{1,42}$/.test(record.origin || '')) {
      append(sharingGroups, `${record.mode} / ${record.origin}`, record);
    } else if (record.event === 'eventloop') eventLoop.push(record);
    else if (record.event === 'http_abort') aborted++;
  } catch (_) { rejected++; }
}
source.on('data', chunk => {
  buffer += chunk;
  let pos;
  while ((pos = buffer.indexOf('\n')) !== -1) {
    parseLine(buffer.slice(0, pos)); buffer = buffer.slice(pos + 1);
  }
});
source.on('end', () => {
  if (buffer) parseLine(buffer);
  const routes = [...requestGroups.entries()].map(([route, rows]) => ({
    route, requests: rows.length,
    sqliteBusyTotal: rows.reduce((sum, r) => sum + number(r.sqliteBusyCount), 0),
    httpMs: summary(rows.map(r => r.httpMs)),
    afterFinishTurnMs: summary(rows.map(r => r.postFinishTurnMs)),
    sqlMs: summary(rows.map(r => r.sqlMs)),
    measuredWorkMs: summary(rows.map(r => r.measuredWorkMs))
  })).sort((a, b) => b.requests - a.requests);
  const stages = [...spanGroups.entries()].map(([stage, rows]) => ({
    stage, runs: rows.length, failures: rows.filter(r => r.success === false).length,
    durationMs: summary(rows.map(r => r.durationMs)),
    sqlCount: summary(rows.map(r => r.sqlCount)),
    cpuUserMs: summary(rows.map(r => r.cpuUserMs))
  })).sort((a, b) => number(b.durationMs.max) - number(a.durationMs.max));
  const sharing = [...sharingGroups.entries()].map(([category, rows]) => ({
    category, runs: rows.length, failures: rows.filter(r => r.success === false).length,
    durationMs: summary(rows.map(r => r.durationMs)),
    sqlCount: summary(rows.map(r => r.sqlCount)),
    sourceTransactions: summary(rows.map(r => r.sourceTransactions)),
    projectionsExamined: summary(rows.map(r => r.projectionsExamined)),
    totalWrites: rows.reduce((sum, r) => sum + number(r.created) + number(r.updated) + number(r.removed), 0),
    sqliteBusyTotal: rows.reduce((sum, r) => sum + number(r.sqliteBusyCount), 0)
  })).sort((a, b) => number(b.durationMs.max) - number(a.durationMs.max));
  const topEventLoopBlocks = eventLoop.filter(r => number(r.maxMs) >= 500)
    .sort((a, b) => number(b.maxMs) - number(a.maxMs)).slice(0, 10)
    .map(r => ({ atUtc: r.at, maxMs: number(r.maxMs), backgroundSqlCount: number(r.backgroundSqlCount),
      backgroundSqlMs: number(r.backgroundSqlMs), cpuUserMs: number(r.cpuUserMs),
      cpuSystemMs: number(r.cpuSystemMs), gcTotalMs: number(r.gcTotalMs), gcMaxMs: number(r.gcMaxMs) }));
  console.log(JSON.stringify({ sinceUtc: since, sampledRequests: read, abortedRequests: aborted,
    duplicatePerfRecords: duplicates, filteredByDate, invalidPerfRecords: rejected,
    eventLoopSamples: eventLoop.length,
    eventLoopP99Ms: summary(eventLoop.map(r => r.p99Ms)),
    eventLoopMaximumMs: summary(eventLoop.map(r => r.maxMs)),
    backgroundSqlBusyTotal: eventLoop.reduce((sum, r) => sum + number(r.backgroundSqlBusyCount), 0),
    topEventLoopBlocks, sharing, stages, routes }, null, 2));
});
