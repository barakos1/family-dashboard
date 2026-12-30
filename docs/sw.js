// Network first, so updates show up; the cached copy opens the app when offline.
const CACHE = 'dashboard-v1'
const FILES = ['./', 'index.html', 'style.css', 'app.js', 'logic.js', 'sample.js', 'manifest.webmanifest', 'icon.svg', 'icon-180.png', 'icon-512.png']
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES))) })
self.addEventListener('activate', e => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return
  e.respondWith(fetch(e.request.url, { cache: 'no-cache' }).then(r => {
    if (!r.ok) return r
    const copy = r.clone()
    return caches.open(CACHE).then(c => c.put(e.request.url, copy)).then(() => r, () => r)
  }).catch(async () => (await caches.match(e.request.url)) || Response.error()))
})
