const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');

test('6.2.2 keeps month participant area limited to avatars and names', () => {
  const month = (read('views/month.ejs') + read('views/partials/month-ledger-rows.ejs'));
  const marker = month.indexOf('data-month-participant-avatars');
  assert.ok(marker >= 0);
  const slice = month.slice(marker, marker + 5000);
  assert.doesNotMatch(slice, />Sem participantes</);
  assert.doesNotMatch(slice, />Parcelada</);
  assert.doesNotMatch(slice, />Recorrente</);
  assert.match(slice, /participantPhoto/);
  assert.match(slice, /participantLabel/);
});

test('current desktop summary preserves the two primary columns with the 7.6.3 typography contract', () => {
  const summary = read('views/summary.ejs');
  const css = read('public/app.css');
  assert.match(summary, /op-summary-primary-grid/);
  assert.match(summary, /op-summary-person-name/);
  assert.match(css, /AcerttaPay 7\.6\.3 - Summary desktop typography consolidated/);
  assert.match(css, /grid-template-columns:\s*minmax\(0, 1\.16fr\) minmax\(0, \.84fr\)/);
  assert.match(css, /op-summary-person-name[\s\S]*white-space:\s*nowrap/);
  assert.match(css, /op-summary-cash-grid[\s\S]*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(css, /op-summary-cash-grid[\s\S]*repeat\(4, minmax\(0, 1fr\)\)/);
});

test('6.2.2 uploads the prepared cropped photo without DataTransfer FileList replacement', () => {
  for (const rel of ['views/people.ejs', 'views/settings.ejs']) {
    const source = read(rel);
    assert.doesNotMatch(source, /new DataTransfer\(\)/);
    assert.match(source, /preparedPhotoFile\s*=\s*prepared\.file/);
    assert.match(source, /payload\.append\('profile_photo', preparedPhotoFile/);
    assert.match(source, /X-AcerttaPay-Async/);
    assert.match(source, /AbortController/);
  }
  const controller = read('src/controllers/people.controller.js');
  assert.match(controller, /respondToPhotoUpload/);
  assert.match(controller, /status\(ok \? 200 : 422\)\.json/);
  assert.match(controller, /\[profile-photo\]/);
});
