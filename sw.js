// Joue sans réseau : la version en ligne d'abord, la copie gardée sinon.
const CACHE = 'les5fautes-1';
const FICHIERS = ['./', 'index.html', 'style.css', 'core.js', 'app.js', 'phrases.json', 'lexend.woff2', 'manifest.webmanifest', 'icone-180.png', 'icone-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('les5fautes-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const copie = await c.match(e.request, { ignoreSearch: true });
    try {
      // le délai ne vaut que s'il y a une copie à montrer
      const r = await fetch(e.request, copie ? { signal: AbortSignal.timeout(5000) } : {});
      if (r.ok) c.put(e.request, r.clone());
      return r;
    } catch { return copie || Response.error(); }
  }));
});
