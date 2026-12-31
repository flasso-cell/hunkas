// Primero la red y, sin conexión, la última copia. Nunca guarda respuestas de api.github.com.
const CACHE = 'hunkas-13';
const TODO = ['./', 'app.js', 'datos.js', 'nube.js', 'config.js', 'estilo.css', 'icono.svg',
  'fuentes/besley-latin-500-normal.woff2', 'fuentes/besley-latin-800-normal.woff2',
  'fuentes/jost-latin-400-normal.woff2', 'fuentes/jost-latin-500-normal.woff2'];
self.addEventListener('install', e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(TODO))); });
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('hunkas-') && k !== CACHE).map(k => caches.delete(k)))).then(() => clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(fetch(e.request).then(r => {
    if (r.ok) { const copia = r.clone(); caches.open(CACHE).then(c => c.put(e.request, copia)); }
    return r;
  }).catch(() => caches.match(e.request, { ignoreSearch: true })));
});
