'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const report = path.join(__dirname,'../../scripts/perf-report.js');
function execute(lines,args=[]) {
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'ap-perf-report-'));
  try {
    const log=path.join(dir,'diagnostic.txt');
    fs.writeFileSync(log,lines.map(x=>`2|acerttap | [ap-perf] ${JSON.stringify(x)}`).join('\n'));
    const proc=spawnSync(process.execPath,[report,...args,log],{encoding:'utf8'});
    return {proc,json:proc.status===0?JSON.parse(proc.stdout):null};
  } finally {fs.rmSync(dir,{recursive:true,force:true});}
}
const time='2027-01-01T17:30:00.000Z';

test('8.16.4: report separates global/targeted and attributes background SQL',()=>{
  const sharing={event:'sharing',at:time,requestId:null,mode:'global',origin:'recurrence.sweep',
    durationMs:6500,sqlCount:58000,sourceTransactions:1500,projectionsExamined:280,success:true};
  const result=execute([sharing,sharing,
    {event:'sharing',at:time,mode:'targeted',origin:'http.targeted',durationMs:1,sqlCount:23,sourceTransactions:1,projectionsExamined:1,success:true},
    {event:'work',at:time,stage:'recurrence.sweep',durationMs:6540,sqlCount:59000,success:true},
    {event:'eventloop',at:time,p99Ms:22,maxMs:6580,cpuUserMs:6122,backgroundSqlCount:58000,backgroundSqlMs:2100,gcTotalMs:10,gcMaxMs:7}
  ]);
  assert.equal(result.proc.status,0,result.proc.stderr);
  assert.equal(result.json.duplicatePerfRecords,1);
  assert.equal(result.json.sharing.length,2);
  const global=result.json.sharing.find(x=>x.category==='global / recurrence.sweep');
  assert.equal(global.runs,1);assert.equal(global.sqlCount.max,58000);
  assert.equal(global.sourceTransactions.max,1500);
  assert.equal(global.projectionsExamined.max,280);
  assert.equal(result.json.topEventLoopBlocks[0].backgroundSqlCount,58000);
  assert.equal(result.json.stages[0].stage,'recurrence.sweep');
});

test('8.16.4: report supports UTC --since to exclude old PM2 lines',()=>{
  const result=execute([
    {event:'http',at:'2027-01-01T14:32:00.000Z',method:'POST',route:'month',httpMs:12000},
    {event:'http',at:'2027-01-01T15:40:00.000Z',method:'POST',route:'month',httpMs:18}
  ],['--since=2027-01-01T15:00:00Z']);
  assert.equal(result.json.sampledRequests,1);
  assert.equal(result.json.filteredByDate,1);
  assert.equal(result.json.routes[0].httpMs.max,18);
});

test('8.16.4: invalid date is rejected and no source log payload is printed',()=>{
  const result=execute([{event:'http',at:time,method:'POST',route:'month',httpMs:12}],['--since=not-a-date']);
  assert.equal(result.proc.status,2);
  assert.equal(result.proc.stdout,'');
});
