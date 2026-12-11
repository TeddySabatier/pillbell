const V = 'pillbell-v2-2';
const SHELL = [
  './', 'index.html', 'manifest.webmanifest',
  'css/base.css', 'js/main.js', 'js/core.js', 'js/themes.js',
  'themes/gumball/theme.css', 'themes/gumball/views.js',
  'icons/icon.svg', 'icons/icon-192.png', 'icons/icon-512.png', 'icons/badge-96.png'
];

self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', e => {
  e.waitUntil(caches.keys()
    .then(ks => Promise.all(ks.filter(k => k !== V).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});

// Stale-while-revalidate: opens instantly offline, picks up updates on the next visit.
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  const font = url.host === 'fonts.googleapis.com' || url.host === 'fonts.gstatic.com';
  if (url.origin !== location.origin && !font) return;
  const key = req.mode === 'navigate' ? 'index.html' : req;
  e.respondWith(caches.open(V).then(async c => {
    const hit = await c.match(key, { ignoreSearch: true });
    const net = fetch(req).then(r => {
      if (r.ok || r.type === 'opaque') c.put(key, r.clone());
      return r;
    }).catch(() => hit);
    return hit || net;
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
