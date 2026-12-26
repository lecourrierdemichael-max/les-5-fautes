// Joue sans réseau : la version en ligne d'abord, la copie gardée sinon.
const CACHE = 'les5fautes-10';
const FICHIERS = ['./', 'index.html', 'style.css', 'core.js', 'partage.js', 'app.js', 'recap.html', 'recap.js', 'phrases.json', 'atkinson.woff2', 'bricolage.woff2', 'manifest.webmanifest', 'icone-180.png', 'icone-512.png'];
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FICHIERS.map(f => new Request(f, { cache: 'reload' })))).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(l => Promise.all(l.filter(k => k.startsWith('les5fautes-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  if (e.request.method !== 'GET' || new URL(e.request.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const cle = location.origin + new URL(e.request.url).pathname; // une seule copie par fichier, sans le ?v=
    const copie = await c.match(cle);
    // Toujours revérifier en ligne. Si le fichier entier n'est pas là en 4 s, on montre la copie, et le téléchargement finit pour la fois suivante.
    const reseau = fetch(cle, { cache: 'no-cache' }).then(async r => { if (r.ok) await c.put(cle, r.clone()); return r; });
    e.waitUntil(reseau.catch(() => {}));
    if (!copie) return reseau.catch(() => Response.error());
    return Promise.race([reseau, new Promise(r => setTimeout(r, 4000, copie))]).catch(() => copie);
  }));
});
