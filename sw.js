// Fonctionne hors connexion : réseau d'abord, copie locale si le réseau manque.
// Intervals.icu n'est jamais mis en cache.
const CACHE = 'triathlon-3c71745e12';
const BASE = ['./', 'index.html', 'app.js', 'texte.js', 'intervals.js', 'style.css', 'manifest.webmanifest', 'icone.svg', 'icone-192.png', 'icone-512.png', 'referentiel/fiches.json',
  ...['adaptation', 'analyse', 'controle', 'course', 'export', 'faisabilite', 'fit', 'plan', 'profil', 'regles', 'seances', 'zones'].map((m) => `moteur/${m}.js`)];
self.addEventListener('install', (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(BASE)).then(() => self.skipWaiting())); });
self.addEventListener('activate', (e) => { e.waitUntil(caches.keys().then((l) => Promise.all(l.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener('fetch', (e) => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== location.origin) return;
  e.respondWith(fetch(e.request).then((r) => { if (r.ok) { const copie = r.clone(); caches.open(CACHE).then((c) => c.put(e.request, copie)); } return r; })
    .catch(() => caches.match(e.request, { ignoreSearch: true }).then((r) => r ?? caches.match('index.html'))));
});
