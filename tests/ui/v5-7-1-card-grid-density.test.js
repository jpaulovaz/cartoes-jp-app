const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '../..');
const css = fs.readFileSync(path.join(root, 'public/app.css'), 'utf8');
const cards = fs.readFileSync(path.join(root, 'views/cards.ejs'), 'utf8');

assert(css.includes('@media(min-width:1180px){.op-credit-card-grid{grid-template-columns:repeat(3,minmax(0,1fr));gap:1rem}}'), 'desktop wallet must render 3 cards per row');
assert(css.includes('@media(min-width:720px){.op-credit-card-grid{grid-template-columns:repeat(2,minmax(0,1fr));gap:1.15rem}}'), 'tablet/intermediate wallet must render 2 cards per row');
assert(css.includes('.op-credit-card-grid{display:grid;grid-template-columns:repeat(1,minmax(0,1fr));gap:1.1rem}'), 'mobile wallet must keep 1 card per row');
assert(css.includes('.op-credit-card-scene{width:100%;aspect-ratio:1.586/1;height:auto;'), 'cards must preserve the physical credit-card aspect ratio');
assert(css.includes('@media(max-width:480px){.op-credit-card-scene{height:auto}'), 'small mobile card must preserve the same physical-card proportion');
assert(cards.includes('data-card-flip-open'), 'flip edit interaction must remain available');
assert(cards.includes('data-card-flip-close'), 'flip close interaction must remain available');

console.log('PASS v5.7.1 card-grid density contracts');
