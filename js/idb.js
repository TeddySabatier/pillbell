// A tiny key-value store on IndexedDB, the one storage both the page and the service worker can read.
// (localStorage only exists in pages; a service worker woken by a push cannot see it.)
//
// Keys used by Pillbell:
//   state   copy of the app's data (meds, log, extra, lang), written on every save by the page
//   inbox   doses the service worker logged from a notification, waiting for the page to apply them
//   push    { id, api } so the service worker can call /snooze
//   snooze  { doseKey: until } doses snoozed from a notification
//   test    until when a push with nothing due should say "notifications work"
const DB = 'pillbell', STORE = 'kv';
let dbp = null;
function db() {
  if (!dbp) dbp = new Promise((resolve, reject) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);   // first open: make the store
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => { dbp = null; reject(r.error); };
  });
  return dbp;
}
function run(mode, fn) {
  return db().then(d => new Promise((resolve, reject) => {
    const tx = d.transaction(STORE, mode), req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req?.result);
    tx.onerror = tx.onabort = () => reject(tx.error);
  }));
}
export const get = key => run('readonly', s => s.get(key));
export const set = (key, val) => run('readwrite', s => s.put(val, key));
export const del = key => run('readwrite', s => s.delete(key));
// Read-modify-write in one transaction, so the page and the worker never overwrite each other's change.
export const update = (key, fn) => run('readwrite', s => {
  const r = s.get(key);
  r.onsuccess = () => s.put(fn(r.result), key);
  return r;
}).then(() => get(key));
