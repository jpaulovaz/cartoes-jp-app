'use strict';
// This factory is never called by server.js / the SQLite PM2 runtime.
// Explicit, reviewed OAuth+HTTPS MariaDB startup opt-in is required.
const {createMariaDbPairingProvisioningService}=require('../services/mariadbPairingProvisioning.service');
const {createMariaDbPairingHttpsHandler}=require('./mariadbPairingHttpsTransport');
function createMariaDbPairingTransportOptIn({persistence,pairing,configProvider,publicOrigin,injectedProvisioning,onFailure}){
  const provisioning=injectedProvisioning || createMariaDbPairingProvisioningService({persistence,configProvider});
  return createMariaDbPairingHttpsHandler({pairing,provisioning,publicOrigin,onFailure});
}
module.exports={createMariaDbPairingTransportOptIn};
