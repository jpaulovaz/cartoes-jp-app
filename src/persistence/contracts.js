'use strict';

/**
 * Contrato E02-A (consumidores NOVOS):
 *   queryOne(sql, parameters?)  -> Promise<Row | null>
 *   queryAll(sql, parameters?)  -> Promise<Row[]>
 *   execute(sql, parameters?)   -> Promise<{ changes, lastInsertRowid }>
 *
 * `parameters` e um array posicional ou um objeto de parametros nomeados.
 * Valores (inclusive centavos, NULL e BigInt) nao devem ser convertidos.
 * Transacoes nao fazem parte da E02-A: o contrato futuro exige uma mesma
 * conexao fixa e gerenciamento correto de concorrencia/await.
 */
const REQUIRED_METHODS = Object.freeze(['queryOne', 'queryAll', 'execute']);

function assertPersistenceContract(persistence) {
  if (!persistence || typeof persistence !== 'object') {
    throw new TypeError('Persistencia deve ser um objeto.');
  }
  if (typeof persistence.engine !== 'string' || !persistence.engine) {
    throw new TypeError('Persistencia precisa informar o motor de banco.');
  }
  for (const method of REQUIRED_METHODS) {
    if (typeof persistence[method] !== 'function') {
      throw new TypeError(`Persistencia nao implementa ${method}().`);
    }
  }
  return persistence;
}

function validateSql(sql) {
  if (typeof sql !== 'string' || !sql.trim()) {
    throw new TypeError('A consulta SQL precisa ser uma string nao vazia.');
  }
  return sql;
}

function bindArguments(parameters) {
  if (parameters === undefined) return [];
  if (Array.isArray(parameters)) return parameters;
  if (
    parameters !== null &&
    typeof parameters === 'object' &&
    (Object.getPrototypeOf(parameters) === Object.prototype || Object.getPrototypeOf(parameters) === null)
  ) {
    return [parameters];
  }
  throw new TypeError('Parametros SQL devem ser array ou objeto nomeado.');
}

module.exports = {
  REQUIRED_METHODS,
  assertPersistenceContract,
  validateSql,
  bindArguments
};
