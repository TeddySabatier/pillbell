// Module service worker (registered with type: 'module'), so it can use the app's own logic.
// It caches the app so it works offline, and turns the server's empty pushes into dose notifications
// built from the copy of the data in IndexedDB (in the app's language), with Gulped it / Snooze 10 min.
import * as core from './js/core.js';
import * as idb from './js/idb.js';
import { L, setLang } from './js/i18n.js';

const V = 'pillbell-v6-1';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'css/base.css', 'js/main.js', 'js/core.js', 'js/themes.js', 'js/idb.js', 'js/push.js', 'js/i18n.js',
  ...['gumball', 'lidbox', 'strike', 'popsheet', 'sunarc', 'dailydose'].flatMap(t => [`themes/${t}/theme.css`, `themes/${t}/views.js`]),
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/badge-96.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL.map(u => new Request(u, { cache: 'reload' })))).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Works offline from the cache; online it always serves the current version.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const font = url.host === 'fonts.googleapis.com' || url.host === 'fonts.gstatic.com';
  if (url.origin !== location.origin && !font) return;
  const key = req.mode === 'navigate' ? 'index.html' : req;
  // App files: network first, so an update never mixes old and new files; the cache is the offline
  // fallback (and a 3 s timeout keeps a bad connection from hanging the app). Fonts: cache first.
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(key, { ignoreSearch: true });
    const net = fetch(req, font ? {} : { cache: 'no-cache' }).then(r => {
      if (r.ok || r.type === 'opaque') c.put(key, r.clone());
      return r;
    });
    if (font && hit) return hit;
    if (!hit) return net;
    return Promise.race([net.catch(() => hit), new Promise(res => setTimeout(() => res(hit), 3000))]);
  }));
});

// ---------- notifications ----------
// The push carries no data: it only means "look now". The worker reads the medications from
// IndexedDB (the page copies them there on every save), works out what is due, and shows it.
const SNOOZE = 10 * 60e3;
// The push server. A local development copy may point elsewhere; the published app only ever talks to
// the real one, whatever the shared storage says (see js/push.js).
const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const apiOf = push => (LOCAL && push?.api) || 'https://push.coupabois.fr';

// The app's data as the page last saved it, plus doses logged from notifications it hasn't applied yet.
async function loadState() {
  const copy = await idb.get('state');
  if (!copy) return false;
  core.adopt(copy);
  setLang(copy.lang);   // speak the language chosen in the app
  for (const e of (await idb.get('inbox')) || []) if (!core.S.log[e.key]) core.S.log[e.key] = { s: e.s, t: e.t };
  return true;
}

// Doses due now: scheduled, not answered, within the 2 h window (yesterday's too, just after midnight),
// not snoozed. A push can come a little early (clocks differ), so doses up to 2 min ahead count.
async function dueNow(now = new Date()) {
  const snoozed = (await idb.get('snooze')) || {};
  const out = [];
  for (const day of [core.addDays(now, -1), now]) for (const d of core.dosesFor(day)) {
    const st = core.stateOf(d, now);
    if (st === 'due' || (st === 'upcoming' && d.due - now < 2 * 60e3)) if (!(snoozed[d.key] > +now + 30e3)) out.push(d);
  }
  return out;
}

const icon = 'icons/icon-192.png', badge = 'icons/badge-96.png';
function showDose(d) {
  const m = d.med, dose = core.doseText(m);
  return self.registration.showNotification(m.name, {
    body: [dose, L(`due ${d.time}`, `prévu à ${d.time}`)].filter(Boolean).join(' · ') + (m.note ? `\n${m.note}` : ''),
    tag: d.key,              // one notification per dose: a second push replaces it instead of stacking
    renotify: true,          // ...and still makes a sound
    requireInteraction: true,
    icon, badge, data: { key: d.key },
    actions: [{ action: 'take', title: L('Gulped it', 'Avalé') }, { action: 'snooze', title: L('Snooze 10 min', 'Dans 10 min') }]
  });
}

self.addEventListener('push', e => e.waitUntil((async () => {
  const now = new Date();
  if (!(await loadState())) {
    return self.registration.showNotification('Pillbell', { body: L('Time to check your medications.', 'C’est l’heure de vérifier tes médicaments.'), tag: 'pillbell', icon, badge });
  }
  const due = await dueNow(now);
  // Tidy up: notifications for doses no longer due (taken in the app, window over).
  const keep = new Set(due.map(d => d.key));
  for (const n of await self.registration.getNotifications()) if (n.data?.key && !keep.has(n.data.key)) n.close();
  if (due.length) return Promise.all(due.slice(-4).map(showDose));
  // Nothing due. A push must still show something (browsers require it, Safari ends the subscription
  // otherwise): the test message, or a silent one that is closed at once.
  if (((await idb.get('test')) || 0) > +now) {
    await idb.del('test');
    return self.registration.showNotification(L('Pillbell notifications work', 'Les notifications Pillbell marchent'), { body: L('Your doses will show up like this, even when the phone is locked.', 'Tes prises s’afficheront comme ça, même téléphone verrouillé.'), tag: 'pillbell-test', renotify: true, icon, badge });
  }
  await self.registration.showNotification('Pillbell', { body: L('Nothing due right now.', 'Rien à prendre pour l’instant.'), tag: 'pillbell-quiet', silent: true, icon, badge });
  for (const n of await self.registration.getNotifications({ tag: 'pillbell-quiet' })) n.close();
})()));

async function openApp(hash = '#/today') {
  const wins = await clients.matchAll({ type: 'window', includeUncontrolled: true });
  const scope = self.registration.scope;
  for (const w of wins) if (w.url.startsWith(scope)) { await w.focus().catch(() => {}); return w.navigate?.(scope + hash).catch(() => {}); }
  return clients.openWindow(scope + hash);
}
const tellPages = async () => { for (const w of await clients.matchAll({ type: 'window', includeUncontrolled: true })) w.postMessage('pillbell-sync'); };

self.addEventListener('notificationclick', e => {
  const n = e.notification, key = n.data?.key;
  n.close();
  e.waitUntil((async () => {
    if (!key || !e.action) return openApp();   // a tap on the notification itself (iOS has no buttons)
    if (!(await loadState())) return openApp();
    const d = core.info(key);
    if (!d) return openApp();
    if (e.action === 'take') {
      // Same checks as the app: max per day, minimum gap, keep-apart. Any problem = the person decides in the app.
      const chk = core.checkTake(d.med.id, { skipKey: key });
      if (!chk.ok) return openApp();
      const entry = { key, s: 'taken', t: Date.now() };
      await idb.update('inbox', v => [...(v || []).filter(x => x.key !== key), entry]);
      await idb.update('state', c => c ? { ...c, log: { ...c.log, [key]: { s: 'taken', t: entry.t } } } : c);
      return tellPages();
    }
    if (e.action === 'snooze') {
      const until = Date.now() + SNOOZE, push = await idb.get('push');
      try {
        const r = await fetch(apiOf(push) + '/snooze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: push.id, at: until }) });
        if (!r.ok) throw new Error(r.status);
        await idb.update('snooze', v => Object.fromEntries(Object.entries({ ...(v || {}), [key]: until }).filter(([, t]) => t > Date.now() - 864e5)));
      } catch (err) {
        await showDose(d);   // couldn't reach the server: keep the reminder on screen
      }
    }
  })());
});

// The browser renewed the subscription by itself (rare; endpoints can expire). Send the new one to the
// server right away, with the dose times from the saved copy, so pushes keep coming without opening the app.
self.addEventListener('pushsubscriptionchange', e => e.waitUntil((async () => {
  const push = await idb.get('push');
  if (!push || !(await loadState())) return;
  let sub = e.newSubscription;
  if (!sub) {
    const { publicKey } = await fetch(apiOf(push) + '/health').then(r => r.json());
    sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  }
  await fetch(apiOf(push) + '/subscribe', { method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: push.id, subscription: sub.toJSON(), tz: Intl.DateTimeFormat().resolvedOptions().timeZone, slots: core.pushSlots() }) });
})().catch(() => {})));
