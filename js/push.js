// Notifications through web push (the server is in /server, see server/README.md).
//
// Turning them on:
//   1. Notification.requestPermission()      the phone asks "Allow notifications?" (must follow a tap)
//   2. GET /health                           the server's VAPID public key
//   3. pushManager.subscribe({ applicationServerKey: thatKey, userVisibleOnly: true })
//        the browser registers with its push service (Google, Apple, Mozilla) and returns a
//        subscription: an endpoint URL that reaches this phone, tied to that key
//   4. POST /subscribe { id, subscription, tz, slots }
// After that, whenever the schedule changes (and at least daily when the app is opened), step 4 runs
// again with the new slots. A new server key needs a tap to subscribe again.
// The server only ever learns the dose times (days, end date), the time zone and the subscription;
// names and doses stay here.
import * as core from './core.js';
import * as idb from './idb.js';
import { L } from './i18n.js';

// localStorage 'pillbell.api' points a development copy at a local server (node server/server.mjs).
// Only honoured when the app itself runs on this computer: on teddysabatier.github.io every other Pages
// site of the account shares this storage, and must not be able to redirect the app's requests.
export const DEFAULT_API = 'https://push.coupabois.fr';
const LOCAL = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
export const API = (LOCAL && localStorage.getItem('pillbell.api')) || DEFAULT_API;
const KEY = 'pillbell.push';   // { on, id, sig, at, err }: kept out of core's data so backups never carry the device id
let P = read();
let busy = false;
const listeners = new Set();
function read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
function write(patch) { P = { ...P, ...patch }; localStorage.setItem(KEY, JSON.stringify(P)); listeners.forEach(f => f()); }
export const onStatus = fn => listeners.add(fn);
export const isOn = () => !!P.on;

const isIOS = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia('(display-mode: standalone)').matches || !!navigator.standalone;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export const slots = () => core.pushSlots();
const tz = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const sigOf = () => JSON.stringify([tz(), slots()]);

// For the Settings card. state: unsupported | install | denied | off | on | busy | error
export function status() {
  if (busy) return { state: 'busy', line: L('One moment…', 'Un instant…') };
  if (!supported()) {
    if (isIOS && !standalone()) return { state: 'install', line: L('On iPhone, notifications need Pillbell on your Home Screen (iOS 16.4 or later). Add it, open it from the icon, then turn this on.', 'Sur iPhone, les notifications demandent Pillbell sur l’écran d’accueil (iOS 16.4 ou plus). Ajoute-le, ouvre-le depuis l’icône, puis active ceci.') };
    return { state: 'unsupported', line: L("This browser can't show notifications from Pillbell. Use the calendar below instead.", 'Ce navigateur ne peut pas afficher les notifications de Pillbell. Utilise plutôt le calendrier ci-dessous.') };
  }
  if (Notification.permission === 'denied') return { state: 'denied', line: L('Notifications are blocked for Pillbell. Allow them in your phone or browser settings, then turn this on.', 'Les notifications sont bloquées pour Pillbell. Autorise-les dans les réglages du téléphone ou du navigateur, puis active ceci.') };
  if (!P.on) return { state: 'off', line: L('Off. Turn it on and your phone shows each dose when it is due, even when locked.', 'Désactivées. Active-les et ton téléphone affiche chaque prise à l’heure, même verrouillé.') };
  if (P.err) return { state: 'error', line: P.err };
  const n = slots().length;
  return { state: 'on', line: n ? L(`On. Your phone is notified at ${n === 1 ? 'one dose time' : `${n} dose times`}. Only the times go to the notification server, never what you take.`, `Activées. Ton téléphone est prévenu à ${n === 1 ? 'une heure de prise' : `${n} heures de prise`}. Seules les heures vont au serveur de notifications, jamais ce que tu prends.`) : L('On. Add a medication with set times and its doses will show up here.', 'Activées. Ajoute un médicament avec des heures fixes et ses prises s’afficheront ici.') };
}

async function api(path, body) {
  // keepalive: the request finishes even if the page is closed meanwhile (swiped away right after a change)
  const r = await fetch(API + path, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `HTTP ${r.status}`);
  return j;
}
const newId = () => [...crypto.getRandomValues(new Uint8Array(16))].map(b => b.toString(16).padStart(2, '0')).join('');

// A subscription made with the server's current key; a new key (keys regenerated) means subscribing again.
async function subscription(fresh) {
  const reg = await navigator.serviceWorker.ready;
  const { publicKey } = await (await fetch(API + '/health', { keepalive: true })).json();
  let sub = await reg.pushManager.getSubscription();
  if (sub) {
    // A browser that doesn't report the key it subscribed with gets the benefit of the doubt.
    const had = sub.options?.applicationServerKey;
    const changed = !!had && btoa(String.fromCharCode(...new Uint8Array(had))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '') !== publicKey;
    if (changed || fresh) { await sub.unsubscribe(); sub = null; }
  }
  if (!sub) {
    if (!fresh) return null;   // only a tap may create a subscription
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: publicKey });
  }
  return sub;
}
async function send(sub) {
  const id = P.id || newId();
  await api('/subscribe', { id, subscription: sub.toJSON(), tz: tz(), slots: slots() });
  await idb.set('push', { id, api: API });   // the service worker needs these to snooze
  write({ on: true, id, sig: sigOf(), at: Date.now(), err: '', sub: sub.toJSON() });   // sub: for flush()
}

// Called from the switch (a tap). Resolves to a short message for a toast.
export async function enable() {
  if (!supported()) return status().line;
  busy = true; listeners.forEach(f => f());
  try {
    const perm = await Notification.requestPermission();
    if (perm !== 'granted') { busy = false; write({ on: false }); return L('Pillbell needs permission to show notifications.', 'Pillbell a besoin de ton autorisation pour afficher des notifications.'); }
    await send(await subscription(true));
    busy = false; write({});
    return L('Notifications are on.', 'Notifications activées.');
  } catch (e) {
    busy = false; write({ on: false, err: '' });
    return L(`Couldn't turn notifications on (${e.message}). Check your connection and try again.`, `Impossible d’activer les notifications (${e.message}). Vérifie ta connexion et réessaie.`);
  }
}
export async function disable() {
  busy = true; listeners.forEach(f => f());
  try {
    if (P.id) await api('/unsubscribe', { id: P.id }).catch(() => {});
    const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    await sub?.unsubscribe();
  } finally { busy = false; write({ on: false, sig: '', err: '' }); }
  return L('Notifications are off.', 'Notifications désactivées.');
}
// Asks the server for one push at the next minute. With nothing due, the worker says it works.
export async function test() {
  if (!P.on) return L('Turn notifications on first.', 'Active d’abord les notifications.');
  try {
    await idb.set('test', Date.now() + 3 * 60e3);
    await api('/snooze', { id: P.id, at: Date.now() });
    return L('Test sent. It arrives within a minute: lock your phone and wait.', 'Test envoyé. Il arrive en moins d’une minute : verrouille ton téléphone et attends.');
  } catch (e) {
    if (/unknown id/.test(e.message)) { write({ sig: '' }); sync(); }
    return L(`Couldn't send a test (${e.message}).`, `Impossible d’envoyer le test (${e.message}).`);
  }
}

// Keep the server's copy of the slots current: after a change, at start, and at least once a day
// (so a server that lost its data, or a browser that renewed the subscription, is fixed without a tap).
let syncT = null;
// Debounced: several quick edits make one request. When the page is hidden (Home, app switcher,
// swiped away) a pending sync runs at once, or a change made just before closing would never arrive.
async function doSync() {
  syncT = null;
  if (!P.on || !supported() || Notification.permission !== 'granted' || !navigator.onLine) return;
  if (P.sig === sigOf() && Date.now() - (P.at || 0) < 864e5) return;
  try {
    const sub = await subscription(false);
    if (!sub) { write({ err: L('Notifications stopped on this phone. Turn them off and on again.', 'Les notifications se sont arrêtées sur ce téléphone. Désactive-les puis réactive-les.') }); return; }
    await send(sub);
  } catch (e) { /* offline or server down: try again on the next change or start */ }
}
// The page is being hidden or closed: send a pending change now, with no await before the request
// (a page being closed doesn't live long enough for one) and keepalive so it outlives the page.
function flush() {
  if (!syncT) return;
  clearTimeout(syncT); syncT = null;
  if (!P.on || !P.sub || !P.id || P.sig === sigOf()) return;
  const sig = sigOf();
  fetch(API + '/subscribe', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: P.id, subscription: P.sub, tz: tz(), slots: slots() }) })
    .then(r => { if (r.ok) write({ sig, at: Date.now() }); }).catch(() => {});
}
export function sync(now) {
  clearTimeout(syncT);
  syncT = setTimeout(doSync, now ? 0 : 1500);
}

// Doses logged from a notification wait in the IndexedDB inbox until the page applies them.
export async function drain() {
  let inbox = [];
  await idb.update('inbox', v => { inbox = v || []; return []; }).catch(() => {});   // take it all in one transaction
  if (!inbox.length) return;
  let changed = false;
  for (const e of inbox) if (e.key && !core.S.log[e.key]) { core.S.log[e.key] = { s: e.s, t: e.t }; changed = true; }
  if (changed) core.save();
}

// The browser can renew the subscription on its own (the worker tells the server); keep flush()'s copy
// current too, or a later flush would put the dead endpoint back on the server.
async function refreshSub() {
  if (!P.on || !supported()) return;
  try {
    const s = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
    if (s && s.endpoint !== P.sub?.endpoint) write({ sub: s.toJSON() });
  } catch (e) { /* keep the old copy */ }
}

export function start() {
  core.mirror();
  drain();
  refreshSub();
  core.onChange(() => sync());
  navigator.serviceWorker?.addEventListener('message', e => { if (e.data === 'pillbell-sync') drain(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) flush();
    else { drain(); refreshSub(); sync(); }
  });
  addEventListener('pagehide', flush);
  addEventListener('online', () => sync());
  sync(true);
}
