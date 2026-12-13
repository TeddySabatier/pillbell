const V = 'pillbell-v3-4';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'css/base.css', 'js/main.js', 'js/core.js', 'js/themes.js',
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

self.addEventListener('notificationclick', e => {
  const key = e.notification.data?.key;
  const action = e.action;
  e.notification.close();
  e.waitUntil((async () => {
    const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    if (all.length) {
      const c = all[0];
      if (key && action) c.postMessage({ type: action, key });
      return c.focus().catch(() => {});
    }
    const url = key && action ? `./?${action}=${encodeURIComponent(key)}` : './';
    return self.clients.openWindow(url);
  })());
});
