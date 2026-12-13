// Makes a VAPID key pair: run it ONCE, on the server, and paste the two lines into the env file.
//
//   node vapid-keys.mjs
//
// VAPID keys are an ECDSA key pair on the P-256 curve. The public key goes to the browser when it
// subscribes ("only pushes signed by this key may wake me"); the private key signs a small token on
// every push. Anyone holding the private key can push to your subscribers, so it lives only in the
// env file on the server, never in git.
//
// Both keys are printed base64url-encoded, the format the Web Push spec uses:
//   public  = 65 bytes: 0x04, then the point's x (32 bytes) and y (32 bytes)  ("uncompressed point")
//   private = 32 bytes: the secret number d
import { generateKeyPairSync } from 'node:crypto';

const { privateKey } = generateKeyPairSync('ec', { namedCurve: 'prime256v1' });   // prime256v1 = P-256
const jwk = privateKey.export({ format: 'jwk' });   // { kty, crv, x, y, d }, already base64url
const pub = Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x, 'base64url'), Buffer.from(jwk.y, 'base64url')]);

console.log(`VAPID_PUBLIC=${pub.toString('base64url')}`);
console.log(`VAPID_PRIVATE=${jwk.d}`);
