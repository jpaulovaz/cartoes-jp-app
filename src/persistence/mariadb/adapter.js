'use strict';

/**
 * E05-A LAB ONLY: MariaDB persistence contract with an INJECTED pool.
 * No connector is imported, no connection is opened at module load or factory
 * creation, and the active AcerttaPay engine remains SQLite.
 *
 * The future pool owner must configure TLS identity verification and safe
 * integer handling; this adapter never reads credentials from the environment.
 */
const { AsyncLocalStorage } = require('node:async_hooks');
const { assertPersistenceContract, validateSql } = require('../contracts');

const ENGINE = 'mariadb';
const ERROR_NESTED = 'ACERTTAPAY_MARIADB_NESTED_TRANSACTION';
const ERROR_SCOPE = 'ACERTTAPAY_MARIADB_TRANSACTION_SCOPE';
const ERROR_UNAWAITED = 'ACERTTAPAY_MARIADB_UNAWAITED_QUERY';
const ERROR_INACTIVE = 'ACERTTAPAY_MARIADB_TRANSACTION_CLOSED';
const ERROR_TAINTED = 'ACERTTAPAY_MARIADB_TRANSACTION_QUERY_FAILED';
const context = new AsyncLocalStorage();

function typedError(code, message) {
  const error = new Error(message);
  error.code = code;
  return error;
}

function normalizeParameters(parameters) {
  if (parameters === undefined) return { values: [], named: false };
  if (Array.isArray(parameters)) return { values: parameters, named: false };
  if (parameters !== null && typeof parameters === 'object' &&
      (Object.getPrototypeOf(parameters) === Object.prototype || Object.getPrototypeOf(parameters) === null)) {
    return { values: parameters, named: true };
  }
  throw new TypeError('MariaDB: SQL parameters must be a positional array or a plain named object.');
}

function queryArguments(sql, parameters, operation) {
  const validated = validateSql(sql).trim();
  // E05-A only exposes application queries, never schema or administrative DDL.
  // Reject multi-statements rather than pretending to parse SQL text safely.
  if (validated.includes(';')) {
    throw new TypeError('MariaDB adapter refuses SQL statement separators.');
  }
  const verb = validated.split(/\s+/, 1)[0].toUpperCase();
  const allowed = operation === 'read'
    ? new Set(['SELECT', 'SHOW', 'DESCRIBE', 'EXPLAIN'])
    : new Set(['INSERT', 'UPDATE', 'DELETE']);
  if (!allowed.has(verb)) {
    throw new TypeError(`MariaDB ${operation} does not accept SQL verb ${verb}.`);
  }
  const binding = normalizeParameters(parameters);
  return binding.named
    ? [{ sql: validated, namedPlaceholders: true }, binding.values]
    : [validated, binding.values];
}

async function queryRows(connection, sql, parameters) {
  const rows = await connection.query(...queryArguments(sql, parameters, 'read'));
  if (!Array.isArray(rows)) {
    throw new TypeError('MariaDB: queryOne/queryAll expected rows, received a command result.');
  }
  return rows;
}

async function executeCommand(connection, sql, parameters) {
  const result = await connection.query(...queryArguments(sql, parameters, 'write'));
  if (!result || typeof result !== 'object' || Array.isArray(result) ||
      !Object.hasOwn(result, 'affectedRows')) {
    throw new TypeError('MariaDB: execute expected a command result with affectedRows.');
  }
  // Never coerce a BigInt ID or amount into Number. The MariaDB connector's
  // bigIntAsNumber/insertIdAsNumber options must remain disabled by the owner.
  return {
    changes: result.affectedRows,
    lastInsertRowid: result.insertId === undefined ? null : result.insertId
  };
}

function createMariaDbPersistence({ pool } = {}) {
  if (!pool || typeof pool.getConnection !== 'function') {
    throw new TypeError('MariaDB adapter requires an injected pool with getConnection().');
  }
  const token = Symbol('mariadb-pool-scope');
  const capabilities = Object.freeze({
    asyncInterface: true,
    nonBlockingIO: true,
    asyncTransactions: true
  });

  function checkOutsideTransaction() {
    if (context.getStore()?.has(token)) {
      throw typedError(ERROR_SCOPE, 'Use the transaction-bound tx methods inside withTransaction().');
    }
  }

  async function withConnection(work) {
    checkOutsideTransaction();
    const connection = await pool.getConnection();
    if (!connection || typeof connection.release !== 'function') {
      throw new TypeError('MariaDB pool returned an invalid connection.');
    }
    let primaryError;
    try {
      if (typeof connection.query !== 'function') {
        throw new TypeError('MariaDB pool returned an invalid connection.');
      }
      return await work(connection);
    } catch (error) {
      primaryError = error;
      throw error;
    } finally {
      try {
        await connection.release();
      } catch (releaseError) {
        if (primaryError) primaryError.releaseCause = releaseError;
        else throw releaseError;
      }
    }
  }

  async function withTransaction(work, options = {}) {
    if (typeof work !== 'function') throw new TypeError('MariaDB transaction work must be a function.');
    if (!options || typeof options !== 'object' || Array.isArray(options) ||
        Object.keys(options).length !== 0) {
      throw new TypeError('MariaDB transaction options are not supported in E05-A.');
    }
    if (context.getStore()?.has(token)) {
      throw typedError(ERROR_NESTED, 'Nested MariaDB transactions are not supported.');
    }

    return withConnection(async connection => {
      if (typeof connection.beginTransaction !== 'function' ||
          typeof connection.commit !== 'function' || typeof connection.rollback !== 'function') {
        throw new TypeError('MariaDB connection lacks transaction methods.');
      }
      await connection.beginTransaction();
      let active = true;
      const pending = new Set();
      // A rejected statement must poison the transaction even if the caller
      // catches and suppresses its Promise. Otherwise a later COMMIT could
      // persist only part of a financial operation after an SQL failure.
      let rejectedStatement = null;

      function track(operation) {
        if (!active) {
          return Promise.reject(typedError(ERROR_INACTIVE, 'MariaDB transaction has ended.'));
        }
        const promise = Promise.resolve().then(operation);
        pending.add(promise);
        // Both branches consume the tracking completion without hiding the
        // original rejection from the caller or adding an unhandled promise.
        promise.then(
          () => pending.delete(promise),
          error => {
            pending.delete(promise);
            if (!rejectedStatement) rejectedStatement = error;
          }
        );
        return promise;
      }
      const tx = Object.freeze({
        engine: ENGINE,
        queryOne: (sql, params) => track(async () => (await queryRows(connection, sql, params))[0] ?? null),
        queryAll: (sql, params) => track(() => queryRows(connection, sql, params)),
        execute: (sql, params) => track(() => executeCommand(connection, sql, params))
      });

      try {
        const parent = context.getStore() || new Set();
        const transactionContext = new Set(parent);
        transactionContext.add(token);
        const value = await context.run(transactionContext, () => work(tx));
        if (pending.size) {
          await Promise.allSettled([...pending]);
          throw typedError(ERROR_UNAWAITED, 'Transaction callback returned with pending SQL operations.');
        }
        if (rejectedStatement) {
          const error = typedError(ERROR_TAINTED, 'MariaDB transaction contains a failed SQL statement; rollback required.');
          error.statementCause = rejectedStatement;
          throw error;
        }
        active = false;
        await connection.commit();
        return value;
      } catch (error) {
        // Do not release/rollback while a non-awaited query is still running.
        if (pending.size) await Promise.allSettled([...pending]);
        active = false;
        try {
          await connection.rollback();
        } catch (rollbackError) {
          error.rollbackCause = rollbackError;
        }
        throw error;
      } finally {
        active = false;
      }
    });
  }

  const persistence = {
    engine: ENGINE,
    capabilities,
    queryOne: (sql, params) => withConnection(async conn => (await queryRows(conn, sql, params))[0] ?? null),
    queryAll: (sql, params) => withConnection(conn => queryRows(conn, sql, params)),
    execute: (sql, params) => withConnection(conn => executeCommand(conn, sql, params)),
    withTransaction
  };
  return Object.freeze(assertPersistenceContract(persistence));
}

module.exports = {
  createMariaDbPersistence,
  ERROR_NESTED, ERROR_SCOPE, ERROR_UNAWAITED, ERROR_INACTIVE, ERROR_TAINTED
};
