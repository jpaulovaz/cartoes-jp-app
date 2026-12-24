'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const crypto=require('node:crypto');
const fs=require('node:fs');
const path=require('node:path');
const {createMariaDbInstancePairingService,WINDOW_MS,CHALLENGE_MS,proofMessage,originUrl}=require('../../src/services/mariadbInstancePairing.service');
const ADMIN={id:41,role:'admin'},OTHER={id:42,role:'user'};
function memoryDatabase() {
  const state={time:Date.parse('2026-12-24T12:00:00.000Z'),window:null,requests:new Map(),writes:[],audit:[]};
  let lock=Promise.resolve();
  function interfaceFor(s,transaction) {
    return {
      async queryOne(sql,params=[]) {
        s.audit.push(['read',sql]);
        if(sql.includes('UNIX_TIMESTAMP(NOW(6))')) return {now_ms:BigInt(s.time)};
        if(sql.includes('FROM app_instance_pairing_windows')) return s.window?{...s.window}:null;
        if(sql.includes('COUNT(*) AS total FROM app_instance_pairing_requests'))return {total:BigInt([...s.requests.values()].filter(r=>r.window_id===params[0]).length)};
        if(sql.includes('SELECT request_id FROM app_instance_pairing_requests'))return [...s.requests.values()].find(r=>r.window_id===params[0]&&
          ['challenge','pending','approved'].includes(r.state)&&r.expires_at_ms>params[1])||null;
        if(sql.includes('FROM app_instance_pairing_requests'))return s.requests.get(params[0])?{...s.requests.get(params[0])}:null;
        throw Error('TEST_UNEXPECTED_SELECT');
      },
      async queryAll(sql,params=[]) {
        s.audit.push(['read',sql]);
        if(!sql.includes('FROM app_instance_pairing_requests'))throw Error('TEST_UNEXPECTED_QUERYALL');
        return [...s.requests.values()].filter(r=>r.window_id===params[0]&&r.state==='pending'&&r.expires_at_ms>params[1]).map(r=>({...r}));
      },
      async execute(sql,params=[]) {
        if(!transaction)throw Error('TEST_ROOT_WRITE_NOT_ALLOWED');
        s.audit.push(['write',sql]);s.writes.push(sql);
        if(sql.includes('INSERT INTO app_instance_pairing_windows')){
          const [window_id,opened_by,opened_at_ms,expires_at_ms]=params;
          if(s.window)throw Error('TEST_DUPLICATE_SINGLETON');
          s.window={singleton_id:1,window_id,opened_by,opened_at_ms,expires_at_ms,state:'open'};
        } else if(sql.includes('UPDATE app_instance_pairing_windows')&&sql.includes("state='open'")) {
          const [window_id,opened_by,opened_at_ms,expires_at_ms]=params;
          s.window={singleton_id:1,window_id,opened_by,opened_at_ms,expires_at_ms,state:'open'};
        } else if(sql.includes('UPDATE app_instance_pairing_windows')&&sql.includes("state='closed'")) {
          if(!s.window)throw Error('TEST_NO_WINDOW');s.window.state='closed';s.window.expires_at_ms=params[0];
        } else if(sql.includes('INSERT INTO app_instance_pairing_requests')) {
          const [request_id,window_id,destination_origin,public_key_der_b64,key_fingerprint,challenge_hex,requested_at_ms,expires_at_ms]=params;
          s.requests.set(request_id,{request_id,window_id,destination_origin,public_key_der_b64,key_fingerprint,challenge_hex,
            requested_at_ms,expires_at_ms,proof_attempts:0,state:'challenge',decided_by:null,decided_at_ms:null});
        } else if(sql.includes('UPDATE app_instance_pairing_requests')&&sql.includes("state='revoked'")) {
          for(const r of s.requests.values())if(r.window_id===params[0]&&['challenge','pending','approved'].includes(r.state))r.state='revoked';
        } else if(sql.includes('UPDATE app_instance_pairing_requests')&&sql.includes('proof_attempts=proof_attempts+1')) {
          const r=s.requests.get(params[1]);r.proof_attempts++;if(r.proof_attempts>=params[0])r.state='rejected';
        } else if(sql.includes('UPDATE app_instance_pairing_requests')&&sql.includes('state=?,decided_by=?')) {
          const [newState,decided_by,decided_at_ms,request_id]=params;
          const r=s.requests.get(request_id);r.state=newState;r.decided_by=decided_by;r.decided_at_ms=decided_at_ms;
        } else if(sql.includes('UPDATE app_instance_pairing_requests')&&sql.includes("SET state='pending'")) {
          s.requests.get(params[0]).state='pending';
        } else throw Error('TEST_UNEXPECTED_WRITE');
        return {changes:1n};
      }
    };
  }
  const db={engine:'mariadb',capabilities:{asyncTransactions:true},
    queryOne(...a){return interfaceFor(state,false).queryOne(...a);},
    queryAll(...a){return interfaceFor(state,false).queryAll(...a);},
    async execute(){throw Error('TEST_ROOT_WRITE_NOT_ALLOWED');},
    async withTransaction(work){
      let release;const wait=lock;lock=new Promise(resolve=>release=resolve);await wait;
      const draft={...state,window:state.window?{...state.window}:null,
        requests:new Map([...state.requests].map(([k,v])=>[k,{...v}])),writes:[],audit:[]};
      try{
        const out=await work(interfaceFor(draft,true));
        state.window=draft.window;state.requests=draft.requests;
        state.writes.push(...draft.writes);state.audit.push(...draft.audit);
        return out;
      }finally{release();}
    }
  };
  return {db,state,advance:ms=>{state.time+=ms;},at:()=>state.time};
}
function newNode() {
  const {publicKey,privateKey}=crypto.generateKeyPairSync('ed25519');
  return {publicKeyDerBase64:publicKey.export({format:'der',type:'spki'}).toString('base64'),privateKey};
}
function signed(node,challenge,origin='https://node2.example.test') {
  const payload=proofMessage({request_id:challenge.requestId,window_id:challenge.windowId,
    challenge_hex:challenge.challenge,destination_origin:origin});
  return crypto.sign(null,payload,node.privateKey).toString('base64');
}
function serviceFixture(){const m=memoryDatabase();return {...m,svc:createMariaDbInstancePairingService({persistence:m.db})};}
test('M5-C: só MariaDB com transações assíncronas pode habilitar autorização',()=>{
  const fake=memoryDatabase().db;
  assert.throws(()=>createMariaDbInstancePairingService({persistence:{...fake,engine:'sqlite'}}),/M5C_MARIADB_ONLY/);
  assert.throws(()=>createMariaDbInstancePairingService({persistence:{...fake,withTransaction:undefined}}),/Transacoes assincronas indisponiveis/);
});
test('M5-C: 30 minutos exatos, sem extensão por reabertura, administração obrigatória',async()=>{
  const {svc,advance}=serviceFixture();
  assert.deepEqual(await svc.status(ADMIN),{open:false,expiresAtMs:null});
  await assert.rejects(svc.open(OTHER),/M5C_ADMIN_REQUIRED/);
  const opened=await svc.open(ADMIN);assert.equal(opened.expiresAtMs-Date.parse('2026-12-24T12:00:00Z'),WINDOW_MS);
  await assert.rejects(svc.open(ADMIN),/M5C_WINDOW_ALREADY_OPEN/);
  advance(WINDOW_MS-1);assert.equal((await svc.status(ADMIN)).open,true);
  advance(1);assert.equal((await svc.status(ADMIN)).open,false,'server clock shuts off without cron or UI');
  const reopened=await svc.open(ADMIN);assert.equal(reopened.expiresAtMs-Date.parse('2026-12-24T12:30:00Z'),WINDOW_MS);
  assert.equal((await svc.status(ADMIN)).open,true);
  assert.equal((await svc.close(ADMIN)).open,false);
  assert.equal((await svc.status(ADMIN)).open,false);
});
test('M5-C: concorrência de duas instâncias não abre duas janelas',async()=>{
  const {svc}=serviceFixture();
  const answers=await Promise.allSettled([svc.open(ADMIN),svc.open(ADMIN)]);
  assert.equal(answers.filter(a=>a.status==='fulfilled').length,1);
  assert.equal(answers.filter(a=>a.status==='rejected').length,1);
  assert.match(answers.find(a=>a.status==='rejected').reason.message,/M5C_WINDOW_ALREADY_OPEN/);
});
test('M5-C: URL estrita HTTPS e prova Ed25519 ligada ao destino',async()=>{
  const {svc}=serviceFixture();
  await assert.rejects(svc.beginChallenge({destinationOrigin:'https://node2.example.test',publicKeyDerBase64:newNode().publicKeyDerBase64}),/M5C_WINDOW_CLOSED/);
  await svc.open(ADMIN);
  const node=newNode();
  for(const invalid of ['http://node2.example.test','https://name:password@node2.example.test','https://node2.example.test/redirect',
    'https://node2.example.test/?token=x','https://node2.example.test/#fragment','https://node2.example.test\\evil']) {
    await assert.rejects(svc.beginChallenge({destinationOrigin:invalid,publicKeyDerBase64:node.publicKeyDerBase64}),/M5C_ORIGIN_INVALID/);
  }
  const challenge=await svc.beginChallenge({destinationOrigin:'https://node2.example.test',publicKeyDerBase64:node.publicKeyDerBase64});
  assert.equal(challenge.expiresAtMs-Date.parse('2026-12-24T12:00:00Z'),CHALLENGE_MS);
  await assert.rejects(svc.beginChallenge({destinationOrigin:'https://other.example.test',publicKeyDerBase64:newNode().publicKeyDerBase64}),/M5C_REQUEST_ALREADY_PENDING/);
  assert.deepEqual(await svc.proveChallenge({requestId:challenge.requestId,
    signatureBase64:signed(newNode(),challenge)}),{verified:false});
  assert.deepEqual(await svc.proveChallenge({requestId:challenge.requestId,
    signatureBase64:signed(node,challenge,'https://other.example.test')}),{verified:false});
  assert.deepEqual(await svc.proveChallenge({requestId:challenge.requestId,
    signatureBase64:signed(node,challenge)}),{verified:true});
  await assert.rejects(svc.proveChallenge({requestId:challenge.requestId,signatureBase64:signed(node,challenge)}),/M5C_REQUEST_INVALID/);
  const list=await svc.pending(ADMIN);
  assert.equal(list.length,1);assert.equal(list[0].destinationOrigin,'https://node2.example.test');
  assert.equal(list[0].requestId,challenge.requestId);
  assert.doesNotMatch(JSON.stringify(list),/challenge|public_key_der|privateKey|password/);
});
test('M5-C: admin logado não equivale a consentimento e pedido não é reutilizável',async()=>{
  const {svc,state}=serviceFixture();await svc.open(ADMIN);const node=newNode();
  const challenge=await svc.beginChallenge({destinationOrigin:'https://dest.example.test',publicKeyDerBase64:node.publicKeyDerBase64});
  assert.deepEqual(await svc.proveChallenge({requestId:challenge.requestId,signatureBase64:signed(node,challenge,'https://dest.example.test')}),{verified:true});
  await assert.rejects(svc.decide(OTHER,{requestId:challenge.requestId,decision:'approve',consent:'AUTORIZO_ESTE_SERVIDOR'}),/M5C_ADMIN_REQUIRED/);
  await assert.rejects(svc.decide(ADMIN,{requestId:challenge.requestId,decision:'approve'}),/M5C_CONSENT_REQUIRED/);
  assert.equal(state.requests.get(challenge.requestId).state,'pending');
  assert.deepEqual(await svc.decide(ADMIN,{requestId:challenge.requestId,decision:'approve',consent:'AUTORIZO_ESTE_SERVIDOR'}),
    {decision:'approved',requestId:challenge.requestId});
  await assert.rejects(svc.decide(ADMIN,{requestId:challenge.requestId,decision:'approve',consent:'AUTORIZO_ESTE_SERVIDOR'}),/M5C_REQUEST_INVALID/);
  await assert.rejects(svc.exchangeConfiguration(),/M5C_TRANSFER_NOT_IMPLEMENTED/);
  await assert.rejects(svc.completePairing(),/M5C_CUTOVER_NOT_IMPLEMENTED/);
  await svc.close(ADMIN);
  assert.equal(state.requests.get(challenge.requestId).state,'revoked');
});
test('M5-C: expiração da solicitação e 3 provas incorretas rejeitam acesso',async()=>{
  const f=serviceFixture();await f.svc.open(ADMIN);
  let node=newNode();let c=await f.svc.beginChallenge({destinationOrigin:'https://second.example.test',publicKeyDerBase64:node.publicKeyDerBase64});
  f.advance(CHALLENGE_MS);
  await assert.rejects(f.svc.proveChallenge({requestId:c.requestId,signatureBase64:signed(node,c,'https://second.example.test')}),/M5C_REQUEST_INVALID/);
  node=newNode();c=await f.svc.beginChallenge({destinationOrigin:'https://new.example.test',publicKeyDerBase64:node.publicKeyDerBase64});
  for(let i=0;i<3;i++)assert.deepEqual(await f.svc.proveChallenge({requestId:c.requestId,signatureBase64:signed(newNode(),c,'https://new.example.test')}),{verified:false});
  assert.equal(f.state.requests.get(c.requestId).state,'rejected');
  await assert.rejects(f.svc.proveChallenge({requestId:c.requestId,signatureBase64:signed(node,c,'https://new.example.test')}),/M5C_REQUEST_INVALID/);
});
test('M5-C: DDL somente para MariaDB novo, sem conexão externa ou exposição de segredo',()=>{
  const root=path.join(__dirname,'../..');
  const schema=fs.readFileSync(path.join(root,'docs/mariadb/M5C_PAIRING_TABLES_MANUAL.sql'),'utf8');
  const service=fs.readFileSync(path.join(root,'src/services/mariadbInstancePairing.service.js'),'utf8');
  assert.equal((schema.match(/^CREATE TABLE /gm)||[]).length,2);
  assert.match(schema,/app_instance_pairing_windows/);assert.match(schema,/app_instance_pairing_requests/);
  assert.match(schema,/CHECK \(singleton_id = 1\)/);
  assert.doesNotMatch(service,/fetch\(|https\.request\(|axios\(|process\.env|CREATE DATABASE|GRANT |CREATE USER|setInterval\(/);
  assert.match(service,/M5C_TRANSFER_NOT_IMPLEMENTED/);
  assert.match(service,/M5C_CUTOVER_NOT_IMPLEMENTED/);
});
