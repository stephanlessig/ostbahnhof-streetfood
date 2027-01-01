// Macht aus den Rohdaten das Modell, mit dem die Oberfläche arbeitet.
// Jedes Gericht bekommt eine eindeutige ID und Preise in Cent, damit ein
// späterer Warenkorb über mehrere Stände hinweg darauf aufsetzen kann.
import { L } from './sprache.js';

export const TAGE = ['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'];
export const tagname = (i) => L(['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'],
  ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'])[i];

export const slug = (text) => text.toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const cent = (eur) => Math.round(eur * 100);

// Nur ausdrücklich als vegan oder vegetarisch bezeichnete Gerichte, es wird nichts geraten.
const ernaehrung = (text) => /vegan/i.test(text) ? 'vegan' : /vegetar|veggie|vegi\b/i.test(text) ? 'vegetarisch' : null;
const NEBENBEI = /getränk|drink|dip|soße|sauce|extra|beilage|tee|kaffee|smoothie|saft|säfte|shake|limo|topping/i;

// „variante“ bleibt deutsch, damit Merkzettel und geteilte Links in beiden Sprachen gelten.
function preise(g, t) {
  if (g.varianten_eur) return Object.entries(g.varianten_eur).map(([v, eur]) => ({ name: t(v), variante: v, cent: cent(eur) }));
  return g.preis_eur == null ? [] : [{ name: null, variante: null, cent: cent(g.preis_eur) }];
}

// Alle übersetzbaren Texte eines Standes. Das Skript zum Verschlüsseln meldet damit fehlende Übersetzungen.
const FELDER = ['kueche', 'beschreibung', 'adresse', 'oeffnungszeiten_hinweis', 'betreiber', 'status'];
const KARTENFELDER = ['preisart', 'verlaesslichkeit', 'quelle', 'stand_der_preise'];
const ohneText = (t) => !t || /^(https?:|\d{1,2}:\d{2})/.test(t);
export function texte(roh) {
  return [...new Set([
    ...roh.staende.flatMap((s) => [
      ...FELDER.map((f) => s[f]), ...KARTENFELDER.map((f) => s.speisekarte[f]), ...(s.unsicher ?? []),
      ...(s.fotos ?? []).flatMap((f) => [f.quelle, f.rechte]), ...Object.values(s.oeffnungszeiten ?? {}),
      ...s.speisekarte.kategorien.flatMap((k) => [k.kategorie, ...k.gerichte.flatMap((g) => [g.name, g.hinweis, ...Object.keys(g.varianten_eur ?? {})])]),
    ]),
    ...fotosVon(roh).map((f) => f.nachweis?.alt),
  ])].filter((t) => !ohneText(t));
}
const fotosVon = (roh) => [...(roh.markt.eigene_fotos ?? []), ...roh.staende.flatMap((s) => [
  ...(s.eigene_fotos ?? []), ...s.speisekarte.kategorien.flatMap((k) => k.gerichte.flatMap((g) => g.foto ?? []))])];

// roh.en: { "<deutscher Text>": "<englischer Text>" }. Ohne Eintrag bleibt der deutsche Text stehen.
// live: { "<stand-id>": { daten, geaendert } }, von den Ständen selbst eingetragen (streetfood_live).
export function baueModell(roh, live = {}, heute = berlinTag()) {
  const englisch = (text) => roh.en?.[text] ?? text;
  const t = (text) => L(text, englisch(text));
  const felder = (o, namen) => Object.fromEntries(namen.filter((f) => o[f]).map((f) => [f, t(o[f])]));
  const foto = (f) => f?.nachweis ? { ...f, nachweis: { ...f.nachweis, alt: t(f.nachweis.alt), text: L(f.nachweis.text,
    f.nachweis.text.replace(/^Symbolbild:/, 'Sample photo:').replace(/^Foto:/, 'Photo:').replace(/, verkleinert$/, ', resized')) } } : f ?? null;
  const staende = roh.staende.map((s) => {
    const eigen = Object.hasOwn(live, s.id) ? pruefeLive(live[s.id].daten, heute) : null;
    const vergeben = new Map();
    const kategorien = s.speisekarte.kategorien.map((k) => ({
      name: t(k.kategorie),
      gerichte: k.gerichte.map((g) => {
        const basis = `${s.id}/${slug(k.kategorie)}/${slug(g.name)}`;
        const n = (vergeben.get(basis) ?? 0) + 1;
        vergeben.set(basis, n);
        const id = n === 1 ? basis : `${basis}-${n}`;
        const grund = preise(g, t);
        const neu = (grund.length ? grund : [{ name: null, variante: null, cent: null }]).map((p) => {
          const c = eigen?.preise[`${id}|${p.variante ?? ''}`];
          return { ...p, grundCent: p.cent, ...(c == null ? {} : { cent: c, live: true }) };
        }).filter((p) => p.cent != null);
        const vomStand = neu.length > 0 && neu.every((p) => p.live);
        return {
          id,
          name: t(g.name),
          // So steht das Gericht am Stand, hilfreich beim Bestellen.
          original: t(g.name) === g.name ? null : g.name,
          hinweis: t(g.hinweis) ?? null,
          suchtext: falte(`${k.kategorie} ${g.name} ${g.hinweis ?? ''} ${englisch(k.kategorie)} ${englisch(g.name)} ${englisch(g.hinweis) ?? ''}`),
          preise: neu,
          ab: Boolean(g.ab_preis) && !vomStand,
          unsicher: Boolean(g.preis_unsicher) && !vomStand,
          aus: eigen?.heute.aus.includes(id) ?? false,
          foto: foto(g.foto),
          ernaehrung: ernaehrung(`${k.kategorie} ${g.name} ${g.hinweis ?? ''}`),
          nebenbei: NEBENBEI.test(`${k.kategorie} ${/^extra /i.test(g.name) ? 'extras' : ''}`),
        };
      }),
    }));
    const eigene = (s.eigene_fotos ?? []).map(foto);
    return {
      ...s,
      ...felder(s, FELDER),
      speisekarte: { ...s.speisekarte, ...felder(s.speisekarte, KARTENFELDER) },
      unsicher: (s.unsicher ?? []).map(t),
      fotos: (s.fotos ?? []).map((f) => ({ ...f, quelle: t(f.quelle), rechte: t(f.rechte) })),
      suchtext: falte([s.name, englisch(s.name), s.kueche, s.beschreibung, englisch(s.kueche), englisch(s.beschreibung), ...(s.weitere_namen ?? [])].join(' ')),
      // Nur beschreibende Namen haben eine Übersetzung, Eigennamen bleiben.
      anzeigename: t(s.kurzname ?? s.name),
      originalname: t(s.kurzname ?? s.name) === (s.kurzname ?? s.name) ? null : s.kurzname ?? s.name,
      kategorien,
      live: eigen && { ...eigen.heute, preise: Object.keys(eigen.preise).length > 0, geaendert: live[s.id].geaendert, roh: eigen },
      pause: /vorübergehend/.test(s.status),
      // Nur „sicher“ und „wahrscheinlich …“ zählen, nicht „unklar“ oder „wahrscheinlich nicht mehr …“.
      zuPruefen: !/^(sicher|wahrscheinlich(?! nicht))/.test(s.zugehoerigkeit_markt),
      vermutlichWeg: /nicht mehr/.test(s.zugehoerigkeit_markt),
      bilder: eigene,
      titelbild: eigene[0] ?? kategorien.flatMap((k) => k.gerichte).find((g) => g.foto)?.foto ?? null,
    };
  });
  // Nummern laufen auf dem Lageplan von Nord nach Süd, ungeklärte Stände zuletzt.
  staende.sort((a, b) => a.zuPruefen - b.zuPruefen || b.koordinaten.lat - a.koordinaten.lat);
  staende.forEach((s, i) => { s.nummer = i + 1; });
  return { markt: { ...roh.markt, eigene_fotos: (roh.markt.eigene_fotos ?? []).map(foto) }, stand: roh.meta.abgerufen_am, staende };
}

const ganz = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
const text = (x, max) => typeof x === 'string' ? x.trim().slice(0, max) : '';
export const PREIS_HOECHSTENS = 50000;
// Kommt aus der Datenbank, also von außen: nur übernehmen, was die erwartete Form hat.
// Alles unter „heute“ verfällt um Mitternacht von selbst.
export function pruefeLive(d, tag) {
  const h = d?.heute?.tag === tag ? d.heute : {};
  const name = text(h.tagesgericht?.name, 80);
  const zuTage = Array.isArray(d?.zuTage) ? d.zuTage.filter((x) => /^\d{4}-\d\d-\d\d$/.test(x) && x >= tag).sort() : [];
  return {
    preise: Object.fromEntries(Object.entries(d?.preise ?? {}).filter(([, c]) => ganz(c, PREIS_HOECHSTENS))),
    heute: {
      zu: h.zu === true || zuTage.includes(tag),
      hinweis: text(h.hinweis, 200),
      tagesgericht: name ? { name, cent: ganz(h.tagesgericht.cent, PREIS_HOECHSTENS) ? h.tagesgericht.cent : null } : null,
      aus: Array.isArray(h.aus) ? h.aus.filter((x) => typeof x === 'string') : [],
    },
    // Im Telegram-Bot eingetragen: kommende freie Tage und Pause für Bestellungen.
    zuTage: zuTage.filter((x) => x > tag),
    pauseBis: Number.isFinite(Date.parse(d?.pauseBis)) ? d.pauseBis : null,
  };
}
// "8,50", "8.5 €" oder "8" in Cent. null, wenn es kein Preis ist.
export function leseCent(eingabe) {
  const m = eingabe.trim().match(/^(?:€\s*)?(\d{1,3})(?:[.,](\d{1,2}))?\s*€?$/);
  return m ? +m[1] * 100 + +(m[2] ?? '').padEnd(2, '0') : null;
}

const minuten = (hhmm) => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };

// "11:00-14:00, 17:00-22:00" -> [[660, 840], [1020, 1320]]; "geschlossen" oder null -> []
export function zeitraeume(text) {
  return [...(text ?? '').matchAll(/(\d{1,2}:\d{2})\s*[-–]\s*(\d{1,2}:\d{2})/g)].map(([, von, bis]) => {
    const a = minuten(von);
    const b = minuten(bis);
    return [a, b <= a ? b + 1440 : b];
  });
}

export function berlinJetzt(datum = new Date()) {
  const t = Object.fromEntries(new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(datum).map((p) => [p.type, p.value]));
  return { tag: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].indexOf(t.weekday), minute: +t.hour * 60 + +t.minute };
}

export const berlinTag = (datum = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(datum);

const uhr = (m) => m === 1440 ? '24:00'
  : `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export function oeffnung(stand, jetzt = berlinJetzt()) {
  if (stand.live?.zu) return { art: 'zu', text: L('heute geschlossen', 'closed today') };
  if (stand.pause) return { art: 'pause', text: L('macht Pause', 'taking a break') };
  if (!stand.oeffnungszeiten) return { art: 'unbekannt', text: L('Zeiten unbekannt', 'hours unknown') };
  const am = (tag) => zeitraeume(stand.oeffnungszeiten[TAGE[(tag + 7) % 7]]);
  for (const [von, bis] of am(jetzt.tag)) {
    if (jetzt.minute >= von && jetzt.minute < bis) return { art: 'offen', text: `${L('bis', 'until')} ${uhr(bis)}` };
  }
  for (const [, bis] of am(jetzt.tag - 1)) {
    if (jetzt.minute + 1440 < bis) return { art: 'offen', text: `${L('bis', 'until')} ${uhr(bis)}` };
  }
  for (let d = 0; d <= 7; d++) {
    const naechster = am(jetzt.tag + d).find(([von]) => d > 0 || von > jetzt.minute);
    if (!naechster) continue;
    const wann = d === 0 ? L('ab', 'from') : d === 1 ? L('morgen', 'tomorrow') : tagname((jetzt.tag + d) % 7).slice(0, L(2, 3));
    return { art: 'zu', text: `${wann} ${uhr(naechster[0])}` };
  }
  return { art: 'unbekannt', text: L('Zeiten unbekannt', 'hours unknown') };
}

// Abholzeiten fürs Bestellformular: alle 5 Minuten, frühestens in 15 Minuten, höchstens drei Stunden voraus und nur heute.
export function abholzeiten(minute = berlinJetzt().minute) {
  const ab = Math.ceil((minute + 15) / 5) * 5;
  return Array.from({ length: 34 }, (_, i) => ab + i * 5).filter((m) => m < 1440).map(uhr);
}

// Merkzettel: { "<gericht-id>|<variante>": anzahl }. Preise sind Richtwerte aus der Recherche.
export const zettelKey = (g, p) => `${g.id}|${p?.variante ?? ''}`;

export function zettel(modell, eintraege) {
  const gruppen = modell.staende.map((stand) => {
    const posten = stand.kategorien.flatMap((k) => k.gerichte).flatMap((g) => (g.preise.length ? g.preise : [null])
      .map((p) => ({ key: zettelKey(g, p), gericht: g, variante: p?.name ?? null, cent: p?.cent ?? null }))
      .filter((x) => eintraege[x.key] > 0).map((x) => ({ ...x, anzahl: eintraege[x.key] })));
    return { stand, posten, summe: posten.reduce((s, x) => s + x.anzahl * (x.cent ?? 0), 0) };
  }).filter((g) => g.posten.length);
  const alle = gruppen.flatMap((g) => g.posten);
  return {
    gruppen,
    summe: gruppen.reduce((s, g) => s + g.summe, 0),
    anzahl: alle.reduce((s, x) => s + x.anzahl, 0),
    unvollstaendig: alle.some((x) => x.cent == null || x.gericht.ab || x.gericht.unsicher),
  };
}

const HOECHSTENS = 99;
export function packe(eintraege) {
  return btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(eintraege))))
    .replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
// Geteilte Links kommen von außen: nur ganze Zahlen von 1 bis 99 übernehmen.
export function entpacke(text) {
  try {
    const bytes = Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
    return Object.fromEntries(Object.entries(JSON.parse(new TextDecoder().decode(bytes)))
      .filter(([, n]) => Number.isInteger(n) && n > 0 && n <= HOECHSTENS));
  } catch { return {}; }
}

const falte = (t) => slug(t ?? '').replace(/-/g, ' ');

// Findet Stände über Name, Küche und Beschreibung sowie einzelne Gerichte, immer in beiden Sprachen.
export function suche(staende, eingabe) {
  const worte = falte(eingabe).split(' ').filter(Boolean);
  if (!worte.length) return staende.map((stand) => ({ stand, gerichte: [] }));
  const passt = (text) => worte.every((w) => text.includes(w));
  return staende.flatMap((stand) => {
    const gerichte = stand.kategorien.flatMap((k) => k.gerichte.filter((g) => passt(g.suchtext)));
    const selbst = passt(stand.suchtext);
    return selbst || gerichte.length ? [{ stand, gerichte }] : [];
  });
}

// Schiebt überlappende Marker auseinander. Abstand und x/y in Metern, dazu die neue Koordinate.
export function lageplan(staende, abstand) {
  if (!staende.length) return [];
  const lat0 = Math.max(...staende.map((s) => s.koordinaten.lat));
  const lng0 = Math.min(...staende.map((s) => s.koordinaten.lng));
  const proLat = 111_320;
  const proLng = proLat * Math.cos(lat0 * Math.PI / 180);
  const punkte = staende.map((stand) => ({
    stand, x: (stand.koordinaten.lng - lng0) * proLng, y: (lat0 - stand.koordinaten.lat) * proLat,
  }));
  for (let runde = 0; runde < 300; runde++) {
    let bewegt = false;
    for (let i = 0; i < punkte.length; i++) for (let j = i + 1; j < punkte.length; j++) {
      const a = punkte[i];
      const b = punkte[j];
      const d = Math.hypot(b.x - a.x, b.y - a.y);
      if (d >= abstand - 0.01) continue;
      const [ux, uy] = d < 0.01 ? [1, 0] : [(b.x - a.x) / d, (b.y - a.y) / d];
      const s = (abstand - d) / 2;
      a.x -= ux * s; a.y -= uy * s;
      b.x += ux * s; b.y += uy * s;
      bewegt = true;
    }
    if (!bewegt) break;
  }
  return punkte.map((p) => ({ ...p, lat: lat0 - p.y / proLat, lng: lng0 + p.x / proLng }));
}

/* Büro-Runde */

// teile: [{ name, eintraege }]. Ergebnis je Stand, jeder Posten weiß, wer ihn bestellt hat.
export function rundenListe(modell, teile) {
  const alle = {};
  for (const { eintraege } of teile) for (const [k, n] of Object.entries(eintraege)) alle[k] = (alle[k] ?? 0) + n;
  const z = zettel(modell, alle);
  for (const g of z.gruppen) for (const p of g.posten) {
    p.wer = teile.filter((t) => t.eintraege[p.key] > 0).map((t) => ({ name: t.name, anzahl: t.eintraege[p.key] }));
  }
  return z;
}

/* Was esse ich heute? */

// Schärfe und Größe stehen selten auf der Karte. Beides wird aus Namen, Kategorie und Preis geschätzt, die Seite sagt das dazu.
const SCHARF = /scharf|spicy|vindaloo|madras|jalapen|nashville|jerk|flaming|hot (smash|honey|wings)|arrabb?iata|chil(l)?i(?! cheese)/;
const WUERZIG = /curry(?!wurst)|masala|tikka|tandoor|karahi|kimchi|korean|sriracha|chakalaka|pfeffer|pepper|harissa|salsa|chili cheese/;
export const schaerfe = (g) => SCHARF.test(g.suchtext) ? 2 : WUERZIG.test(g.suchtext) ? 1 : 0;
const SUESS = /nachtisch|dessert|sweets|suess|sweet corn|crepe|kunafa|milchreis|rice pudding|kuchen|cake|dubai|frez cup|delive|gebaeck|pastr|alfajor|eistee/;
const KLEIN = /vorspeise|starter|snack|beilage|nugget|1 stueck|salteña|saltena/;
const GROSS = /menue|menu |meal|teller|platte|platter|doppel|double|xxl|mit reis|with rice|basmati|combo/;
export function groesse(g) {
  const cent = Math.min(...g.preise.map((p) => p.cent));
  if (GROSS.test(g.suchtext) || cent >= 1250) return 2;
  return KLEIN.test(g.suchtext) || cent < 650 ? 0 : 1;
}

// antworten: { hunger: 0|1|2, schaerfe: 0|1|2, budget: Cent oder 0 für egal }. Höchstens drei Gerichte, je Stand eines.
export function vorschlaege(staende, antworten, istOffen = () => true, zufall = Math.random) {
  const kandidaten = staende.flatMap((s) => s.kategorien.flatMap((k) => k.gerichte)
    .filter((g) => g.preise.length && !g.nebenbei && !g.aus && !SUESS.test(g.suchtext)
      && (!antworten.budget || Math.min(...g.preise.map((p) => p.cent)) <= antworten.budget))
    .map((g) => ({
      g, s, offen: istOffen(s),
      // Lieber etwas zu mild als zu scharf.
      punkte: Math.abs(groesse(g) - antworten.hunger) * 2
        + (schaerfe(g) > antworten.schaerfe ? 4 : 1.5) * Math.abs(schaerfe(g) - antworten.schaerfe)
        + (istOffen(s) ? 0 : 3) + zufall(),
    }))).sort((a, b) => a.punkte - b.punkte);
  const dran = new Set();
  return kandidaten.filter(({ s }) => !dran.has(s.id) && dran.add(s.id)).slice(0, 3);
}
