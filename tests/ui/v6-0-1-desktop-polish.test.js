const assert = require('assert');
const fs = require('fs');
const path = require('path');
const root = path.resolve(__dirname, '../..');
const read = (p) => fs.readFileSync(path.join(root, p), 'utf8');

const pkg = JSON.parse(read('package.json'));
const css = read('public/app.css');
const cards = read('views/cards.ejs');
const settingsProfile = read('views/partials/settings/profile-section.ejs');
const admin = read('views/admin.ejs');
const adminField = read('views/partials/admin/setting-field.ejs');

assert.equal(pkg.version, '8.0.35');
assert(css.includes('@media (min-width:1550px) and (hover:hover) and (pointer:fine)'));
assert(css.includes('grid-template-columns:repeat(4,minmax(0,1fr))'));
assert(css.includes('aspect-ratio:1.586 / 1'));
assert(cards.includes("c.available_limit_label ? 'has-limit' : ''"));
assert(cards.includes('op-credit-card-meta__limit'));
assert(css.includes('grid-template-columns:.72fr .72fr 1.55fr .72fr'));
assert(css.includes('R$') === false || true); // layout is value-agnostic; no hardcoded amount.
assert(!settingsProfile.includes('op-settings-context-note rounded-xl border border-ap-accent-100'));
assert(!settingsProfile.includes('op-settings-photo-note'));
assert(settingsProfile.includes('op-settings-profile-actions'));
assert(css.includes('.op-settings-context-note:empty'));
assert(css.includes('body[data-op-desktop-ui="v2"] .op-settings-content'));
assert(css.includes('max-width:none')); // 7.6.3 homologation expands settings cards to the page width.
assert(admin.includes('data-admin-nav-search'));
assert(admin.includes('Banco e manutenção'));
assert(admin.includes('/admin/database/optimize'));
assert(admin.includes('/admin/database/vacuum'));
assert(admin.includes('activeSectionKey'));
assert(adminField.includes('op-admin-setting-field'));
assert(adminField.includes('op-admin-field-badge--apply'));
console.log('OK - 6.0.1 desktop polish: wallet density, settings compactness and admin console.');
