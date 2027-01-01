'use strict';
// Parses [ap-perf] records only. No access to the application DB or HTTP endpoints.
const fs=require('node:fs');
const input=process.argv[2];
if (input && (!fs.existsSync(input) || !fs.statSync(input).isFile())) {
  console.error('Arquivo de log não encontrado. Uso: node scripts/perf-report.js <logs.txt>');
  process.exit(2);
}
const source=input?fs.createReadStream(input,{encoding:'utf8'}):process.stdin;
source.setEncoding('utf8');
let buffer='';
const requests=new Map(), events=[];
let read=0,rejected=0,aborted=0;
const pick=(values,p)=>values.length ? values[Math.max(0,Math.ceil(values.length*p/100)-1)] : null;
function summary(values) {
  const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b);
  if(!sorted.length)return {count:0};
  return {count:sorted.length,p50:pick(sorted,50),p95:pick(sorted,95),p99:pick(sorted,99),max:sorted.at(-1)};
}
function parseLine(line) {
  const index=line.indexOf('[ap-perf] ');
  if(index<0)return;
  try {
    const record=JSON.parse(line.slice(index+'[ap-perf] '.length));
    if(record.event==='http' && typeof record.route==='string' && typeof record.httpMs==='number') {
      const group=record.method+' '+record.route;
      if(!requests.has(group)) requests.set(group,[]);
      requests.get(group).push(record);
      read++;
    } else if(record.event==='eventloop') events.push(record);
    else if(record.event==='http_abort') aborted++;
  } catch (_) {rejected++;}
}
source.on('data',chunk=>{
  buffer+=chunk;
  let pos;
  while((pos=buffer.indexOf('\n'))!==-1){parseLine(buffer.slice(0,pos));buffer=buffer.slice(pos+1)}
});
source.on('end',()=>{
  if(buffer)parseLine(buffer);
  const groups=Array.from(requests.entries()).map(([route,rows])=>({
    route,requests:rows.length,sqliteBusyTotal:rows.reduce((sum,x)=>sum+Number(x.sqliteBusyCount||0),0),
    httpMs:summary(rows.map(x=>x.httpMs)),
    afterFinishTurnMs:summary(rows.map(x=>x.postFinishTurnMs)),
    sqlMs:summary(rows.map(x=>x.sqlMs)),
    measuredWorkMs:summary(rows.map(x=>x.measuredWorkMs))
  })).sort((a,b)=>b.requests-a.requests);
  console.log(JSON.stringify({sampledRequests:read,abortedRequests:aborted,invalidPerfRecords:rejected,
    eventLoopSamples:events.length,eventLoopP99Ms:summary(events.map(x=>x.p99Ms)),
    backgroundSqlBusyTotal:events.reduce((sum,x)=>sum+Number(x.backgroundSqlBusyCount||0),0),
    routes:groups},null,2));
});
