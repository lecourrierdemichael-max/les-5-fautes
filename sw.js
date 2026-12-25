// Joue sans réseau : la version en ligne d'abord, la copie gardée sinon.
const CACHE = 'les5fautes-5';
const FICHIERS = ['./', 'index.html', 'style.css', 'core.js', 'app.js', 'phrases.json', 'atkinson.woff2', 'bricolage.woff2', 'manifest.webmanifest', 'icone-180.png', 'icone-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('les5fautes-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const cle = location.origin + new URL(e.request.url).pathname; // une seule copie par fichier, sans le ?v=
    const copie = await c.match(cle);
    try {
      // toujours revérifier en ligne ; le délai ne vaut que s'il y a une copie à montrer
      const r = await fetch(cle, { cache: 'no-cache', ...(copie && { signal: AbortSignal.timeout(5000) }) });
      if (r.ok) c.put(cle, r.clone());
      return r;
    } catch { return copie || Response.error(); }
  }));
});
