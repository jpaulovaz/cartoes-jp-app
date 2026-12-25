'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const http = require('node:http');
let express, sessionModule, Passport, GoogleStrategy;
try {
  express = require('express');
  sessionModule = require('express-session');
  Passport = require('passport').Passport;
  GoogleStrategy = require('passport-google-oauth20').Strategy;
} catch (_) { /* Odroid/npm ci has the required HTTP dependencies. */ }
const {createMariaDbOperationalApp} = require('../../src/app/mariadbOperationalApp');
const {createMariaDbOperationalSessionsRepository} = require('../../src/repositories/mariadbOperationalSessions.repository');
const ROOT_ORIGIN='https://pay.example.test';
const SECRET='synthetic-session-secret-'.repeat(4);
const OAUTH={clientID:'lab-only-not-a-google-id',clientSecret:'lab-only-not-a-real-secret',
  callbackURL:ROOT_ORIGIN+'/auth/google/callback'};
const BASE={engine:'mariadb',capabilities:{asyncTransactions:true},withTransaction:async fn=>fn({})};
const FIXTURE={id:41,email:'synthetic@example.invalid',role:'admin',name:'Synthetic Test'};
class OfflineGoogleStrategy extends (GoogleStrategy || class {}) {
  constructor(opts, cb) {
    super(opts,cb);
    // Exercise Passport's real state:true session store and callback parsing,
    // but NEVER contact accounts.google.com or Google's token/profile API.
    this._oauth2.getOAuthAccessToken=(code,_params,done)=> {
      if(code!=='fixture-code') return done(new Error('M5F_TEST_CODE_INVALID'));
      done(null,'test-only-access-token','test-only-refresh-token',{});
    };
    this.userProfile=(_token,done)=>done(null,{
      provider:'google',id:'synthetic-google-41',displayName:'Synthetic Test',
      emails:[{value:FIXTURE.email}]
    });
  }
}
function fixtures(){
  const rows=new Map(); const updates=[];
  const persistence={...BASE,
    queryOne:async (_sql,params)=>rows.get(params[0])||null,
    queryAll:async()=>[],
    execute:async(sql,params)=>{
      if(sql.startsWith('INSERT INTO app_http_sessions'))
        rows.set(params[0],{session_json:params[1],expires_at_ms:BigInt(params[2])});
      else if(sql.startsWith('UPDATE app_http_sessions')){
        const row=rows.get(params[1]);if(row)row.expires_at_ms=BigInt(params[0]);
      } else if(sql.startsWith('DELETE FROM app_http_sessions WHERE sid_sha256'))rows.delete(params[0]);
      else throw Error('M5F_TEST_UNEXPECTED_SQL');
      updates.push(sql.split(' ',2).join(' '));
      return {changes:1n};
    }
  };
  const auth={
    findActiveUser:async id=>Number(id)===FIXTURE.id?FIXTURE:null,
    authenticateGoogle:async profile=>profile.id==='synthetic-google-41'?FIXTURE:null
  };
  const sharing=Object.fromEntries(['syncOne','syncInstallments','decideDuplicate','contest','respondContest'].map(k=>[k,async()=>{}]));
  const sharingView=Object.fromEntries(['eligible','outgoing','incoming','events'].map(k=>[k,async()=>[]]));
  const pluggy=Object.fromEntries(['items','item','accounts','transactions','bills','bankAccounts','bankTransactions','runs','dueCandidates','webhookEvents'].map(k=>[k,async()=>[]]));
  const injected={express,sessionModule,Passport,GoogleStrategy:OfflineGoogleStrategy,
    auth,sharing,sharingView,pluggy,
    cards:{getCardsPageAsync:async()=>({cards:[]})},
    finance:{monthView:async()=>({})}, purchases:{inspect:async()=>null},
    overview:{recentPurchases:async()=>[],notifications:async()=>[]}};
  const createNode=()=>createMariaDbOperationalApp({persistence,sessionSecret:SECRET,
    oauth:OAUTH,publicOrigin:ROOT_ORIGIN,trustedProxyIps:['127.0.0.1'],
    injected:{...injected,sessions:createMariaDbOperationalSessionsRepository({persistence})}}).app;
  return {createNode,rows,updates};
}
async function listen(app){return new Promise((resolve,reject)=>{
  const server=app.listen(0,'127.0.0.1',()=>resolve(server));server.once('error',reject);
});}
async function close(server){return new Promise((resolve)=>server.close(resolve));}
// Node's fetch/undici replaces a caller-provided Host with the loopback URL.
// The real application correctly rejects that mismatched public hostname (403).
// Use node:http to model the trusted TLS-terminating reverse proxy accurately:
// connect only to loopback, but preserve its canonical public Host header.
function request(server,pathname,cookie,publicHost='pay.example.test') {
  return new Promise((resolve,reject)=>{
    const req=http.request({
      hostname:'127.0.0.1',port:server.address().port,path:pathname,method:'GET',
      headers:{Host:publicHost,'X-Forwarded-Proto':'https',...(cookie?{Cookie:cookie}:{})}
    },response=>{
      response.resume();
      response.once('end',()=>resolve({
        status:response.statusCode,
        headers:{get(name){
          const value=response.headers[String(name).toLowerCase()];
          return Array.isArray(value)?value[0]:(value??null);
        }}
      }));
      response.once('error',reject);
    });
    req.setTimeout(5000,()=>req.destroy(new Error('M5F_HTTP_TIMEOUT')));
    req.once('error',reject);
    req.end();
  });
}
test('M5-F: cliente do ensaio preserva Host canonico e rejeita Host diferente',
  {timeout:6000},async()=>{
    const probe=http.createServer((req,res)=>{
      res.statusCode=req.headers.host==='pay.example.test' &&
        req.headers['x-forwarded-proto']==='https'?302:403;
      res.end();
    });
    await listen(probe);
    try {
      assert.equal((await request(probe,'/auth/google')).status,302);
      assert.equal((await request(probe,'/auth/google',null,'outro.example.test')).status,403);
    } finally { await close(probe); }
  });
test('M5-F: estado Google de um nó continua no callback do outro com mesma sessão',
  {skip:!(express&&sessionModule&&Passport&&GoogleStrategy),timeout:12000},async()=>{
    const {createNode,rows}=fixtures();
    const a=await listen(createNode()),b=await listen(createNode());
    try{
      const start=await request(a,'/auth/google');
      assert.equal(start.status,302);
      const location=new URL(start.headers.get('location'));
      assert.equal(location.hostname,'accounts.google.com');
      const state=location.searchParams.get('state');
      assert.ok(state&&state.length>=20);
      const fullCookie=start.headers.get('set-cookie');
      assert.match(fullCookie,/ap\.mariadb\.lab=/);
      assert.match(fullCookie,/Secure/);
      assert.match(fullCookie,/HttpOnly/);
      assert.match(fullCookie,/SameSite=Lax/);
      const cookie=fullCookie.split(';',1)[0];
      // Without the shared session cookie, the callback MUST fail.
      const noSession=await request(b,'/auth/google/callback?code=fixture-code&state='+encodeURIComponent(state));
      assert.equal(noSession.status,302);
      assert.equal(noSession.headers.get('location'),'/login?error=auth_failed');
      const callback=await request(b,'/auth/google/callback?code=fixture-code&state='+encodeURIComponent(state),cookie);
      assert.equal(callback.status,302);
      assert.equal(callback.headers.get('location'),'/');
      const payloads=[...rows.values()].map(row=>JSON.parse(row.session_json));
      assert.ok(payloads.some(data=>data.passport?.user===41));
      // State is single-use even when the session cookie remains valid.
      const replay=await request(a,'/auth/google/callback?code=fixture-code&state='+encodeURIComponent(state),cookie);
      assert.equal(replay.status,302);
      assert.equal(replay.headers.get('location'),'/login?error=auth_failed');
    } finally{await close(a);await close(b);}
});
test('M5-F: negar callback no host HTTPS errado antes da sessão',
  {skip:!(express&&sessionModule&&Passport&&GoogleStrategy),timeout:12000},async()=>{
    const {createNode}=fixtures();const a=await listen(createNode());
    try{
      const req=await request(a,'/auth/google',null,'outro.example.test');
      assert.equal(req.status,403);
      assert.equal(req.headers.get('set-cookie'),null);
    } finally{await close(a);}
});
