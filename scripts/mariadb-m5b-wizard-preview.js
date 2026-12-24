#!/usr/bin/env node
'use strict';
/** M5-B visual preview: GET-only localhost, synthetic values, no DB/auth/sessions. */
const http=require('node:http');
const path=require('node:path');
const fs=require('node:fs');
const root=path.resolve(__dirname,'..');
const mime={'.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.ico':'image/x-icon','.woff2':'font/woff2'};
const publicFiles=new Set([
  '/app.css','/rebrand.css','/design-system.css','/final-screens.css',
  '/setup-installation-wizard.css','/setup-installation-wizard.js',
  '/admin-prototype.css','/admin-mariadb-wizard.css','/admin-mariadb-wizard.js',
  '/brand-mark.svg','/favicon-32x32.png','/pwa-portrait.js'
]);
function setupSeed(){return {title:'AcerttaPay — prévia de instalação',error:null,success:null,
  form:{installation_mode:'sqlite',admin_name:'',admin_email:'',GOOGLE_CLIENT_ID:'',GOOGLE_CLIENT_SECRET:'',GOOGLE_CALLBACK_URL:''},
  googleReady:false,setupSecretConfigured:false,setupRequired:true};}
function adminSeed(){return {mariaDbSetup:{enabled:true,configured:false,storageError:false,setupCodeReady:true,
  host:'',port:3306,database:'',user:'',passwordConfigured:false,caConfigured:false,csrf:'synthetic-disabled'},ico:()=>''};}
function adminShell(inner){return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Prévia — migrador SQLite → MariaDB</title><link rel="stylesheet" href="/app.css"><link rel="stylesheet" href="/design-system.css"><link rel="stylesheet" href="/admin-prototype.css"><link rel="stylesheet" href="/admin-mariadb-wizard.css"></head><body><main id="adminV2" class="admin-v2" style="max-width:1100px;margin:20px auto;padding:12px"><p role="status" style="font-size:12px">Prévia sintética somente leitura. Nenhum botão envia dados a bancos ou salva credenciais.</p><h1>Administração · Banco e manutenção</h1>${inner}</main><script src="/admin-mariadb-wizard.js"></script></body></html>`;}
function createPreviewServer({renderFile}={}){
  const ejs=renderFile||require('ejs').renderFile;
  return http.createServer(async(req,res)=>{
    res.setHeader('Cache-Control','no-store, private');
    res.setHeader('X-Content-Type-Options','nosniff');
    res.setHeader('X-Frame-Options','DENY');
    if(req.method!=='GET'){res.writeHead(405);res.end('Previa GET-only: nenhuma gravacao permitida');return;}
    let u;try{u=new URL(req.url,'http://127.0.0.1');}catch{res.writeHead(400);res.end();return;}
    try{
      if(u.pathname==='/'||u.pathname==='/setup'){
        const html=await new Promise((resolve,reject)=>ejs(path.join(root,'views/setup.ejs'),setupSeed(),(e,h)=>e?reject(e):resolve(h)));
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(html);return;
      }
      if(u.pathname==='/admin'){
        const inner=await new Promise((resolve,reject)=>ejs(path.join(root,'views/partials/admin-v2/mariadb.ejs'),adminSeed(),(e,h)=>e?reject(e):resolve(h)));
        res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'});res.end(adminShell(inner));return;
      }
      if(publicFiles.has(u.pathname)){
        const f=path.join(root,'public',u.pathname);
        res.writeHead(200,{'Content-Type':mime[path.extname(f)]||'application/octet-stream'});
        fs.createReadStream(f).pipe(res);return;
      }
      res.writeHead(404);res.end('Rota ausente na previa');
    }catch(error){
      // Never leak internal stack, filesystem paths or sensitive configuration.
      res.writeHead(500);res.end('Falha ao renderizar a previa');
      console.error('M5B_PREVIEW_ERROR '+JSON.stringify({kind:'render',code:'M5B_RENDER_FAILED'}));
    }
  });
}
if(require.main===module){
  if(process.argv.length!==3||process.argv[2]!=='--serve'){
    console.error('Uso: node scripts/mariadb-m5b-wizard-preview.js --serve');process.exitCode=2;
  }else{
    const server=createPreviewServer();
    server.listen(0,'127.0.0.1',()=>{
      const p=server.address().port;
      console.log('M5B_PREVIEW_LOOPBACK_READY '+JSON.stringify({host:'127.0.0.1',port:p,synthetic:true,readOnly:true}));
      console.log('Abra /setup e /admin em um tunel SSH para visualizar os dois assistentes. Ctrl+C encerra.');
    });
    for(const event of ['SIGINT','SIGTERM'])process.once(event,()=>server.close(()=>process.exit(0)));
  }
}
module.exports={createPreviewServer,setupSeed,adminSeed};
