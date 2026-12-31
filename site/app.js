import { schluesselAus, saltAus, entschluesseln } from './krypto.js';
import { baueModell, berlinJetzt, entpacke, lageplan, oeffnung, packe, suche, TAGE, TAGNAMEN, zettel, zettelKey } from './modell.js';
import { farbe, szene, zeichnung } from './bilder.js';
import { googleMoeglich, markiere, vergissKarte, zeigeKarte } from './karte.js';

const app = document.getElementById('app');
let modell;
let schluessel;

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (url, text, klasse = '') => /^https?:\/\//.test(url)
  ? `<a ${klasse ? `class="${klasse}" ` : ''}href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : esc(text);
const euro = (cent) => `${(cent / 100).toFixed(2).replace('.', ',')}\u00a0€`;
const datum = (t) => String(t ?? '')
  .replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3.$2.$1').replace(/(\d{4})-(\d{2})(?!\d)/g, '$2/$1');
const kurzUrl = (url) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
const LIEFERDIENSTE = { wolt: 'Wolt', ubereats: 'Uber Eats', lieferando: 'Lieferando' };
const liefert = (s) => Object.keys(s.lieferdienste).length > 0;

const ICONS = {
  herz: '<path d="M12 20.500S3.500 15.500 3.500 9.300A4.600 4.600 0 0 1 12 6.800a4.600 4.600 0 0 1 8.500 2.500c0 6.200-8.500 11.200-8.500 11.200z"/>',
  stand: '<path d="M4 10v10h16V10M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0zM8 20v-6h8v6"/>',
  karte: '<path d="M12 21s-7-6.300-7-11.500a7 7 0 0 1 14 0C19 14.700 12 21 12 21z"/><circle cx="12" cy="9.500" r="2.500"/>',
  gericht: '<path d="M7 3v7a2.500 2.500 0 0 0 5 0V3M9.500 12.500V21M17 21v-7h-2.500c0-6 1-9.500 2.500-11z"/>',
  zettel: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
  telefon: '<path d="M5 4h4l1.500 5-2.500 1.500a12 12 0 0 0 5.500 5.500L15 13.500l5 1.500v4a1.500 1.500 0 0 1-1.500 1.500A15 15 0 0 1 3.500 5.500 1.500 1.500 0 0 1 5 4z"/>',
  weg: '<path d="M12 3l9 9-9 9-9-9zM9 14v-3h6M13 8.500l2.500 2.500-2.500 2.500"/>',
  teilen: '<path d="M12 15V4M8 7.500L12 3.500l4 4M5 12v8h14v-8"/>',
  zufall: '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M8.500 8.500h0M15.500 8.500h0M12 12h0M8.500 15.500h0M15.500 15.500h0"/>',
};
const icon = (n) => `<svg class="icon" viewBox="0 0 24 24" aria-hidden="true">${ICONS[n]}</svg>`;

/* Gerätespeicher */

const speicher = {
  lies(k, sonst = null) { try { return JSON.parse(localStorage.getItem(`osf-${k}`)) ?? sonst; } catch { return sonst; } },
  setze(k, w) { try { w == null ? localStorage.removeItem(`osf-${k}`) : localStorage.setItem(`osf-${k}`, JSON.stringify(w)); } catch { /* privater Modus */ } },
};
const favoriten = new Set(speicher.lies('favoriten', []));
let eintraege = speicher.lies('zettel', {});
let dienst = speicher.lies('karte');
const filter = { text: '', offen: false, liefert: false, favoriten: false };
const gFilter = { text: '', kost: '', bis: 0, offen: false, alles: false, zeige: 60 };

/* Zugang */

async function lade(datei) {
  const antwort = await fetch(`inhalt/${datei}`, { cache: 'no-cache' });
  if (!antwort.ok) throw new Error(`${datei}: ${antwort.status}`);
  return new Uint8Array(await antwort.arrayBuffer());
}

async function oeffne(passwort) {
  const datei = await lade('staende.bin');
  const k = await schluesselAus(passwort, saltAus(datei));
  const klartext = await entschluesseln(k, datei);
  schluessel = k;
  modell = baueModell(JSON.parse(new TextDecoder().decode(klartext)));
}

function setzeTageszeit() {
  const { minute } = berlinJetzt();
  document.documentElement.dataset.zeit = minute < 360 || minute >= 1260 ? 'nacht' : minute >= 1020 || minute < 480 ? 'abend' : 'tag';
}
setzeTageszeit();
document.getElementById('torbild').innerHTML = szene();

const tor = document.getElementById('tor');
tor.addEventListener('submit', async (e) => {
  e.preventDefault();
  const feld = document.getElementById('passwort');
  const knopf = tor.querySelector('button');
  const fehler = document.getElementById('fehler');
  knopf.disabled = true;
  fehler.textContent = '';
  try {
    await oeffne(feld.value);
    speicher.setze('passwort', document.getElementById('merken').checked ? feld.value : null);
    zeige();
  } catch (err) {
    fehler.textContent = err.name === 'OperationError'
      ? 'Das Passwort stimmt nicht.' : 'Die Daten konnten nicht geladen werden. Bitte später noch einmal versuchen.';
    feld.select();
  } finally {
    knopf.disabled = false;
  }
});

/* Bausteine */

const statusVon = (s) => s.vermutlichWeg ? { art: 'pause', text: 'vermutlich weg' } : oeffnung(s);
const statusText = (s) => { const o = statusVon(s); return `<span class="status ${o.art}">${o.art === 'offen' ? 'offen ' : ''}${esc(o.text)}</span>`; };

function preisText(g) {
  if (!g.preise.length) return '';
  const betraege = g.preise.map((p) => p.cent);
  return `${g.ab || betraege.length > 1 ? 'ab ' : ''}${euro(Math.min(...betraege))}`;
}

const foto = (f, alt) => `<img data-foto="${esc(f.datei)}" data-typ="${esc(f.typ)}" alt="${esc(alt)}">`;
const symbol = (f) => f?.nachweis?.symbolbild ? '<span class="symbol">Symbolbild</span>' : '';
const altText = (f, sonst) => f.nachweis?.alt ?? sonst;
const bild = (s) => `<div class="bild" style="background:${farbe(s.motiv)}">${s.titelbild ? foto(s.titelbild, altText(s.titelbild, s.anzeigename)) + symbol(s.titelbild) : zeichnung(s.motiv)}</div>`;

const herz = (s) => `<button type="button" class="herz" data-tun="favorit" data-id="${esc(s.id)}" aria-pressed="${favoriten.has(s.id)}" aria-label="${esc(s.anzeigename)} als Favorit merken">${icon('herz')}</button>`;

const anzahl = (key) => eintraege[key] ?? 0;
const zaehler = (key, name) => anzahl(key)
  ? `<span class="zaehler"><button type="button" data-tun="weniger" data-key="${esc(key)}" aria-label="Weniger: ${esc(name)}">−</button><b>${anzahl(key)}</b><button type="button" data-tun="mehr" data-key="${esc(key)}" aria-label="Mehr: ${esc(name)}">+</button></span>`
  : `<button type="button" class="plus" data-tun="mehr" data-key="${esc(key)}" aria-label="${esc(name)} auf den Merkzettel">+</button>`;

const NAV = [['', 'stand', 'Stände'], ['gerichte', 'gericht', 'Gerichte'], ['karte', 'karte', 'Karte'], ['zettel', 'zettel', 'Merkzettel']];
const zettelAnzahl = () => zettel(modell, eintraege).anzahl;
const nav = (jetzt) => `<nav class="nav" aria-label="Hauptmenü"><div class="breite">${NAV.map(([ziel, i, text]) =>
  `<a href="#/${ziel}" ${jetzt === ziel ? 'aria-current="page"' : ''}>${icon(i)}<span>${text}</span>${ziel === 'zettel' ? `<b class="marke" ${zettelAnzahl() ? '' : 'hidden'}>${zettelAnzahl()}</b>` : ''}</a>`).join('')}</div></nav>`;

const chip = (id, text, an) => `<label class="chip"><input type="checkbox" id="${id}" ${an ? 'checked' : ''}><span>${text}</span></label>`;

const fuss = () => `<footer><div class="breite"><p>Daten vom ${esc(datum(modell.stand))}, noch nicht mit den Ständen abgestimmt. Alle Angaben ohne Gewähr.</p>
  <p><a href="#/bilder">Bildnachweise</a> <button type="button" data-tun="sperren">Seite sperren</button></p></div></footer>`;

let hinweisUhr;
function hinweis(text) {
  const el = document.getElementById('hinweis');
  el.textContent = text;
  el.hidden = false;
  clearTimeout(hinweisUhr);
  hinweisUhr = setTimeout(() => { el.hidden = true; }, 3500);
}

async function teile(titel, text, url) {
  if (navigator.share) {
    try { await navigator.share({ title: titel, text, url }); return; } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText([text, url].filter(Boolean).join('\n')); hinweis('In die Zwischenablage kopiert'); } catch { hinweis('Teilen ist in diesem Browser nicht möglich'); }
}
const adresse = (hash) => location.href.replace(/#.*$/, '') + hash;

/* Übersicht */

function kachel({ stand: s, gerichte }) {
  const n = s.kategorien.reduce((x, k) => x + k.gerichte.length, 0);
  return `<li class="kachel${s.zuPruefen ? ' fraglich' : ''}">
    <a href="#/stand/${esc(s.id)}">${bild(s)}
      <div class="text">${statusText(s)}<h3>${esc(s.anzeigename)}</h3><p>${esc(s.kueche)}${n ? `, ${n} ${n === 1 ? 'Gericht' : 'Gerichte'}` : ''}</p>
      ${gerichte.length ? `<ul class="treffer">${gerichte.slice(0, 3).map((g) => `<li>${esc(g.name)} <b>${preisText(g)}</b></li>`).join('')}${gerichte.length > 3 ? `<li>und ${gerichte.length - 3} weitere</li>` : ''}</ul>` : ''}</div></a>
    ${herz(s)}</li>`;
}

function kacheln() {
  const treffer = suche(modell.staende, filter.text).filter(({ stand }) =>
    (!filter.offen || statusVon(stand).art === 'offen') && (!filter.liefert || liefert(stand)) && (!filter.favoriten || favoriten.has(stand.id)));
  const rang = { offen: 0, zu: 1, unbekannt: 2, pause: 3 };
  treffer.sort((a, b) => rang[statusVon(a.stand).art] - rang[statusVon(b.stand).art] || a.stand.nummer - b.stand.nummer);
  if (!treffer.length) {
    return `<p class="leer">${filter.favoriten && !favoriten.size ? 'Noch keine Favoriten. Tippe bei einem Stand auf das Herz.' : 'Kein Stand passt dazu. Versuch ein anderes Gericht oder nimm einen Filter heraus.'}</p>`;
  }
  const sicher = treffer.filter((t) => !t.stand.zuPruefen);
  const fraglich = treffer.filter((t) => t.stand.zuPruefen);
  return `${sicher.length ? `<ul class="kacheln">${sicher.map(kachel).join('')}</ul>` : ''}
    ${fraglich.length ? `<h2>Noch zu klären</h2><p class="klein">Hier ist nicht sicher, ob der Stand noch da ist oder zum Markt gehört.</p><ul class="kacheln">${fraglich.map(kachel).join('')}</ul>` : ''}`;
}

function uebersicht() {
  setzeTageszeit();
  const da = modell.staende.filter((s) => !s.zuPruefen);
  const offen = da.filter((s) => statusVon(s).art === 'offen').length;
  app.innerHTML = `<header class="held">${szene()}<div class="breite"><h1>Ostbahnhof Streetfood</h1>
      <p>${da.length} Stände, ${offen ? `${offen} davon jetzt geöffnet` : 'gerade alle geschlossen'}</p></div></header>
    ${nav('')}
    <main class="breite">
      <form class="filter" role="search">
        <input type="search" id="suche" aria-label="Stand oder Gericht suchen" placeholder="Worauf hast du Lust?" value="${esc(filter.text)}">
        ${chip('offen', 'Jetzt geöffnet', filter.offen)}${chip('liefert', 'Mit Lieferdienst', filter.liefert)}${chip('favoriten', 'Favoriten', filter.favoriten)}
      </form>
      <div id="liste" aria-live="polite">${kacheln()}</div>
      <p class="klein">Der Status folgt den regulären Öffnungszeiten, Feiertage sind nicht berücksichtigt. Symbolbilder und Zeichnungen sind Platzhalter, bis Fotos der Stände vorliegen.</p>
    </main>${fuss()}`;
  const form = app.querySelector('.filter');
  form.addEventListener('input', () => {
    filter.text = form.querySelector('#suche').value;
    for (const k of ['offen', 'liefert', 'favoriten']) filter[k] = form.querySelector(`#${k}`).checked;
    app.querySelector('#liste').innerHTML = kacheln();
    ladeFotos();
  });
}

/* Gerichte */

function gerichteListe() {
  const passt = (g, s) => g.preise.length > 0 && (gFilter.alles || !g.nebenbei)
    && (!gFilter.kost || g.ernaehrung === 'vegan' || g.ernaehrung === gFilter.kost)
    && (!gFilter.bis || Math.min(...g.preise.map((p) => p.cent)) <= gFilter.bis)
    && (!gFilter.offen || statusVon(s).art === 'offen');
  const staende = modell.staende.filter((s) => !s.vermutlichWeg);
  const treffer = gFilter.text.trim()
    ? suche(staende, gFilter.text).flatMap(({ stand, gerichte }) => gerichte.map((g) => ({ g, s: stand })))
    : staende.flatMap((s) => s.kategorien.flatMap((k) => k.gerichte.map((g) => ({ g, s }))));
  return treffer.filter(({ g, s }) => passt(g, s)).sort((a, b) => Math.min(...a.g.preise.map((p) => p.cent)) - Math.min(...b.g.preise.map((p) => p.cent)));
}

const gerichtZeile = ({ g, s }) => `<li><a href="#/stand/${esc(s.id)}/${esc(g.id)}"><span class="punkt" style="background:${farbe(s.motiv)}">${zeichnung(s.motiv)}</span>
  <span class="was">${esc(g.name)}${g.ernaehrung ? ` <em>${g.ernaehrung}</em>` : ''}<small>${esc(s.anzeigename)}</small></span></a>
  <b class="preis">${preisText(g)}</b>${zaehler(zettelKey(g, g.preise[0]), g.name)}</li>`;

function gerichteErgebnis() {
  const alle = gerichteListe();
  if (!alle.length) return '<p class="leer">Kein Gericht passt dazu. Nimm einen Filter heraus.</p>';
  return `<p class="klein">${alle.length} ${alle.length === 1 ? 'Gericht' : 'Gerichte'} mit bekanntem Preis, günstigste zuerst</p>
    <ul class="gerichte">${alle.slice(0, gFilter.zeige).map(gerichtZeile).join('')}</ul>
    ${alle.length > gFilter.zeige ? '<button type="button" class="knopf" data-tun="mehr-gerichte">Mehr anzeigen</button>' : ''}`;
}

function gerichteSeite() {
  const wahl = (name, wert, text, an) => `<label class="chip"><input type="radio" name="${name}" value="${wert}" ${an ? 'checked' : ''}><span>${text}</span></label>`;
  app.innerHTML = `${kopf('Gerichte', 'Alle Stände auf einer Karte')}${nav('gerichte')}
    <main class="breite schmal">
      <form class="filter" role="search">
        <input type="search" id="gsuche" aria-label="Gericht suchen" placeholder="Gericht suchen" value="${esc(gFilter.text)}">
        <button type="button" class="knopf zufall" data-tun="zufall">${icon('zufall')}Überrasch mich</button>
        <fieldset><legend>Ernährung</legend>${wahl('kost', '', 'Alles', !gFilter.kost)}${wahl('kost', 'vegetarisch', 'Vegetarisch', gFilter.kost === 'vegetarisch')}${wahl('kost', 'vegan', 'Vegan', gFilter.kost === 'vegan')}</fieldset>
        <fieldset><legend>Preis</legend>${[[0, 'Egal'], [700, 'bis 7 €'], [1000, 'bis 10 €'], [1300, 'bis 13 €']].map(([w, t]) => wahl('bis', w, t, gFilter.bis === w)).join('')}</fieldset>
        <fieldset><legend>Weitere Filter</legend>${chip('goffen', 'Jetzt geöffnet', gFilter.offen)}${chip('galles', 'Auch Getränke und Extras', gFilter.alles)}</fieldset>
      </form>
      <div id="zufall" aria-live="polite"></div>
      <div id="liste">${gerichteErgebnis()}</div>
      <p class="klein">Vegan und vegetarisch erscheinen nur Gerichte, die auf der Speisekarte ausdrücklich so heißen. Bei Allergien bitte am Stand nachfragen.</p>
    </main>${fuss()}`;
  const form = app.querySelector('.filter');
  form.addEventListener('input', () => {
    const w = new FormData(form);
    Object.assign(gFilter, {
      text: form.querySelector('#gsuche').value, kost: w.get('kost'), bis: Number(w.get('bis')),
      offen: form.querySelector('#goffen').checked, alles: form.querySelector('#galles').checked, zeige: 60,
    });
    app.querySelector('#zufall').innerHTML = '';
    app.querySelector('#liste').innerHTML = gerichteErgebnis();
  });
}

function zufall() {
  const alle = gerichteListe();
  if (!alle.length) return;
  const { g, s } = alle[Math.floor(Math.random() * alle.length)];
  app.querySelector('#zufall').innerHTML = `<div class="tipp" style="background:${farbe(s.motiv)}">${zeichnung(s.motiv)}
    <div><h2>${esc(g.name)}</h2><p>${esc(s.anzeigename)}, ${preisText(g)}</p>${statusText(s)}
    <p><a class="knopf" href="#/stand/${esc(s.id)}/${esc(g.id)}">Zum Stand</a></p></div></div>`;
}

const kopf = (titel, text) => `<header class="kopf"><div class="breite"><a class="heim" href="#/">Ostbahnhof Streetfood</a><h1>${titel}</h1><p>${text}</p></div></header>`;

/* Karte */

let kartenStand = null;

function pin(s) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = `pin${s.zuPruefen ? ' fraglich' : ''}${s.id === kartenStand ? ' aktiv' : ''}`;
  b.style.setProperty('--farbe', farbe(s.motiv));
  b.setAttribute('aria-label', s.anzeigename);
  b.title = s.anzeigename;
  b.innerHTML = zeichnung(s.motiv);
  b.addEventListener('click', (e) => { e.stopPropagation(); waehle(s.id); });
  return b;
}

function waehle(id) {
  kartenStand = id;
  markiere({ aktiv: id });
  app.querySelector('#auswahl').innerHTML = auswahl();
  app.querySelectorAll('.kartenliste button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.id === id));
  ladeFotos();
}

function auswahl() {
  const s = modell.staende.find((x) => x.id === kartenStand);
  if (!s) return '';
  return `<div class="karteikarte">${bild(s)}<div>${statusText(s)}<h2>${esc(s.anzeigename)}</h2><p>${esc(s.kueche)}</p>
    <p class="taten"><a class="knopf" href="#/stand/${esc(s.id)}">Speisekarte</a>${link(route(s), 'Route', 'knopf hell')}</p></div>
    <button type="button" class="schliessen" data-tun="abwaehlen" aria-label="Auswahl schließen">×</button></div>`;
}

const route = (s) => `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${s.koordinaten.lat},${s.koordinaten.lng}`;

function plan() {
  const punkte = lageplan(modell.staende, 7.500);
  const x = punkte.map((p) => p.x);
  const y = punkte.map((p) => p.y);
  const kasten = [Math.min(...x) - 40, Math.min(...y) - 8, Math.max(...x) - Math.min(...x) + 80, Math.max(...y) - Math.min(...y) + 16];
  return `<svg class="vorschau" viewBox="${kasten.join(' ')}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${punkte.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="3.200" fill="${farbe(p.stand.motiv)}"/>`).join('')}</svg>`;
}

function kartenSeite() {
  app.innerHTML = `${kopf('Karte', 'So findest du die Stände auf dem Hermann-Stöhr-Platz')}${nav('karte')}
    <main class="breite kartenseite">
      <div class="rahmen"><div id="karte"></div><div id="auswahl">${auswahl()}</div></div>
      <ul class="kartenliste">${modell.staende.map((s) => `<li><button type="button" data-tun="pin" data-id="${esc(s.id)}" aria-pressed="${s.id === kartenStand}"><span class="punkt" style="background:${farbe(s.motiv)}">${zeichnung(s.motiv)}</span><span>${esc(s.anzeigename)}${statusText(s)}</span></button></li>`).join('')}</ul>
      <p class="klein" id="kartenhinweis"></p>
      ${modell.markt.eigene_fotos?.length ? `<section class="ort"><h2>Der Platz</h2><div class="bilder">${modell.markt.eigene_fotos.map((f) => `<figure>${foto(f, altText(f, 'Hermann-Stöhr-Platz'))}<figcaption>${esc(f.nachweis?.alt)}${nachweis(f)}</figcaption></figure>`).join('')}</div></section>` : ''}
    </main>${fuss()}`;
  baueKarte();
}

async function baueKarte() {
  const ort = app.querySelector('#karte');
  if (!dienst) {
    ort.innerHTML = `${plan()}<div class="frage"><h2>Karte laden?</h2><p>Der Kartendienst erhält dabei deine IP-Adresse und den angezeigten Ausschnitt.</p>
      <p class="taten">${googleMoeglich ? '<button type="button" class="knopf" data-tun="dienst" data-dienst="google">Google Maps</button>' : ''}<button type="button" class="knopf ${googleMoeglich ? 'hell' : ''}" data-tun="dienst" data-dienst="osm">OpenStreetMap${googleMoeglich ? '' : ' laden'}</button></p></div>`;
    return;
  }
  const echt = await zeigeKarte(ort, { staende: modell.staende, aktiv: kartenStand, pin }, dienst, true);
  const text = app.querySelector('#kartenhinweis');
  if (!text) return;
  const wechsel = googleMoeglich ? `<button type="button" data-tun="dienst" data-dienst="${dienst === 'google' ? 'osm' : 'google'}">Zu ${dienst === 'google' ? 'OpenStreetMap' : 'Google Maps'} wechseln</button>` : '';
  text.innerHTML = `Die Lage ist ungefähr, eng stehende Stände sind etwas auseinandergerückt. ${dienst === 'google' && echt === 'osm' ? 'Google Maps ist gerade nicht verfügbar oder das Gratis-Kontingent ist aufgebraucht, deshalb siehst du OpenStreetMap. ' : ''}${wechsel} <button type="button" data-tun="dienst" data-dienst="">Karte nicht mehr laden</button>`;
}

/* Merkzettel */

function zettelAnsicht(z, fest) {
  return z.gruppen.map(({ stand: s, posten, summe }) => `<section class="bon">
    <h2><span class="punkt" style="background:${farbe(s.motiv)}">${zeichnung(s.motiv)}</span><a href="#/stand/${esc(s.id)}">${esc(s.anzeigename)}</a>${statusText(s)}</h2>
    <ul>${posten.map((p) => `<li><span class="was">${esc(p.gericht.name)}${p.variante ? `<small>${esc(p.variante)}</small>` : ''}</span><b class="preis">${p.cent == null ? 'offen' : euro(p.cent * p.anzahl)}</b>${fest ? `<b>${p.anzahl}×</b>` : zaehler(p.key, p.gericht.name)}</li>`).join('')}</ul>
    <p class="summe">${s.kontakt.telefon ? `<a href="tel:${esc(s.kontakt.telefon.replace(/[^+\d]/g, ''))}">Anrufen</a>` : '<span></span>'}<b>${euro(summe)}</b></p></section>`).join('');
}

function zettelText(z) {
  return z.gruppen.map(({ stand: s, posten }) => `${s.anzeigename}\n${posten.map((p) =>
    `${p.anzahl}× ${p.gericht.name}${p.variante ? ` (${p.variante})` : ''}${p.cent == null ? '' : `, ${euro(p.cent * p.anzahl)}`}`).join('\n')}`).join('\n\n')
    + `\n\nZusammen etwa ${euro(z.summe)}`;
}

function zettelSeite(geteilt) {
  const fremd = geteilt ? entpacke(geteilt) : null;
  const z = zettel(modell, fremd ?? eintraege);
  const inhalt = z.gruppen.length ? `<div class="bons">${zettelAnsicht(z, Boolean(fremd))}</div>
      <div class="gesamt"><p>Zusammen${z.unvollstaendig ? ' mindestens' : ''} <b>${euro(z.summe)}</b></p>
      <p class="taten">${fremd ? '<button type="button" class="knopf" data-tun="uebernehmen">Zu meinem Merkzettel hinzufügen</button>'
        : `<button type="button" class="knopf" data-tun="zettel-teilen">${icon('teilen')}Teilen</button><button type="button" class="knopf hell" data-tun="zettel-leeren">Leeren</button>`}</p>
      <p class="klein">Das ist noch keine Bestellung. Die Preise sind Richtwerte, am Stand können andere gelten.</p></div>`
    : `<div class="leer gross">${zeichnung('topf')}<p>${fremd ? 'Dieser geteilte Merkzettel ist leer oder nicht lesbar.' : 'Sammle Gerichte von mehreren Ständen mit dem Plus. Hier siehst du dann, was es zusammen kostet.'}</p><p><a class="knopf" href="#/gerichte">Gerichte ansehen</a></p></div>`;
  app.innerHTML = `${kopf(fremd ? 'Geteilter Merkzettel' : 'Merkzettel', 'Gerichte von mehreren Ständen, zusammengerechnet')}${nav('zettel')}<main class="breite schmal">${inhalt}</main>${fuss()}`;
}

/* Einzelner Stand */

function gericht(g) {
  const preise = g.preise.length ? g.preise : [null];
  return `<li id="${esc(g.id)}">${g.foto ? foto(g.foto, altText(g.foto, g.name)) : ''}
    <div class="was">${esc(g.name)}${g.ernaehrung ? ` <em>${g.ernaehrung}</em>` : ''}${g.hinweis ? `<small>${esc(g.hinweis)}</small>` : ''}${g.foto?.nachweis ? `<small><a href="#/bilder">${g.foto.nachweis.symbolbild ? 'Symbolbild' : 'Bildnachweis'}</a></small>` : ''}</div>
    <div class="preise">${preise.map((p) => `<div>${p?.name ? `<small>${esc(p.name)}</small>` : ''}<b class="preis">${p ? `${g.ab ? 'ab ' : ''}${euro(p.cent)}${g.unsicher ? '<small>unsicher</small>' : ''}` : '<small>Preis offen</small>'}</b>${zaehler(zettelKey(g, p), g.name + (p?.name ? ` ${p.name}` : ''))}</div>`).join('')}</div></li>`;
}

function nachweis({ nachweis: n }) {
  if (!n) return '';
  const lizenz = n.lizenz && n.lizenz_url && n.text.includes(n.lizenz);
  const [vor, nach] = lizenz ? n.text.split(n.lizenz) : [n.text, ''];
  return `<small class="nachweis">${n.url ? link(n.url, vor.replace(/, $/, '')) : esc(vor)}${lizenz ? `, ${link(n.lizenz_url, n.lizenz)}` : ''}${esc(nach)}</small>`;
}

function bilderSeite() {
  const alle = [
    ...(modell.markt.eigene_fotos ?? []).map((f) => ['Platz und Bahnhof', f]),
    ...modell.staende.flatMap((s) => [...s.bilder, ...s.kategorien.flatMap((k) => k.gerichte).flatMap((g) => g.foto ?? [])].map((f) => [s.anzeigename, f])),
  ];
  app.innerHTML = `${kopf('Bildnachweise', 'Woher die Fotos stammen')}${nav(null)}<main class="breite schmal">
    <p class="vorspann">Symbolbilder zeigen das Gericht, aber nicht das Essen des Standes. Die gezeichneten Bilder sind eigens für diese Seite entstanden.</p>
    <ul class="nachweise">${alle.map(([wo, f]) => `<li>${foto(f, altText(f, wo))}<div><b>${esc(wo)}</b>${f.nachweis?.alt ? `<p>${esc(f.nachweis.alt)}</p>` : ''}${nachweis(f)}</div></li>`).join('')}</ul></main>${fuss()}`;
}

function kontakt(s) {
  const { telefon, email, website, social } = s.kontakt;
  const netz = { instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook' };
  const basis = { instagram: 'https://www.instagram.com/', tiktok: 'https://www.tiktok.com/@' };
  const z = [
    s.adresse && ['Adresse', esc(s.adresse)],
    telefon && ['Telefon', `<a href="tel:${esc(telefon.replace(/[^+\d]/g, ''))}">${esc(telefon)}</a>`],
    email && ['E-Mail', `<a href="mailto:${esc(email)}">${esc(email)}</a>`],
    website && ['Website', link(website, kurzUrl(website))],
    ...Object.entries(social).map(([n, w]) => [netz[n] ?? n,
      /^https?:/.test(w) ? link(w, 'Profil öffnen') : link((basis[n] ?? '') + w.replace(/^@/, ''), `@${w.replace(/^@/, '')}`)]),
    liefert(s) && ['Lieferung', Object.entries(s.lieferdienste).map(([n, u]) => link(u, LIEFERDIENSTE[n] ?? n)).join(', ')],
    s.betreiber && ['Betrieb', esc(s.betreiber)],
  ].filter(Boolean);
  return `<dl>${z.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${telefon || email || website || Object.keys(social).length ? '' : '<p class="klein">Telefon, E-Mail und Website sind nicht bekannt.</p>'}`;
}

function zeiten(s) {
  if (!s.oeffnungszeiten) return '<p>Nicht bekannt.</p>';
  const heute = berlinJetzt().tag;
  return `<table>${TAGE.map((t, i) => `<tr${i === heute ? ' class="heute"' : ''}><th scope="row">${TAGNAMEN[i]}</th><td>${esc((s.oeffnungszeiten[t] ?? 'unbekannt').replace(/-/g, ' bis '))}</td></tr>`).join('')}</table>
    ${s.oeffnungszeiten_hinweis ? `<p class="klein">${esc(datum(s.oeffnungszeiten_hinweis))}</p>` : ''}`;
}

function standSeite(s, ziel) {
  const sk = s.speisekarte;
  const hatPreise = s.kategorien.some((k) => k.gerichte.some((g) => g.preise.length));
  app.innerHTML = `<header class="kopf standkopf" style="background:${farbe(s.motiv)}"><div class="breite">
      <div><a class="heim" href="#/">Alle Stände</a><h1>${esc(s.anzeigename)}</h1><p>${esc(s.kueche)}</p>${statusText(s)}
        <p class="taten">${s.kontakt.telefon ? `<a class="knopf" href="tel:${esc(s.kontakt.telefon.replace(/[^+\d]/g, ''))}">${icon('telefon')}Anrufen</a>` : ''}
          <a class="knopf hell" href="#/karte/${esc(s.id)}">${icon('karte')}Karte</a>
          <a class="knopf hell" href="${esc(route(s))}" target="_blank" rel="noopener noreferrer">${icon('weg')}Route</a>
          <button type="button" class="knopf hell" data-tun="stand-teilen" data-id="${esc(s.id)}">${icon('teilen')}Teilen</button>${herz(s)}</p></div>
      ${s.titelbild ? `<figure>${foto(s.titelbild, altText(s.titelbild, `Foto von ${s.anzeigename}`))}${symbol(s.titelbild)}<figcaption>${nachweis(s.titelbild)}</figcaption></figure>` : zeichnung(s.motiv)}
    </div></header>${nav(null)}
    <main class="breite stand">
      <section>
        <p class="vorspann">${esc(s.beschreibung)}</p>
        ${s.zuPruefen ? `<p class="achtung">${s.vermutlichWeg ? 'Dieser Stand ist vermutlich nicht mehr vor Ort.' : 'Es ist nicht geklärt, ob dieser Stand noch da ist oder zum Markt gehört.'}</p>` : ''}
        ${s.bilder.length > 1 ? `<div class="bilder">${s.bilder.slice(1).map((f) => `<figure>${foto(f, altText(f, `Foto von ${s.anzeigename}`))}<figcaption>${nachweis(f)}</figcaption></figure>`).join('')}</div>` : ''}
        <h2>Speisekarte</h2>
        ${s.kategorien.length ? `<p class="klein">${hatPreise
          ? `${esc(sk.preisart ?? 'Preise')} (Preisstand: ${esc(datum(sk.stand_der_preise))})` : 'Zu diesen Gerichten sind keine Preise bekannt.'}</p>
          <div class="speisen">${s.kategorien.map((k) => `<section><h3>${esc(k.name)}</h3><ul>${k.gerichte.map(gericht).join('')}</ul></section>`).join('')}</div>`
          : '<p>Für diesen Stand liegt noch keine Speisekarte vor.</p>'}
      </section>
      <aside><h2>Öffnungszeiten</h2>${zeiten(s)}<h2>Kontakt</h2>${kontakt(s)}</aside>
      <details class="intern"><summary>Interne Notizen zu diesem Stand</summary>
        <p>Diese Angaben helfen beim Abstimmen mit dem Stand und sollten vor der Veröffentlichung entfernt werden.</p>
        ${s.unsicher.length ? `<h3>Offene Punkte</h3><ul>${s.unsicher.map((u) => `<li>${esc(datum(u))}</li>`).join('')}</ul>` : ''}
        <h3>Herkunft</h3><ul>
          ${sk.quelle ? `<li>Speisekarte: ${link(sk.quelle, /^http/.test(sk.quelle) ? kurzUrl(sk.quelle) : sk.quelle)}</li>` : ''}
          ${sk.verlaesslichkeit ? `<li>Verlässlichkeit: ${esc(sk.verlaesslichkeit)}</li>` : ''}
          <li>Google: ${esc(String(s.bewertung_google.schnitt).replace('.', ','))} Sterne aus ${esc(s.bewertung_google.anzahl)} Bewertungen (${esc(datum(s.bewertung_google.stand))}), ${esc(s.status)}</li>
          ${s.quellen.map((q) => `<li>${link(q, decodeURI(kurzUrl(q)))}</li>`).join('')}</ul>
        ${s.fotos.length ? `<h3>Fundorte für Fotos (nur mit Freigabe nutzbar)</h3><ul>${s.fotos.map((f) => `<li>${link(f.url, f.quelle)}: ${esc(f.rechte)}</li>`).join('')}</ul>` : ''}
      </details>
    </main>${fuss()}`;
  const el = ziel && document.getElementById(ziel);
  if (el) { el.classList.add('gesucht'); el.scrollIntoView({ block: 'center' }); }
  return Boolean(el);
}

const fotoUrls = new Map();
async function ladeFoto(img) {
  const { foto: datei, typ } = img.dataset;
  try {
    // Das Versprechen merken, damit dasselbe Foto nur einmal geladen wird.
    if (!fotoUrls.has(datei)) {
      fotoUrls.set(datei, lade(datei).then((d) => entschluesseln(schluessel, d)).then((d) => URL.createObjectURL(new Blob([d], { type: typ }))));
    }
    img.src = await fotoUrls.get(datei);
  } catch { fotoUrls.delete(datei); img.remove(); }
}
// Fotos erst laden, wenn sie in die Nähe des Bildschirms kommen.
const sicht = new IntersectionObserver((eintr) => {
  for (const e of eintr) if (e.isIntersecting) { sicht.unobserve(e.target); ladeFoto(e.target); }
}, { rootMargin: '400px' });
const ladeFotos = () => app.querySelectorAll('img[data-foto]:not([src])').forEach((img) => sicht.observe(img));

/* Aktionen */

function aendere(key, um) {
  const n = Math.min(99, anzahl(key) + um);
  if (n > 0) eintraege[key] = n; else delete eintraege[key];
  speicher.setze('zettel', eintraege);
  if (location.hash.startsWith('#/zettel')) {
    const y = scrollY;
    zettelSeite();
    scrollTo(0, y);
  } else {
    app.querySelectorAll('[data-key]').forEach((b) => {
      if (b.dataset.key !== key || !b.isConnected) return;
      const alt = b.closest('.zaehler') ?? b;
      const name = b.getAttribute('aria-label').replace(/^(Weniger|Mehr): | auf den Merkzettel$/g, '');
      alt.outerHTML = zaehler(key, name);
    });
    const marke = app.querySelector('.marke');
    marke.textContent = zettelAnzahl();
    marke.hidden = !zettelAnzahl();
  }
  // Der Fokus soll auf dem gerade benutzten Knopf bleiben.
  const knoepfe = [...app.querySelectorAll('[data-key]')].filter((b) => b.dataset.key === key);
  (knoepfe.find((b) => b.dataset.tun === (um > 0 ? 'mehr' : 'weniger')) ?? knoepfe[0])?.focus({ preventScroll: true });
}

const AKTIONEN = {
  sperren() { speicher.setze('passwort', null); location.hash = ''; location.reload(); },
  favorit(d) {
    favoriten.has(d.id) ? favoriten.delete(d.id) : favoriten.add(d.id);
    speicher.setze('favoriten', [...favoriten]);
    app.querySelectorAll('.herz').forEach((h) => h.setAttribute('aria-pressed', favoriten.has(h.dataset.id)));
    if (filter.favoriten && app.querySelector('#favoriten')) { app.querySelector('#liste').innerHTML = kacheln(); ladeFotos(); }
  },
  mehr: (d) => aendere(d.key, 1),
  weniger: (d) => aendere(d.key, -1),
  'mehr-gerichte'() { gFilter.zeige += 100; app.querySelector('#liste').innerHTML = gerichteErgebnis(); },
  zufall,
  pin(d) { waehle(d.id); app.querySelector('.rahmen').scrollIntoView({ block: 'nearest' }); },
  abwaehlen: () => waehle(null),
  dienst(d) { dienst = d.dienst || null; speicher.setze('karte', dienst); vergissKarte(); kartenSeite(); },
  'stand-teilen'(d) { const s = modell.staende.find((x) => x.id === d.id); teile(s.anzeigename, `${s.anzeigename} am Ostbahnhof`, adresse(`#/stand/${s.id}`)); },
  'zettel-teilen': () => teile('Merkzettel', zettelText(zettel(modell, eintraege)), adresse(`#/zettel/${packe(eintraege)}`)),
  'zettel-leeren'() {
    const alt = eintraege;
    eintraege = {};
    speicher.setze('zettel', eintraege);
    zettelSeite();
    app.querySelector('main').insertAdjacentHTML('afterbegin', '<p class="achtung">Merkzettel geleert. <button type="button" id="zurueck">Rückgängig</button></p>');
    app.querySelector('#zurueck').addEventListener('click', () => { eintraege = alt; speicher.setze('zettel', alt); zettelSeite(); });
  },
  uebernehmen() {
    for (const [k, n] of Object.entries(entpacke(location.hash.split('/')[2] ?? ''))) eintraege[k] = Math.min(99, anzahl(k) + n);
    speicher.setze('zettel', eintraege);
    location.hash = '#/zettel';
  },
};
app.addEventListener('click', (e) => {
  const el = e.target.closest('[data-tun]');
  if (el) AKTIONEN[el.dataset.tun](el.dataset);
});
app.addEventListener('submit', (e) => { if (e.target.id !== 'tor') e.preventDefault(); });

/* Seitenwechsel */

const gescrollt = new Map();
let hier = null;
addEventListener('scroll', () => { if (hier != null) gescrollt.set(hier, scrollY); }, { passive: true });

function zeige() {
  if (!modell) return;
  const neu = location.hash;
  const zurueck = hier !== null && hier.startsWith('#/stand/') && !neu.startsWith('#/stand/') ? gescrollt.get(neu) : 0;
  hier = null;
  const [, seite = '', arg = '', ...rest] = decodeURIComponent(neu).split('/');
  const stand = seite === 'stand' && modell.staende.find((s) => s.id === arg);
  let gesprungen = false;
  let titel = '';
  if (stand) { gesprungen = standSeite(stand, rest.join('/')); titel = stand.anzeigename; }
  else if (seite === 'gerichte') { gerichteSeite(); titel = 'Gerichte'; }
  else if (seite === 'zettel') { zettelSeite(arg); titel = 'Merkzettel'; }
  else if (seite === 'bilder') { bilderSeite(); titel = 'Bildnachweise'; }
  else if (seite === 'karte') { if (arg) kartenStand = modell.staende.find((s) => s.id === arg)?.id ?? null; kartenSeite(); titel = 'Karte'; }
  else uebersicht();
  document.title = titel ? `${titel} · Ostbahnhof Streetfood` : 'Ostbahnhof Streetfood';
  if (!gesprungen) scrollTo(0, zurueck ?? 0);
  hier = neu;
  ladeFotos();
}
addEventListener('hashchange', zeige);

const gemerkt = speicher.lies('passwort');
if (gemerkt) {
  oeffne(gemerkt).then(zeige, (err) => { if (err.name === 'OperationError') speicher.setze('passwort', null); });
}
