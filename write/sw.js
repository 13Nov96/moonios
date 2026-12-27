const N = 12, V = 'purewrite-v' + N, Q = '?v=' + N;
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-512.png', './app.css' + Q,
  './js/core.js' + Q, './js/sync.js' + Q, './js/import.js' + Q, './js/app.js' + Q, '../vendor/jszip.min.js'];
const LAZY = /\/vendor\/(jszip\.min\.js|sql-wasm\.(js|wasm)|opencc-full\.js)$/;
self.addEventListener('install', e => {
  e.waitUntil(caches.open(V).then(c => Promise.all(ASSETS.map(a => c.add(new Request(a, { cache: 'reload' })).catch(err => console.warn('precache', a, err))))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('purewrite') && k !== V).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request; if (req.method !== 'GET') return;
  const url = new URL(req.url); if (url.origin !== location.origin) return;
  const base = new URL('./', self.registration.scope).pathname;
  if (!url.pathname.startsWith(base) && !LAZY.test(url.pathname)) return;
  if (req.mode === 'navigate') {
    // network first, so a new version shows on the first open; cache if offline or slow
    e.respondWith(caches.match('./index.html').then(cached => new Promise(res => {
      let done = false; const fin = r => { if (!done && r) { done = true; res(r); } };
      fetch(req, { cache: 'no-store' }).then(r => { if (r.ok) { const cp = r.clone(); caches.open(V).then(c => c.put('./index.html', cp)); fin(r); } else fin(cached || r); }).catch(() => fin(cached || Response.error()));
      if (cached) setTimeout(() => fin(cached), 3000);
    })));
    return;
  }
  e.respondWith(caches.match(req).then(cached => {
    const net = fetch(req).then(r => { if (r.ok) { const cp = r.clone(); caches.open(V).then(c => c.put(req, cp)); } return r; }).catch(() => cached);
    return cached || net;
  }));
});
