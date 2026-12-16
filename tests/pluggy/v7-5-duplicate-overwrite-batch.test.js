'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const ejs = require('ejs');

const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const templatePath = path.join(root, 'views/partials/pluggy-duplicate-review.ejs');
const template = fs.readFileSync(templatePath, 'utf8');
const routes = read('src/pluggy/routes.js');
const app = read('public/app.js');

function candidate(id, description = `Compra ${id}`, origin = 'MANUAL') {
  return { id, description, origin, date: '2026-12-12', amountCents: 5390, dueMonth: 1, dueYear: 2027 };
}

function duplicateRow(overrides = {}) {
  const matches = overrides.matches || [candidate(4209, 'YOUTUBE PREMIUM')];
  return {
    id: 70,
    context: 'owner',
    owner_name: 'Titular',
    local_description: matches[0]?.description || 'Compra local',
    local_date: '2026-12-12',
    local_amount_cents: 5390,
    local_origin: 'Manual',
    local_due_month: 1,
    local_due_year: 2027,
    pluggy_description: 'GOOGLE YOUTUBE PREMIUM SAO PAULO BRA',
    pluggy_amount_cents: 5390,
    pluggy_card_last4: '0402',
    purchase_date: '2026-12-12',
    pluggy_status: 'PENDING',
    details: { matches, bankIdentityMatch: false },
    ...overrides
  };
}

function render(rows) {
  return ejs.render(template, {
    duplicateCases: rows,
    openDuplicateReview: true,
    duplicateCloseHref: '/pluggy',
    duplicateOpenHref: '/pluggy?duplicidades=1',
    pluggyCSRF: 'csrf-test'
  }, { filename: templatePath });
}

test('7.5.0 removes the redundant existing-purchase picker for a unique manual target', () => {
  const html = render([duplicateRow()]);
  assert.match(html, /name="target_id" value="4209"/);
  assert.doesNotMatch(html, /<select[^>]+name="target_id"/);
  assert.doesNotMatch(html, />Compra existente\s*</);
  assert.match(html, /op-btn op-btn-secondary op-btn--compact" type="submit">Manter existente/);
  assert.match(html, /op-btn op-btn-secondary op-btn--compact" type="submit">Importar também/);
  assert.match(html, /op-btn op-btn-danger op-btn--compact" type="submit">Importar e sobrescrever/);
  assert.match(html, /data-confirm-title="Importar e sobrescrever esta compra\?"/);
  assert.match(html, /ID local, a categoria manual e os rateios serão preservados/);
});

test('7.5.0 keeps a target picker only for genuinely ambiguous manual matches', () => {
  const html = render([duplicateRow({ matches: [candidate(4209, 'Compra A'), candidate(4245, 'Compra B')] })]);
  assert.match(html, />Compra existente\s*</);
  assert.match(html, /<select[^>]+name="target_id"[^>]*required/);
  assert.match(html, /Compra A \(#4209\)/);
  assert.match(html, /Compra B \(#4245\)/);
  assert.match(html, /name="action" value="overwrite_all"/);
  assert.match(html, /Importar e sobrescrever todas<\/button>/);
  assert.match(html, /type="submit" disabled/);
});

test('7.5.0 offers confirmed batch overwrite only for unique owner/manual cases', () => {
  const html = render([
    duplicateRow({ id: 70, matches: [candidate(4209)] }),
    duplicateRow({ id: 71, context: 'shared', matches: [candidate(4210)] }),
    duplicateRow({ id: 72, matches: [candidate(4211), candidate(4212)] })
  ]);
  assert.match(html, /1 compra local elegível será atualizada/);
  assert.match(html, /data-confirm-title="Importar e sobrescrever todas as compras elegíveis\?"/);
  assert.match(html, /data-confirm-action-label="Importar e sobrescrever todas"/);
  assert.match(html, /name="action" value="overwrite_all"/);
  assert.match(html, /title="1 caso elegível"/);
});

test('7.5.0 backend batch path preserves ambiguity and financial safeguards', () => {
  assert.match(routes, /\['keep_all','include_all','overwrite_all'\]/);
  assert.match(routes, /row\.context==='owner'/);
  assert.match(routes, /!row\.details\?\.bankIdentityMatch/);
  assert.match(routes, /matches\.length===1&&manualCandidates\.length===1/);
  assert.match(routes, /resolveDuplicateCase\(req\.user\.id,row\.id,'overwrite_existing'/);
  assert.match(routes, /skipped\+\+/);
  assert.match(routes, /ambiguidade, compartilhamento ou proteção financeira/);
  assert.match(app, /async function confirmDangerAction/);
  assert.match(app, /tone: 'error'/);
  assert.match(app, /tone: 'danger'/);
  assert.match(app, /form\.dataset\.confirmTitle/);
  assert.match(app, /HTMLFormElement\.prototype\.submit\.call\(form\)/);
});
