#!/usr/bin/env node
'use strict';
/**
 * E08-A: DATA-AWARE READ-ONLY SOURCE PREFLIGHT. NO ROWS, TOKENS OR FINANCIAL
 * VALUES WRITTEN TO REPORTS, LOGS OR EXTERNAL SYSTEMS. NO MARIADB CONNECTION.
 */
const fs=require('node:fs');
const path=require('node:path');
const {auditFile}=require('../src/persistence/mariadb/e08aReadiness');
const {validatePlan,referenceMatrix}=require('../src/persistence/mariadb/e07dMatrix');

function readArgs(args=process.argv.slice(2)) {
  if(args.length!==6||args[0]!=='--source'||args[2]!=='--plan'||args[4]!=='--output')
    throw new Error('E08A_USAGE: --source /absolute/data/app.db --plan /absolute/E07B_Planejamento_Readonly.json --output /private/absolute/dir');
  const [source,planPath,output]=[args[1],args[3],args[5]];
  if(![source,planPath,output].every(path.isAbsolute) || path.basename(planPath)!=='E07B_Planejamento_Readonly.json')
    throw new Error('E08A_PATH_INVALID');
  for(const p of [planPath,source]) {
    const st=fs.lstatSync(p);
    if(!st.isFile()||st.isSymbolicLink())throw new Error('E08A_INPUT_FILE_INVALID');
  }
  const plan=JSON.parse(fs.readFileSync(planPath,'utf8'));
  validatePlan(plan,referenceMatrix());
  return {source,plan,output};
}
function render(report) {
  return [
    '# E08-A — Compatibilidade dos dados da origem SQLite (somente leitura)', '',
    `**Resultado:** ${report.result}`, '',
    `Tabelas examinadas: ${report.totals.tables}; colunas: ${report.totals.columns}; registros: ${report.totals.rows}; campos verificados: ${report.totals.values_inspected}.`,
    '',`SQLite quick_check: ${report.checks.sqlite_quick_check}; violações FK: ${report.checks.foreign_key_violations}.`,
    '', '## Bloqueios de compatibilidade', '',
    ...(report.blockers.length?report.blockers.map(x=>'- '+x):['- Nenhuma incompatibilidade detectada no escopo dos campos avaliados.']),
    '', '| Tabela | Coluna | Tipo de problema | Ocorrências |','|---|---|---|---:|',
    ...(report.issues.length?report.issues.map(x=>`| ${x.table} | ${x.column} | ${x.code} | ${x.count} |`):['| - | - | - | 0 |']),
    '', 'Tabelas cujo número de registros difere do planejamento E07-B: '+(report.stale_plan_tables.join(', ')||'nenhuma')+'.',
    '', 'Tabelas sensíveis com conteúdo (nomes apenas): '+(report.sensitive_tables_with_rows.join(', ')||'nenhuma')+'.',
    '', '## Restrições de interpretação', '',
    ...report.remaining_gates.map(x=>'- '+x), '',
    '**O relatório NÃO contém valores, e-mails, senhas, tokens, IDs de registro, nomes de pessoas, BLOBs ou conteúdo financeiro.**',
    '**PASS não autoriza migração, mudança de motor ou corte.**',''
  ].join('\n');
}
function writePrivate(output,report,{projectRoot=path.resolve(__dirname,'..')}={}) {
  if (!path.isAbsolute(output)|| output===projectRoot || output.startsWith(projectRoot+path.sep))
    throw new Error('E08A_OUTPUT_MUST_BE_OUTSIDE_REPOSITORY');
  if(fs.existsSync(output)) {
    const st=fs.lstatSync(output);
    if(!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o077))
      throw new Error('E08A_OUTPUT_DIRECTORY_NOT_PRIVATE');
  } else {
    const parent=path.dirname(output);
    if(!fs.existsSync(parent)||fs.lstatSync(parent).isSymbolicLink())
      throw new Error('E08A_CREATE_PRIVATE_PARENT_FIRST');
    fs.mkdirSync(output,{mode:0o700});
  }
  for (const [name,text] of [
    ['E08A_Relatorio_Readonly.json',JSON.stringify(report,null,2)+'\n'],
    ['E08A_Resumo.md',render(report)]
  ]) {
    const file=path.join(output,name);
    const fd=fs.openSync(file,fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_WRONLY|fs.constants.O_NOFOLLOW,0o600);
    try {fs.writeFileSync(fd,text);}finally{fs.closeSync(fd);}
  }
}
function run(argv=process.argv.slice(2),output=console.log) {
  const {source,plan,output:dir}=readArgs(argv);
  const report=auditFile(source,plan);
  writePrivate(dir,report);
  output(`${report.result} tables=${report.totals.tables} rows=${report.totals.rows} values=${report.totals.values_inspected} issues=${report.issues.length} stalePlans=${report.stale_plan_tables.length} SQLiteReadOnly=1 MariaDBConnections=0 SQLWrites=0 DataExport=0`);
  output(`Reports: ${path.join(dir,'E08A_Relatorio_Readonly.json')} ; ${path.join(dir,'E08A_Resumo.md')}`);
  return report.blockers.length?3:0;
}
if(require.main===module) {
  try {process.exitCode=run();}
  catch(error) {
    // CLI errors must never expose database payloads or accidentally log path-like secrets.
    const message=String(error.message||'').split(/\s/)[0];
    console.error('E08A_FAIL', /^E08A_[A-Z0-9_]+/.test(message)?message:'READONLY_DIAGNOSTIC_FAILED');
    process.exitCode=2;
  }
}
module.exports={readArgs,render,writePrivate,run};
