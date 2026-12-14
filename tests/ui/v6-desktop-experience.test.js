const fs = require('fs');
const path = require('path');
const assert = require('assert');

const root = path.resolve(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');
const header = read('views/partials/header.ejs');
const css = read('public/app.css');
const app = read('public/app.js');
const settings = read('views/settings.ejs');
const pkg = JSON.parse(read('package.json'));

assert.equal(pkg.version, '6.0.1');
assert(header.includes('data-op-desktop-experience="v2"'), 'desktop experience marker missing');
assert(header.includes('class="op-desktop-v2-topbar"'), 'desktop topbar missing');
assert(header.includes('class="op-desktop-v2-sidebar"'), 'desktop sidebar missing');
assert(header.includes('data-nav-key="settings"'), 'settings must be discoverable in desktop sidebar');
assert(header.includes("requested === 'legacy' || requested === 'v2'"), 'desktop rollback flag missing');
assert(css.includes('@media (min-width: 1280px) and (hover: hover) and (pointer: fine)'), 'desktop shell must be limited to wide fine-pointer devices');
assert(css.includes('body[data-op-desktop-ui="v2"] > header[data-op-topbar]'), 'legacy desktop topbar must be hidden only inside desktop v2');
assert(css.includes('.op-settings-index__nav'), 'desktop settings nested nav cleanup missing');
assert(css.includes('display: none !important;'), 'desktop settings nested sidebar must be suppressed');
assert(settings.includes('class="op-settings-index"'), 'mobile/current settings index must remain in source');
assert(app.includes("/^\\/pluggy(?:\\/|$)/.test(pathname)) return 'pluggy'"), 'Pluggy active nav mapping missing');
assert(app.includes("/^\\/settings(?:\\/|$)/.test(pathname)) return 'settings'"), 'Settings active nav mapping missing');
assert(css.includes('min-height: 44px;'), 'desktop navigation target size must remain comfortably clickable');
assert(css.includes(':focus-visible'), 'desktop shell must preserve explicit keyboard focus');

console.log('PASS v6 desktop experience contracts');
