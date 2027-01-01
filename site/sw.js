// Macht die Seite ohne Netz nutzbar. Mit Netz kommt immer die aktuelle Fassung, der Speicher ist nur der Ersatz.
const SPEICHER = 'osf-1';
const GRUND = ['./', 'style.css', 'app.js', 'modell.js', 'sprache.js', 'bilder.js', 'karte.js', 'krypto.js', 'config.js', 'server.js', 'demo.js',
  'runden.js', 'zugang.js', 'app.webmanifest', 'logo/hell.svg', 'logo/dunkel.svg', 'logo/symbol.svg', 'fonts/bagel-fat-one.woff2', 'fonts/figtree.woff2', 'inhalt/staende.bin'];

self.addEventListener('install', (e) => e.waitUntil(caches.open(SPEICHER).then((c) => c.addAll(GRUND)).then(() => self.skipWaiting())));
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((alle) => Promise.all(alle.filter((n) => n.startsWith('osf-') && n !== SPEICHER).map((n) => caches.delete(n))))
  .then(() => self.clients.claim())));

const SALT = 16;
const salt = async (antwort) => new Uint8Array(await antwort.arrayBuffer()).slice(0, SALT).join();

async function merke(anfrage, antwort) {
  const c = await caches.open(SPEICHER);
  if (anfrage.url.endsWith('/inhalt/staende.bin')) {
    // Neu verschlüsselt: Die alten Fotos passen nicht mehr zum Schlüssel.
    const alt = await c.match(anfrage);
    if (alt && await salt(alt) !== await salt(antwort.clone())) {
      for (const k of await c.keys()) if (/\/inhalt\/foto-/.test(k.url)) await c.delete(k);
    }
  }
  await c.put(anfrage, antwort);
}

self.addEventListener('fetch', (e) => {
  const { request } = e;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== location.origin) return;
  e.respondWith((async () => {
    const alt = await caches.match(request, { ignoreSearch: true });
    try {
      // Bei schwachem Netz nicht ewig warten, wenn es schon eine Fassung gibt.
      const neu = await fetch(request, alt ? { signal: AbortSignal.timeout(6000) } : undefined);
      if (neu.ok) e.waitUntil(merke(request, neu.clone()));
      return neu;
    } catch (fehler) {
      if (alt) return alt;
      throw fehler;
    }
  })());
});
