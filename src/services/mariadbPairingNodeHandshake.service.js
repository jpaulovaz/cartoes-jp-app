'use strict';
// M5-E destination-side state machine. Keys stay in memory until the real
// installer has a private, durable keystore and atomic activation procedure.
const crypto=require('node:crypto');
const {originUrl,proofMessage}=require('./mariadbInstancePairing.service');
const {buildDestinationClaim,openBootstrapBundle}=require('./mariadbPairingProvisioning.service');
function fail(code){let e=new Error(code);e.code=code;return e;}
function hex64(value){if(typeof value!=='string'||!/^[a-f0-9]{64}$/.test(value))throw fail('M5E_CHALLENGE_INVALID');return value;}
function createMariaDbPairingNodeHandshake({client,destinationOrigin,signingPrivateKey,encryptionPrivateKey}={}){
  if(!client||typeof client.post!=='function'||signingPrivateKey?.asymmetricKeyType!=='ed25519'||
    encryptionPrivateKey?.asymmetricKeyType!=='x25519')throw fail('M5E_NODE_DEPENDENCIES_REQUIRED');
  const origin=originUrl(destinationOrigin);
  const signingPublicKey=crypto.createPublicKey(signingPrivateKey);
  const encryptionPublicKey=crypto.createPublicKey(encryptionPrivateKey);
  let pending=null,consumed=false;
  return Object.freeze({
    async start(){
      if(pending||consumed)throw fail('M5E_ALREADY_REQUESTED');
      // Generate no admin credentials or Google OAuth config on the new node.
      const challenge=await client.post('challenge',{destinationOrigin:origin,
        publicKeyDerBase64:signingPublicKey.export({format:'der',type:'spki'}).toString('base64')});
      const row={request_id:hex64(challenge.requestId),window_id:hex64(challenge.windowId),
        challenge_hex:hex64(challenge.challenge),destination_origin:origin};
      const signature=crypto.sign(null,proofMessage(row),signingPrivateKey).toString('base64');
      const proof=await client.post('proof',{requestId:row.request_id,signatureBase64:signature});
      if(proof.verified!==true)throw fail('M5E_PROOF_REJECTED');
      pending={requestId:row.request_id,windowId:row.window_id};
      return Object.freeze({requestId:pending.requestId,windowId:pending.windowId,
        waitingForAdminConsent:true});
    },
    async receiveApprovedConfiguration(){
      if(!pending||consumed)throw fail('M5E_PENDING_REQUEST_REQUIRED');
      const claim=buildDestinationClaim({windowId:pending.windowId,requestId:pending.requestId,
        destinationOrigin:origin,signingPrivateKey,encryptionPublicKey});
      const bundle=await client.post('bundle',claim);
      const opened=openBootstrapBundle({bundle,encryptionPrivateKey,expectedRequestId:pending.requestId,
        expectedDestinationOrigin:origin});
      consumed=true;pending=null;
      return opened;
    }
  });
}
module.exports={createMariaDbPairingNodeHandshake};
