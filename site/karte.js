// Eine Karte je Besuch: Google Maps, solange das Gratis-Kontingent reicht, sonst OpenStreetMap.
// Die Karte wird einmal erzeugt und wiederverwendet, weil Google jede neue Karte zählt.
import { config } from './config.js';
import { lageplan } from './modell.js';
import { L as uebersetzt, sprache, WURZEL } from './sprache.js';

const MITTE = [52.51172, 13.43472];
const PIN = 46; // Pixel, die ein Marker mindestens Platz bekommt
let karte = null;
let start = null;
let buehne = null;
let ansicht = null;

export const googleMoeglich = Boolean(config.googleMapsKey && config.zaehlerUrl);

const skript = (src) => new Promise((ja, nein) => {
  const s = document.createElement('script');
  s.src = src; s.onload = ja; s.onerror = nein;
  document.head.append(s);
});

async function osm(el) {
  if (!window.L) {
    document.head.insertAdjacentHTML('beforeend', `<link rel="stylesheet" href="${WURZEL}vendor/leaflet.css">`);
    await skript(`${WURZEL}vendor/leaflet.js`);
  }
  const L = window.L;
  const m = L.map(el, { zoomControl: false }).setView(MITTE, 18);
  const ebene = L.layerGroup().addTo(m);
  L.control.zoom({ position: 'topright', zoomInTitle: uebersetzt('Vergrößern', 'Zoom in'), zoomOutTitle: uebersetzt('Verkleinern', 'Zoom out') }).addTo(m);
  m.attributionControl.setPrefix(false);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
    maxNativeZoom: 19, maxZoom: 20,
    attribution: `© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">${uebersetzt('OpenStreetMap-Mitwirkende', 'OpenStreetMap contributors')}</a>`,
  }).addTo(m);
  return {
    dienst: 'osm',
    zeichne(punkte) {
      ebene.clearLayers();
      for (const p of punkte) {
        L.marker([p.lat, p.lng], { icon: L.divIcon({ className: 'pinplatz', html: p.pin, iconSize: [0, 0] }), keyboard: false, zIndexOffset: p.oben ? 1000 : 0 }).addTo(ebene);
      }
    },
    zeige: (lat, lng, zoom) => m.setView([lat, lng], zoom, { animate: false }),
    passe: (g) => m.fitBounds(g, { padding: [40, 40], maxZoom: 19, animate: false }),
    zoom: () => m.getZoom(),
    beiZoom: (f) => m.on('zoomend', f),
    groesse: () => m.invalidateSize(false),
  };
}

let googleFehler = () => {};
window.gm_authFailure = () => googleFehler();

async function google(el) {
  if (!window.google?.maps) {
    await Promise.race([
      new Promise((ja, nein) => {
        window.karteBereit = ja;
        skript(`https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(config.googleMapsKey)}&language=${sprache}&region=DE&loading=async&callback=karteBereit`).catch(nein);
      }),
      new Promise((_, nein) => setTimeout(() => nein(new Error('Google Maps antwortet nicht')), 10_000)),
    ]);
  }
  const G = window.google.maps;
  const m = new G.Map(el, {
    center: { lat: MITTE[0], lng: MITTE[1] }, zoom: 18, maxZoom: 20,
    streetViewControl: false, mapTypeControl: false, fullscreenControl: false, clickableIcons: false,
  });
  class Pin extends G.OverlayView {
    constructor(p) { super(); this.p = p; this.setMap(m); }
    onAdd() {
      this.el = document.createElement('div');
      this.el.className = 'pinplatz google';
      this.el.style.zIndex = this.p.oben ? 1000 : 0;
      this.el.append(this.p.pin);
      G.OverlayView.preventMapHitsFrom(this.el);
      this.getPanes().overlayMouseTarget.append(this.el);
    }
    draw() {
      const o = this.getProjection().fromLatLngToDivPixel(new G.LatLng(this.p.lat, this.p.lng));
      this.el.style.left = `${o.x}px`;
      this.el.style.top = `${o.y}px`;
    }
    onRemove() { this.el.remove(); }
  }
  let da = [];
  return {
    dienst: 'google',
    zeichne(punkte) { da.forEach((x) => x.setMap(null)); da = punkte.map((p) => new Pin(p)); },
    zeige: (lat, lng, zoom) => { m.setCenter({ lat, lng }); m.setZoom(zoom); },
    passe: ([a, b]) => m.fitBounds({ south: a[0], west: a[1], north: b[0], east: b[1] }, 40),
    zoom: () => m.getZoom(),
    beiZoom: (f) => m.addListener('zoom_changed', f),
    groesse() {},
  };
}

// Fragt den Zähler. Im Zweifel nein, dann übernimmt OpenStreetMap.
async function kontingentFrei() {
  try {
    const antwort = await fetch(config.zaehlerUrl, {
      method: 'POST', headers: { apikey: config.zaehlerKey, 'content-type': 'application/json' }, body: '{}',
      signal: AbortSignal.timeout(6000),
    });
    return antwort.ok && await antwort.json() === true;
  } catch { return false; }
}

async function starte(dienst) {
  const frisch = () => { const el = document.createElement('div'); buehne.replaceChildren(el); return el; };
  if (dienst === 'google' && googleMoeglich && await kontingentFrei()) {
    try {
      // Einen falschen Schlüssel oder ein verbrauchtes Kontingent meldet Google erst nach dem Anzeigen.
      googleFehler = async () => { googleFehler = () => {}; nimm(await osm(frisch())); zeichne(true); };
      return await google(frisch());
    } catch { googleFehler = () => {}; }
  }
  return osm(frisch());
}

function nimm(k) {
  karte = k;
  k.beiZoom(() => { if (karte === k) zeichne(false); });
}

function zeichne(einpassen) {
  if (!karte || !ansicht) return;
  const { staende, aktiv, pin } = ansicht;
  karte.groesse();
  const ziel = staende.find((s) => s.id === aktiv);
  if (einpassen && ziel) karte.zeige(ziel.koordinaten.lat, ziel.koordinaten.lng, 19);
  else if (einpassen && staende.length) {
    const lat = staende.map((s) => s.koordinaten.lat);
    const lng = staende.map((s) => s.koordinaten.lng);
    karte.passe([[Math.min(...lat), Math.min(...lng)], [Math.max(...lat), Math.max(...lng)]]);
  }
  const meterJePixel = 156_543 * Math.cos(MITTE[0] * Math.PI / 180) / 2 ** karte.zoom();
  // Höchstens zehn Meter verschieben, sonst stimmt die Lage nicht mehr.
  karte.zeichne(lageplan(staende, Math.min(PIN * meterJePixel, 10)).map((p) => ({ ...p, pin: pin(p.stand), oben: p.stand.id === aktiv })));
}

/** ansicht = { staende, aktiv, pin(stand) -> Element }. Liefert den tatsächlich genutzten Dienst. */
export async function zeigeKarte(ort, neu, dienst, einpassen) {
  buehne ??= document.createElement('div');
  buehne.className = 'buehne';
  if (buehne.parentNode !== ort) { ort.replaceChildren(buehne); }
  ansicht = neu;
  const erste = !start;
  start ??= starte(dienst).then(nimm);
  await start;
  if (ort.isConnected && ansicht === neu) zeichne(einpassen || erste);
  return karte.dienst;
}

export const markiere = (neu) => { if (ansicht) { ansicht = { ...ansicht, ...neu }; zeichne(false); } };

export function vergissKarte() {
  karte = null; start = null; googleFehler = () => {};
  buehne?.remove(); buehne = null;
}
