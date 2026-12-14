'use strict';
// Verificação estrutural da versão 6.2.0: independente do banco de produção.
// Não substitui testes de integração/UI com o aplicativo em execução.
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = path.resolve(__dirname, '..');
const errors = [];
const rel = (p) => path.relative(root, p).replace(/\\/g, '/');
const file = (name) => path.join(root, name);
const exists = (name) => fs.existsSync(file(name));
const read = (name) => fs.readFileSync(file(name), 'utf8');
const requirePath = (caller, requested) => {
  const target = path.resolve(path.dirname(caller), requested);
  return [target, `${target}.js`, `${target}.json`, path.join(target, 'index.js')].some(fs.existsSync);
};
const fail = (when, msg) => { if (!when) errors.push(msg); };
function visit(folder, extensions, cb) {
  if (!fs.existsSync(folder)) return;
  for (const entry of fs.readdirSync(folder, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === 'data') continue;
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) visit(full, extensions, cb);
    else if (extensions.some((ext) => full.endsWith(ext))) cb(full);
  }
}
const required = [
  'server.js', 'server.runtime.js', 'src/routes/index.js',
  'src/routes/people.routes.js', 'views/people.ejs',
  'views/partials/people/friend-requests-section.ejs',
  'views/partials/people/network-list-section.ejs',
  'views/summary.ejs', 'views/month.ejs', 'views/analytics.ejs',
  'views/whatsapp.ejs', 'views/partials/settings/pix-section.ejs',
  'src/pix.js', 'src/brazil-locations.js', 'src/routes/socialShare.routes.js',
  'src/messageCatalog.js', 'scripts/migrate.js', 'scripts/migrate-v5-remove-sharing.js',
  'public/app.js', 'public/app.css', 'public/sw.js', 'README.md',
  'src/pluggy/institution-resolver.js', 'src/pluggy/openfinance-directory.js', 'src/pluggy/schema-v56.js', 'src/pluggy/schema-v57.js', 'src/pluggy/schema-v61.js', 'src/pluggy/installments-v61.js',
  'src/repositories/cards.repository.js', 'src/services/cards.service.js', 'views/cards.ejs'
];
const deleted = [
  'views/shared-debts.ejs', 'views/people-compras-comigo.ejs',
  'src/routes/sharedDebts.routes.js', 'src/services/sharedDebts.service.js',
  'src/services/sharedPurchaseProjection.service.js', 'src/privateDebtReminders.js',
  'scripts/verify-shared-purchase-projections.js'
];
required.forEach((name) => fail(exists(name), `Arquivo essencial ausente: ${name}`));
deleted.forEach((name) => fail(!exists(name), `Arquivo descontinuado ainda existe: ${name}`));
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }
const pkg = JSON.parse(read('package.json'));
fail(pkg.version === '6.2.0', `Versão incorreta: ${pkg.version}`);
const runtime = read('server.runtime.js');
const registry = read('src/routes/index.js');
const migration = read('scripts/migrate.js');
const migrationV5 = read('scripts/migrate-v5-remove-sharing.js');
const summary = read('views/summary.ejs');
const people = read('views/people.ejs');
const catalog = read('src/messageCatalog.js');
const appJs = read('public/app.js');
fail(runtime.includes('registerPeopleRoutes'), 'Rotas de Pessoas devem permanecer');
fail(runtime.includes('isMonthClosed'), 'Bloqueio de competência fechada deve permanecer');
fail(/let financeDateAlertSchedulerInitialHandle\s*=\s*null\s*;/.test(runtime) && /let financeDateAlertSchedulerIntervalHandle\s*=\s*null\s*;/.test(runtime), 'Handles do agendador financeiro não declarados');
fail(!/dispatchResult/.test(runtime), 'Resposta de rateio contém referência órfã a cobrança compartilhada');
fail(runtime.includes('getVisiblePeopleForMonth'), 'Distribuição local por pessoa deve permanecer');
fail(runtime.includes('registerSocialShareRoutes'), 'Envio de resumo via WhatsApp deve permanecer');
fail(runtime.includes('buildPixPayload') && runtime.includes('whatsapp.summary.auto.second.pix_only'), 'Código Pix via WhatsApp precisa permanecer');
fail(migration.includes("'pix_enabled'") && migration.includes("'pix_key_value'"), 'Migração normal precisa preservar as chaves Pix');
fail(!migrationV5.includes("'pix_enabled', 'pix_key_type', 'pix_key_value'"), 'Migração v5 NÃO pode remover perfil Pix');
fail(catalog.includes('whatsapp.summary.open.caption') && catalog.includes('whatsapp.summary.auto.second.pix_only'), 'Modelos de resumo Pix via WhatsApp ausentes');
fail(exists('views/share.ejs') && exists('views/whatsapp.ejs'), 'Telas independentes de resumo/WhatsApp ausentes');
fail(read('src/routes/people.routes.js').includes("'/settings/pix'"), 'Salvar configurações Pix precisa continuar funcionando');
fail(!/registerSharedDebtsRoutes/.test(runtime+registry), 'Rotas de Acertos ainda registradas');
fail(/registerSocialShareRoutes/.test(runtime+registry), 'Rota de resumo via WhatsApp foi removida');
fail(/pix_enabled/.test(migration) && !/pix_enabled.*pix_key_type.*pix_key_value.*pix_city.*pix_state.*pix_label.*pix_updated_at/.test(migrationV5), 'Campos do perfil Pix devem ser preservados');
fail(!/\/shared-debts|\/acertos/.test(runtime+appJs), 'Caminho de Acertos ainda ativo');
fail(people.includes('friend-requests-section') && people.includes('network-list-section'), 'Amizades devem permanecer disponíveis');
fail(summary.includes('Distribuição por pessoa e cartão') && summary.includes('Cartões do período') && summary.includes('data-summary-cash-balance-value'), 'Layout original de cartões, caixa e matriz de distribuição foi perdido');
fail(summary.includes('data-summary-person-paid') && summary.includes('data-summary-people-total-paid') && summary.includes('Como está cada parceria'), 'Pagamento manual por pessoa deve permanecer no Resumo');
fail(!summary.includes('data-summary-person-auto') && !summary.includes('/shared-debts'), 'Resumo ainda contém confirmação automática ou Acertos');
fail(appJs.includes('data-summary-person-paid') && appJs.includes('/people/async') && appJs.includes('savePerson'), 'Autosave manual de pagamentos não funciona');
fail(read('src/routes/summary.routes.js').includes("'/summary/:year/:month/people/async'"), 'Rota para salvar pagamento manual ausente');
fail(runtime.includes('upsertPersonPaymentsForMonth') && runtime.includes('getLocalPersonPaymentMap'), 'Funções de pagamento manual ausentes no backend');
fail(migration.includes('CREATE TABLE IF NOT EXISTS person_payments') && migration.includes('idx_payments_user'), 'Migração de restauração de pagamentos manuais ausente');
fail(exists('scripts/restore-local-payments.py'), 'Utilitário de recuperação de pagamentos históricos ausente');
fail(migration.includes("require('./migrate-v5-remove-sharing')(db)"), 'Migração v5 não é chamada');
fail(read('src/pluggy/migrations.js').includes("schema-v56"), 'Migração Pluggy 5.6 não está na trilha consolidada');
fail(read('src/pluggy/migrations.js').includes("schema-v57"), 'Migração Pluggy 5.7 não está na trilha consolidada');
fail(read('src/pluggy/migrations.js').includes("schema-v61"), 'Migração Pluggy 6.1 não está na trilha consolidada');
fail(read('src/pluggy/sync-l5.js').includes('reconcileItem'), 'Sync Pluggy não reconcilia famílias de parcelas 6.1');
fail(read('src/pluggy/finance-l4.js').includes('applyRuleToLocalTxn'), 'Finance Pluggy não aplica regra futura de parcelamento 6.1');
fail(!migrationV5.includes("'person_payments'") && migrationV5.includes('DROP TABLE'), 'A migração v5 não pode apagar os pagamentos manuais');
fail(!/DROP TABLE[^\n]*(friendships|friend_requests|person_app_links)/i.test(migrationV5), 'Migração não deve apagar vínculos de amizade');
fail(!/acertos automáticos|cobranças entre amigos/i.test(catalog), 'Mensagem de amizade ainda anuncia cobranças');
fail(!/op-shared-|op-debts-/i.test(read('public/app.css')), 'Seletores de Acertos antigos continuam no CSS');

// Todos os módulos locais referenciados estaticamente devem existir.
let jsCount=0, ejsCount=0, jsonCount=0, n8nCodeCount=0;
visit(root, ['.js'], (name) => {
  const source=fs.readFileSync(name,'utf8'); jsCount++;
  try { new vm.Script('(function(require,module,exports){\n'+source+'\n})', {filename: name}); }
  catch (e) {errors.push(`JS ${rel(name)}: ${e.message}`);}
  const requires = /\brequire\s*\(\s*['"](\.[^'"]+)['"]\s*\)/g;
  for (let m; (m=requires.exec(source));) {
    if(!requirePath(name,m[1])) errors.push(`Importação quebrada em ${rel(name)}: ${m[1]}`);
  }
});
visit(root, ['.ejs'], (name) => {
  ejsCount++;
  const src=fs.readFileSync(name,'utf8');
  const includes=/\binclude\s*\(\s*['"]([^'"]+)/g;
  for(let m;(m=includes.exec(src));){
    const target=path.resolve(path.dirname(name),`${m[1]}.ejs`);
    if(!fs.existsSync(target) && !fs.existsSync(path.join(root, 'views', `${m[1]}.ejs`))) errors.push(`Include ausente em ${rel(name)}: ${m[1]}`);
  }
  const ejs=/<%([=#-]?)([\s\S]*?)%>/g;
  let code='function compiled(locals){with(locals){let out="";\n',last=0;
  for(let m;(m=ejs.exec(src));){
    code+=`out+=${JSON.stringify(src.slice(last,m.index))};\n`;
    if(m[1]==='='||m[1]==='-')code+=`out+=(${m[2]});\n`;
    else if(m[1]!=='#')code+=m[2]+'\n';
    last=m.index+m[0].length;
  }
  code+=`out+=${JSON.stringify(src.slice(last))};\nreturn out;}}`;
  try {new vm.Script(code,{filename:name});}
  catch(e){errors.push(`EJS ${rel(name)}: ${e.message}`);}
});
visit(root, ['.json'], (name) => {
  jsonCount++;
  let parsed;
  try{parsed=JSON.parse(fs.readFileSync(name,'utf8'));}
  catch(e){errors.push(`JSON ${rel(name)}: ${e.message}`);return;}
  if(!rel(name).startsWith('n8n/'))return;
  for(const node of parsed.nodes||[]){
    const source=node?.parameters?.jsCode;
    if(typeof source!=='string'||!source.trim())continue;
    n8nCodeCount++;
    try {new vm.Script('(function(){\n'+source+'\n})');}
    catch(e){errors.push(`n8n ${rel(name)} (${node.name}): ${e.message}`);}
  }
  fail(!/4\.1 - ACERTTAPAY_CENTRAL_DE_ACERTOS|4\.1 - ACERTTAPAY_CENTRAL_ACERTOS/.test(JSON.stringify(parsed)),`Rota social obsoleta em ${rel(name)}`);
});
const catalogKeys=Array.from(catalog.matchAll(/messageKey:\s*['"]([^'"]+)['"]/g),m=>m[1]);
fail(catalogKeys.some((x)=>x.includes('friendship')), 'Notificações de amizade removidas por engano');
fail(!catalogKeys.some((x)=>/shared_debt|private_debt|monthly_pix/i.test(x)), 'Catálogo mantém mensagens de cobranças');
if(errors.length){console.error(`Falhas na versão 6.2.0 (${errors.length}):`);errors.forEach((x)=>console.error('- '+x));process.exit(1);}
console.log(`OK - AcerttaPay ${pkg.version}: ${jsCount} JS, ${ejsCount} EJS, ${jsonCount} JSON, ${n8nCodeCount} scripts de automação; amizades e rateios preservados.`);
console.log('Aviso: verificação estática; testes de integração reais dependem do ambiente instalado.');

// Also execute the summary view-model regression check (no database required).
require('./verify-summary-view-model');
require('./verify-summary-ui-restoration');
