// Macht die Seite ohne Netz nutzbar. Mit Netz kommt immer die aktuelle Fassung, der Speicher ist nur der Ersatz.
const SPEICHER = 'osf-1';
const GRUND = ['./', 'en/', 'style.css', 'app.js', 'modell.js', 'sprache.js', 'bilder.js', 'karte.js', 'krypto.js', 'config.js', 'server.js', 'demo.js',
  'runden.js', 'zugang.js', 'kanaele.js', 'bestellung.js', 'bestellen.js', 'app.webmanifest', 'app.en.webmanifest', 'logo/hell.svg', 'logo/dunkel.svg', 'logo/symbol.svg', 'fonts/bagel-fat-one.woff2', 'fonts/figtree.woff2', 'inhalt/staende.bin'];

const fuelle = async () => (await caches.open(SPEICHER)).addAll(GRUND);
self.addEventListener('install', (e) => e.waitUntil(fuelle().then(() => self.skipWaiting())));
// Aus- und gleich wieder eingeschaltet: Der alte Service Worker läuft noch, sein Speicher ist aber schon gelöscht.
self.addEventListener('message', (e) => {
  if (e.data === 'fuelle') e.waitUntil(fuelle().then(() => e.ports[0].postMessage(true), () => e.ports[0].postMessage(false)));
});
self.addEventListener('activate', (e) => e.waitUntil(caches.keys()
  .then((alle) => Promise.all(alle.filter((n) => n.startsWith('osf-') && n !== SPEICHER).map((n) => caches.delete(n))))
  .then(() => self.clients.claim())));

const SALT = 16;
const salt = async (antwort) => new Uint8Array(await antwort.arrayBuffer()).slice(0, SALT).join();

async function merke(anfrage, antwort) {
  // Nach dem Ausschalten läuft der Service Worker bis zum Neuladen weiter, darf dann aber nichts mehr speichern.
  if (!await caches.has(SPEICHER)) return;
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
      // Ohne Netz leitet niemand von /en auf /en/ um.
      if (request.mode === 'navigate' && url.pathname.endsWith('/en')) return Response.redirect(`${url.pathname}/`);
      throw fehler;
    }
  })());
});
