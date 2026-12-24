#!/usr/bin/env node
'use strict';
/** E08-B: Lab-only SQLite READ-ONLY driver-wire rehearsal. No MariaDB imports. */
const fs=require('node:fs');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const {assertSourcePath}=require('../src/persistence/mariadb/e08aReadiness');
const {validatePlan,referenceMatrix}=require('../src/persistence/mariadb/e07dMatrix');
const {scanReadOnly,validateBatchSize}=require('../src/persistence/mariadb/e08bTransfer');
function readArgs(args=process.argv.slice(2)){
  if(args.length!==6 && args.length!==8)throw new Error('E08B_USAGE');
  if(args[0]!=='--source'||args[2]!=='--plan'||args[4]!=='--output'||
     (args.length===8 && args[6]!=='--batch-size'))throw new Error('E08B_USAGE');
  const [source,planFile,output]=[args[1],args[3],args[5]];
  if(![source,planFile,output].every(path.isAbsolute)||path.basename(planFile)!=='E07B_Planejamento_Readonly.json')throw new Error('E08B_PATH_INVALID');
  if(args.length===8&&!/^(?:[1-9]|[1-9][0-9]|1[01][0-9]|12[0-8])$/.test(args[7]))throw new Error('E08B_INVALID_BATCH_SIZE');
  assertSourcePath(source);
  if(fs.lstatSync(planFile).isSymbolicLink()||!fs.lstatSync(planFile).isFile())throw new Error('E08B_PLAN_INVALID_FILE');
  const batchSize=validateBatchSize(args.length===8?Number(args[7]):48);
  const plan=JSON.parse(fs.readFileSync(planFile,'utf8'));
  validatePlan(plan,referenceMatrix());
  return {source,plan,output,batchSize};
}
function render(report){
  return ['# E08-B — Ensaio do transporte integral SQLite (somente leitura)','',
    `**Resultado:** ${report.result}`,'',
    `Tabelas: ${report.tables}; registros: ${report.rows}; campos: ${report.values}; lotes: ${report.batches}.`,
    '', 'O payload foi codificado/decodificado em memoria, sem arquivo de exportacao e sem MariaDB.',
    'O relatorio nao inclui nomes, IDs, valores, segredos, hashes, BLOBs nem conteudo financeiro.',
    'O teste NAO prova constraints de um destino, migracao efetiva, preparo de sessoes ou corte.',
    '**Este resultado nao autoriza escrever no MariaDB nem trocar o banco ativo.**',''].join('\n');
}
function writePrivate(output,report){
  // Share the proven private-file writer, but override the filenames below.
  const root=path.resolve(__dirname,'..');
  if(!path.isAbsolute(output)||output===root||output.startsWith(root+path.sep))throw new Error('E08B_OUTPUT_IN_REPOSITORY');
  const st=fs.lstatSync(output);
  if(!st.isDirectory()||st.isSymbolicLink()||(st.mode&0o077)!==0)throw new Error('E08B_OUTPUT_NOT_PRIVATE');
  const files=[['E08B_Resumo.md',render(report)],['E08B_Relatorio_Readonly.json',JSON.stringify(report,null,2)+'\n']];
  const created=[];
  try {for(const [name,content] of files){
    const p=path.join(output,name),fd=fs.openSync(p,fs.constants.O_CREAT|fs.constants.O_EXCL|fs.constants.O_WRONLY|fs.constants.O_NOFOLLOW,0o600);
    created.push(p);
    try{fs.writeFileSync(fd,content);}finally{fs.closeSync(fd);}
  }}catch(error){for(const p of created){try{fs.unlinkSync(p);}catch(_){}}throw error;}
}
function run(args=process.argv.slice(2),write=console.log){
  const {source,plan,output,batchSize}=readArgs(args);
  const db=new DatabaseSync(source,{readOnly:true});let report;
  try {report=scanReadOnly(db,plan,{batchSize});}
  finally {db.close();}
  writePrivate(output,report);
  write(`${report.result} tables=${report.tables} rows=${report.rows} values=${report.values} batches=${report.batches} SQLiteReadOnly=1 MariaDBConnections=0 SQLWrites=0 DataExport=0`);
  write(`Reports: ${path.join(output,'E08B_Resumo.md')} ; ${path.join(output,'E08B_Relatorio_Readonly.json')}`);
  return 0;
}
if(require.main===module){try{process.exitCode=run();}catch(e){
  const s=String(e?.message||'');
  console.error('E08B_FAIL',/^E08B_[A-Z0-9_]+/.test(s)?s.split(' ')[0]:'READONLY_TRANSPORT_FAILED');process.exitCode=2;
}}
module.exports={readArgs,writePrivate,render,run};
