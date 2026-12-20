'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '../..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');
const detail = read('views/detalhamento.ejs');
const css = read('public/rebrand.css');

function section(from, until) {
  const first = detail.indexOf(from);
  const last = detail.indexOf(until, first + from.length);
  assert.ok(first >= 0 && last > first, `Missing script region: ${from}`);
  return detail.slice(first, last);
}
function element(value = '') {
  const listeners = {};
  return {
    value, textContent: value, dataset: {}, hidden: false, disabled: false,
    listeners, children: [], attrs: {}, focused: false,
    addEventListener(type, fn) { listeners[type] = fn; },
    async fire(type, evt = {}) { return listeners[type]?.(evt); },
    click() { return this.fire('click'); },
    focus() { this.focused = true; },
    setAttribute(key, value) { this.attrs[key] = value; },
    append(...children) { this.children.push(...children); },
    before(node) { this.parentHolder = node; }
  };
}

const pencilPath = 'M12 20h9M16.5 3.5a2.12';
const confirmPath = 'm5 12 4 4L19 6';
const cancelPath = 'M18 6 6 18M6 6l12 12';

test('8.0.13: Entradas e Saídas exibem nome com lápis e exatamente duas ações quando editados', () => {
  assert.equal((detail.match(/data-finance-description-inline data-finance-id=/g) || []).length, 2);
  assert.equal((detail.match(/data-finance-description-text>/g) || []).length, 2);
  assert.equal((detail.match(/data-finance-description-confirm title=/g) || []).length, 2);
  assert.equal((detail.match(/data-finance-description-cancel title=/g) || []).length, 2);
  assert.equal((detail.match(/class="ap-dashboard-finance-description"/g) || []).length, 2);
  assert.doesNotMatch(detail, /onchange="updateRow\(<%= fin\.id %>, 'description'/);
  for (const path of [pencilPath, confirmPath, cancelPath]) assert.ok(detail.includes(path));
  assert.match(detail, /<% if \(!isClosed\) \{ %><button type="button" class="ap-dashboard-pencil" data-finance-description-edit/);
  assert.match(detail, /<% if \(!isClosed\) \{ %>\s+<div class="ap-dashboard-finance-name__editor"/);
});

test('8.0.13: descrição principal aparece também no modal, com o mesmo input de persistência do formulário', () => {
  assert.equal((detail.match(/data-finance-modal-description data-finance-description-editing="0"/g) || []).length, 1);
  assert.match(detail, /data-finance-modal-description-text/);
  assert.match(detail, /data-finance-modal-description-edit/);
  assert.match(detail, /data-finance-modal-description-confirm/);
  assert.match(detail, /data-finance-modal-description-cancel/);
  assert.equal((detail.match(/id="finance-description-input"/g) || []).length, 1);
  assert.match(detail, /const description = \(financeRefs\.descriptionInput\?\.value \|\| ''\)\.trim\(\)/);
  assert.match(detail, /data-finance-description-editing="1"/);
  assert.match(detail, /payload = \{\s+description,\s+items: financeModalState\.amountMode === 'variable' \? readVariableItems\(\{ validate: true \}\)/);
});

test('8.0.13: a descrição de cada linha antiga é independente; rascunhos começam editáveis', () => {
  const src = section('function createVariableItemRow(item = {})', 'function syncVariableEmptyState()');
  assert.match(src, /const isDraft = !\(item\.id \|\| item\.item_id\);/);
  assert.match(src, /if \(!input \|\| isDraft\) return;/);
  assert.match(src, /decorateVariableField\(sourceInput, 'source'\);/);
  assert.match(src, /kind === 'source' \? 'Editar descrição'/);
  assert.match(src, /kind === 'source' \? input\.value\.trim\(\)/);
  assert.match(src, /kind === 'source' && !input\.value\.trim\(\)/);
  assert.match(src, /sourceInput\.value = item\.item_source \|\| item\.source \|\| '';/);
  assert.match(detail, /const sourceValue = \(row\.querySelector\('\[data-variable-item-source\]'\)\?\.value \|\| ''\)\.trim\(\)/);
  assert.doesNotMatch(src, /fetchJson\(|location\.reload\(\)/);
});

test('8.0.13: CSS mantém uma única visualização, campos alinhados e ações ao lado das descrições', () => {
  assert.match(css, /\.ap-dashboard-finance-name__view\[hidden\]/);
  assert.match(css, /\.ap-dashboard-finance-name__editor\[hidden\]/);
  assert.match(css, /\.ap-dashboard-finance-name__actions\[hidden\]/);
  assert.match(css, /\.ap-dashboard-variable-inline--source \{ grid-template-columns: minmax\(0,1fr\) auto;/);
  assert.match(css, /\.ap-dashboard-variable-inline--source \.ap-dashboard-variable-view \{ grid-column: 1 \/ -1; \}/);
  assert.match(css, /\.ap-dashboard-variable-inline > input\[hidden\]/);
  assert.match(css, /max-width: 389px/);
  assert.match(css, /color: var\(--ap-ink\)/);
  assert.doesNotMatch(css.slice(css.indexOf('/* Shared description editor'), css.indexOf('/* Alert banner')), /!important/);
});

test('8.0.13: confirma nome externo somente após resposta do backend, cancela sem gravar e protege falhas', async () => {
  const rootNode = element();
  rootNode.dataset.financeId = '21';
  const input = element('Salário');
  const label = element('Salário');
  const view = element();
  const editor = element(); editor.hidden = true;
  const pencil = element();
  const confirm = element();
  const cancel = element();
  const nodes = {
    '[data-finance-description-input]': input,
    '[data-finance-description-view]': view,
    '[data-finance-description-editor]': editor,
    '[data-finance-description-text]': label,
    '[data-finance-description-edit]': pencil,
    '[data-finance-description-confirm]': confirm,
    '[data-finance-description-cancel]': cancel
  };
  rootNode.querySelector = (sel) => nodes[sel];
  let requestCount = 0;
  const requests = [];
  let reject = false;
  const messages = [];
  const context = {
    document: { querySelectorAll: (sel) => { assert.equal(sel, '[data-finance-description-inline]'); return [rootNode]; } },
    detailToast: (...args) => messages.push(args),
    updateRow: async (id, field, value) => {
      requestCount++; requests.push({id,field,value});
      if (reject) throw new Error('Competência fechada');
      return { finance: { description: value } };
    }
  };
  vm.runInNewContext(section('function bindFinanceDescriptionEditors() {', 'async function openFixedValueEditor'), context);
  context.bindFinanceDescriptionEditors();

  await pencil.click();
  assert.equal(view.hidden, true);
  assert.equal(editor.hidden, false);
  input.value = 'Não salvar';
  await cancel.click();
  assert.equal(label.textContent, 'Salário');
  assert.equal(input.value, 'Salário');
  assert.equal(requestCount, 0);

  await pencil.click();
  input.value = '  Salário novo  ';
  assert.equal(label.textContent, 'Salário');
  await confirm.click();
  assert.deepEqual(requests[0], { id:'21', field:'description', value:'Salário novo' });
  assert.equal(label.textContent, 'Salário novo');
  assert.equal(view.hidden, false);
  assert.equal(editor.hidden, true);

  await pencil.click();
  input.value = '   ';
  await confirm.click();
  assert.equal(requestCount, 1);
  assert.equal(editor.hidden, false);
  assert.ok(messages.some(([message]) => /descrição/i.test(message)));

  input.value = 'Tentativa falha'; reject = true;
  await confirm.click();
  assert.equal(label.textContent, 'Salário novo');
  assert.equal(editor.hidden, false);
  assert.equal(confirm.disabled, false);
  assert.equal(cancel.disabled, false);
  await cancel.click();
  assert.equal(label.textContent, 'Salário novo');
});

test('8.0.13: nome do modal confirma somente localmente, cancela, respeita criação e mês fechado', async () => {
  const refs = {
    descriptionRoot: element(),
    descriptionInput: element('Contas da casa'),
    descriptionViewText: element(),
    descriptionView: element(),
    descriptionEditor: element(),
    descriptionActions: element(),
    descriptionEditButton: element()
  };
  const confirm = element(), cancel = element();
  refs.descriptionRoot.querySelector = (sel) => ({
    '[data-finance-modal-description-confirm]': confirm,
    '[data-finance-modal-description-cancel]': cancel
  })[sel];
  const state = { action: 'edit-variable', readOnly: false };
  const warnings = [];
  const context = { financeRefs: refs, financeModalState: state, detailToast: (message) => warnings.push(message) };
  vm.runInNewContext(section('function syncFinanceModalDescriptionState() {', 'function applyFinanceModalState() {'), context);
  context.syncFinanceModalDescriptionState(); context.bindFinanceModalDescription();
  assert.equal(refs.descriptionView.hidden, false);
  assert.equal(refs.descriptionEditor.hidden, true);
  assert.equal(refs.descriptionViewText.textContent, 'Contas da casa');

  await refs.descriptionEditButton.click();
  assert.equal(refs.descriptionView.hidden, true);
  assert.equal(refs.descriptionEditor.hidden, false);
  assert.equal(refs.descriptionRoot.dataset.financeDescriptionEditing, '1');
  refs.descriptionInput.value = '  Comprovantes  ';
  await confirm.click();
  assert.equal(refs.descriptionInput.value, 'Comprovantes');
  assert.equal(refs.descriptionViewText.textContent, 'Comprovantes');
  assert.equal(refs.descriptionRoot.dataset.financeDescriptionEditing, '0');

  await refs.descriptionEditButton.click();
  refs.descriptionInput.value = 'Alteração cancelada';
  await cancel.click();
  assert.equal(refs.descriptionInput.value, 'Comprovantes');
  assert.equal(refs.descriptionViewText.textContent, 'Comprovantes');

  await refs.descriptionEditButton.click();
  refs.descriptionInput.value = '  ';
  await confirm.click();
  assert.equal(refs.descriptionRoot.dataset.financeDescriptionEditing, '1');
  assert.match(warnings[0], /nome/i);
  await cancel.click();

  state.action = 'create'; refs.descriptionInput.value = '';
  context.syncFinanceModalDescriptionState();
  assert.equal(refs.descriptionView.hidden, true);
  assert.equal(refs.descriptionEditor.hidden, false);
  assert.equal(refs.descriptionActions.hidden, true);

  state.action = 'edit-variable'; state.readOnly = true;
  context.syncFinanceModalDescriptionState();
  assert.equal(refs.descriptionView.hidden, false);
  assert.equal(refs.descriptionEditButton.hidden, true);
  await refs.descriptionEditButton.click();
  assert.equal(refs.descriptionView.hidden, false);
});

test('8.0.13: descrição individual alterna visualização/edição e não duplica formulário', async () => {
  const input = element('Conta internet');
  const warnings = [];
  const context = {
    isDraft: false,
    financeModalState: { readOnly: false },
    document: { createElement: () => element() },
    financeFieldIcon: (kind) => `<svg data-icon="${kind}"></svg>`,
    formatFinanceItemDate: (value) => value,
    formatCurrency: (value) => String(value),
    getMoneyMaskApi: () => ({ toCents: () => 0 }),
    detailToast: (message) => warnings.push(message),
    refreshFinanceTotalPreview() {}
  };
  vm.runInNewContext(section('function decorateVariableField(input, kind) {', "decorateVariableField(dateInput, 'date');"), context);
  context.decorateVariableField(input, 'source');
  const holder = input.parentHolder;
  assert.ok(holder);
  assert.match(holder.className, /ap-dashboard-variable-inline--source/);
  const [view, ,actions] = holder.children;
  const [text,pencil] = view.children;
  const [confirm,cancel] = actions.children;
  assert.equal(input.hidden, true);
  assert.equal(text.textContent, 'Conta internet');
  assert.equal(view.hidden, false);

  await pencil.click();
  assert.equal(input.hidden, false);
  assert.equal(view.hidden, true);
  assert.equal(holder.dataset.financeDescriptionEditing, '1');
  input.value = '  Conta internet janeiro  ';
  await confirm.click();
  assert.equal(input.value, 'Conta internet janeiro');
  assert.equal(text.textContent, 'Conta internet janeiro');
  assert.equal(holder.dataset.financeDescriptionEditing, '0');

  await pencil.click();
  input.value = '';
  await confirm.click();
  assert.equal(holder.dataset.financeDescriptionEditing, '1');
  assert.ok(warnings.length);
  await cancel.click();
  assert.equal(input.value, 'Conta internet janeiro');
  assert.equal(text.textContent, 'Conta internet janeiro');
  assert.equal(input.hidden, true);

  context.isDraft = true;
  const draft = element('');
  context.decorateVariableField(draft, 'source');
  assert.equal(draft.parentHolder, undefined);
});

test('8.0.13: salvamento do modal bloqueia descrição pendente, preserva backend e gravação central', async () => {
  const alerts=[];
  const editing = element();
  const nameInput = element('Ainda editando');
  editing.querySelector = () => nameInput;
  const context = {
    financeModalState: { readOnly: false },
    financeRefs: { modal: { querySelector: () => editing } },
    detailToast: (message) => alerts.push(message)
  };
  vm.runInNewContext(section('async function saveFinanceModal() {', 'function calculatePad() {'), context);
  await context.saveFinanceModal();
  assert.equal(nameInput.focused, true);
  assert.match(alerts[0], /confirme ou cancele/i);
  assert.match(detail, /submitFinanceWithNameReview\(`\/finances\/variable\/\$\{financeModalState\.financeId\}`/);
  assert.match(detail, /submitFinanceWithNameReview\(`\/finances\/update\/\$\{id\}`/);
  assert.match(detail, /financeModalState\.readOnly = !!data\.isClosed/);
});

test('8.0.13: sintaxe EJS/JS, versão e cache coerentes', () => {
  const script = detail.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(script);
  assert.doesNotThrow(() => new vm.Script(script[1].replace(/<%[-=]?[\s\S]*?%>/g,'0')));
  assert.equal(JSON.parse(read('package.json')).version, '8.0.35');
  assert.equal(JSON.parse(read('package-lock.json')).packages[''].version, '8.0.35');
  assert.match(read('public/sw.js'), /v8\.0\.35-global-rich-select1/);
});
