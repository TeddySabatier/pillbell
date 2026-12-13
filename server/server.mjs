// Pillbell push server: remembers when each device has doses, and wakes it with an empty push at
// those minutes. No dependencies; Node 18 or newer.
//
// What it stores per device (and nothing else): a random id the app made up, the push subscription
// (endpoint URL + keys), the time zone, the dose times ("slots") and pending snoozes. No medication
// names, no doses taken: the phone keeps those, and builds the notification text itself.
//
// Settings come from the environment (see pillbell-push.env.example):
//   VAPID_PUBLIC, VAPID_PRIVATE  from vapid-keys.mjs
//   VAPID_SUBJECT                mailto:you@example.com, a contact for the push services
//   PORT                         default 8787; it only listens on 127.0.0.1, nginx does HTTPS in front
//   DATA_FILE                    default ./data/devices.json
//   ALLOWED_ORIGINS              default https://teddysabatier.github.io (comma-separated)
//   MAX_DEVICES                  default 200; new devices beyond it get 503
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { vapid, okEndpoint } from './webpush.mjs';
import { validTz, cleanSlots, slotDue } from './schedule.mjs';

const env = process.env;
const PORT = Number(env.PORT) || 8787;
const DATA_FILE = path.resolve(env.DATA_FILE || 'data/devices.json');
const ORIGINS = (env.ALLOWED_ORIGINS || 'https://teddysabatier.github.io').split(',').map(s => s.trim()).filter(Boolean);
const MAX_DEVICES = Number(env.MAX_DEVICES) || 200;
const MIN = 60e3;

if (!env.VAPID_PUBLIC || !env.VAPID_PRIVATE || !env.VAPID_SUBJECT) {
  console.error('Missing VAPID_PUBLIC, VAPID_PRIVATE or VAPID_SUBJECT. Run "node vapid-keys.mjs" and put them in the env file.');
  process.exit(1);
}
const push = vapid({ publicKey: env.VAPID_PUBLIC, privateKey: env.VAPID_PRIVATE, subject: env.VAPID_SUBJECT });
const log = (...a) => console.log(new Date().toISOString(), ...a);
const short = id => String(id).slice(0, 6);

// ---------- store: one JSON file ----------
// Written to a temporary file and renamed over the old one: a rename is atomic, so a crash halfway
// through a write never leaves a half-written (unreadable) file behind.
let db = { devices: {}, lastMinute: 0 };
try { db = { ...db, ...JSON.parse(fs.readFileSync(DATA_FILE, 'utf8')) }; } catch (e) { if (e.code !== 'ENOENT') throw e; }
let saveT = null;
function save() {
  clearTimeout(saveT);
  saveT = setTimeout(() => {
    fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
    fs.writeFileSync(DATA_FILE + '.tmp', JSON.stringify(db));
    fs.renameSync(DATA_FILE + '.tmp', DATA_FILE);
  }, 200);
}

// ---------- HTTP ----------
// CORS: the browser only lets the published app call us if our answer names its origin. It is not
// security (curl ignores it), just a rule for browsers, so the endpoints also validate everything.
function cors(req, res) {
  const o = req.headers.origin;
  if (o && ORIGINS.includes(o)) {
    res.setHeader('Access-Control-Allow-Origin', o);
    res.setHeader('Vary', 'Origin');
  }
  return !o || ORIGINS.includes(o);   // no Origin header = not a browser (curl): fine
}
function reply(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(obj));
}
function readJson(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.setEncoding('utf8');
    req.on('data', c => { body += c; if (body.length > 64e3) { reject(Object.assign(new Error('too big'), { status: 413 })); req.destroy(); } });
    req.on('end', () => { try { resolve(JSON.parse(body || '{}')); } catch { reject(Object.assign(new Error('bad json'), { status: 400 })); } });
    req.on('error', reject);
  });
}
const okId = id => typeof id === 'string' && /^[A-Za-z0-9_-]{16,64}$/.test(id);

const routes = {
  'GET /health': () => [200, { ok: true, publicKey: env.VAPID_PUBLIC, time: new Date().toISOString() }],

  // { id, subscription: {endpoint, keys}, tz, slots: [{t, days, end?}] }: create or replace a device
  'POST /subscribe': b => {
    if (!okId(b.id)) return [400, { error: 'id' }];
    if (!b.subscription || !okEndpoint(b.subscription.endpoint)) return [400, { error: 'subscription' }];
    if (typeof b.tz !== 'string' || !validTz(b.tz)) return [400, { error: 'tz' }];
    const slots = cleanSlots(b.slots);
    if (!slots) return [400, { error: 'slots' }];
    const old = db.devices[b.id];
    if (!old && Object.keys(db.devices).length >= MAX_DEVICES) return [503, { error: 'full' }];
    db.devices[b.id] = {
      sub: { endpoint: b.subscription.endpoint, keys: b.subscription.keys || {} },
      tz: b.tz, slots, snoozes: old?.snoozes || [], created: old?.created || Date.now(), updated: Date.now()
    };
    save();
    log(old ? 'updated' : 'subscribed', short(b.id), b.tz, `${slots.length} slots`, new URL(b.subscription.endpoint).host);
    return [200, { ok: true, slots: slots.length }];
  },

  // { id, at }: one extra push at that moment (ms since 1970). The app also uses it, with at = now, for a test.
  'POST /snooze': b => {
    const dev = okId(b.id) && db.devices[b.id];
    if (!dev) return [404, { error: 'unknown id' }];
    const at = Number(b.at), now = Date.now();
    if (!(at > now - 5 * MIN && at < now + 864e5)) return [400, { error: 'at' }];
    dev.snoozes = [...dev.snoozes.filter(t => t > now - MIN), at].sort((x, y) => x - y).slice(-20);
    save();
    log('snooze', short(b.id), new Date(at).toISOString());
    return [200, { ok: true }];
  },

  'POST /unsubscribe': b => {
    if (!okId(b.id)) return [400, { error: 'id' }];
    const had = !!db.devices[b.id];
    delete db.devices[b.id];
    save();
    if (had) log('unsubscribed', short(b.id));
    return [200, { ok: true }];
  }
};

const server = http.createServer(async (req, res) => {
  const allowed = cors(req, res);
  const url = new URL(req.url, 'http://x');
  if (req.method === 'OPTIONS') {   // CORS "preflight": the browser asks before a JSON POST
    if (!allowed) return reply(res, 403, { error: 'origin' });
    res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' });
    return res.end();
  }
  const route = routes[`${req.method} ${url.pathname}`];
  if (!route) return reply(res, 404, { error: 'not found' });
  if (!allowed) return reply(res, 403, { error: 'origin' });
  try {
    const body = req.method === 'POST' ? await readJson(req) : {};
    const [status, obj] = route(body);
    reply(res, status, obj);
  } catch (e) {
    reply(res, e.status || 500, { error: e.status ? e.message : 'server' });
    if (!e.status) log('error', e);
  }
});
// 127.0.0.1 only: unreachable from the internet except through nginx, which adds HTTPS.
server.listen(PORT, '127.0.0.1', () => log(`pillbell push listening on 127.0.0.1:${PORT}, ${Object.keys(db.devices).length} devices, origins ${ORIGINS.join(' ')}`));

// ---------- scheduler ----------
// Wakes a second after every minute starts. It remembers the last minute it handled, so a late timer
// or a restart catches up on the minutes it missed (up to 10; older ones are no use to anyone).
async function tick() {
  const now = Date.now(), cur = Math.floor(now / MIN) * MIN;
  let from = db.lastMinute ? db.lastMinute + MIN : cur;
  from = Math.max(from, cur - 9 * MIN);
  const due = new Set();
  for (const [id, dev] of Object.entries(db.devices)) {
    for (let m = from; m <= cur; m += MIN) if (slotDue(dev, m)) due.add(id);
    if (dev.snoozes.some(t => t <= now)) { due.add(id); dev.snoozes = dev.snoozes.filter(t => t > now); }
  }
  db.lastMinute = cur;
  save();
  await Promise.all([...due].map(async id => {
    const dev = db.devices[id];
    try {
      // TTL 2 h: a dose counts as due for 2 h in the app, so a push that waited longer is no use
      const r = await push.send(dev.sub, { ttl: 7200, urgency: 'high' });
      if (r.status === 404 || r.status === 410) {   // the browser dropped this subscription: forget the device
        delete db.devices[id]; save();
        log('gone', short(id), r.status);
      } else if (r.status >= 400) log('push failed', short(id), r.status, r.body.slice(0, 200));
      else log('pushed', short(id), r.status);
    } catch (e) { log('push error', short(id), e.message); }
  }));
}
function loop() {
  setTimeout(() => { tick().catch(e => log('tick error', e)).finally(loop); }, MIN - (Date.now() % MIN) + 1000);
}
loop();

for (const sig of ['SIGTERM', 'SIGINT']) process.on(sig, () => {
  clearTimeout(saveT);
  fs.mkdirSync(path.dirname(DATA_FILE), { recursive: true });
  fs.writeFileSync(DATA_FILE + '.tmp', JSON.stringify(db)); fs.renameSync(DATA_FILE + '.tmp', DATA_FILE);
  process.exit(0);
});
