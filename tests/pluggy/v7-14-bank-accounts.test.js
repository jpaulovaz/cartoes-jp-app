'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '../..');
const read = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
const {
  directSelfTransferSignal,
  creditCardPaymentSignal,
  counterparty,
  categoryLabel,
  operationLabel,
  normalizeMonth,
  bankHistoryStart
} = require('../../src/services/bankAccounts.service');

const UUID = '11111111-1111-4111-8111-111111111111';

test('7.14.0: conta BANK nasce opt-in e migration nao chama rede', () => {
  const schema = read('src/bank-accounts/schema-v714.js');
  const migration = read('scripts/migrate.js');
  assert.match(schema, /CREATE TABLE IF NOT EXISTS pluggy_bank_accounts/);
  assert.match(schema, /enabled INTEGER NOT NULL DEFAULT 0/);
  assert.match(schema, /CREATE TABLE IF NOT EXISTS pluggy_bank_transactions/);
  assert.doesNotMatch(schema, /fetch\(|axios|https:\/\//i);
  assert.match(migration, /migrateBankAccountsV714\(db\)/);
});

test('7.14.0: schema bancario nao persiste documentos ou paymentData bruto', () => {
  const schema = read('src/bank-accounts/schema-v714.js');
  const repository = read('src/repositories/bankAccounts.repository.js');
  for (const forbidden of ['tax_number', 'document_number', 'cpf', 'cnpj', 'payment_data_json', 'raw_payment_data']) {
    assert.doesNotMatch(schema.toLowerCase(), new RegExp(forbidden));
  }
  assert.doesNotMatch(repository, /documentNumber|taxNumber/);
  assert.match(schema, /source_fingerprint TEXT/);
  assert.match(schema, /transaction_id TEXT NOT NULL/);
});

test('7.14.0: transferencia propria aceita categoria oficial e documento em memoria', () => {
  assert.equal(directSelfTransferSignal({ category: 'Same person transfer' }, ''), 'pluggy_category');
  assert.equal(directSelfTransferSignal({
    category: 'Transfer - PIX',
    type: 'DEBIT',
    paymentData: { receiver: { documentNumber: { value: '123.456.789-01' } } }
  }, '12345678901'), 'payment_data');
  assert.equal(directSelfTransferSignal({
    category: 'Transfer - PIX',
    type: 'DEBIT',
    paymentData: { receiver: { documentNumber: { value: '98765432100' } } }
  }, '12345678901'), null);
});

test('7.14.0: pagamento de fatura usa categoria ou descricao forte', () => {
  assert.equal(creditCardPaymentSignal({ category: 'Credit card payment' }), 'pluggy_category');
  assert.equal(creditCardPaymentSignal({ category: 'Transfers', description: 'Pagamento efetuado - Pagamento Fatura - Titular' }), 'description');
  assert.equal(creditCardPaymentSignal({ category: 'Transfer - PIX', description: 'Pix enviado - Banco X' }), null);
});

test('7.14.0: descricao vira contraparte sem depender de merchant', () => {
  assert.equal(counterparty({ type: 'DEBIT', description: 'Pagamento de Pix QR Code COMPANHIA ULTRAGAZ S A' }), 'Companhia Ultragaz S A');
  assert.equal(counterparty({ type: 'CREDIT', description: 'Pix recebido - ALISSON REBELO MACHADO' }), 'Alisson Rebelo Machado');
  assert.equal(counterparty({
    type: 'DEBIT',
    description: 'Pix enviado - descricao fallback',
    paymentData: { receiver: { name: 'LOJA TESTE LTDA' } }
  }), 'Loja Teste Ltda');
});

test('7.14.0: rotulos sao apenas apresentacao e mes e validado', () => {
  assert.equal(categoryLabel('Salary'), 'Salário');
  assert.equal(categoryLabel('Groceries'), 'Mercado');
  assert.equal(categoryLabel('Categoria desconhecida'), 'Categoria desconhecida');
  assert.equal(operationLabel('FOLHA_PAGAMENTO'), 'Folha de pagamento');
  assert.equal(normalizeMonth('2026-12'), '2026-12');
  assert.notEqual(normalizeMonth('2026-13'), '2026-13');
});

test('7.14.0: fallback bancario respeita a pausa de consultas do Item', () => {
  const l5 = read('src/pluggy/sync-l5.js');
  assert.match(l5, /b\.enabled=1 AND b\.remote_present=1 AND i\.auto_sync_enabled=1/);
});

test('7.14.0: identidade primaria bancaria e transactionId Pluggy, providerId nao e requerido', () => {
  const schema = read('src/bank-accounts/schema-v714.js');
  const service = read('src/services/bankAccounts.service.js');
  assert.match(schema, /PRIMARY KEY\(user_id, item_id, account_id, transaction_id\)/);
  assert.doesNotMatch(schema, /provider_id\s+TEXT\s+NOT NULL/i);
  assert.match(service, /transactionId:validateUuid\(tx\?\.id\)/);
  assert.doesNotMatch(service, /merchantName|merchantBusinessName/);
});

test('7.14.0: UUID de exemplo usado nos contratos continua valido', () => {
  assert.match(UUID, /^[0-9a-f-]{36}$/);
});


test('7.14.0: janela bancaria e limitada a 12 meses sem apagar historico que saiu da janela', () => {
  assert.equal(bankHistoryStart(new Date('2026-12-17T15:00:00.000Z')), '2025-12-17T00:00:00.000Z');
  const repository = read('src/repositories/bankAccounts.repository.js');
  const service = read('src/services/bankAccounts.service.js');
  assert.match(repository, /transaction_date>=\?/);
  assert.match(repository, /replaceTransactions\(userId,itemId,accountId,rows=\[\],windowStartIso=/);
  assert.match(service, /row\.transactionDate>=windowStartIso/);
});

test('7.14.0: pareamento entre contas exige sinal direto para evitar falso positivo por mesmo valor', () => {
  const service = read('src/services/bankAccounts.service.js');
  assert.match(service, /if\(!Number\(debit\.is_self_transfer\) && !Number\(credit\.is_self_transfer\)\)continue/);
  assert.match(service, /PAIR_WINDOW_MS = 5 \* 60 \* 1000/);
});
