import { schluesselAus, saltAus, entschluesseln } from './krypto.js';
import { baueModell, berlinJetzt, lageplan, oeffnung, suche, TAGE, TAGNAMEN } from './modell.js';

const app = document.getElementById('app');
const SPEICHER = 'ostbahnhof-streetfood-passwort';
let modell;
let schluessel;
const filter = { text: '', offen: false, liefert: false };

const esc = (t) => String(t ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const link = (url, text) => /^https?:\/\//.test(url)
  ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : esc(text);
const euro = (cent) => `${(cent / 100).toFixed(2).replace('.', ',')}\u00a0€`;
const datum = (t) => String(t ?? '')
  .replace(/(\d{4})-(\d{2})-(\d{2})/g, '$3.$2.$1').replace(/(\d{4})-(\d{2})(?!\d)/g, '$2/$1');
const kurzUrl = (url) => url.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '');
const LIEFERDIENSTE = { wolt: 'Wolt', ubereats: 'Uber Eats', lieferando: 'Lieferando' };
const liefert = (s) => Object.keys(s.lieferdienste).length > 0;

/* Zugang */

const speicher = {
  lies() { try { return localStorage.getItem(SPEICHER); } catch { return null; } },
  setze(w) { try { w ? localStorage.setItem(SPEICHER, w) : localStorage.removeItem(SPEICHER); } catch { /* privat */ } },
};

async function lade(datei) {
  const antwort = await fetch(`inhalt/${datei}`);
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
    speicher.setze(document.getElementById('merken').checked ? feld.value : null);
    zeige();
  } catch (err) {
    fehler.textContent = err.name === 'OperationError'
      ? 'Das Passwort stimmt nicht.' : 'Die Daten konnten nicht geladen werden. Bitte später noch einmal versuchen.';
    feld.select();
  } finally {
    knopf.disabled = false;
  }
});

/* Übersicht */

const statusText = (o) => `<span class="status ${o.art}">${esc(o.text)}</span>`;

function gerichtTreffer(gerichte) {
  if (!gerichte.length) return '';
  const mehr = gerichte.length > 3 ? `<li>und ${gerichte.length - 3} weitere</li>` : '';
  return `<ul class="treffer">${gerichte.slice(0, 3).map((g) => `<li>${esc(g.name)} <b>${preisText(g)}</b></li>`).join('')}${mehr}</ul>`;
}

function preisText(g) {
  if (!g.preise.length) return '';
  const betraege = g.preise.map((p) => p.cent);
  return `${g.ab || betraege.length > 1 ? 'ab ' : ''}${euro(Math.min(...betraege))}`;
}

function zeile({ stand, gerichte }) {
  return `<li><a class="zeile" href="#/stand/${esc(stand.id)}" data-nr="${stand.nummer}">
    <span class="nr">${stand.nummer}</span>
    <span class="wer"><strong>${esc(stand.anzeigename)}</strong><span>${esc(stand.kueche)}</span></span>
    ${stand.vermutlichWeg ? statusText({ art: 'weg', text: 'vermutlich weg' }) : statusText(oeffnung(stand))}${gerichtTreffer(gerichte)}</a></li>`;
}

function planSvg(staende, aktiv) {
  const r = 3.4;
  const punkte = lageplan(staende, r * 2 + 0.6);
  const xs = punkte.map((p) => p.x);
  const ys = punkte.map((p) => p.y);
  const rand = 6;
  const x0 = Math.min(...xs) - rand;
  const y0 = Math.min(...ys) - rand - 4;
  const b = Math.max(...xs) - x0 + rand;
  const h = Math.max(...ys) - y0 + rand + 9;
  return `<svg class="plan" viewBox="${x0} ${y0} ${b} ${h}" role="group" aria-label="Lageplan der Stände">
    <text class="ort" x="${x0 + b / 2}" y="${y0 + 4.5}">Hermann-Stöhr-Platz</text>
    <rect class="bahnhof" x="${x0}" y="${y0 + h - 7}" width="${b}" height="7"/>
    <text class="ort hell" x="${x0 + b / 2}" y="${y0 + h - 2.4}">Ostbahnhof</text>
    ${punkte.map(({ stand, x, y }) => `<a href="#/stand/${esc(stand.id)}" data-nr="${stand.nummer}" aria-label="${stand.nummer} ${esc(stand.anzeigename)}" class="punkt${stand.zuPruefen ? ' offenefrage' : ''}${aktiv === stand.id ? ' aktiv' : ''}">
      <title>${esc(stand.anzeigename)}</title><circle cx="${x}" cy="${y}" r="${r}"/><text x="${x}" y="${y + 1.25}">${stand.nummer}</text></a>`).join('')}
  </svg>`;
}

function listen() {
  const treffer = suche(modell.staende, filter.text).filter(({ stand }) =>
    (!filter.offen || (oeffnung(stand).art === 'offen' && !stand.vermutlichWeg)) && (!filter.liefert || liefert(stand)));
  const rang = { offen: 0, zu: 1, unbekannt: 2, pause: 3 };
  treffer.sort((a, b) => rang[oeffnung(a.stand).art] - rang[oeffnung(b.stand).art] || a.stand.nummer - b.stand.nummer);
  const sicher = treffer.filter((t) => !t.stand.zuPruefen);
  const fraglich = treffer.filter((t) => t.stand.zuPruefen);
  if (!treffer.length) return '<p class="leer">Kein Stand passt dazu. Versuch ein anderes Gericht oder nimm einen Filter heraus.</p>';
  return `${sicher.length ? `<ol class="tafel">${sicher.map(zeile).join('')}</ol>` : ''}
    ${fraglich.length ? `<h2>Noch zu klären</h2><p class="klein">Hier ist nicht sicher, ob der Stand noch da ist oder zum Markt gehört.</p>
    <ol class="tafel matt">${fraglich.map(zeile).join('')}</ol>` : ''}`;
}

function uebersicht() {
  document.title = 'Ostbahnhof Streetfood';
  const { tag, minute } = berlinJetzt();
  const zeit = `${String(Math.floor(minute / 60)).padStart(2, '0')}:${String(minute % 60).padStart(2, '0')}`;
  app.innerHTML = `<header class="kopf"><div class="breite">
      <h1>Ostbahnhof Streetfood</h1>
      <p>${modell.staende.filter((s) => !s.zuPruefen).length} Essensstände auf dem Hermann-Stöhr-Platz in Berlin</p>
      <p class="uhr">${TAGNAMEN[tag]}, ${zeit}</p>
    </div></header>
    <main class="breite uebersicht">
      <section aria-label="Stände">
        <form class="filter" role="search">
          <input type="search" id="suche" aria-label="Stand oder Gericht suchen" placeholder="Stand oder Gericht suchen" value="${esc(filter.text)}">
          <label><input type="checkbox" id="offen" ${filter.offen ? 'checked' : ''}><span>Jetzt geöffnet</span></label>
          <label><input type="checkbox" id="liefert" ${filter.liefert ? 'checked' : ''}><span>Mit Lieferdienst</span></label>
        </form>
        <div id="listen" aria-live="polite">${listen()}</div>
        <p class="klein">Der Status folgt den regulären Öffnungszeiten. Feiertage sind nicht berücksichtigt.</p>
      </section>
      <aside><h2>Lageplan</h2>${planSvg(modell.staende)}
        <p class="klein">Ungefähre Lage, Norden ist oben. ${link(`https://www.openstreetmap.org/?mlat=52.5117&mlon=13.4347#map=19/52.5117/13.4347`, 'Platz in OpenStreetMap öffnen')}</p></aside>
    </main>${fuss()}`;
  const form = app.querySelector('.filter');
  form.addEventListener('submit', (e) => e.preventDefault());
  form.addEventListener('input', () => {
    filter.text = form.querySelector('#suche').value;
    filter.offen = form.querySelector('#offen').checked;
    filter.liefert = form.querySelector('#liefert').checked;
    app.querySelector('#listen').innerHTML = listen();
  });
  // Zeile und Marker heben sich gegenseitig hervor.
  const markiere = (e) => {
    const nr = e.target.closest?.('[data-nr]')?.dataset.nr;
    app.querySelectorAll('[data-nr]').forEach((el) => el.classList.toggle('aktiv', el.dataset.nr === nr));
  };
  const haupt = app.querySelector('main');
  haupt.addEventListener('pointerover', markiere);
  haupt.addEventListener('focusin', markiere);
}

/* Einzelner Stand */

function gericht(g) {
  const preis = !g.preise.length ? '<span class="ohne">Preis offen</span>'
    : g.preise.map((p) => `<span>${p.name ? `<small>${esc(p.name)}</small> ` : ''}${g.ab ? 'ab ' : ''}${euro(p.cent)}</span>`).join('');
  return `<li id="${esc(g.id)}">${g.foto ? `<img data-foto="${esc(g.foto.datei)}" data-typ="${esc(g.foto.typ)}" alt="${esc(g.name)}">` : ''}
    <div class="was">${esc(g.name)}${g.hinweis ? `<small>${esc(g.hinweis)}</small>` : ''}</div>
    <div class="preis">${preis}${g.unsicher && g.preise.length ? '<small>unsicher</small>' : ''}</div></li>`;
}

function kontakt(s) {
  const { telefon, email, website, social } = s.kontakt;
  const netz = { instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook' };
  const adresse = { instagram: 'https://www.instagram.com/', tiktok: 'https://www.tiktok.com/@' };
  const z = [
    s.adresse && ['Adresse', esc(s.adresse)],
    telefon && ['Telefon', `<a href="tel:${esc(telefon.replace(/[^+\d]/g, ''))}">${esc(telefon)}</a>`],
    email && ['E-Mail', `<a href="mailto:${esc(email)}">${esc(email)}</a>`],
    website && ['Website', link(website, kurzUrl(website))],
    ...Object.entries(social).map(([n, w]) => [netz[n] ?? n,
      /^https?:/.test(w) ? link(w, 'Profil öffnen') : link((adresse[n] ?? '') + w.replace(/^@/, ''), `@${w.replace(/^@/, '')}`)]),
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

function standSeite(s) {
  document.title = `${s.anzeigename} · Ostbahnhof Streetfood`;
  const sk = s.speisekarte;
  const hatPreise = s.kategorien.some((k) => k.gerichte.some((g) => g.preise.length));
  app.innerHTML = `<header class="kopf"><div class="breite">
      <a class="zurueck" href="#/">Alle Stände</a>
      <h1><span class="nr">${s.nummer}</span>${esc(s.anzeigename)}</h1>
      <p>${esc(s.kueche)}</p>
      <p class="uhr">${s.vermutlichWeg ? '' : statusText(oeffnung(s))}</p>
    </div></header>
    <main class="breite stand">
      <section>
        <p class="vorspann">${esc(s.beschreibung)}</p>
        ${s.zuPruefen ? `<p class="achtung">${s.vermutlichWeg ? 'Dieser Stand ist vermutlich nicht mehr vor Ort.' : 'Es ist nicht geklärt, ob dieser Stand noch da ist oder zum Markt gehört.'}</p>` : ''}
        ${s.bilder.length ? `<div class="bilder">${s.bilder.map((f) => `<img data-foto="${esc(f.datei)}" data-typ="${esc(f.typ)}" alt="Foto von ${esc(s.anzeigename)}">`).join('')}</div>` : ''}
        <h2>Speisekarte</h2>
        ${s.kategorien.length ? `<p class="klein">${hatPreise
          ? `${esc(sk.preisart ?? 'Preise')} (Preisstand: ${esc(datum(sk.stand_der_preise))})` : 'Zu diesen Gerichten sind keine Preise bekannt.'}</p>
          <div class="karte">${s.kategorien.map((k) => `<section><h3>${esc(k.name)}</h3><ul>${k.gerichte.map(gericht).join('')}</ul></section>`).join('')}</div>`
          : '<p>Für diesen Stand liegt noch keine Speisekarte vor.</p>'}
      </section>
      <aside>
        <h2>Öffnungszeiten</h2>${zeiten(s)}
        <h2>Kontakt</h2>${kontakt(s)}
        <h2>Lage</h2>${planSvg(modell.staende, s.id)}
      </aside>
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
  ladeFotos();
}

const fotoUrls = new Map();
async function ladeFotos() {
  for (const img of app.querySelectorAll('img[data-foto]')) {
    const { foto, typ } = img.dataset;
    try {
      if (!fotoUrls.has(foto)) {
        fotoUrls.set(foto, URL.createObjectURL(new Blob([await entschluesseln(schluessel, await lade(foto))], { type: typ })));
      }
      img.src = fotoUrls.get(foto);
    } catch { img.remove(); }
  }
}

function fuss() {
  return `<footer class="breite"><p>Daten vom ${esc(datum(modell.stand))}, noch nicht mit den Ständen abgestimmt. Alle Angaben ohne Gewähr.</p>
    <button type="button" id="sperren">Seite sperren</button></footer>`;
}

app.addEventListener('click', (e) => {
  if (e.target.id === 'sperren') { speicher.setze(null); location.hash = ''; location.reload(); }
});

let vorher = null;
function zeige() {
  if (!modell) return;
  const id = location.hash.match(/^#\/stand\/([a-z0-9-]+)/)?.[1];
  const stand = modell.staende.find((s) => s.id === id);
  if (stand) standSeite(stand); else uebersicht();
  if (!stand && vorher) app.querySelector(`.zeile[href="#/stand/${vorher}"]`)?.focus();
  else scrollTo(0, 0);
  vorher = stand?.id ?? null;
}
addEventListener('hashchange', zeige);

const gemerkt = speicher.lies();
if (gemerkt) {
  oeffne(gemerkt).then(zeige, (err) => { if (err.name === 'OperationError') speicher.setze(null); });
}
