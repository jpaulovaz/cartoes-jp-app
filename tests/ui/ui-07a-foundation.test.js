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
assert.match(sw, /acerttapay-static-(?:v5\.1\.1-ui07(?:a|a1|bcd|e)|v5\.2\.[0123]|v5\.3\.0|v5\.4\.[01]|v5\.5\.1|v5\.6\.0|v5\.7\.2|v6\.(?:0\.[01]|1\.0|2\.[0123]))/);
assert.match(sw, /acerttapay-runtime-(?:v5\.1\.1-ui07(?:a|a1|bcd|e)|v5\.2\.[0123]|v5\.3\.0|v5\.4\.[01]|v5\.5\.1|v5\.6\.0|v5\.7\.2|v6\.(?:0\.[01]|1\.0|2\.[0123]))/);

console.log('OK: UI-07A foundation contract preserved.');
