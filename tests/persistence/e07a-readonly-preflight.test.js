'use strict';
// Run the Python stdlib SQLite test cases once; register each outcome as a Node test.
const test=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {spawnSync}=require('node:child_process');
const suite=path.join(__dirname,'e07a_readonly_cases.py');
const run=spawnSync('python3',[suite],{encoding:'utf8',timeout:45000});
let results=[];
try {
  assert.equal(run.error,undefined,String(run.error));
  const parsed=JSON.parse(run.stdout.trim());
  results=parsed.cases;
  assert.equal(results.length,13);
} catch(err) {
  test('E07-A Python fixture runner starts and parses',()=>{throw new Error(`${err.message}\n${run.stderr}\n${run.stdout}`)});
}
for(const result of results) {
  test('E07-A: '+result.name,()=>assert.equal(result.passed,true,result.error));
}
