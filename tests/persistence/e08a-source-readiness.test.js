'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
const {DatabaseSync}=require('node:sqlite');
const src=require('../../src/persistence/mariadb/e08aReadiness');
const cli=require('../../scripts/mariadb-e08a-source-readiness');
const snapshot=require('../../src/persistence/mariadb/schema-snapshot.json');

const newCol=(name,declared_type,rest={})=>({name,declared_type,not_null:false,pk_order:0,has_default:false,...rest});
function fixtureSpec(){
  const users={name:'users',auto_increment:true,indexes:[],foreign_keys:[],columns:[
    newCol('id','INTEGER',{pk_order:1}),newCol('email','TEXT',{not_null:true}),
    newCol('created_at','TEXT')]};
  const transactions={name:'transactions',auto_increment:true,indexes:[{name:'idx_desc',keys:[{column:'description'}]}],
    foreign_keys:[{id:0,seq:0,table:'users',from:'user_id',to:'id',on_update:'NO ACTION',on_delete:'NO ACTION',match:'NONE'}],
    columns:[newCol('id','INTEGER',{pk_order:1}),newCol('user_id','INTEGER',{not_null:true}),
      newCol('description','TEXT'),newCol('amount_cents','INTEGER',{not_null:true}),
      newCol('raw_json','TEXT'),newCol('body','BLOB'),newCol('score','REAL')]};
  return src.candidateColumns({tables:[users,transactions]},{strict:false});
}
function fixtureDb(){
  const db=new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON; CREATE TABLE users (id INTEGER PRIMARY KEY,email TEXT NOT NULL,created_at TEXT);'+
    'CREATE TABLE transactions (id INTEGER PRIMARY KEY,user_id INTEGER NOT NULL,description TEXT,amount_cents INTEGER NOT NULL,raw_json TEXT,body BLOB,score REAL,FOREIGN KEY(user_id) REFERENCES users(id))');
  db.prepare('INSERT INTO users(id,email,created_at) VALUES (?,?,?)')
    .run(9007199254741012n,'e08a@example.invalid','2026-12-23');
  db.prepare('INSERT INTO transactions(id,user_id,description,amount_cents,raw_json,body,score) VALUES(?,?,?,?,?,?,?)')
    .run(9007199254741022n,9007199254741012n,'Café 🙂',-12n,'{"synthetic":true}',Buffer.from([0,255]),0.4);
  return db;
}
function fixturePlan(){return new Map([['users',1],['transactions',1]]);}
function runFixture(db){return src.auditConnection(db,fixtureSpec(),fixturePlan());}

test('E08-A: mapa de tipos completo deriva dos 93 modelos e E04-A sem drift',()=>{
  const matrix=src.candidateColumns();
  assert.equal(matrix.size,93);
  assert.equal([...matrix.values()].reduce((n,t)=>n+t.cols.size,0),1016);
  assert.equal(matrix.get('allocations').cols.get('share_cents').target.kind,'BIGINT');
  assert.equal(matrix.get('pluggy_institution_logo_cache').cols.get('body').target.kind,'MEDIUMBLOB');
  assert.equal(matrix.get('users').cols.get('email').target.kind,'VARCHAR');
  assert.equal(snapshot.triggers_not_converted.length,3);
});
test('E08-A: jamais converte centavos em Number, nem trunca BigInt',()=>{
  const db=fixtureDb();try {
    const result=runFixture(db);assert.equal(result.result,'E08A_SOURCE_PAYLOAD_PASS');
    assert.equal(result.totals.tables,2);assert.equal(result.totals.rows,2);
    assert.equal(result.totals.values_inspected,10);
    assert.equal(result.no_sql_writes,true);assert.equal(result.migration_permitted,false);
  }finally{db.close();}
});
test('E08-A: Unicode em VARCHAR usa limite de caracteres (codepoints)',()=>{
  const c={target:{kind:'VARCHAR',maxChars:1}};
  assert.equal(src.probeValue(c,'🙂'),null);
  assert.equal(src.probeValue(c,'🙂x'),'VARCHAR_CHAR_LIMIT');
  assert.equal(src.probeValue(c,'x'.repeat(191)), 'VARCHAR_CHAR_LIMIT');
});
test('E08-A: impede valor TEXT maior que teto de bytes sem expor texto',()=>{
  const c={target:{kind:'TEXT',maxBytes:4}};
  assert.equal(src.probeValue(c,'éé'),null);
  assert.equal(src.probeValue(c,'ééé'),'TEXT_BYTE_LIMIT');
});
test('E08-A: valida tipos sem coagir TEXT->INTEGER, NULL e BLOB',()=>{
  assert.equal(src.probeValue({notNull:true,pkOrder:0,target:{kind:'BIGINT'}},'123'),'TYPE_MISMATCH');
  assert.equal(src.probeValue({notNull:true,pkOrder:0,target:{kind:'BIGINT'}},null),'NOT_NULL_VIOLATION');
  assert.equal(src.probeValue({notNull:false,pkOrder:0,target:{kind:'BIGINT'}},null),null);
  assert.equal(src.probeValue({target:{kind:'MEDIUMBLOB',maxBytes:2}},Buffer.from([0,2,3])),'MEDIUMBLOB_BYTE_LIMIT');
  assert.equal(src.probeValue({target:{kind:'MEDIUMBLOB',maxBytes:20}},Buffer.from([0,255])),null);
  assert.equal(src.probeValue({target:{kind:'MEDIUMTEXT',maxBytes:2}},'🙂'),'MEDIUMTEXT_BYTE_LIMIT');
  assert.equal(src.probeValue({target:{kind:'DOUBLE'}},Infinity),'NONFINITE_REAL');
});
test('E08-A: detecta divergência de payload na origem sem mostrar registros',()=>{
  const db=fixtureDb();try {
    db.exec('PRAGMA foreign_keys=ON');
    db.prepare('UPDATE transactions SET description=? WHERE id=?').run('x'.repeat(192),9007199254741022n);
    const result=runFixture(db);
    assert.equal(result.result,'E08A_SOURCE_PAYLOAD_BLOCKED');
    assert.ok(result.issues.some(x=>x.table==='transactions'&&x.column==='description'&&x.code==='VARCHAR_CHAR_LIMIT'&&x.count===1));
    assert.equal(JSON.stringify(result).includes('x'.repeat(20)),false);
    assert.equal(JSON.stringify(result).includes('Café'),false);
    assert.equal(JSON.stringify(result).includes('900719'),false);
  }finally{db.close();}
});
test('E08-A: plano E07-B desatualizado bloqueia sem alterar SQLite',()=>{
  const db=fixtureDb();try {
    const p=new Map([['users',1],['transactions',2]]);
    const result=src.auditConnection(db,fixtureSpec(),p);
    assert.deepEqual(result.stale_plan_tables,['transactions']);
    assert.equal(result.result,'E08A_SOURCE_PAYLOAD_BLOCKED');
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM transactions').get().n,1);
  }finally{db.close();}
});
test('E08-A: schema SQLite divergente falha antes de processar payload',()=>{
  const db=fixtureDb();try {
    db.exec('ALTER TABLE transactions ADD COLUMN new_field TEXT');
    assert.throws(()=>runFixture(db),/E08A_SOURCE_COLUMN_SCHEMA_DRIFT/);
  }finally{db.close();}
});
test('E08-A: ausência de trigger obrigatório falha fechada',()=>{
  const db=fixtureDb();try {
    assert.throws(()=>src.auditConnection(db,fixtureSpec(),fixturePlan(),{expectedTriggers:['must_exist']}),/E08A_TRIGGER_SET_DRIFT/);
  }finally{db.close();}
});
test('E08-A: não confunde usuários nem relata dados pessoais por tabela',()=>{
  const db=fixtureDb();try {
    const report=runFixture(db);
    assert.deepEqual(report.sensitive_tables_with_rows,['users']);
    assert.equal(report.issues.length,0);
    assert.equal(cli.render(report).includes('e08a@example.invalid'),false);
    assert.equal(cli.render(report).includes('Café'),false);
  }finally{db.close();}
});
test('E08-A: CLI recusa execução sem caminhos, --apply e nomes arbitrários',()=>{
  for(const args of [[],['--apply'],['--source','/tmp/test.db','--plan','/tmp/test.json','--output','/tmp/out']]) {
    assert.throws(()=>cli.readArgs(args),/E08A_/);
  }
});
test('E08-A: rejeita source SQLite que é symlink, fonte não existente e caminho não explícito',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'e08a-source-'));
  try {
    const dir=path.join(root,'data');fs.mkdirSync(dir);
    const file=path.join(dir,'app.db');fs.writeFileSync(file,'SQLite placeholder');
    const symlink=path.join(root,'elsewhere');fs.symlinkSync(file,symlink);
    assert.throws(()=>src.assertSourcePath(symlink),/E08A_SOURCE/);
    assert.throws(()=>src.assertSourcePath('/tmp/nope.db'),/E08A_SOURCE/);
    assert.doesNotThrow(()=>src.assertSourcePath(file));
  }finally{fs.rmSync(root,{recursive:true,force:true});}
});
test('E08-A: relatórios privados 0600 sem qualquer valor de registro',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'e08a-report-'));
  const db=fixtureDb();try {
    const report=runFixture(db);const dir=path.join(root,'e08a');cli.writePrivate(dir,report);
    assert.equal(fs.statSync(dir).mode&0o777,0o700);
    for (const name of ['E08A_Resumo.md','E08A_Relatorio_Readonly.json']) {
      const file=path.join(dir,name),contents=fs.readFileSync(file,'utf8');
      assert.equal(fs.statSync(file).mode&0o777,0o600);
      assert.equal(contents.includes('e08a@example.invalid'),false);
      assert.equal(contents.includes('Café'),false);
      assert.equal(contents.includes('900719925474'),false);
    }
    assert.throws(()=>cli.writePrivate(dir,report),/EEXIST/);
  }finally{db.close();fs.rmSync(root,{recursive:true,force:true});}
});
test('E08-A: output dentro do repositório é recusado',()=>{
  const root=path.resolve(__dirname,'../..');
  const db=fixtureDb();try {
    assert.throws(()=>cli.writePrivate(path.join(root,'e08a-report'),runFixture(db)),/E08A_OUTPUT_MUST_BE_OUTSIDE_REPOSITORY/);
  }finally{db.close();}
});
test('E08-A: exige diretório 0700 e recusa links simbólicos',()=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),'e08a-priv-'));
  const db=fixtureDb();try {
    const report=runFixture(db),dir=path.join(root,'public');fs.mkdirSync(dir,{mode:0o755});
    assert.throws(()=>cli.writePrivate(dir,report),/E08A_OUTPUT_DIRECTORY_NOT_PRIVATE/);
    const link=path.join(root,'link');fs.symlinkSync(dir,link);
    assert.throws(()=>cli.writePrivate(link,report),/E08A_OUTPUT_DIRECTORY_NOT_PRIVATE/);
  }finally{db.close();fs.rmSync(root,{recursive:true,force:true});}
});
test('E08-A: interface de diagnóstico não abre MariaDB nem altera runtime',()=>{
  const s=fs.readFileSync(require.resolve('../../scripts/mariadb-e08a-source-readiness'),'utf8');
  assert.doesNotMatch(s,/createPool|ACERTTAPAY_E05B_PASSWORD|ACERTTAPAY_DB_ENGINE|--execute|--migrate|--force/);
  const core=fs.readFileSync(require.resolve('../../src/persistence/mariadb/e08aReadiness'),'utf8');
  assert.match(core,/readOnly:true/);
  assert.match(core,/PRAGMA query_only=ON/);
  assert.doesNotMatch(core,/\b(?:INSERT INTO|DELETE FROM|UPDATE\s+\w+\s+SET|CREATE TABLE|DROP TABLE|COMMIT)\b/i);
});

test('E08-A: percorre todas 93 tabelas / 1016 colunas / 85 FKs numa origem sintética vazia',()=>{
  const db=new DatabaseSync(':memory:');
  const quote=n=>'"'+n+'"';
  try {
    db.exec('PRAGMA foreign_keys=OFF');
    for (const table of snapshot.tables) {
      const pks=table.columns.filter(c=>c.pk_order>0).sort((a,b)=>a.pk_order-b.pk_order);
      const inlinePk=pks.length===1 && pks[0].declared_type==='INTEGER';
      const cols=table.columns.map(c=>{
        let sql=quote(c.name)+' '+c.declared_type;
        if (c.not_null)sql+=' NOT NULL';
        if (inlinePk && pks[0].name===c.name)sql+=' PRIMARY KEY';
        if (c.has_default)sql+=' DEFAULT '+c.default_sql;
        return sql;
      });
      if(!inlinePk)cols.push('PRIMARY KEY ('+pks.map(c=>quote(c.name)).join(',')+')');
      const fks=new Map();
      for(const fk of table.foreign_keys||[]) {
        if(!fks.has(fk.id))fks.set(fk.id,[]);
        fks.get(fk.id).push(fk);
      }
      for(const rows of fks.values()) {
        rows.sort((a,b)=>a.seq-b.seq);
        cols.push('FOREIGN KEY ('+rows.map(x=>quote(x.from)).join(',')+') REFERENCES '+quote(rows[0].table)+' ('+rows.map(x=>quote(x.to)).join(',')+')');
      }
      db.exec('CREATE TABLE '+quote(table.name)+' ('+cols.join(',')+')');
    }
    for(const [table,trigger] of [['cards',snapshot.triggers_not_converted[0]],
      ['transactions',snapshot.triggers_not_converted[1]],['transactions',snapshot.triggers_not_converted[2]]]) {
      db.exec('CREATE TRIGGER '+quote(trigger)+' BEFORE DELETE ON '+quote(table)+' BEGIN SELECT 1; END');
    }
    const specs=src.candidateColumns();
    const expected=new Map(snapshot.tables.map(t=>[t.name,0]));
    const report=src.auditConnection(db,specs,expected,{expectedTriggers:snapshot.triggers_not_converted});
    assert.equal(report.result,'E08A_SOURCE_PAYLOAD_PASS');
    assert.deepEqual(report.totals,{tables:93,columns:1016,rows:0,values_inspected:0});
    assert.equal(report.checks.foreign_key_violations,0);
  }finally{db.close();}
});
