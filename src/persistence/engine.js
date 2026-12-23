'use strict';

const SQLITE_ENGINE = 'sqlite';
const UNSUPPORTED_ENGINE_CODE = 'ACERTTAPAY_DB_ENGINE_UNAVAILABLE';

/**
 * E02-A: apenas SQLite esta implementado. Falhar explicitamente ANTES de
 * abrir/migrar o banco impede fallback acidental quando MariaDB for pedido.
 * A selecao administrativa e o MariaDB real pertencem as proximas etapas.
 */
function resolveEngine(selection = process.env.ACERTTAPAY_DB_ENGINE) {
  if (selection === undefined || selection === null || selection === '') return SQLITE_ENGINE;
  if (typeof selection !== 'string') {
    throw new TypeError('Motor de banco deve ser uma string.');
  }
  const normalized = selection.trim().toLowerCase();
  if (!normalized || normalized === SQLITE_ENGINE) return SQLITE_ENGINE;

  const error = new Error(
    `Motor de banco "${normalized}" ainda nao disponivel nesta versao do AcerttaPay. ` +
    'Nenhuma migracao ou fallback automatico sera executado.'
  );
  error.code = UNSUPPORTED_ENGINE_CODE;
  throw error;
}

module.exports = { SQLITE_ENGINE, UNSUPPORTED_ENGINE_CODE, resolveEngine };
