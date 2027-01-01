import { schluesselAus, saltAus, entschluesseln } from './krypto.js';
import { baueModell, berlinJetzt, entpacke, lageplan, oeffnung, packe, suche, TAGE, tagname, vorschlaege, zettel, zettelKey } from './modell.js';
import { demo, demo2, demoEnglisch, DEMO_ID } from './demo.js';
import { baueBestellen } from './bestellen.js';
import { baueRunden } from './runden.js';
import { rufe } from './server.js';
import { baueZugang } from './zugang.js';
import { baueBestellung } from './bestellung.js';
import { datum, euro, flaggen, L, setzeSprache, sprachAdresse, sprache, startSprache, WURZEL } from './sprache.js';
import { farbe, szene, zeichnung } from './bilder.js';
import { googleMoeglich, markiere, vergissKarte, zeigeKarte } from './karte.js';

const app = document.getElementById('app');
let roh;
let modell;
let schluessel;

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (url, text, klasse = '') => /^https?:\/\//.test(url)
  ? `<a ${klasse ? `class="${klasse}" ` : ''}href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : esc(text);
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
  runde: '<circle cx="8" cy="8" r="3"/><circle cx="17" cy="9.500" r="2.500"/><path d="M2.500 19.500c0-3.500 2.500-5.500 5.500-5.500s5.500 2 5.500 5.500M15 14.700c3.300-.8 6.500 1 6.500 4.800"/>',
  frage: '<path d="M12 3a7.500 7.500 0 0 1 4.500 13.500c-.8.600-1 1.300-1 2.500h-7c0-1.200-.2-1.900-1-2.500A7.500 7.500 0 0 1 12 3zM9.500 22h5"/>',
  stift: '<path d="M4 20l1-4.500L16 4.500l3.500 3.500L8.500 19zM13.500 7l3.500 3.500"/>',
  telegram: '<path d="M21 4L3 11.300l5.500 2.200L10.500 20l3.300-4 4.700 3.500zM8.500 13.500L21 4l-10 11.500"/>',
  glocke: '<path d="M6 16.500V11a6 6 0 0 1 12 0v5.500l1.500 2h-15zM10 21h4M12 5V3"/>',
  mail: '<rect x="3" y="5.500" width="18" height="13" rx="2"/><path d="M3.500 7l8.500 6.500L20.500 7"/>',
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
  const antwort = await fetch(`${WURZEL}inhalt/${datei}`, { cache: 'no-cache' });
  if (!antwort.ok) throw new Error(`${datei}: ${antwort.status}`);
  return new Uint8Array(await antwort.arrayBuffer());
}

async function oeffne(passwort) {
  const datei = await lade('staende.bin');
  const k = await schluesselAus(passwort, saltAus(datei));
  const klartext = await entschluesseln(k, datei);
  schluessel = k;
  roh = JSON.parse(new TextDecoder().decode(klartext));
  baue();
}

/* Angaben der Stände aus dem Stand-Zugang */

// Auf dem Gerät gespeichert werden sie nur, wenn „Ohne Netz nutzen“ eingeschaltet ist.
let live = speicher.lies('live', {});
const merkeLive = () => speicher.setze('live', speicher.lies('offline') ? live : null);
let liveVon = 0;
function baue() {
  modell = baueModell(roh, live);
  modell.demos = [demo, demo2].map((s) => baueModell({ ...roh, staende: [s], en: demoEnglisch }, live).staende[0]);
}
const standVon = (id) => [...modell.demos, ...modell.staende].find((s) => s.id === id);
function setzeLive(id, wert) {
  if (wert) live[id] = wert; else delete live[id];
  merkeLive();
  baue();
}
async function holeLive(sofort) {
  if (!roh?.zugang || (!sofort && Date.now() - liveVon < 120_000)) return;
  liveVon = Date.now();
  let neu;
  try { neu = await rufe('live', { p_seite: roh.zugang.seite }); } catch { return; }
  if (!neu || typeof neu !== 'object' || JSON.stringify(neu) === JSON.stringify(live)) return;
  live = neu;
  merkeLive();
  baue();
  // Nur Seiten neu zeichnen, auf denen dabei nichts Eingegebenes und keine Karte verloren geht.
  if (location.hash === '#/bestellen') bestellen.auffrischen();
  else if (!/^#\/(karte|zugang|runde|heute|bestellung)/.test(location.hash) && !document.activeElement?.matches('input')) { const y = scrollY; zeige(); scrollTo(0, y); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden) holeLive(); });

function setzeTageszeit() {
  const { minute } = berlinJetzt();
  document.documentElement.dataset.zeit = minute < 360 || minute >= 1260 ? 'nacht' : minute >= 1020 || minute < 480 ? 'abend' : 'tag';
}
setzeTageszeit();
document.getElementById('torbild').innerHTML = szene();

/* Sprache */

const wahl = document.getElementById('sprache');
// Die Adresse folgt der Sprache, ohne neu zu laden: So bleiben Ansicht, Eingaben und Anmeldung erhalten.
function richteAdresse() {
  const soll = sprachAdresse(location.href, WURZEL, sprache);
  if (soll === location.href) return false;
  history.replaceState(history.state, '', soll);
  return true;
}
function sprich(s) {
  setzeSprache(s);
  document.documentElement.lang = sprache;
  wahl.setAttribute('aria-label', L('Sprache', 'Language'));
  wahl.innerHTML = flaggen();
  // Die Anmeldung steht fest in index.html, dort trägt data-en die englische Fassung.
  document.querySelectorAll('#recht a').forEach((a) => { a.href = a.href.replace(/(\.en)?\.html$/, L('.html', '.en.html')); });
  document.querySelectorAll('[data-en]').forEach((el) => { el.dataset.de ??= el.textContent; el.textContent = el.dataset[sprache]; });
  document.querySelector('link[rel=manifest]').href = `${WURZEL}${L('app', 'app.en')}.webmanifest`;
  richteAdresse();
}
// Links ohne /en/ öffnen wie bisher in der gewählten Sprache oder der des Browsers, Links mit /en/ immer auf Englisch.
sprich(startSprache(location.href, WURZEL, speicher.lies('sprache'), navigator.language));
// Zurück im Verlauf kann auf einen Eintrag vor dem Sprachwechsel führen. Nach dem Umschreiben bleibt hashchange aus.
addEventListener('popstate', () => { if (richteAdresse()) zeige(); });
wahl.addEventListener('click', (e) => {
  const neu = e.target.closest('[data-sprache]')?.dataset.sprache;
  if (!neu || neu === sprache) return;
  speicher.setze('sprache', neu);
  sprich(neu);
  wahl.querySelector(`[data-sprache=${neu}]`).focus();
  if (!modell) return;
  baue();
  const y = scrollY;
  zeige();
  scrollTo(0, y);
});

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
    holeLive();
  } catch (err) {
    fehler.textContent = err.name === 'OperationError'
      ? L('Das Passwort stimmt nicht.', 'That password is not correct.')
      : L('Die Daten konnten nicht geladen werden. Bitte später noch einmal versuchen.', 'The data could not be loaded. Please try again later.');
    feld.select();
  } finally {
    knopf.disabled = false;
  }
});

/* Bausteine */

const statusVon = (s) => s.vermutlichWeg ? { art: 'pause', text: L('vermutlich weg', 'probably gone') } : oeffnung(s);
const statusText = (s) => { const o = statusVon(s); return `<span class="status ${o.art}">${o.art === 'offen' ? L('offen ', 'open ') : ''}${esc(o.text)}</span>`; };

function preisText(g) {
  if (!g.preise.length) return '';
  const betraege = g.preise.map((p) => p.cent);
  return `${g.ab || betraege.length > 1 ? L('ab ', 'from ') : ''}${euro(Math.min(...betraege))}`;
}

const foto = (f, alt) => `<img data-foto="${esc(f.datei)}" data-typ="${esc(f.typ)}" alt="${esc(alt)}">`;
const symbol = (f) => f?.nachweis?.symbolbild ? `<span class="symbol">${L('Symbolbild', 'Sample photo')}</span>` : '';
const altText = (f, sonst) => f.nachweis?.alt ?? sonst;
const bild = (s) => `<div class="bild" style="background:${farbe(s.motiv)}">${s.titelbild ? foto(s.titelbild, altText(s.titelbild, s.anzeigename)) + symbol(s.titelbild) : zeichnung(s.motiv)}</div>`;

const herz = (s) => `<button type="button" class="herz" data-tun="favorit" data-id="${esc(s.id)}" aria-pressed="${favoriten.has(s.id)}" aria-label="${esc(L(`${s.anzeigename} als Favorit merken`, `Save ${s.anzeigename} as a favourite`))}">${icon('herz')}</button>`;

const anzahl = (key) => eintraege[key] ?? 0;
const zaehler = (key, name) => anzahl(key)
  ? `<span class="zaehler"><button type="button" data-tun="weniger" data-key="${esc(key)}" data-name="${esc(name)}" aria-label="${L('Weniger', 'Fewer')}: ${esc(name)}">−</button><b>${anzahl(key)}</b><button type="button" data-tun="mehr" data-key="${esc(key)}" data-name="${esc(name)}" aria-label="${L('Mehr', 'More')}: ${esc(name)}">+</button></span>`
  : `<button type="button" class="plus" data-tun="mehr" data-key="${esc(key)}" data-name="${esc(name)}" aria-label="${esc(L(`${name} auf den Merkzettel`, `Add ${name} to shortlist`))}">+</button>`;

const NAV = () => [['', 'stand', L('Stände', 'Stalls')], ['gerichte', 'gericht', L('Gerichte', 'Dishes')], ['karte', 'karte', L('Karte', 'Map')], ['zettel', 'zettel', L('Merkzettel', 'Shortlist')]];
const zettelAnzahl = () => zettel(modell, eintraege).anzahl;
const nav = (jetzt) => `<nav class="nav" aria-label="${L('Hauptmenü', 'Main menu')}"><div class="breite">${NAV().map(([ziel, i, text]) =>
  `<a href="#/${ziel}" ${jetzt === ziel ? 'aria-current="page"' : ''}>${icon(i)}<span>${text}</span>${ziel === 'zettel' ? `<b class="marke" ${zettelAnzahl() ? '' : 'hidden'}>${zettelAnzahl()}</b>` : ''}</a>`).join('')}</div></nav>${runden.leiste()}`;

const chip = (id, text, an) => `<label class="chip"><input type="checkbox" id="${id}" ${an ? 'checked' : ''}><span>${text}</span></label>`;

const fuss = () => `<footer><div class="breite"><p>${L(`Daten vom ${esc(datum(modell.stand))}, noch nicht mit den Ständen abgestimmt. Alle Angaben ohne Gewähr.`, `Data from ${esc(datum(modell.stand))}, not yet confirmed with the stalls. No guarantee of accuracy.`)}</p>
  <p><a href="#/zugang">${L('Für Stände', 'For stalls')}</a> ${roh.zugang ? `<a href="#/bestellen">${L('Bestellen testen', 'Try ordering')}</a> ` : ''}<a href="#/bilder">${L('Bildnachweise', 'Photo credits')}</a> <a href="#/app">${L('App fürs Handy', 'Phone app')}</a> <button type="button" data-tun="sperren">${L('Seite sperren', 'Lock site')}</button></p></div></footer>`;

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
  try { await navigator.clipboard.writeText([text, url].filter(Boolean).join('\n')); hinweis(L('In die Zwischenablage kopiert', 'Copied to clipboard')); } catch { hinweis(L('Teilen ist in diesem Browser nicht möglich', 'Sharing is not possible in this browser')); }
}
const adresse = (hash) => location.href.replace(/#.*$/, '') + hash;

/* Übersicht */

function kachel({ stand: s, gerichte }) {
  const n = s.kategorien.reduce((x, k) => x + k.gerichte.length, 0);
  return `<li class="kachel${s.zuPruefen ? ' fraglich' : ''}">
    <a href="#/stand/${esc(s.id)}">${bild(s)}
      <div class="text">${statusText(s)}<h3>${esc(s.anzeigename)}</h3><p>${esc(s.kueche)}${n ? `, ${n} ${n === 1 ? L('Gericht', 'dish') : L('Gerichte', 'dishes')}` : ''}</p>${s.live?.tagesgericht && !s.live.zu ? `<p class="tagesgericht">${L('Heute', 'Today')}: ${esc(s.live.tagesgericht.name)}${s.live.tagesgericht.cent == null ? '' : `, ${euro(s.live.tagesgericht.cent)}`}</p>` : ''}
      ${gerichte.length ? `<ul class="treffer">${gerichte.slice(0, 3).map((g) => `<li>${esc(g.name)} <b>${preisText(g)}</b></li>`).join('')}${gerichte.length > 3 ? `<li>${L('und', 'and')} ${gerichte.length - 3} ${L('weitere', 'more')}</li>` : ''}</ul>` : ''}</div></a>
    ${herz(s)}</li>`;
}

function kacheln() {
  const treffer = suche(modell.staende, filter.text).filter(({ stand }) =>
    (!filter.offen || statusVon(stand).art === 'offen') && (!filter.liefert || liefert(stand)) && (!filter.favoriten || favoriten.has(stand.id)));
  const rang = { offen: 0, zu: 1, unbekannt: 2, pause: 3 };
  treffer.sort((a, b) => rang[statusVon(a.stand).art] - rang[statusVon(b.stand).art] || a.stand.nummer - b.stand.nummer);
  if (!treffer.length) {
    return `<p class="leer">${filter.favoriten && !favoriten.size ? L('Noch keine Favoriten. Tippe bei einem Stand auf das Herz.', 'No favourites yet. Tap the heart on a stall.') : L('Kein Stand passt dazu. Versuch ein anderes Gericht oder nimm einen Filter heraus.', 'No stall matches. Try another dish or remove a filter.')}</p>`;
  }
  const sicher = treffer.filter((t) => !t.stand.zuPruefen);
  const fraglich = treffer.filter((t) => t.stand.zuPruefen);
  return `${sicher.length ? `<ul class="kacheln">${sicher.map(kachel).join('')}</ul>` : ''}
    ${fraglich.length ? `<h2>${L('Noch zu klären', 'Still to be confirmed')}</h2><p class="klein">${L('Hier ist nicht sicher, ob der Stand noch da ist oder zum Markt gehört.', 'We are not sure whether these stalls are still there or belong to the market.')}</p><ul class="kacheln">${fraglich.map(kachel).join('')}</ul>` : ''}`;
}

function uebersicht() {
  setzeTageszeit();
  const da = modell.staende.filter((s) => !s.zuPruefen);
  const offen = da.filter((s) => statusVon(s).art === 'offen').length;
  app.innerHTML = `<header class="held">${szene()}<div class="breite"><h1><img class="logo" src="${WURZEL}logo/${document.documentElement.dataset.zeit === 'nacht' ? 'dunkel' : 'hell'}.svg" alt="Ostbahnhof Streetfood" width="440" height="276"></h1>
      <p>${da.length} ${L('Stände', 'stalls')}, ${offen ? L(`${offen} davon jetzt geöffnet`, `${offen} open now`) : L('gerade alle geschlossen', 'all closed right now')}</p></div></header>
    ${nav('')}
    <main class="breite">
      <div class="einstieg"><a href="#/heute">${icon('frage')}<span><b>${L('Was esse ich heute?', 'What should I eat today?')}</b>${L('Drei Fragen, drei Vorschläge', 'Three questions, three suggestions')}</span></a>
        <a href="#/runde">${icon('runde')}<span><b>${L('Büro-Runde', 'Office round')}</b>${L('Gemeinsam aussuchen, eine Liste', 'Pick together, get one list')}</span></a></div>
      <form class="filter" role="search">
        <input type="search" id="suche" aria-label="${L('Stand oder Gericht suchen', 'Search stalls or dishes')}" placeholder="${L('Worauf hast du Lust?', 'What are you in the mood for?')}" value="${esc(filter.text)}">
        ${chip('offen', L('Jetzt geöffnet', 'Open now'), filter.offen)}${chip('liefert', L('Mit Lieferdienst', 'Delivery available'), filter.liefert)}${chip('favoriten', L('Favoriten', 'Favourites'), filter.favoriten)}
      </form>
      <div id="liste" aria-live="polite">${kacheln()}</div>
      <p class="klein">${L('Der Status folgt den regulären Öffnungszeiten, Feiertage sind nicht berücksichtigt. Symbolbilder und Zeichnungen sind Platzhalter, bis Fotos der Stände vorliegen.', 'Open or closed is based on regular hours, public holidays are not considered. Sample photos and drawings are placeholders until we have photos of the stalls.')}</p>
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

const ausverkauft = (g) => g.aus ? ` <em class="aus">${L('heute ausverkauft', 'sold out today')}</em>` : '';
const kost = (g) => g.ernaehrung === 'vegan' ? 'vegan' : L('vegetarisch', 'vegetarian');

const gerichtZeile = ({ g, s }) => `<li><a href="#/stand/${esc(s.id)}/${esc(g.id)}"><span class="punkt" style="background:${farbe(s.motiv)}">${zeichnung(s.motiv)}</span>
  <span class="was">${esc(g.name)}${g.ernaehrung ? ` <em>${kost(g)}</em>` : ''}${ausverkauft(g)}<small>${esc(s.anzeigename)}</small></span></a>
  <b class="preis">${preisText(g)}</b>${zaehler(zettelKey(g, g.preise[0]), g.name)}</li>`;

function gerichteErgebnis() {
  const alle = gerichteListe();
  if (!alle.length) return `<p class="leer">${L('Kein Gericht passt dazu. Nimm einen Filter heraus.', 'No dish matches. Remove a filter.')}</p>`;
  return `<p class="klein">${alle.length} ${alle.length === 1 ? L('Gericht', 'dish') : L('Gerichte', 'dishes')} ${L('mit bekanntem Preis, günstigste zuerst', 'with a known price, cheapest first')}</p>
    <ul class="gerichte">${alle.slice(0, gFilter.zeige).map(gerichtZeile).join('')}</ul>
    ${alle.length > gFilter.zeige ? `<button type="button" class="knopf" data-tun="mehr-gerichte">${L('Mehr anzeigen', 'Show more')}</button>` : ''}`;
}

function gerichteSeite() {
  const radio = (name, wert, text, an) => `<label class="chip"><input type="radio" name="${name}" value="${wert}" ${an ? 'checked' : ''}><span>${text}</span></label>`;
  app.innerHTML = `${kopf(L('Gerichte', 'Dishes'), L('Alle Stände auf einer Karte', 'Every stall on one menu'))}${nav('gerichte')}
    <main class="breite schmal">
      <form class="filter" role="search">
        <input type="search" id="gsuche" aria-label="${L('Gericht suchen', 'Search dishes')}" placeholder="${L('Gericht suchen', 'Search dishes')}" value="${esc(gFilter.text)}">
        <button type="button" class="knopf zufall" data-tun="zufall">${icon('zufall')}${L('Überrasch mich', 'Surprise me')}</button>
        <fieldset><legend>${L('Ernährung', 'Diet')}</legend>${radio('kost', '', L('Alles', 'Everything'), !gFilter.kost)}${radio('kost', 'vegetarisch', L('Vegetarisch', 'Vegetarian'), gFilter.kost === 'vegetarisch')}${radio('kost', 'vegan', 'Vegan', gFilter.kost === 'vegan')}</fieldset>
        <fieldset><legend>${L('Preis', 'Price')}</legend>${[[0, L('Egal', 'Any')], ...[7, 10, 13].map((n) => [n * 100, L(`bis ${n} €`, `up to €${n}`)])].map(([w, t]) => radio('bis', w, t, gFilter.bis === w)).join('')}</fieldset>
        <fieldset><legend>${L('Weitere Filter', 'More filters')}</legend>${chip('goffen', L('Jetzt geöffnet', 'Open now'), gFilter.offen)}${chip('galles', L('Auch Getränke und Extras', 'Include drinks and extras'), gFilter.alles)}</fieldset>
      </form>
      <div id="zufall" aria-live="polite"></div>
      <div id="liste">${gerichteErgebnis()}</div>
      <p class="klein">${L('Vegan und vegetarisch erscheinen nur Gerichte, die auf der Speisekarte ausdrücklich so heißen. Bei Allergien bitte am Stand nachfragen.', 'Only dishes the menu explicitly calls vegan or vegetarian are shown as such. If you have allergies, please ask at the stall.')}</p>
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
  const alle = gerichteListe().filter(({ g }) => !g.aus);
  if (!alle.length) return;
  const { g, s } = alle[Math.floor(Math.random() * alle.length)];
  app.querySelector('#zufall').innerHTML = `<div class="tipp" style="background:${farbe(s.motiv)}">${zeichnung(s.motiv)}
    <div><h2>${esc(g.name)}</h2><p>${esc(s.anzeigename)}, ${preisText(g)}</p>${statusText(s)}
    <p><a class="knopf" href="#/stand/${esc(s.id)}/${esc(g.id)}">${L('Zum Stand', 'Go to stall')}</a></p></div></div>`;
}

/* Was esse ich heute? */

const antworten = { hunger: 1, schaerfe: 1, budget: 0 };
const FRAGEN = () => [
  ['hunger', L('Wie groß ist der Hunger?', 'How hungry are you?'), [[0, L('Kleiner Snack', 'Just a snack')], [1, L('Normal', 'Normal')], [2, L('Riesig', 'Starving')]]],
  ['schaerfe', L('Wie scharf darf es sein?', 'How spicy?'), [[0, L('Mild', 'Mild')], [1, L('Würzig', 'Some spice')], [2, L('Richtig scharf', 'Really hot')]]],
  ['budget', L('Was darf es kosten?', 'What is your budget?'), [[700, L('bis 7 €', 'up to €7')], [1000, L('bis 10 €', 'up to €10')], [1300, L('bis 13 €', 'up to €13')], [0, L('Egal', 'Any')]]],
];

function heuteSeite() {
  app.innerHTML = `${kopf(L('Was esse ich heute?', 'What should I eat today?'), L('Drei Fragen, drei Vorschläge', 'Three questions, three suggestions'))}${nav('gerichte')}
    <main class="breite schmal"><form class="fragen">${FRAGEN().map(([name, frage, wahl]) => `<fieldset><legend>${frage}</legend>${wahl.map(([w, t]) => `<label class="chip"><input type="radio" name="${name}" value="${w}" ${antworten[name] === w ? 'checked' : ''}><span>${t}</span></label>`).join('')}</fieldset>`).join('')}
      <button class="knopf">${icon('zufall')}${L('Vorschläge zeigen', 'Show suggestions')}</button></form>
      <div id="heute" aria-live="polite"></div></main>${fuss()}`;
  app.querySelector('.fragen').addEventListener('submit', (e) => {
    for (const [n, w] of new FormData(e.target)) antworten[n] = Number(w);
    heuteErgebnis();
    app.querySelector('#heute').scrollIntoView({ block: 'start' });
  });
}

function heuteErgebnis() {
  const treffer = vorschlaege(modell.staende.filter((s) => !s.zuPruefen && !s.live?.zu), antworten, (s) => statusVon(s).art === 'offen');
  app.querySelector('#heute').innerHTML = treffer.length ? `<h2>${L('Wie wäre es damit?', 'How about one of these?')}</h2>
    ${treffer.map(({ g, s }) => `<div class="tipp" style="background:${farbe(s.motiv)}">${zeichnung(s.motiv)}<div><h3>${esc(g.name)}</h3>${original(g)}<p>${esc(s.anzeigename)}, ${preisText(g)}</p>${statusText(s)}
      <p class="taten"><a class="knopf" href="#/stand/${esc(s.id)}/${esc(g.id)}">${L('Zum Stand', 'Go to stall')}</a>${zaehler(zettelKey(g, g.preise[0]), g.name)}</p></div></div>`).join('')}
    <p><button type="button" class="knopf hell" data-tun="heute-nochmal">${L('Andere Vorschläge', 'Other suggestions')}</button></p>
    <p class="klein">${L('Schärfe und Größe schätzen wir aus Name, Kategorie und Preis, denn auf den Karten steht beides selten. Im Zweifel und bei Allergien bitte am Stand fragen.', 'We estimate spiciness and size from the name, category and price, because menus rarely state them. If in doubt or if you have allergies, please ask at the stall.')}</p>`
    : `<p class="leer">${L('Dafür finden wir nichts. Versuch es mit etwas mehr Budget.', 'Nothing fits. Try a slightly higher budget.')}</p>`;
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
    <p class="taten"><a class="knopf" href="#/stand/${esc(s.id)}">${L('Speisekarte', 'Menu')}</a>${link(route(s), L('Route', 'Directions'), 'knopf hell')}</p></div>
    <button type="button" class="schliessen" data-tun="abwaehlen" aria-label="${L('Auswahl schließen', 'Close selection')}">×</button></div>`;
}

const route = (s) => `https://www.google.com/maps/dir/?api=1&travelmode=walking&destination=${s.koordinaten.lat},${s.koordinaten.lng}`;

function plan() {
  const punkte = lageplan(modell.staende, 7.500);
  const x = punkte.map((p) => p.x);
  const y = punkte.map((p) => p.y);
  const kasten = [Math.min(...x) - 40, Math.min(...y) - 8, Math.max(...x) - Math.min(...x) + 80, Math.max(...y) - Math.min(...y) + 16];
  return `<svg class="vorschau" viewBox="${kasten.join(' ')}" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${punkte.map((p) => `<circle cx="${p.x}" cy="${p.y}" r="3.200" fill="${farbe(p.stand.motiv)}"/>`).join('')}</svg>`;
}

// Solange kein Foto des Markts vorliegt (daten/fotos/_platz/), steht die gezeichnete Szene als Platzhalter da.
function marktGeschichte() {
  const f = modell.markt.eigene_fotos?.[0];
  return `<section class="ort"><h2>${L('Die Geschichte des Markts', 'The story of the market')}</h2><div class="markt">
    <figure>${f ? foto(f, altText(f, L('Der Streetfood-Markt', 'The street food market'))) : szene()}<figcaption>${f ? nachweis(f) : L('Platzhalter: Ein Foto vom Markt folgt.', 'Placeholder: a photo of the market will follow.')}</figcaption></figure>
    <div><p>${L('Früher kam man von hier vermutlich mit einem Beutel Kartoffeln nach Hause: Ältere Marktverzeichnisse führen zwischen Ostbahnhof und dem ehemaligen Kaufhaus einen Wochenmarkt. Heute kommt man mit Fernweh zurück.', 'People probably used to go home from here with a bag of potatoes: older market listings show a weekly market between Ostbahnhof and the former department store. Today you go back with wanderlust.')}</p>
      <p>${L('Im Juli 2024 berichtete ein Lokalsender schon über Salteñas aus Bolivien, Plov aus Usbekistan, Kochbananen aus Ghana und Corndogs aus Korea. Andere brauchen für so eine Route Visa und Impfpass, hier reicht eine Mittagspause.', 'By July 2024 a local broadcaster was already reporting on salteñas from Bolivia, plov from Uzbekistan, plantains from Ghana and corn dogs from Korea. Elsewhere that route takes visas and a vaccination card, here a lunch break will do.')}</p>
      <p>${L('Wer den ersten Imbiss aufgestellt hat und wann, ist noch offen. Dieses Kapitel schreiben wir, sobald die Stände es uns erzählt haben.', 'Who set up the first stall, and when, is still an open question. We will write that chapter once the stalls have told us.')}</p>
      <p class="klein">${L('Quellen', 'Sources')}: ${link('https://friedrichshain-kreuzberg-online.de/index.php/streetfoodmarket-berlin/', 'FKTV, 10.07.2024')}, ${link('https://www.in-berlin-brandenburg.com/Einkaufen_Berlin/Wochenmaerkte/Friedrichshain-Kreuzberg/', L('Marktverzeichnis, Stand Mai 2023', 'market listing, as of May 2023'))}</p></div></div></section>`;
}

function kartenSeite() {
  app.innerHTML = `${kopf(L('Karte', 'Map'), L('So findest du die Stände auf dem Hermann-Stöhr-Platz', 'How to find the stalls on Hermann-Stöhr-Platz'))}${nav('karte')}
    <main class="breite kartenseite">
      <div class="rahmen"><div id="karte"></div><div id="auswahl">${auswahl()}</div></div>
      <ul class="kartenliste">${modell.staende.map((s) => `<li><button type="button" data-tun="pin" data-id="${esc(s.id)}" aria-pressed="${s.id === kartenStand}"><span class="punkt" style="background:${farbe(s.motiv)}">${zeichnung(s.motiv)}</span><span>${esc(s.anzeigename)}${statusText(s)}</span></button></li>`).join('')}</ul>
      <p class="klein" id="kartenhinweis"></p>
      ${marktGeschichte()}
    </main>${fuss()}`;
  baueKarte();
  // Auch nach der Wahl des Kartendienstes wird die Seite neu aufgebaut, nicht nur über zeige().
  ladeFotos();
}

const datenschutz = () => document.getElementById('recht').hidden ? '' : ` <a href="${WURZEL}${L('datenschutz.html', 'datenschutz.en.html')}">${L('Mehr in der Datenschutzerklärung', 'More in the privacy policy')}</a>.`;

async function baueKarte() {
  const ort = app.querySelector('#karte');
  if (!dienst) {
    ort.innerHTML = `${plan()}<div class="frage"><div><h2>${L('Karte laden?', 'Load the map?')}</h2>
      <p>${L('Der gewählte Kartendienst erhält deine IP-Adresse, Angaben zu deinem Browser und den angezeigten Ausschnitt.', 'The map service you choose will receive your IP address, information about your browser and the area shown.')} ${L('Bei OpenStreetMap können auch Server außerhalb Europas antworten.', 'With OpenStreetMap, servers outside Europe may also respond.')}</p>
      ${googleMoeglich ? `<p>${L('Google kann dabei Cookies setzen und Daten in die USA übertragen. Vorher fragt dein Browser bei unserem Zähler (Supabase) an, ob das Gratis-Kontingent reicht. Wenn nicht, erscheint OpenStreetMap.', 'Google may set cookies and transfer data to the USA. Before that, your browser asks our counter (Supabase) whether the free quota is sufficient. If not, OpenStreetMap appears instead.')} Google: ${link('https://maps.google.com/help/terms_maps/', L('Nutzungsbedingungen', 'terms'))}, ${link('https://policies.google.com/privacy', L('Datenschutz', 'privacy'))}.</p>` : ''}
      <p>${L('Deine Wahl gilt auch für spätere Besuche. Unter der Karte kannst du sie jederzeit widerrufen.', 'Your choice also applies to later visits. You can withdraw it at any time below the map.')}${datenschutz()}</p>
      <p class="taten">${googleMoeglich ? '<button type="button" class="knopf" data-tun="dienst" data-dienst="google">Google Maps</button>' : ''}<button type="button" class="knopf ${googleMoeglich ? 'hell' : ''}" data-tun="dienst" data-dienst="osm">${googleMoeglich ? 'OpenStreetMap' : L('OpenStreetMap laden', 'Load OpenStreetMap')}</button></p></div></div>`;
    return;
  }
  const echt = await zeigeKarte(ort, { staende: modell.staende, aktiv: kartenStand, pin }, dienst, true);
  const text = app.querySelector('#kartenhinweis');
  if (!text) return;
  const anderer = dienst === 'google' ? 'OpenStreetMap' : 'Google Maps';
  // Zu Google geht es nur über die Frage oben, damit niemand ohne Hinweis zustimmt.
  const wechsel = googleMoeglich ? `<button type="button" data-tun="dienst" data-dienst="${dienst === 'google' ? 'osm' : ''}">${L(`Zu ${anderer} wechseln`, `Switch to ${anderer}`)}</button>` : '';
  text.innerHTML = `${L('Die Lage ist ungefähr, eng stehende Stände sind etwas auseinandergerückt.', 'Positions are approximate, and stalls close together are spread out a little.')} ${dienst === 'google' && echt === 'osm' ? L('Google Maps ist gerade nicht verfügbar oder das Gratis-Kontingent ist aufgebraucht, deshalb siehst du OpenStreetMap. ', 'Google Maps is unavailable right now or the free quota is used up, so you are seeing OpenStreetMap. ') : ''}${wechsel} <button type="button" data-tun="dienst" data-dienst="">${L('Karte nicht mehr laden', 'Stop loading the map')}</button>`;
}

/* Merkzettel */

const anrufen = (s) => s.kontakt.telefon ? `<a href="tel:${esc(s.kontakt.telefon.replace(/[^+\d]/g, ''))}">${L('Anrufen', 'Call')}</a>` : '<span></span>';
const punkt = (s) => `<span class="punkt" style="background:${farbe(s.motiv)}">${zeichnung(s.motiv)}</span>`;

function zettelAnsicht(z, fest) {
  return z.gruppen.map(({ stand: s, posten, summe }) => `<section class="bon">
    <h2><span class="punkt" style="background:${farbe(s.motiv)}">${zeichnung(s.motiv)}</span><a href="#/stand/${esc(s.id)}">${esc(s.anzeigename)}</a>${statusText(s)}</h2>
    <ul>${posten.map((p) => `<li><span class="was">${esc(p.gericht.name)}${p.variante ? `<small>${esc(p.variante)}</small>` : ''}${original(p.gericht)}</span><b class="preis">${p.cent == null ? L('offen', 'open') : euro(p.cent * p.anzahl)}</b>${fest ? `<b>${p.anzahl}×</b>` : zaehler(p.key, p.gericht.name)}</li>`).join('')}</ul>
    <p class="summe">${anrufen(s)}<b>${euro(summe)}</b></p></section>`).join('');
}

function zettelText(z) {
  return z.gruppen.map(({ stand: s, posten }) => `${s.anzeigename}\n${posten.map((p) =>
    `${p.anzahl}× ${p.gericht.name}${p.variante ? ` (${p.variante})` : ''}${p.cent == null ? '' : `, ${euro(p.cent * p.anzahl)}`}`).join('\n')}`).join('\n\n')
    + `\n\n${L('Zusammen etwa', 'Total about')} ${euro(z.summe)}`;
}

function zettelSeite(geteilt) {
  const fremd = geteilt ? entpacke(geteilt) : null;
  const z = zettel(modell, fremd ?? eintraege);
  const inhalt = z.gruppen.length ? `<div class="bons">${zettelAnsicht(z, Boolean(fremd))}</div>
      <div class="gesamt"><p>${z.unvollstaendig ? L('Zusammen mindestens', 'Total at least') : L('Zusammen', 'Total')} <b>${euro(z.summe)}</b></p>
      <p class="taten">${fremd ? `<button type="button" class="knopf" data-tun="uebernehmen">${L('Zu meinem Merkzettel hinzufügen', 'Add to my shortlist')}</button>`
        : `<button type="button" class="knopf" data-tun="zettel-teilen">${icon('teilen')}${L('Teilen', 'Share')}</button><a class="knopf hell" href="#/runde">${icon('runde')}${L('Büro-Runde', 'Office round')}</a><button type="button" class="knopf hell" data-tun="zettel-leeren">${L('Leeren', 'Clear')}</button>`}</p>
      <p class="klein">${L('Das ist noch keine Bestellung. Die Preise sind Richtwerte, am Stand können andere gelten.', 'This is not an order yet. Prices are a guide, the stall may charge differently.')}${roh.zugang && !fremd ? ` <a href="#/bestellen">${L('Bestellen mit erfundenen Ständen ausprobieren', 'Try ordering with made-up stalls')}</a>` : ''}</p></div>`
    : `<div class="leer gross">${zeichnung('topf')}<p>${fremd ? L('Dieser geteilte Merkzettel ist leer oder nicht lesbar.', 'This shared shortlist is empty or cannot be read.') : L('Sammle Gerichte von mehreren Ständen mit dem Plus. Hier siehst du dann, was es zusammen kostet.', 'Collect dishes from several stalls with the plus button. You will then see here what they cost together.')}</p><p><a class="knopf" href="#/gerichte">${L('Gerichte ansehen', 'Browse dishes')}</a></p></div>`;
  app.innerHTML = `${kopf(fremd ? L('Geteilter Merkzettel', 'Shared shortlist') : L('Merkzettel', 'Shortlist'), L('Gerichte von mehreren Ständen, zusammengerechnet', 'Dishes from several stalls, added up'))}${nav('zettel')}<main class="breite schmal">${inhalt}</main>${fuss()}`;
}

/* Einzelner Stand */

const original = (g) => g.original ? `<small lang="de">${esc(g.original)}</small>` : '';

// Öffnet nur das Mailprogramm, verschickt wird nichts von selbst.
function preisMail(s, g) {
  const betreff = `${L('Preis prüfen', 'Check price')}: ${s.kurzname ?? s.name}, ${g.original ?? g.name}`;
  const text = `${L('Stand', 'Stall')}: ${s.kurzname ?? s.name}\n${L('Gericht', 'Dish')}: ${g.original ?? g.name}\n${L('Auf der Website', 'On the website')}: ${g.preise.map((p) => `${p.variante ? `${p.variante} ` : ''}${euro(p.cent)}`).join(', ') || L('kein Preis', 'no price')}\n${L('Richtiger Preis', 'Correct price')}: \n${L('Gesehen am', 'Seen on')}: `;
  return `mailto:${roh.zugang.mail}?subject=${encodeURIComponent(betreff)}&body=${encodeURIComponent(text)}`;
}

function gericht(g, s) {
  const preise = g.preise.length ? g.preise : [null];
  return `<li id="${esc(g.id)}">${g.foto ? foto(g.foto, altText(g.foto, g.name)) : ''}
    <div class="was">${esc(g.name)}${g.ernaehrung ? ` <em>${kost(g)}</em>` : ''}${ausverkauft(g)}${original(g)}${g.hinweis ? `<small>${esc(g.hinweis)}</small>` : ''}${g.foto?.nachweis ? `<small><a href="#/bilder">${g.foto.nachweis.symbolbild ? L('Symbolbild', 'Sample photo') : L('Bildnachweis', 'Photo credit')}</a></small>` : ''}</div>
    <div class="preise">${preise.map((p) => `<div>${p?.name ? `<small>${esc(p.name)}</small>` : ''}<b class="preis">${p ? `${g.ab ? L('ab ', 'from ') : ''}${euro(p.cent)}${g.unsicher ? `<small>${L('unsicher', 'uncertain')}</small>` : ''}` : `<small>${L('Preis offen', 'no price')}</small>`}</b>${zaehler(zettelKey(g, p), g.name + (p?.name ? ` ${p.name}` : ''))}</div>`).join('')}</div>
    ${roh.zugang?.mail && s.id !== DEMO_ID ? `<a class="falsch" href="${esc(preisMail(s, g))}" title="${L('Preis stimmt nicht?', 'Wrong price?')}" aria-label="${esc(L(`Preis stimmt nicht? ${g.name}`, `Wrong price? ${g.name}`))}">${icon('stift')}</a>` : ''}</li>`;
}

function nachweis({ nachweis: n }) {
  if (!n) return '';
  const lizenz = n.lizenz && n.lizenz_url && n.text.includes(n.lizenz);
  const [vor, nach] = lizenz ? n.text.split(n.lizenz) : [n.text, ''];
  return `<small class="nachweis">${n.url ? link(n.url, vor.replace(/, $/, '')) : esc(vor)}${lizenz ? `, ${link(n.lizenz_url, n.lizenz)}` : ''}${esc(nach)}</small>`;
}

function bilderSeite() {
  const alle = [
    ...(modell.markt.eigene_fotos ?? []).map((f) => [L('Platz und Bahnhof', 'Square and station'), f]),
    ...modell.staende.flatMap((s) => [...s.bilder, ...s.kategorien.flatMap((k) => k.gerichte).flatMap((g) => g.foto ?? [])].map((f) => [s.anzeigename, f])),
  ];
  app.innerHTML = `${kopf(L('Bildnachweise', 'Photo credits'), L('Woher die Fotos stammen', 'Where the photos come from'))}${nav(null)}<main class="breite schmal">
    <p class="vorspann">${L('Symbolbilder zeigen das Gericht, aber nicht das Essen des Standes. Die gezeichneten Bilder sind eigens für diese Seite entstanden.', 'Sample photos show the dish, but not the food served at the stall. The drawings were made for this site.')}</p>
    <ul class="nachweise">${alle.map(([wo, f]) => `<li>${foto(f, altText(f, wo))}<div><b>${esc(wo)}</b>${f.nachweis?.alt ? `<p>${esc(f.nachweis.alt)}</p>` : ''}${nachweis(f)}</div></li>`).join('')}</ul></main>${fuss()}`;
}

function kontakt(s) {
  const { telefon, email, website, social } = s.kontakt;
  const netz = { instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook' };
  const basis = { instagram: 'https://www.instagram.com/', tiktok: 'https://www.tiktok.com/@' };
  const z = [
    s.adresse && [L('Adresse', 'Address'), esc(s.adresse)],
    telefon && [L('Telefon', 'Phone'), `<a href="tel:${esc(telefon.replace(/[^+\d]/g, ''))}">${esc(telefon)}</a>`],
    email && [L('E-Mail', 'Email'), `<a href="mailto:${esc(email)}">${esc(email)}</a>`],
    website && ['Website', link(website, kurzUrl(website))],
    ...Object.entries(social).map(([n, w]) => [netz[n] ?? n,
      /^https?:/.test(w) ? link(w, L('Profil öffnen', 'Open profile')) : link((basis[n] ?? '') + w.replace(/^@/, ''), `@${w.replace(/^@/, '')}`)]),
    liefert(s) && [L('Lieferung', 'Delivery'), Object.entries(s.lieferdienste).map(([n, u]) => link(u, LIEFERDIENSTE[n] ?? n)).join(', ')],
    s.betreiber && [L('Betrieb', 'Run by'), esc(s.betreiber)],
  ].filter(Boolean);
  return `<dl>${z.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>
    ${telefon || email || website || Object.keys(social).length ? '' : `<p class="klein">${L('Telefon, E-Mail und Website sind nicht bekannt.', 'Phone, email and website are not known.')}</p>`}`;
}

function zeiten(s) {
  if (!s.oeffnungszeiten) return `<p>${L('Nicht bekannt.', 'Not known.')}</p>`;
  const heute = berlinJetzt().tag;
  return `<table>${TAGE.map((t, i) => `<tr${i === heute ? ' class="heute"' : ''}><th scope="row">${tagname(i)}</th><td>${esc((s.oeffnungszeiten[t] ?? L('unbekannt', 'unknown')).replace('geschlossen', L('geschlossen', 'closed')).replace(/-/g, L(' bis ', ' to ')))}</td></tr>`).join('')}</table>
    ${s.live?.roh.zuTage.length ? `<p><b>${L('Geschlossen am', 'Closed on')} ${s.live.roh.zuTage.map((t) => esc(datum(t))).join(', ')}</b></p>` : ''}
    ${s.oeffnungszeiten_hinweis ? `<p class="klein">${esc(datum(s.oeffnungszeiten_hinweis))}</p>` : ''}`;
}

function heuteKasten(s) {
  const h = s.live;
  if (!h || !(h.zu || h.hinweis || h.tagesgericht)) return '';
  return `<div class="heutekasten"><h2>${L('Heute', 'Today')}</h2>${h.zu ? `<p>${L('Der Stand hat heute geschlossen.', 'The stall is closed today.')}</p>` : ''}
    ${h.tagesgericht ? `<p>${L('Tagesgericht', 'Dish of the day')}: <b>${esc(h.tagesgericht.name)}</b>${h.tagesgericht.cent == null ? '' : `, <b class="preis">${euro(h.tagesgericht.cent)}</b>`}</p>` : ''}${h.hinweis ? `<p>${esc(h.hinweis)}</p>` : ''}</div>`;
}

function standSeite(s, ziel) {
  const sk = s.speisekarte;
  const hatPreise = s.kategorien.some((k) => k.gerichte.some((g) => g.preise.length));
  app.innerHTML = `<header class="kopf standkopf" style="background:${farbe(s.motiv)}"><div class="breite">
      <div><a class="heim" href="#/">${L('Alle Stände', 'All stalls')}</a><h1>${esc(s.anzeigename)}</h1><p>${s.originalname ? `<span lang="de">${esc(s.originalname)}</span>, ` : ''}${esc(s.kueche)}</p>${statusText(s)}
        <p class="taten">${s.kontakt.telefon ? `<a class="knopf" href="tel:${esc(s.kontakt.telefon.replace(/[^+\d]/g, ''))}">${icon('telefon')}${L('Anrufen', 'Call')}</a>` : ''}
          <a class="knopf hell" href="#/karte/${esc(s.id)}">${icon('karte')}${L('Karte', 'Map')}</a>
          <a class="knopf hell" href="${esc(route(s))}" target="_blank" rel="noopener noreferrer">${icon('weg')}${L('Route', 'Directions')}</a>
          <button type="button" class="knopf hell" data-tun="stand-teilen" data-id="${esc(s.id)}">${icon('teilen')}${L('Teilen', 'Share')}</button>${herz(s)}</p></div>
      ${s.titelbild ? `<figure>${foto(s.titelbild, altText(s.titelbild, `${L('Foto von', 'Photo of')} ${s.anzeigename}`))}${symbol(s.titelbild)}<figcaption>${nachweis(s.titelbild)}</figcaption></figure>` : zeichnung(s.motiv)}
    </div></header>${nav(null)}
    <main class="breite stand">
      <section>
        ${heuteKasten(s)}<p class="vorspann">${esc(s.beschreibung)}</p>
        ${s.zuPruefen ? `<p class="achtung">${s.vermutlichWeg ? L('Dieser Stand ist vermutlich nicht mehr vor Ort.', 'This stall is probably no longer there.') : L('Es ist nicht geklärt, ob dieser Stand noch da ist oder zum Markt gehört.', 'It is not clear whether this stall is still there or belongs to the market.')}</p>` : ''}
        ${s.bilder.length > 1 ? `<div class="bilder">${s.bilder.slice(1).map((f) => `<figure>${foto(f, altText(f, `${L('Foto von', 'Photo of')} ${s.anzeigename}`))}<figcaption>${nachweis(f)}</figcaption></figure>`).join('')}</div>` : ''}
        <h2>${L('Speisekarte', 'Menu')}</h2>
        ${s.kategorien.length ? `<p class="klein">${hatPreise
          ? `${esc(sk.preisart ?? L('Preise', 'Prices'))} (${L('Preisstand', 'as of')}: ${esc(datum(sk.stand_der_preise))})${s.live?.preise ? `. ${L('Teils vom Stand selbst aktualisiert, zuletzt am', 'Partly updated by the stall, last on')} ${esc(datum(s.live.geaendert.slice(0, 10)))}` : ''}${roh.zugang?.mail && s.id !== DEMO_ID ? `<br><span class="falsch">${icon('stift')}</span> ${L('Preis stimmt nicht? Tippe auf den Stift und schreib uns.', 'Wrong price? Tap the pencil and tell us.')}` : ''}` : L('Zu diesen Gerichten sind keine Preise bekannt.', 'No prices are known for these dishes.')}</p>
          <div class="speisen">${s.kategorien.map((k) => `<section><h3>${esc(k.name)}</h3><ul>${k.gerichte.map((g) => gericht(g, s)).join('')}</ul></section>`).join('')}</div>`
          : `<p>${L('Für diesen Stand liegt noch keine Speisekarte vor.', 'There is no menu for this stall yet.')}</p>`}
      </section>
      <aside><h2>${L('Öffnungszeiten', 'Opening hours')}</h2>${zeiten(s)}<h2>${L('Kontakt', 'Contact')}</h2>${kontakt(s)}</aside>
      ${s.id === DEMO_ID ? '' : `<details class="intern"><summary>${L('Interne Notizen zu diesem Stand', 'Internal notes on this stall')}</summary>
        <p>${L('Diese Angaben helfen beim Abstimmen mit dem Stand und sollten vor der Veröffentlichung entfernt werden.', 'These details help when talking to the stall and should be removed before the site goes public.')}</p>
        ${s.unsicher.length ? `<h3>${L('Offene Punkte', 'Open questions')}</h3><ul>${s.unsicher.map((u) => `<li>${esc(datum(u))}</li>`).join('')}</ul>` : ''}
        <h3>${L('Herkunft', 'Sources')}</h3><ul>
          ${sk.quelle ? `<li>${L('Speisekarte', 'Menu')}: ${link(sk.quelle, /^http/.test(sk.quelle) ? kurzUrl(sk.quelle) : sk.quelle)}</li>` : ''}
          ${sk.verlaesslichkeit ? `<li>${L('Verlässlichkeit', 'Reliability')}: ${esc(sk.verlaesslichkeit)}</li>` : ''}
          <li>Google: ${esc(String(s.bewertung_google.schnitt).replace('.', L(',', '.')))} ${L('Sterne aus', 'stars from')} ${esc(s.bewertung_google.anzahl)} ${L('Bewertungen', 'reviews')} (${esc(datum(s.bewertung_google.stand))}), ${esc(s.status)}</li>
          ${s.quellen.map((q) => `<li>${link(q, decodeURI(kurzUrl(q)))}</li>`).join('')}</ul>
        ${s.fotos.length ? `<h3>${L('Fundorte für Fotos (nur mit Freigabe nutzbar)', 'Where photos were found (usable only with permission)')}</h3><ul>${s.fotos.map((f) => `<li>${link(f.url, f.quelle)}: ${esc(f.rechte)}</li>`).join('')}</ul>` : ''}
      </details>`}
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
  } else if (location.hash.startsWith('#/runde')) {
    runden.zettelGeaendert();
  } else {
    app.querySelectorAll('[data-key]').forEach((b) => {
      if (b.dataset.key !== key || !b.isConnected) return;
      const alt = b.closest('.zaehler') ?? b;
      alt.outerHTML = zaehler(key, b.dataset.name);
    });
    const marke = app.querySelector('.marke');
    marke.textContent = zettelAnzahl();
    marke.hidden = !zettelAnzahl();
  }
  // Der Fokus soll auf dem gerade benutzten Knopf bleiben.
  const knoepfe = [...app.querySelectorAll('[data-key]')].filter((b) => b.dataset.key === key);
  (knoepfe.find((b) => b.dataset.tun === (um > 0 ? 'mehr' : 'weniger')) ?? knoepfe[0])?.focus({ preventScroll: true });
}

// Erster Klick fragt nach, zweiter führt aus.
function sicher(el) {
  if (el.dataset.sicher) return true;
  const alt = el.textContent;
  el.dataset.sicher = 1;
  el.textContent = L('Wirklich? Noch einmal tippen', 'Sure? Tap again');
  setTimeout(() => { if (el.isConnected) { delete el.dataset.sicher; el.textContent = alt; } }, 4000);
  return false;
}
const bausteine = {
  app, esc, speicher, icon, kopf, nav, fuss, hinweis, datenschutz, teile, adresse, sicher, anrufen, punkt, statusText, original, zettelAnsicht, standVon, setzeLive, holeLive,
  modell: () => modell, demos: () => modell.demos, eintraege: () => eintraege, zugang: () => roh.zugang ?? {},
};
const runden = baueRunden(bausteine);
const zugang = baueZugang(bausteine);
const bestellung = baueBestellung(bausteine);
const bestellen = baueBestellen(bausteine);

/* App auf dem Startbildschirm */

let einbau = null;
addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); einbau = e; });
const alsApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const offlineMoeglich = 'serviceWorker' in navigator;

function appSeite() {
  const an = Boolean(speicher.lies('offline'));
  app.innerHTML = `${kopf(L('App fürs Handy', 'Phone app'), L('Ganz ohne App Store', 'No app store needed'))}${nav(null)}<main class="breite schmal">
    ${offlineMoeglich ? `<h2>${L('Ohne Netz nutzen', 'Use offline')}</h2>
      <label class="chip gross-chip"><input type="checkbox" id="offline" ${an ? 'checked' : ''}><span>${L('Speisekarten auf diesem Gerät speichern', 'Save menus on this device')}</span></label>
      <p>${L('Danach öffnen sich Stände und Speisekarten auch ohne Internet, Fotos soweit du sie schon angesehen hast. Karte und Büro-Runde brauchen weiter Netz.', 'Stalls and menus will then open without internet, along with any photos you have already seen. The map and office rounds still need a connection.')}</p>
      <p class="klein" id="offline-meldung" role="status"></p>` : ''}
    ${alsApp() ? '' : `<h2>${L('Auf den Startbildschirm', 'Add to home screen')}</h2>${einbau ? `<p><button type="button" class="knopf" data-tun="app">${L('Jetzt hinzufügen', 'Add now')}</button></p>` : ''}
      <ul class="anleitung"><li><b>iPhone:</b> ${L('in Safari auf Teilen tippen, dann „Zum Home-Bildschirm“.', 'in Safari tap Share, then “Add to Home Screen”.')}</li><li><b>Android:</b> ${L('im Browsermenü „Zum Startbildschirm hinzufügen“ oder „App installieren“ wählen.', 'in the browser menu choose “Add to Home screen” or “Install app”.')}</li></ul>`}
    </main>${fuss()}`;
  app.querySelector('#offline')?.addEventListener('change', async (e) => {
    const meldung = app.querySelector('#offline-meldung');
    const wahl = e.target;
    wahl.disabled = true;
    try {
      if (wahl.checked) {
        meldung.textContent = L('Wird gespeichert …', 'Saving …');
        speicher.setze('offline', 1);
        await navigator.serviceWorker.register(`${WURZEL}sw.js`);
        await fuelleOffline((await navigator.serviceWorker.ready).active);
        meldung.textContent = L('Gespeichert. Die Seite öffnet sich jetzt auch ohne Netz.', 'Saved. The site now opens without a connection too.')
          + (speicher.lies('passwort') ? '' : ` ${L('Das Passwort gibst du dabei weiterhin ein.', 'You will still need to enter the password.')}`);
      } else {
        await vergissOffline();
        meldung.textContent = L('Der Speicher auf diesem Gerät ist geleert.', 'The storage on this device has been cleared.');
      }
      merkeLive();
    } catch {
      await vergissOffline();
      wahl.checked = false;
      meldung.textContent = L('Das hat nicht geklappt. Bitte mit Netz noch einmal versuchen.', 'That did not work. Please try again with a connection.');
    }
    wahl.disabled = false;
  });
}
async function fuelleOffline(arbeiter) {
  if ((await caches.keys()).some((n) => n.startsWith('osf-'))) return;
  const { port1, port2 } = new MessageChannel();
  const fertig = new Promise((ja) => { port1.onmessage = (e) => ja(e.data); setTimeout(ja, 20000, false); });
  arbeiter.postMessage('fuelle', [port2]);
  if (!await fertig) throw new Error('Speicher nicht gefüllt');
}
async function vergissOffline() {
  speicher.setze('offline', null);
  await (await navigator.serviceWorker.getRegistration())?.unregister();
  for (const n of await caches.keys()) if (n.startsWith('osf-')) await caches.delete(n);
}
async function installiere() {
  if (!einbau) return;
  einbau.prompt();
  await einbau.userChoice;
  einbau = null;
  appSeite();
}

const AKTIONEN = {
  ...runden.aktionen, ...zugang.aktionen, ...bestellung.aktionen, ...bestellen.aktionen,
  app: installiere,
  'heute-nochmal': () => heuteErgebnis(),
  async sperren() {
    speicher.setze('passwort', null);
    speicher.setze('live', null);
    if (offlineMoeglich) await vergissOffline().catch(() => {});
    location.hash = '';
    location.reload();
  },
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
  'stand-teilen'(d) { const s = modell.staende.find((x) => x.id === d.id); teile(s.anzeigename, `${s.anzeigename} ${L('am Ostbahnhof', 'at Ostbahnhof')}`, adresse(`#/stand/${s.id}`)); },
  'zettel-teilen': () => teile(L('Merkzettel', 'Shortlist'), zettelText(zettel(modell, eintraege)), adresse(`#/zettel/${packe(eintraege)}`)),
  'zettel-leeren'() {
    const alt = eintraege;
    eintraege = {};
    speicher.setze('zettel', eintraege);
    zettelSeite();
    app.querySelector('main').insertAdjacentHTML('afterbegin', `<p class="achtung">${L('Merkzettel geleert.', 'Shortlist cleared.')} <button type="button" id="zurueck">${L('Rückgängig', 'Undo')}</button></p>`);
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
  if (el) AKTIONEN[el.dataset.tun](el.dataset, el);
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
  const stand = seite === 'stand' && standVon(arg);
  let gesprungen = false;
  let titel = '';
  if (stand) { gesprungen = standSeite(stand, rest.join('/')); titel = stand.anzeigename; }
  else if (seite === 'gerichte') { gerichteSeite(); titel = L('Gerichte', 'Dishes'); }
  else if (seite === 'zettel') { zettelSeite(arg); titel = L('Merkzettel', 'Shortlist'); }
  else if (seite === 'heute') { heuteSeite(); titel = L('Was esse ich heute?', 'What should I eat today?'); }
  else if (seite === 'runde') { runden.seite(arg); titel = L('Büro-Runde', 'Office round'); }
  else if (seite === 'app') { appSeite(); titel = L('App fürs Handy', 'Phone app'); }
  else if (seite === 'zugang') { zugang.seite(arg); titel = L('Stand-Zugang', 'Stall login'); }
  else if (seite === 'bestellen') { bestellen.seite(); holeLive(); titel = L('Bestellen (Test)', 'Order (test)'); }
  else if (seite === 'bestellung') { bestellung.seite(arg); titel = L('Deine Bestellung', 'Your order'); }
  else if (seite === 'bilder') { bilderSeite(); titel = L('Bildnachweise', 'Photo credits'); }
  else if (seite === 'karte') { if (arg) kartenStand = modell.staende.find((s) => s.id === arg)?.id ?? null; kartenSeite(); titel = L('Karte', 'Map'); }
  else uebersicht();
  document.title = titel ? `${titel} · Ostbahnhof Streetfood` : 'Ostbahnhof Streetfood';
  if (!gesprungen) scrollTo(0, zurueck ?? 0);
  hier = neu;
  ladeFotos();
}
addEventListener('hashchange', zeige);

const gemerkt = speicher.lies('passwort');
if (gemerkt) {
  oeffne(gemerkt).then(() => { zeige(); holeLive(); }, (err) => { if (err.name === 'OperationError') speicher.setze('passwort', null); });
}
