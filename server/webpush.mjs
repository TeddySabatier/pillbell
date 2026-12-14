// Sending one empty Web Push message (RFC 8030 + VAPID, RFC 8292), with nothing but node:crypto and node:https.
//
// A push is an HTTPS POST to the subscription's endpoint, a URL on the browser maker's push service
// (fcm.googleapis.com for Chrome, web.push.apple.com for Safari, ...). The push service then wakes the
// phone over the connection the OS always keeps open to it. Our POST carries:
//   Authorization: vapid t=<JWT>, k=<our public key>   proves we are the server the user subscribed to
//   TTL: <seconds>      how long the push service keeps the message if the phone is offline
//   Urgency: high       deliver now, even in battery saver / doze
//   no body             nothing to encrypt; the service worker builds the notification from the phone's data
import { createPrivateKey, createPublicKey, sign, verify } from 'node:crypto';
import https from 'node:https';

// Push services we agree to POST to. A subscription's endpoint comes from the browser, but our API is
// public, so anyone could send us "endpoint": "https://some-internal-host/..." and make this server
// request it (server-side request forgery). Only these hosts are accepted.
export const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /^updates\.push\.services\.mozilla\.com$/, /^web\.push\.apple\.com$/, /^[\w-]+\.notify\.windows\.com$/];
// Returns the normalised endpoint URL, or null. Only a plain string, https, default port, no user:password@,
// a reasonable length, and one of the hosts above.
export const okEndpoint = s => {
  if (typeof s !== 'string' || s.length > 1024) return null;
  try {
    const u = new URL(s);
    return u.protocol === 'https:' && !u.port && !u.username && !u.password && PUSH_HOSTS.some(r => r.test(u.hostname)) ? u.href : null;
  } catch { return null; }
};

export function vapid({ publicKey, privateKey, subject }) {
  const pub = Buffer.from(publicKey, 'base64url');
  if (pub.length !== 65 || pub[0] !== 4) throw new Error('VAPID_PUBLIC is not a P-256 public key (run vapid-keys.mjs)');
  // node wants the key as a JWK: the private number d plus the public point (x, y)
  const jwk = { kty: 'EC', crv: 'P-256', x: pub.subarray(1, 33).toString('base64url'), y: pub.subarray(33).toString('base64url') };
  const key = createPrivateKey({ format: 'jwk', key: { ...jwk, d: privateKey } });
  // node accepts a private number from one key pair with the public point of another; every push would
  // then fail with 403 and no clear reason. Sign once and check it with the public key, at start-up.
  const probe = Buffer.from('pillbell'), probeSig = sign('sha256', probe, { key, dsaEncoding: 'ieee-p1363' });
  if (!verify('sha256', probe, { key: createPublicKey({ format: 'jwk', key: jwk }), dsaEncoding: 'ieee-p1363' }, probeSig)) {
    throw new Error('VAPID_PRIVATE does not belong to VAPID_PUBLIC (copy both lines from the same vapid-keys.mjs run)');
  }
  if (!/^(mailto:\S+@\S+|https:\/\/\S+)$/.test(subject)) throw new Error('VAPID_SUBJECT must be mailto:you@example.com or an https:// URL (Apple refuses anything else)');
  const cache = new Map();   // audience -> { jwt, exp }; one token per push service, reused for an hour

  // The JWT: base64url(header) . base64url(claims) . base64url(signature)
  //   aud  the push service's origin (the token is only valid there)
  //   exp  expiry, at most 24 h ahead
  //   sub  a contact for the push service operator (mailto: or https:)
  function token(aud) {
    const now = Math.floor(Date.now() / 1000), hit = cache.get(aud);
    if (hit && hit.exp - now > 3600) return hit.jwt;
    const exp = now + 12 * 3600;
    const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url');
    const data = `${b64({ typ: 'JWT', alg: 'ES256' })}.${b64({ aud, exp, sub: subject })}`;
    // ES256 = ECDSA P-256 + SHA-256. JWTs want the raw 64-byte r||s signature ("ieee-p1363"),
    // not the DER encoding node produces by default.
    const sig = sign('sha256', Buffer.from(data), { key, dsaEncoding: 'ieee-p1363' });
    const jwt = `${data}.${sig.toString('base64url')}`;
    for (const [a, v] of cache) if (v.exp - now <= 3600) cache.delete(a);   // stale tokens go
    if (cache.size > 50) cache.clear();   // a flood of Windows subdomains can't grow it for ever
    cache.set(aud, { jwt, exp });
    return jwt;
  }

  // Resolves to the push service's HTTP status: 201 = accepted; 404/410 = subscription gone for good.
  function send(subscription, { ttl = 7200, urgency = 'high', topic } = {}) {
    const url = new URL(subscription.endpoint);
    const headers = {
      Authorization: `vapid t=${token(url.origin)}, k=${publicKey}`,
      TTL: String(ttl), Urgency: urgency, 'Content-Length': '0',
      ...(topic ? { Topic: topic } : {})   // a newer push with the same topic replaces an undelivered older one
    };
    return new Promise((resolve, reject) => {
      // timeout = 15 s of silence; the deadline caps the whole exchange, so a response that trickles
      // in byte by byte can't hold the scheduler (which waits for every push of the minute).
      const deadline = setTimeout(() => req.destroy(new Error('deadline')), 20000);
      const done = f => v => { clearTimeout(deadline); f(v); };
      const req = https.request(url, { method: 'POST', headers, timeout: 15000 }, res => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', c => { body += c; if (body.length > 2000) { body = body.slice(0, 2000); res.destroy(); done(resolve)({ status: res.statusCode, body, retryAfter: res.headers['retry-after'] }); } });
        res.on('end', () => done(resolve)({ status: res.statusCode, body, retryAfter: res.headers['retry-after'] }));
        res.on('error', done(reject));
      });
      req.on('timeout', () => req.destroy(new Error('timeout')));
      req.on('error', done(reject));
      req.end();
    });
  }

  return { send, token };
}
