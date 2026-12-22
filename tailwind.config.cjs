// AcerttaPay: Tailwind 3.4.19 static build. No Tailwind runtime in the browser.
// Semantic colors are read from the existing EJS palette to prevent drift.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const paletteSource = fs.readFileSync(path.join(__dirname, 'views/partials/theme-palette.ejs'), 'utf8');
const paletteJson = paletteSource
  .replace(/'/g, '"')
  .replace(/([,{\s])(\d+)(?=\s*:)/g, '$1"$2"');
const palette = JSON.parse(paletteJson);

module.exports = {
  darkMode: 'class',
  content: [
    './views/**/*.ejs',
    './public/**/*.js',
    './public/**/*.html',
    './src/**/*.js',
    './server.runtime.js'
  ],
  // Dynamic modal size options are selected at runtime; keep all supported widths.
  safelist: [
    'max-w-sm', 'max-w-md', 'max-w-lg', 'max-w-xl', 'max-w-2xl',
    'max-w-3xl', 'max-w-4xl', 'max-w-5xl', 'max-w-6xl', 'max-w-full'
  ],
  theme: {
    extend: {
      fontFamily: { sans: ['Inter', 'sans-serif'] },
      colors: palette,
      boxShadow: {
        soft: '0 4px 14px rgba(20, 33, 40, 0.06)',
        strong: '0 8px 24px rgba(20, 33, 40, 0.1)'
      }
    }
  }
};
