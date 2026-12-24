'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const ROOT = path.resolve(__dirname, '..', '..');
const FLAG = 'ACERTTAPAY_MAINTENANCE_MODE';
const CONTROL = 'ACERTTAPAY_MAINTENANCE_CONTROL_FILE';
const goodPayload = JSON.stringify({ enabled: true, mode: 'prebootstrap', version: 1 });

function tempSpace() {
  const directory = fs.mkdtempSync(path.join(os.tmpdir(), 'acerttapay-e08d-'));
  fs.chmodSync(directory, 0o700);
  return {
    directory,
    file: path.join(directory, 'control.json'),
    cleanup: () => fs.rmSync(directory, { recursive: true, force: true })
  };
}
function writeControl(s, body = goodPayload) {
  fs.writeFileSync(s.file, body, { mode: 0o600 });
  fs.chmodSync(s.file, 0o600);
}
function run(script, env = {}, timeout = 10000) {
  return spawnSync(process.execPath, ['-e', script], {
    cwd: ROOT,
    encoding: 'utf8',
    timeout,
    env: { ...process.env, [FLAG]: '', [CONTROL]: '', ...env }
  });
}
const modeProbe = `const m=require('./src/bootstrap/maintenanceMode').getMaintenanceStartup(); console.log(JSON.stringify(m));`;
const serverPrelude = `const Module=require('node:module');const oldLoad=Module._load;Module._load=function(id,parent,main){if(id==='dotenv')return {config:()=>({})};return oldLoad.apply(this,arguments);};`;
const appProbe = serverPrelude + `const app=require('./server'); app.createApp();`;
function blocked(env, code, script = appProbe) {
  const result = run(script, env);
  assert.notEqual(result.status, 0, 'must reject invalid configuration');
  assert.match(result.stderr, new RegExp(code));
  return result;
}
function activeEnv(s) { return { [FLAG]: 'prebootstrap', [CONTROL]: s.file }; }

test('E08-D: maintenance disabled by default (no files accessed)', () => {
  const res = run(modeProbe);
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /"enabled":false/);
});
test('E08-D: explicit off is safe without control file', () => {
  const res = run(modeProbe, { [FLAG]: 'off' });
  assert.equal(res.status, 0, res.stderr);
  assert.match(res.stdout, /"enabled":false/);
});
test('E08-D: rejects unknown mode, boolean-like mode and orphaned control', () => {
  for (const mode of ['true', '1', 'maintenance', 'PREBOOTSTRAP']) {
    blocked({ [FLAG]: mode }, 'E08D_MAINTENANCE_INVALID_CONFIG', modeProbe);
  }
  blocked({ [CONTROL]: '/tmp/unused-control.json' }, 'E08D_MAINTENANCE_INVALID_CONFIG', modeProbe);
  blocked({ [FLAG]: 'off', [CONTROL]: '/tmp/unused-control.json' }, 'E08D_MAINTENANCE_INVALID_CONFIG', modeProbe);
});
test('E08-D: activation requires a control file and a stable absolute path outside project', () => {
  blocked({ [FLAG]: 'prebootstrap' }, 'E08D_MAINTENANCE_INVALID_CONFIG', modeProbe);
  blocked({ [FLAG]: 'prebootstrap', [CONTROL]: 'control.json' }, 'E08D_CONTROL_PATH_INVALID', modeProbe);
  blocked({ [FLAG]: 'prebootstrap', [CONTROL]: path.join(ROOT, 'docs', 'control.json') }, 'E08D_CONTROL_PATH_INVALID', modeProbe);
});
test('E08-D: valid external 0600 control activates without opening application modules', () => {
  const s = tempSpace();
  try {
    writeControl(s);
    const result = run(modeProbe, activeEnv(s));
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /"enabled":true/);
  } finally { s.cleanup(); }
});
test('E08-D: refuses missing file and directory pretending to be file', () => {
  const s = tempSpace();
  try {
    blocked(activeEnv(s), 'E08D_CONTROL_FILE_UNSAFE', modeProbe);
    fs.mkdirSync(s.file, { mode: 0o700 });
    blocked(activeEnv(s), 'E08D_CONTROL_FILE_UNSAFE', modeProbe);
  } finally { s.cleanup(); }
});
test('E08-D: rejects file that is readable or writable by group/others', () => {
  const s = tempSpace();
  try {
    writeControl(s);
    for (const mode of [0o644, 0o666, 0o660, 0o400]) {
      fs.chmodSync(s.file, mode);
      blocked(activeEnv(s), 'E08D_CONTROL_FILE_UNSAFE', modeProbe);
    }
  } finally { s.cleanup(); }
});
test('E08-D: rejects writable directory even when file itself is protected', () => {
  const s = tempSpace();
  try {
    writeControl(s);
    fs.chmodSync(s.directory, 0o777);
    blocked(activeEnv(s), 'E08D_CONTROL_DIRECTORY_UNSAFE', modeProbe);
  } finally { s.cleanup(); }
});
test('E08-D: rejects symlink file and symlink parent directory', () => {
  const s = tempSpace();
  try {
    const realFile = path.join(s.directory, 'real-control.json');
    fs.writeFileSync(realFile, goodPayload, { mode: 0o600 });
    fs.symlinkSync(realFile, s.file);
    blocked(activeEnv(s), 'E08D_CONTROL_FILE_UNSAFE', modeProbe);
    const link = path.join(s.directory, 'dir-link');
    fs.symlinkSync(s.directory, link);
    blocked({ [FLAG]: 'prebootstrap', [CONTROL]: path.join(link, 'real-control.json') }, 'E08D_CONTROL_DIRECTORY_UNSAFE', modeProbe);
  } finally { s.cleanup(); }
});
test('E08-D: rejects hardlinked control (multiple names)', () => {
  const s = tempSpace();
  try {
    writeControl(s);
    fs.linkSync(s.file, path.join(s.directory, 'other'));
    blocked(activeEnv(s), 'E08D_CONTROL_FILE_UNSAFE', modeProbe);
  } finally { s.cleanup(); }
});
test('E08-D: rejects empty and oversized file', () => {
  const s = tempSpace();
  try {
    writeControl(s, '');
    blocked(activeEnv(s), 'E08D_CONTROL_FILE_UNSAFE', modeProbe);
    writeControl(s, 'x'.repeat(1025));
    blocked(activeEnv(s), 'E08D_CONTROL_FILE_UNSAFE', modeProbe);
  } finally { s.cleanup(); }
});
test('E08-D: rejects invalid JSON', () => {
  const s = tempSpace();
  try {
    writeControl(s, '{\"enabled\":true');
    blocked(activeEnv(s), 'E08D_CONTROL_PAYLOAD_INVALID', modeProbe);
  } finally { s.cleanup(); }
});
test('E08-D: rejects incorrect payload semantics and unexpected keys', () => {
  const s = tempSpace();
  try {
    for (const body of [
      '{}', 'null', '[]',
      JSON.stringify({ enabled: false, mode: 'prebootstrap', version: 1 }),
      JSON.stringify({ enabled: true, mode: 'cutover', version: 1 }),
      JSON.stringify({ enabled: true, mode: 'prebootstrap', version: 2 }),
      JSON.stringify({ enabled: true, mode: 'prebootstrap', version: 1, performMigration: true })
    ]) {
      writeControl(s, body);
      blocked(activeEnv(s), 'E08D_CONTROL_PAYLOAD_INVALID', modeProbe);
    }
  } finally { s.cleanup(); }
});
test('E08-D: in active mode, direct database bootstrap is denied before migrations', () => {
  const s = tempSpace();
  try {
    writeControl(s);
    const dbFile = path.join(s.directory, 'must-not-exist.db');
    const code = `require('./src/bootstrap/databaseBootstrap').bootstrapDatabase();`;
    blocked({ ...activeEnv(s), ORGANIZAPAY_DB_PATH: dbFile }, 'E08D_DATABASE_BOOTSTRAP_DISABLED', code);
    assert.equal(fs.existsSync(dbFile), false);
  } finally { s.cleanup(); }
});
test('E08-D: active entrypoint refuses explicit scheduler start without runtime import', () => {
  const s = tempSpace();
  try {
    writeControl(s);
    const code = serverPrelude + `const app=require('./server');app.startSchedulers();`;
    blocked(activeEnv(s), 'E08D_SCHEDULERS_DISABLED', code);
  } finally { s.cleanup(); }
});
test('E08-D: active entrypoint can be required without importing runtime, SQLite, sessions or migrations', () => {
  const s = tempSpace();
  try {
    writeControl(s);
    const code = serverPrelude + `const app=require('./server');const handler=app.createApp();
      if(typeof handler!=='function')throw Error('E08D_NO_HANDLER');
      const forbidden=Object.keys(require.cache).filter(x=>/server\\.runtime\\.js$|[\\/]src[\\/]db\\.js$|[\\/]scripts[\\/]migrate\\.js$|[\\/]src[\\/]app[\\/]sessionStore\\.js$/.test(x));
      if(forbidden.length)throw Error('E08D_IMPORTED_DATABASE_RUNTIME');
      console.log('E08D_NO_DB_IMPORTS_PASS');`;
    const result = run(code, activeEnv(s));
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /E08D_NO_DB_IMPORTS_PASS/);
  } finally { s.cleanup(); }
});
test('E08-D: maintenance HTTP returns 503 for GET, POST, HEAD, webhook and readiness', () => {
  const s = tempSpace();
  try {
    writeControl(s);
    const dbFile = path.join(s.directory, 'must-not-exist.db');
    const sessions = path.join(s.directory, 'sessions-must-not-exist.sqlite');
    const code = serverPrelude + `const http=require('node:http'),assert=require('node:assert/strict');
      const app=require('./server');let srv;
      const routes=[['GET','/'],['GET','/detalhamento'],['GET','/health'],['POST','/month'],['POST','/pluggy/webhook'],['OPTIONS','/login'],['HEAD','/api/test']];
      function send(method,route){return new Promise((resolve,reject)=>{
        const req=http.request({host:'127.0.0.1',port:srv.address().port,method,path:route},r=>{
          const bufs=[];r.on('data',c=>bufs.push(c));r.on('end',()=>resolve({status:r.statusCode,headers:r.headers,body:Buffer.concat(bufs).toString()}));
        });req.on('error',reject);req.end(method==='POST'?'something':'');
      });}
      srv=app.startServer({port:0,host:'127.0.0.1',onListen:async()=>{
        try {for(const [method,route] of routes){const r=await send(method,route);
            assert.equal(r.status,503,method+' '+route);
            assert.equal(r.headers['retry-after'],'120');
            assert.match(r.headers['cache-control'],/no-store/);
            assert.match(r.headers['content-security-policy'],/default-src/);
            if(method==='HEAD')assert.equal(r.body,'');else assert.match(r.body,/AcerttaPay em manuten/);
          }
          const forbidden=Object.keys(require.cache).filter(x=>/server\\.runtime\\.js$|[\\/]src[\\/]db\\.js$|[\\/]scripts[\\/]migrate\\.js$|[\\/]src[\\/]app[\\/]sessionStore\\.js$/.test(x));
          assert.equal(forbidden.length,0);
          console.log('E08D_HTTP_503_PASS');srv.close();
        } catch(e){console.error(e);srv.close(()=>process.exitCode=1);}
      }});`;
    const result = run(code, { ...activeEnv(s), ORGANIZAPAY_DB_PATH: dbFile, ORGANIZAPAY_SESSION_DB_PATH: sessions }, 12000);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /E08D_HTTP_503_PASS/);
    assert.equal(fs.existsSync(dbFile), false);
    assert.equal(fs.existsSync(sessions), false);
  } finally { s.cleanup(); }
});
test('E08-D: HTTP upgrade, CONNECT and Expect: 100-continue do not bypass 503', () => {
  const s = tempSpace();
  try {
    writeControl(s);
    const code = serverPrelude + `const assert=require('node:assert/strict'),net=require('node:net');
      const app=require('./server');let srv;
      const requests=[
        'GET /ws HTTP/1.1\\r\\nHost: localhost\\r\\nConnection: Upgrade\\r\\nUpgrade: websocket\\r\\n\\r\\n',
        'CONNECT example.test:443 HTTP/1.1\\r\\nHost: example.test\\r\\n\\r\\n',
        'POST /pluggy/webhook HTTP/1.1\\r\\nHost: localhost\\r\\nExpect: 100-continue\\r\\nContent-Length: 0\\r\\n\\r\\n'
      ];
      function send(raw){return new Promise((resolve,reject)=>{
        const socket=net.createConnection({host:'127.0.0.1',port:srv.address().port});
        let response='';socket.setEncoding('utf8');socket.on('connect',()=>socket.write(raw));
        socket.on('data',part=>response+=part);socket.on('end',()=>resolve(response));socket.on('error',reject);
        socket.setTimeout(3000,()=>socket.destroy(new Error('socket timeout')));
      });}
      srv=app.startServer({port:0,host:'127.0.0.1',onListen:async()=>{
        try {for(const raw of requests){const data=await send(raw);
           assert.match(data,/^HTTP\\/1\\.1 503 Service Unavailable/);
           assert.doesNotMatch(data,/100 Continue/);
          }
          console.log('E08D_SPECIAL_HTTP_503_PASS');srv.close();
        } catch(e){console.error(e);srv.close(()=>process.exitCode=1);}
      }});`;
    const result = run(code, activeEnv(s), 12000);
    assert.equal(result.status, 0, result.stderr);
    assert.match(result.stdout, /E08D_SPECIAL_HTTP_503_PASS/);
  } finally { s.cleanup(); }
});
test('E08-D: invalid port rejects without creating SQLite database', () => {
  const s = tempSpace();
  try {
    writeControl(s);
    blocked({ ...activeEnv(s), PORT: 'invalid' }, 'E08D_INVALID_LISTEN_PORT', serverPrelude + `require('./server').startServer();`);
  } finally { s.cleanup(); }
});
test('E08-D: normal mode still invokes existing bootstrap and runtime', () => {
  const code = serverPrelude + `const assert=require('node:assert/strict');
    const root=require('node:path').resolve('.');
    const bootstrap=require.resolve('./src/bootstrap/databaseBootstrap');
    const runtime=require.resolve('./server.runtime');
    let bootCount=0;
    require.cache[bootstrap]={id:bootstrap,filename:bootstrap,loaded:true,exports:{bootstrapDatabase:()=>{bootCount++}}};
    require.cache[runtime]={id:runtime,filename:runtime,loaded:true,exports:{createApp:()=>42,startServer:()=>43,startSchedulers:()=>44,stopSchedulers:()=>45}};
    const server=require('./server');
    assert.equal(server.createApp(),42);
    assert.equal(server.startServer(),43);
    assert.equal(server.startSchedulers(),44);
    assert.equal(server.stopSchedulers(),45);
    assert.equal(bootCount,4);
    assert.equal(require.cache[require.resolve('./src/app/maintenanceServer')],undefined);
    console.log('E08D_NORMAL_BOOTSTRAP_PASS');`;
  const result = run(code);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /E08D_NORMAL_BOOTSTRAP_PASS/);
});
test('E08-D: API cannot bypass maintenance by requesting a normal database bootstrap', () => {
  const s = tempSpace();
  try {
    writeControl(s);
    blocked(activeEnv(s), 'E08D_DATABASE_BOOTSTRAP_DISABLED', serverPrelude + `require('./server').bootstrapDatabase({force:true});`);
  } finally { s.cleanup(); }
});
test('E08-D: control decision is retained during process lifetime', () => {
  const s = tempSpace();
  try {
    writeControl(s);
    const code = `const fs=require('node:fs'),m=require('./src/bootstrap/maintenanceMode');
      if(!m.getMaintenanceStartup().enabled)throw Error('NOT_ACTIVE');
      fs.unlinkSync(process.env.ACERTTAPAY_MAINTENANCE_CONTROL_FILE);
      if(!m.getMaintenanceStartup().enabled)throw Error('CHANGED_MODE');
      console.log('E08D_STARTUP_LATCH_PASS');`;
    const r = run(code, activeEnv(s));
    assert.equal(r.status,0,r.stderr);assert.match(r.stdout,/E08D_STARTUP_LATCH_PASS/);
  } finally { s.cleanup(); }
});
test('E08-D: source keeps production engine unchanged and avoids operational MariaDB', () => {
  const startup = fs.readFileSync(path.join(ROOT, 'server.js'), 'utf8');
  const mode = fs.readFileSync(path.join(ROOT, 'src/bootstrap/maintenanceMode.js'), 'utf8');
  const http = fs.readFileSync(path.join(ROOT, 'src/app/maintenanceServer.js'), 'utf8');
  assert.match(startup, /getMaintenanceStartup\(\)\.enabled/);
  assert.match(startup, /bootstrapDatabase\(options\)/);
  assert.doesNotMatch(mode + http, /require\(['"](?:better-sqlite3|mariadb|express|connect-sqlite3)['"]\)/);
  assert.doesNotMatch(mode + http, /CREATE TABLE|UPDATE users|DELETE FROM|COMMIT|openDatabase/i);
});
