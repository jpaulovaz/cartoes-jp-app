'use strict';

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '../..');
const css = fs.readFileSync(path.join(root, 'public/app.css'), 'utf8');
const sw = fs.readFileSync(path.join(root, 'public/sw.js'), 'utf8');

assert.match(css, /UI-07A - Fundacao de densidade e hierarquia/);
assert.match(css, /--op-control-height-desktop:\s*40px/);
assert.match(css, /--op-control-height-touch:\s*46px/);
assert.match(css, /html\[data-op-ui="v4"\] body\s*\{[\s\S]*?font-size:\s*14px/);
assert.match(css, /html\[data-op-ui="v4"\] \.op-page-hero\s*\{[\s\S]*?border:\s*0;[\s\S]*?background:\s*transparent;[\s\S]*?box-shadow:\s*none;/);
assert.match(css, /@media \(min-width: 768px\)[\s\S]*?\.op-btn\s*\{[\s\S]*?min-height:\s*var\(--op-control-height-desktop\)/);
assert.match(css, /@media \(max-width: 767px\)[\s\S]*?\.op-btn\s*\{[\s\S]*?min-height:\s*var\(--op-control-height-touch\)/);
assert.match(css, /\.op-surface-card[\s\S]*?box-shadow:\s*var\(--op-panel-shadow\)/);
assert.match(sw,/acerttapay-static-v8\.0\.35-global-rich-select1/);
assert.match(sw,/acerttapay-runtime-v8\.0\.35-global-rich-select1/);

console.log('OK: UI-07A foundation contract preserved.');
