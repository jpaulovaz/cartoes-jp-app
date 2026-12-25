'use strict';

// Explicit Lab-only runtime. This file must never be loaded by server.js or
// normal PM2. The operational SQLite application is intentionally untouched.
const path = require('node:path');
const crypto = require('node:crypto');
const { assertPersistenceContract } = require('../persistence/contracts');
const { resolveOperationalTransport } = require('./mariadbOperationalTransport');
const { createMariaDbInstancePairingService } = require('../services/mariadbInstancePairing.service');
const { createMariaDbPairingTransportOptIn } = require('./mariadbPairingTransportOptIn');
const { createMariaDbOperationalPairingController } = require('../controllers/mariadbOperationalPairing.controller');
const { requireAsyncTransactionSupport } = require('../persistence/transactionPolicy');
const { createMariaDbOperationalAuthRepository } = require('../repositories/mariadbOperationalAuth.repository');
const { createMariaDbOperationalOverviewRepository } = require('../repositories/mariadbOperationalOverview.repository');
const { createPurchaseSharingAsyncService } = require('../services/purchaseSharingAsync.service');
const { createMariaDbOperationalSharingOverviewRepository } = require('../repositories/mariadbOperationalSharingOverview.repository');
const { createMariaDbOperationalSharingController } = require('../controllers/mariadbOperationalSharing.controller');
const { createMariaDbOperationalPluggyRepository } = require('../repositories/mariadbOperationalPluggy.repository');
const { createMariaDbOperationalPluggyController } = require('../controllers/mariadbOperationalPluggy.controller');
const { createMariaDbOperationalBankAccountsRepository } = require('../repositories/mariadbOperationalBankAccounts.repository');
const { createMariaDbOperationalBankAccountsService } = require('../services/mariadbOperationalBankAccounts.service');
const { createMariaDbOperationalBankAccountsController } = require('../controllers/mariadbOperationalBankAccounts.controller');
const { createMariaDbOperationalSessionsRepository } = require('../repositories/mariadbOperationalSessions.repository');
const { createMariaDbOperationalSessionStore } = require('./mariadbOperationalSessionStore');
const { createMariaDbOperationalController } = require('../controllers/mariadbOperational.controller');
const { createMariaDbOperationalRouter } = require('../routes/mariadbOperational.routes');
const { createCardsService } = require('../services/cards.service');
const { createFinanceControlAsyncService } = require('../services/financeControlAsync.service');
const { createPurchaseLedgerAsyncService } = require('../services/purchaseLedgerAsync.service');
const { BRANDS,normalizeBrand,normalizeDay,brandMeta } = require('../services/mariadbOperationalPresentation.service');

const PROJECT_ROOT = path.resolve(__dirname,'..','..');
const LAB_COOKIE = 'ap.mariadb.lab';
function createMariaDbOperationalApp({ persistence, sessionSecret, oauth,
  testIdentity, singleSessionScratch = false, onInternalFailure, injected = {},
  publicOrigin, trustedProxyIps = [], pairingAdminEnabled = false,
  pairingTransportEnabled = false, pairingConfigProvider } = {}) {
  if (onInternalFailure !== undefined && typeof onInternalFailure !== 'function')
    throw Error('MARIADB_OPERATIONAL_DIAGNOSTIC_INVALID');
  const db = assertPersistenceContract(persistence);
  if (db.engine !== 'mariadb') throw new Error('MARIADB_OPERATIONAL_ENGINE_REQUIRED');
  requireAsyncTransactionSupport(db);
  if (typeof sessionSecret !== 'string' || sessionSecret.length < 40 ||
      sessionSecret === 'cartoes_jp_secret_chave_super_segura_123') {
    throw new Error('MARIADB_OPERATIONAL_SESSION_SECRET_REQUIRED');
  }
  if (!oauth && !testIdentity) throw new Error('MARIADB_OPERATIONAL_LOGIN_NOT_CONFIGURED');
  if (testIdentity && (oauth || testIdentity.enabled !== true ||
      !Array.isArray(testIdentity.allowedIds) || testIdentity.allowedIds.length !== 2 ||
      !testIdentity.allowedIds.every(n => Number.isSafeInteger(n) && n > 0) ||
      new Set(testIdentity.allowedIds).size !== 2 ||
      !/^[A-Za-z0-9_-]{40,128}$/.test(testIdentity.token || ''))) {
    throw new Error('MARIADB_OPERATIONAL_TEST_AUTH_INVALID');
  }
  if (singleSessionScratch && !testIdentity) throw new Error('MARIADB_SCRATCH_SYNTHETIC_ONLY');
  const transport = resolveOperationalTransport({oauth,publicOrigin,trustedProxyIps,synthetic:!!testIdentity});
  if (typeof pairingAdminEnabled !== 'boolean' ||
      (pairingAdminEnabled && (!transport.httpsRequired || !!testIdentity || !oauth)))
    throw Error('M5C_PAIRING_PUBLIC_HTTPS_OAUTH_REQUIRED');
  if (pairingTransportEnabled && (!pairingAdminEnabled || !transport.httpsRequired || !oauth || !!testIdentity ||
      typeof pairingConfigProvider !== 'function'))
    throw Error('M5E_PAIRING_TRANSPORT_REQUIRES_HTTPS_ADMIN_AND_PROVIDER');
  const express = injected.express || require('express');
  const sessionModule = injected.sessionModule || require('express-session');
  const Passport = injected.Passport || require('passport').Passport;
  const GoogleStrategy = injected.GoogleStrategy || (oauth ? require('passport-google-oauth20').Strategy : null);
  if (typeof express !== 'function' || typeof sessionModule !== 'function' || typeof Passport !== 'function')
    throw new Error('MARIADB_OPERATIONAL_RUNTIME_DEPS_REQUIRED');
  const passport = new Passport();
  const auth = injected.auth || createMariaDbOperationalAuthRepository({ persistence:db });
  const sessions = injected.sessions || createMariaDbOperationalSessionsRepository({ persistence:db });
  const store = createMariaDbOperationalSessionStore({ repository:sessions, sessionModule });
  const cards = injected.cards || createCardsService({ persistence:db, normalizeDayNumber:normalizeDay,
    normalizeCardBrand:normalizeBrand });
  const finance = injected.finance || createFinanceControlAsyncService({ persistence:db });
  const purchases = injected.purchases || createPurchaseLedgerAsyncService({ persistence:db });
  const overview = injected.overview || createMariaDbOperationalOverviewRepository({ persistence:db });
  const controller = createMariaDbOperationalController({cards,finance,purchases,overview,onInternalFailure});
  const sharing = injected.sharing || createPurchaseSharingAsyncService({persistence:db});
  const sharingView = injected.sharingView || createMariaDbOperationalSharingOverviewRepository({persistence:db});
  const sharingController = createMariaDbOperationalSharingController({sharing,view:sharingView,onInternalFailure});
  const pluggy = injected.pluggy || createMariaDbOperationalPluggyRepository({persistence:db});
  const pluggyController = createMariaDbOperationalPluggyController({repository:pluggy,onInternalFailure});
  const bankRepository = injected.bankRepository || createMariaDbOperationalBankAccountsRepository({persistence:db});
  const bankService = injected.bankService || createMariaDbOperationalBankAccountsService({repository:bankRepository});
  const bankController = createMariaDbOperationalBankAccountsController({service:bankService,onInternalFailure});
  const pairingService = pairingAdminEnabled ? (injected.pairing || createMariaDbInstancePairingService({persistence:db})) : null;
  const pairingController = pairingService ? createMariaDbOperationalPairingController({service:pairingService,onInternalFailure}) : null;
  const app = express();
  app.disable('x-powered-by');
  app.disable('etag');
  app.set('views',path.join(PROJECT_ROOT,'views'));
  app.set('view engine','ejs');
  app.set('trust proxy',transport.trustProxy);
  // One physical lease has one transaction context. Serialize entire HTTP
  // requests in synthetic scratch ONLY so session writes cannot interleave
  // with financial transactions. Normal MariaDB pools do not use this lock.
  if (singleSessionScratch) {
    let tail = Promise.resolve(), pending = 0;
    app.use((req, res, next) => {
      if (pending >= 32) return res.status(503).send('Laboratorio ocupado');
      pending++;
      let release;
      const finished = new Promise(resolve => { release = resolve; });
      const previous = tail;
      tail = finished;
      previous.then(() => {
        let done = false;
        function unlock() { if (done) return; done = true; pending--; release(); }
        res.once('finish', unlock);
        res.once('close', unlock);
        next();
      }).catch(next);
    });
  }
  app.use((req,res,next)=>{
    res.set('Cache-Control','no-store');
    res.set('X-Content-Type-Options','nosniff');
    res.set('Referrer-Policy','no-referrer');
    res.set('X-Frame-Options','DENY');
    res.set('Content-Security-Policy',"default-src 'self'; img-src 'self' data: https://www.pluggy.ai; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self' data:; form-action 'self'; frame-ancestors 'none'; base-uri 'none'");
    next();
  });
  if (transport.httpsRequired) app.use((req,res,next)=>{
    // Exact secure-origin enforcement is required before session/auth cookies.
    if (!req.secure || req.get('host') !== new URL(transport.publicOrigin).host)
      return res.sendStatus(403);
    next();
  });
  // Explicit opt-in, only for real OAuth/HTTPS MariaDB deployments. The endpoint
  // accepts cryptographic peer requests but never browser sessions/cookies and
  // never reads a .env or opens a SQLite database.
  if (pairingTransportEnabled) {
    const handler=createMariaDbPairingTransportOptIn({persistence:db,pairing:pairingService,
      injectedProvisioning:injected.provisioning,configProvider:pairingConfigProvider,
      publicOrigin:transport.publicOrigin,onFailure:onInternalFailure
        ? event=>onInternalFailure(Object.assign(new Error(event.code),{code:event.code})) : undefined});
    app.use('/internal/pairing/v1',handler);
  }
  app.use(express.urlencoded({ extended:false, limit:'16kb', parameterLimit:60 }));
  app.use(express.json({ limit:'16kb' }));
  app.use(sessionModule({ name: LAB_COOKIE, store, secret:sessionSecret,
    resave:false,saveUninitialized:false,rolling:true,
    cookie:{httpOnly:true,sameSite:'lax',secure:transport.secureCookie,maxAge:15*60*1000} }));
  passport.serializeUser((user,done)=>done(null,user.id));
  passport.deserializeUser((id,done)=>auth.findActiveUser(id).then(u=>done(null,u || false),done));
  if (oauth) {
    if (!GoogleStrategy || typeof oauth.clientID !== 'string' || !oauth.clientID ||
        typeof oauth.clientSecret !== 'string' || !oauth.clientSecret ||
        typeof oauth.callbackURL !== 'string' ||
        !(transport.httpsRequired || /^http:\/\/(?:127\.0\.0\.1|localhost):\d+\/auth\/google\/callback$/.test(oauth.callbackURL))) {
      throw new Error('MARIADB_OPERATIONAL_OAUTH_LOOPBACK_REQUIRED');
    }
    passport.use('google',new GoogleStrategy({clientID:oauth.clientID,clientSecret:oauth.clientSecret,
      callbackURL:oauth.callbackURL,state:true},
      (_access,_refresh,profile,done)=>auth.authenticateGoogle(profile).then(u=>done(null,u || false),done)));
  }
  app.use(passport.initialize());
  app.use(passport.session());

  // Synthetic-only login is an explicit injected test facility, not an
  // environment flag, disabled completely in real Google OAuth mode.
  if (testIdentity) {
    let failures=0;
    app.post('/lab/fixture-login',async(req,res,next)=>{
      try {
        if (req.socket?.remoteAddress !== '127.0.0.1' && req.socket?.remoteAddress !== '::ffff:127.0.0.1')
          return res.sendStatus(403);
        failures++;
        if (failures>20) return res.sendStatus(429);
        const provided=Buffer.from(String(req.body?.token||''),'utf8');
        const expected=Buffer.from(testIdentity.token,'utf8');
        if (provided.length!==expected.length || !crypto.timingSafeEqual(provided,expected))
          return res.sendStatus(403);
        const id = Number(req.body?.userId);
        if (!Number.isSafeInteger(id) || !testIdentity.allowedIds.includes(id)) return res.sendStatus(403);
        const user = await auth.findActiveUser(id);
        if (!user || !String(user.email).endsWith('.invalid')) return res.sendStatus(403);
        req.logIn(user,err=>err?next(err):res.redirect('/'));
      } catch(error) { next(error); }
    });
  }

  app.get('/login',(req,res)=>res.render('mariadb-operational-login', { syntheticAccess:!!testIdentity }));
  app.get('/auth/google',(req,res,next)=>oauth ? passport.authenticate('google',{scope:['profile','email']})(req,res,next) : res.sendStatus(404));
  app.get('/auth/google/callback',(req,res,next)=>oauth ? passport.authenticate('google',{
    failureRedirect:'/login?error=auth_failed',successRedirect:'/' })(req,res,next) : res.sendStatus(404));
  app.use((req,res,next)=>{
    res.locals.mariadbOperational=true;
    res.locals.user=req.user || null;
    res.locals.currentPath=req.path;
    res.locals.cardBrandOptions=BRANDS;
    res.locals.getCardBrandMeta=brandMeta;
    res.locals.purchaseSharingCSRF='';
    if (req.user && req.session) {
      req.session.opCsrf ||= crypto.randomBytes(32).toString('hex');
      res.locals.opCsrf=req.session.opCsrf;
    } else res.locals.opCsrf='';
    res.locals.opFlash=req.session?.opFlash||null;
    if (req.session) delete req.session.opFlash;
    next();
  });
  function ensureAuth(req,res,next) {
    if (req.isAuthenticated?.() && req.user) return next();
    return res.redirect('/login');
  }
  function checkCsrf(req,res,next) {
    const expected=Buffer.from(String(req.session?.opCsrf||''),'utf8');
    const provided=Buffer.from(String(req.body?._csrf||''),'utf8');
    if (!expected.length || expected.length !== provided.length || !crypto.timingSafeEqual(expected,provided))
      return res.sendStatus(403);
    next();
  }
  app.post('/logout',ensureAuth,checkCsrf,(req,res,next)=>{
    req.logout(err=>{
      if (err) return next(err);
      req.session.destroy(err2=>err2 ? next(err2) : res.clearCookie(LAB_COOKIE).redirect('/login'));
    });
  });
  app.get('/lab/health',(_req,res)=>res.json({engine:'mariadb',lab:true,operationalSlice:true}));
  app.use(createMariaDbOperationalRouter({express,controller,sharingController,pluggyController,bankController,pairingController,ensureAuth,checkCsrf}));
  app.use(express.static(path.join(PROJECT_ROOT,'public'),{index:false,fallthrough:true,immutable:false}));
  app.use((_req,res)=>res.sendStatus(404));
  app.use((err,_req,res,_next)=>{
    if (typeof onInternalFailure === 'function') onInternalFailure(err);
    // Strictly no SQL, tokens or stack in the HTTP response.
    if (!res.headersSent) res.status(500).send('Falha de operação. Consulte o administrador do Laboratório.');
  });
  return Object.freeze({app, auth, sessions, cookieName:LAB_COOKIE});
}
module.exports={createMariaDbOperationalApp,LAB_COOKIE};
