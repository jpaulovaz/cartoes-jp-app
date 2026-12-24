require('dotenv').config();

const { configureRuntimeConfig } = require('./src/bootstrap/runtimeConfig');
const { bootstrapDatabase } = require('./src/bootstrap/databaseBootstrap');
const { getMaintenanceStartup, assertDatabaseBootstrapAllowed } = require('./src/bootstrap/maintenanceMode');

let runtimeModule = null;

function loadRuntimeModule(options = {}) {
  // E08-D: decide before configuring or opening a database or importing runtime.
  if (getMaintenanceStartup().enabled) {
    return require('./src/app/maintenanceServer');
  }
  configureRuntimeConfig(options);
  bootstrapDatabase(options);

  if (!runtimeModule) {
    runtimeModule = require('./server.runtime');
  }

  return runtimeModule;
}

function createApp(options = {}) {
  return loadRuntimeModule(options).createApp(options);
}

function startServer(options = {}) {
  return loadRuntimeModule(options).startServer(options);
}

function startSchedulers(options = {}) {
  return loadRuntimeModule(options).startSchedulers(options);
}

function stopSchedulers(options = {}) {
  return loadRuntimeModule(options).stopSchedulers(options);
}

module.exports = {
  get app() {
    return createApp();
  },
  createApp,
  startServer,
  startSchedulers,
  stopSchedulers,
  bootstrapDatabase: function guardedBootstrapDatabase(options = {}) {
    assertDatabaseBootstrapAllowed();
    return bootstrapDatabase(options);
  }
};

if (require.main === module) {
  startServer();
}
