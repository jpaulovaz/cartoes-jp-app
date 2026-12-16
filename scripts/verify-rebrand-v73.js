'use strict';
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const read=(rel)=>fs.readFileSync(path.join(root,rel),'utf8');
const files=[];
function walk(dir){
  for(const entry of fs.readdirSync(dir,{withFileTypes:true})){
    const full=path.join(dir,entry.name);
    if(entry.isDirectory()) walk(full);
    else if(entry.name.endsWith('.ejs')) files.push(full);
  }
}
walk(path.join(root,'views'));
let errors=[];
for(const file of files){
  const template=fs.readFileSync(file,'utf8');
  let compiled='"use strict";\n';
  const matcher=/<%([=-]?)([\s\S]*?)%>/g;
  let token;
  while((token=matcher.exec(template))){
    compiled+=(token[1]==='='||token[1]==='-')?`void (${token[2]});\n`:`${token[2]}\n`;
  }
  try{new Function(compiled);}catch(error){errors.push(`${path.relative(root,file)}: ${error.message}`);}
}
const css=read('public/rebrand.css');
const header=read('views/partials/header.ejs');
const footer=read('views/partials/footer.ejs');
const summary=read('views/summary.ejs');
const sw=read('public/sw.js');
const manifest=JSON.parse(read('public/manifest.json'));
const checks=[
  [css.includes('body.op-rebrand-v73'), 'rebrand CSS marker missing'],
  [css.includes('body.op-rebrand-v73 .op-page-hero'), 'shared hero style missing'],
  [css.includes('body.op-rebrand-v73.op-device-large .op-desktop-v2-sidebar'), 'device-aware desktop sidebar style missing'],
  [header.includes('href="/rebrand.css"'), 'rebrand stylesheet not linked'],
  [header.includes('data-op-rebrand="v7.11.0"'), 'header release marker missing'],
  [footer.includes('Compartilhar resumo'), 'mobile share entry missing'],
  [!summary.includes('id="summary-share-actions"') && summary.includes('id="summary-distribution"'), 'share action must use the distribution table'],
  [sw.includes("'/rebrand.css'"), 'rebrand stylesheet not precached'],
  [manifest.start_url==='/', 'PWA must open the dashboard'],
  [fs.existsSync(path.join(root,'public/brand-mark.svg')), 'brand mark missing'],
];
for(const [ok,msg] of checks){if(!ok)errors.push(msg);}
if(errors.length){console.error(errors.join('\n'));process.exit(1);}
console.log(`OK - rebrand 7.11.0: ${files.length} EJS syntax checks, Desktop/Mobile navigation, PWA cache and WhatsApp share entry.`);
