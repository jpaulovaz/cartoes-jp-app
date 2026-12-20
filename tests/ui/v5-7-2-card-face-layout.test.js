const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '../..');
const css = fs.readFileSync(path.join(root, 'public/app.css'), 'utf8');
const cards = fs.readFileSync(path.join(root, 'views/cards.ejs'), 'utf8');
const cardFront = fs.readFileSync(path.join(root, 'views/partials/credit-card-front.ejs'), 'utf8');

assert.equal(JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version, '8.0.35');

assert(css.includes('.op-credit-card-chip{position:absolute;left:1.45rem;top:47%;transform:translateY(-50%);'), 'chip must be positioned independently at the left-middle of the card face');
assert(css.includes('.op-credit-card-chip{left:1rem;top:46%;width:2.55rem;'), 'desktop compact card must keep chip left-centered without increasing card height');

const toplineStart = cardFront.indexOf('op-credit-card-topline');
const chipStart = cardFront.indexOf('<div class="op-credit-card-chip"', toplineStart);
assert(toplineStart >= 0 && chipStart > toplineStart, 'chip must be rendered after the topline, not inside the institution/name header');
assert(cardFront.includes('<div class="op-credit-card-chip" aria-hidden="true"><span></span><span></span><span></span></div>'), 'physical chip must remain on every card face');

assert(css.includes('.op-credit-card-edit-form{grid-template-columns:repeat(3,minmax(0,1fr));gap:.3rem .32rem}'), 'desktop edit face must use three columns to fit fields in two rows');
assert(css.includes('.op-credit-card-edit-form>:first-child{grid-column:span 2}'), 'card name must span two desktop edit columns so final stays on the first row');
assert(css.includes('.op-credit-card-back-actions{gap:.28rem;padding-top:.3rem}'), 'desktop edit actions must remain inside the compact card face');
assert(css.includes('.op-credit-card-scene{width:100%;aspect-ratio:1.586/1;height:auto;'), 'card face must keep the approved physical-card proportion');

console.log('PASS v5.7.2 card-face layout contracts');
