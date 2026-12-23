// Keeps visited eras and the app itself available offline.
const CACHE = 'planet-diary-1'
self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(
  caches.keys().then((ks) => Promise.all(ks.filter((k) => k.startsWith('planet-diary-') && k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())))
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url)
  if (e.request.method !== 'GET' || u.origin !== location.origin || !u.pathname.startsWith(new URL('./', location.href).pathname)) return
  // Versioned files never change, so the saved copy is always right. Everything else asks the network first.
  const fixed = /\/assets\//.test(u.pathname) || /\.bin$/.test(u.pathname)
  const save = (r) => { if (r.ok) { const c = r.clone(); e.waitUntil(caches.open(CACHE).then((k) => k.put(e.request, c)).catch(() => {})) } return r }
  e.respondWith(fixed
    ? caches.match(e.request).then((hit) => hit || fetch(e.request).then(save))
    : fetch(e.request).then(save).catch(() => caches.match(e.request).then((hit) => hit || (e.request.mode === 'navigate' ? caches.match('./') : undefined) || Response.error())))
})
