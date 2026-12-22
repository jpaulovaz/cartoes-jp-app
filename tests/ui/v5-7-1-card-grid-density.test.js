const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '../..');
const css = fs.readFileSync(path.join(root, 'public/cards-wallet.css'), 'utf8');
const cards = fs.readFileSync(path.join(root, 'views/cards.ejs'), 'utf8');
const front = fs.readFileSync(path.join(root, 'views/partials/credit-card-front.ejs'), 'utf8');

assert(css.includes('.ap-wallet-grid{grid-template-columns:repeat(1,minmax(0,1fr))'), 'small mobile wallet uses one column');
assert(css.includes('@media(min-width:720px){.ap-wallet-grid{grid-template-columns:repeat(2,minmax(0,1fr))'), 'intermediate screen wallet uses two columns');
assert(css.includes('@media(min-width:1080px){.ap-wallet-grid{grid-template-columns:repeat(3,minmax(0,1fr))'), 'desktop wallet uses three columns');
assert(css.includes('@media(min-width:1530px){.ap-wallet-grid{grid-template-columns:repeat(4,minmax(0,1fr))'), 'wide desktop wallet uses four columns');
assert(css.includes('.ap-wallet-scene{aspect-ratio:1.586/1}'), 'physical card proportion remains intact');
assert(front.includes('data-card-flip-open'), 'card-face edit launcher remains accessible');
assert(cards.includes('data-wallet-drawer'), 'editing is presented in the approved separate drawer');
assert(cards.includes('data-wallet-close'), 'drawer has accessible close action');
assert(cards.includes('data-op-rich-select'), 'dropdowns use the application listbox pattern');
console.log('PASS v8.1.0 physical card grid and contextual editor density contracts');
