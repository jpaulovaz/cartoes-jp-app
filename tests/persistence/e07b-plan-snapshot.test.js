'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const suite=path.join(__dirname,'e07b_planning_snapshot_cases.py');
const run=spawnSync('python3',[suite],{
  encoding:'utf8',timeout:45000,env:{...process.env,PYTHONDONTWRITEBYTECODE:'1'}
});
let results=[];
try {
  assert.equal(run.error,undefined,String(run.error));
  const parsed=JSON.parse(run.stdout.trim());
  assert.equal(parsed.total,15);
  assert.equal(parsed.cases.length,15);
  results=parsed.cases;
} catch(err) {
  test('E07-B Python synthetic fixture runner',()=>{throw new Error(`${err.message}\n${run.stderr}\n${run.stdout}`)});
}
for(const result of results) {
  test('E07-B: '+result.name,()=>assert.equal(result.passed,true,result.error));
}
