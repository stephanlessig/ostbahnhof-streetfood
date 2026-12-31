// Macht aus den Rohdaten das Modell, mit dem die Oberfläche arbeitet.
// Jedes Gericht bekommt eine eindeutige ID und Preise in Cent, damit ein
// späterer Warenkorb über mehrere Stände hinweg darauf aufsetzen kann.
export const TAGE = ['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'];
export const TAGNAMEN = ['Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag', 'Sonntag'];

export const slug = (text) => text.toLowerCase()
  .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/ß/g, 'ss')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const cent = (eur) => Math.round(eur * 100);

function preise(g) {
  if (g.varianten_eur) return Object.entries(g.varianten_eur).map(([name, eur]) => ({ name, cent: cent(eur) }));
  return g.preis_eur == null ? [] : [{ name: null, cent: cent(g.preis_eur) }];
}

export function baueModell(roh) {
  const staende = roh.staende.map((s) => {
    const vergeben = new Map();
    const kategorien = s.speisekarte.kategorien.map((k) => ({
      name: k.kategorie,
      gerichte: k.gerichte.map((g) => {
        const basis = `${s.id}/${slug(k.kategorie)}/${slug(g.name)}`;
        const n = (vergeben.get(basis) ?? 0) + 1;
        vergeben.set(basis, n);
        return {
          id: n === 1 ? basis : `${basis}-${n}`,
          name: g.name,
          hinweis: g.hinweis ?? null,
          preise: preise(g),
          ab: Boolean(g.ab_preis),
          unsicher: Boolean(g.preis_unsicher),
          foto: g.foto ?? null,
        };
      }),
    }));
    return {
      ...s,
      anzeigename: s.kurzname ?? s.name,
      kategorien,
      pause: /vorübergehend/.test(s.status),
      // Nur „sicher“ und „wahrscheinlich …“ zählen, nicht „unklar“ oder „wahrscheinlich nicht mehr …“.
      zuPruefen: !/^(sicher|wahrscheinlich(?! nicht))/.test(s.zugehoerigkeit_markt),
      vermutlichWeg: /nicht mehr/.test(s.zugehoerigkeit_markt),
      bilder: s.eigene_fotos ?? [],
    };
  });
  // Nummern laufen auf dem Lageplan von Nord nach Süd, ungeklärte Stände zuletzt.
  staende.sort((a, b) => a.zuPruefen - b.zuPruefen || b.koordinaten.lat - a.koordinaten.lat);
  staende.forEach((s, i) => { s.nummer = i + 1; });
  return { markt: roh.markt, stand: roh.meta.abgerufen_am, staende };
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

const uhr = (m) => m === 1440 ? '24:00'
  : `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;

export function oeffnung(stand, jetzt = berlinJetzt()) {
  if (stand.pause) return { art: 'pause', text: 'macht Pause' };
  if (!stand.oeffnungszeiten) return { art: 'unbekannt', text: 'Zeiten unbekannt' };
  const am = (tag) => zeitraeume(stand.oeffnungszeiten[TAGE[(tag + 7) % 7]]);
  for (const [von, bis] of am(jetzt.tag)) {
    if (jetzt.minute >= von && jetzt.minute < bis) return { art: 'offen', text: `bis ${uhr(bis)}` };
  }
  for (const [, bis] of am(jetzt.tag - 1)) {
    if (jetzt.minute + 1440 < bis) return { art: 'offen', text: `bis ${uhr(bis)}` };
  }
  for (let d = 0; d <= 7; d++) {
    const naechster = am(jetzt.tag + d).find(([von]) => d > 0 || von > jetzt.minute);
    if (!naechster) continue;
    const wann = d === 0 ? 'ab' : d === 1 ? 'morgen' : TAGNAMEN[(jetzt.tag + d) % 7].slice(0, 2);
    return { art: 'zu', text: `${wann} ${uhr(naechster[0])}` };
  }
  return { art: 'unbekannt', text: 'Zeiten unbekannt' };
}

const falte = (t) => slug(t ?? '').replace(/-/g, ' ');

// Findet Stände über Name, Küche und Beschreibung sowie einzelne Gerichte.
export function suche(staende, eingabe) {
  const worte = falte(eingabe).split(' ').filter(Boolean);
  if (!worte.length) return staende.map((stand) => ({ stand, gerichte: [] }));
  const passt = (text) => worte.every((w) => text.includes(w));
  return staende.flatMap((stand) => {
    const gerichte = stand.kategorien.flatMap((k) => k.gerichte.filter(
      (g) => passt(falte(`${k.name} ${g.name} ${g.hinweis ?? ''}`))));
    const selbst = passt(falte([stand.name, stand.kueche, stand.beschreibung, ...(stand.weitere_namen ?? [])].join(' ')));
    return selbst || gerichte.length ? [{ stand, gerichte }] : [];
  });
}

// Rechnet Koordinaten in Meter um und schiebt überlappende Marker auseinander.
export function lageplan(staende, abstand) {
  const lat0 = Math.max(...staende.map((s) => s.koordinaten.lat));
  const lng0 = Math.min(...staende.map((s) => s.koordinaten.lng));
  const proLng = 111_320 * Math.cos(lat0 * Math.PI / 180);
  const punkte = staende.map((stand) => ({
    stand, x: (stand.koordinaten.lng - lng0) * proLng, y: (lat0 - stand.koordinaten.lat) * 111_320,
  }));
  for (let runde = 0; runde < 200; runde++) {
    let bewegt = false;
    for (let i = 0; i < punkte.length; i++) for (let j = i + 1; j < punkte.length; j++) {
      const a = punkte[i];
      const b = punkte[j];
      let dx = b.x - a.x;
      let dy = b.y - a.y;
      let d = Math.hypot(dx, dy);
      if (d >= abstand - 0.01) continue;
      if (d < 0.01) { dx = 1; dy = 0; d = 1; }
      const s = (abstand - Math.min(d, Math.hypot(b.x - a.x, b.y - a.y))) / 2;
      a.x -= dx / d * s; a.y -= dy / d * s;
      b.x += dx / d * s; b.y += dy / d * s;
      bewegt = true;
    }
    if (!bewegt) break;
  }
  return punkte;
}
