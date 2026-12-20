const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const header = read('views/partials/header.ejs');
const css = read('public/app.css');
const rebrand = read('public/rebrand.css');
const app = read('public/app.js');
const settings = read('views/settings.ejs');
const pkg = JSON.parse(read('package.json'));

assert.equal(pkg.version, '8.0.36');
assert(header.includes('data-op-desktop-experience="v2"'), 'desktop experience marker missing');
assert(header.includes('class="op-desktop-v2-topbar"'), 'desktop topbar missing');
assert(header.includes('class="op-desktop-v2-sidebar"'), 'desktop sidebar missing');
assert(header.includes("key: 'settings'"), 'settings must be discoverable in desktop sidebar');
assert(!header.includes("requested === 'legacy'"), 'legacy desktop selector must be removed');
assert(!header.includes('op-topbar-desktop'), 'legacy desktop topbar must be removed');
assert(header.includes('function detectDeviceMode()'), 'explicit phone/large detector missing');
assert(rebrand.includes('html[data-op-device="large"][data-op-desktop-experience="v2"]'), 'desktop shell must be selected by the large-device contract');
assert(!rebrand.includes('(pointer: coarse)'), 'touch capability must not force the mobile shell');
assert(rebrand.includes('body.op-rebrand-v73.op-device-large[data-op-desktop-ui="v2"] > header[data-op-topbar]'), 'mobile topbar must not overlap the large-device desktop shell');
assert(css.includes('.op-settings-index__nav'), 'desktop settings nested nav cleanup missing');
assert(css.includes('display: none !important;'), 'desktop settings nested sidebar must be suppressed');
assert(settings.includes('class="op-settings-index"'), 'mobile/current settings index must remain in source');
assert(app.includes("/^\\/pluggy(?:\\/|$)/.test(pathname)) return 'pluggy'"), 'Pluggy active nav mapping missing');
assert(app.includes("/^\\/settings(?:\\/|$)/.test(pathname)) return 'settings'"), 'Settings active nav mapping missing');
assert(rebrand.includes('min-height: 41px;'), 'desktop navigation target size must remain comfortably clickable');
assert(rebrand.includes(':focus-visible'), 'desktop shell must preserve explicit keyboard focus');

console.log('PASS v6 desktop experience contracts');
