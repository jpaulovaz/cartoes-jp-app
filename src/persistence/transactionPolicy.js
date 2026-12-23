'use strict';

const TRANSACTION_NOT_SUPPORTED = 'ACERTTAPAY_ASYNC_TRANSACTION_UNAVAILABLE';

/**
 * E02-C: trava de capacidade, NAO implementacao de transacao.
 * Nunca converter Promise retornada pelo adaptador SQLite em db.transaction(fn).
 * O futuro MariaDB tera de reservar uma conexao por transacao.
 */
function requireAsyncTransactionSupport(persistence) {
  if (!persistence || typeof persistence !== 'object') {
    throw new TypeError('Persistencia deve ser um objeto.');
  }
  if (persistence.capabilities?.asyncTransactions !== true ||
      typeof persistence.withTransaction !== 'function') {
    const error = new Error('Transacoes assincronas indisponiveis para este motor nesta versao.');
    error.code = TRANSACTION_NOT_SUPPORTED;
    throw error;
  }
  return persistence.withTransaction.bind(persistence);
}

module.exports = { requireAsyncTransactionSupport, TRANSACTION_NOT_SUPPORTED };
