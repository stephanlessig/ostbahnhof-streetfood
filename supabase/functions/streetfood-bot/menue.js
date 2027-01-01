// Befehle im Bot-Menü: Texte, Knöpfe und Befehlslisten je Rolle. Ohne Netz und Datenbank.
// Links mit /en/ öffnen immer die englische Fassung.
export const seite = (s, weg = 'zugang') => `https://ostbahnhofstreetfood.de/${s === 'en' ? 'en/' : ''}#/${weg}`;
export const MENUE = {
  de: {
    pauseFrage: 'Wie lange sollen keine neuen Bestellungen kommen? Schon angenommene bleiben bestehen.', pauseAn: (z) => `⏸ Pause bis ${z} Uhr. Bis dahin kommen keine neuen Bestellungen.`, minuten: (n) => `${n} Minuten`, pauseEnde: '▶️ Pause beenden',
    aus: 'Was ist ausverkauft? Antippen streicht ein Gericht, noch einmal antippen bringt es zurück. Gilt bis Mitternacht und steht auch auf der Website.', ohneMenue: `Ich kenne deine Speisekarte noch nicht. Öffne einmal den Stand-Zugang, danach geht es: ${seite('de')}`,
    zu: 'An welchen Tagen ist geschlossen? Antippen schließt einen Tag, noch einmal antippen öffnet ihn. Das steht auch auf der Website. Schon angenommene Bestellungen bleiben bestehen.', heute: 'Heute', morgen: 'Morgen',
    nichtsOffen: 'Alles fertig, es ist nichts mehr zu kochen.', weitere: (n) => `Und ${n} weitere Abholzeiten, siehe /heute.`, nurStand: 'Dieser Befehl ist für Stände. Zum Verbinden öffne den Stand-Zugang:',
    umsatz: 'Bestellungen heute', gesamt: 'Zusammen', davon: { abgeholt: 'abgeholt', offen: 'noch nicht abgeholt', nicht_da: 'nicht erschienen, nicht mitgezählt', problem: 'mit Problem gemeldet, nicht mitgezählt' }, ohnePreis: 'Bei mindestens einem Gericht fehlt der Preis, die Summe ist zu niedrig.', keinBeleg: 'Nur ein Überblick über Bestellungen von der Website, kein Kassenbericht.',
    keineBestellung: 'In diesem Chat ist gerade keine Bestellung verbunden. Öffne den Link deiner Bestellung und verbinde dort Telegram.',
    stufe: { offen: 'wartet auf den Stand', angenommen: 'angenommen, wird zubereitet', fertig: 'fertig, du kannst es abholen', abgeholt: 'abgeholt', nicht_da: 'nicht abgeholt', problem: 'es gibt ein Problem, bitte frag am Stand nach' },
    abholung: (z) => `Abholung um ${z} Uhr`, spaeterFrage: (nr) => `Nr. ${nr}: Wie viel später kommst du? Der Stand bekommt deine Nummer, deinen Namen oder dein Kürzel und die Verspätung, auch über Telegram.`, spaeterKnopf: (n) => `${n} Minuten später`, spaeterOk: (n) => `Der Stand weiß Bescheid, dass du ${n} Minuten später kommst.`, spaeterTeils: 'Gespeichert. Der Stand ist aber nicht über Telegram erreichbar, bitte sag ihm selbst Bescheid.', spaeterNein: 'Das geht nicht mehr. Bitte sag am Stand selbst Bescheid.',
    spaeterStand: (p, a, um) => `⏱ Nr. ${p.nummer}${p.name ? `, ${p.name}` : ''} kommt ${p.spaeter} Minuten später, also etwa um ${um} statt ${a.abholung} Uhr.`,
    sprache: 'Sprache wählen / Choose language', spracheOk: 'Ich schreibe dir ab jetzt auf Deutsch.', nichtVerbunden: 'Die Sprache lässt sich erst speichern, wenn du verbunden bist.', fuer: 'Das kann ich für dich tun:',
  },
  en: {
    pauseFrage: 'For how long should no new orders arrive? Orders you accepted stay in place.', pauseAn: (z) => `⏸ Paused until ${z}. No new orders will arrive until then.`, minuten: (n) => `${n} minutes`, pauseEnde: '▶️ End pause',
    aus: 'What is sold out? Tap a dish to remove it, tap again to bring it back. This lasts until midnight and also shows on the website.', ohneMenue: `I do not know your menu yet. Open the stall login once, then it works: ${seite('en')}`,
    zu: 'On which days are you closed? Tap a day to close it, tap again to open it. This also shows on the website. Orders you accepted stay in place.', heute: 'Today', morgen: 'Tomorrow',
    nichtsOffen: 'All done, there is nothing left to cook.', weitere: (n) => `And ${n} more pick-up times, see /today.`, nurStand: 'This command is for stalls. To connect, open the stall login:',
    umsatz: 'Orders today', gesamt: 'Total', davon: { abgeholt: 'picked up', offen: 'not picked up yet', nicht_da: 'no-show, not counted', problem: 'reported as a problem, not counted' }, ohnePreis: 'At least one dish has no price, so the total is too low.', keinBeleg: 'Only an overview of orders from the website, not a sales report.',
    keineBestellung: 'No order is connected to this chat right now. Open the link of your order and connect Telegram there.',
    stufe: { offen: 'waiting for the stall', angenommen: 'accepted, being prepared', fertig: 'ready, you can pick it up', abgeholt: 'picked up', nicht_da: 'not picked up', problem: 'there is a problem, please ask at the stall' },
    abholung: (z) => `pick-up at ${z}`, spaeterFrage: (nr) => `No. ${nr}: how much later will you be? The stall gets your number, your name or nickname and the delay, also via Telegram.`, spaeterKnopf: (n) => `${n} minutes later`, spaeterOk: (n) => `The stall knows that you will be ${n} minutes late.`, spaeterTeils: 'Saved. The stall cannot be reached via Telegram though, so please tell them yourself.', spaeterNein: 'That is no longer possible. Please tell the stall yourself.',
    spaeterStand: (p, a, um) => `⏱ No. ${p.nummer}${p.name ? `, ${p.name}` : ''} will be ${p.spaeter} minutes late, so around ${um} instead of ${a.abholung}.`,
    sprache: 'Sprache wählen / Choose language', spracheOk: 'I will write to you in English from now on.', nichtVerbunden: 'The language can only be saved once you are connected.', fuer: 'This is what I can do for you:',
  },
};

// [Gruppe, deutscher Befehl, englischer Befehl, Beschreibung de, en]
const BEFEHLE = [
  ['stand', 'heute', 'today', 'Übersicht für heute', 'Overview for today'],
  ['stand', 'offen', 'open', 'Was noch nicht fertig ist', 'What is not ready yet'],
  ['stand', 'pause', 'pause', 'Kurz keine neuen Bestellungen', 'No new orders for a while'],
  ['stand', 'ausverkauft', 'soldout', 'Gerichte für heute streichen', 'Mark dishes as sold out today'],
  ['stand', 'geschlossen', 'closed', 'Tage, an denen geschlossen ist', 'Days when you are closed'],
  ['stand', 'umsatz', 'sales', 'Anzahl und Summe von heute', 'Number and total for today'],
  ['kaeufer', 'status', 'status', 'Wie weit ist meine Bestellung?', 'How is my order doing?'],
  ['kaeufer', 'verspaetet', 'late', 'Dem Stand sagen, dass ich später komme', 'Tell the stall I am running late'],
  ['alle', 'hilfe', 'help', 'Alle Befehle', 'All commands'],
  ['alle', 'sprache', 'language', 'Deutsch oder Englisch', 'German or English'],
  ['alle', 'stop', 'stop', 'Verbindung trennen', 'Disconnect'],
];
const NAMEN = Object.fromEntries(BEFEHLE.flatMap(([, de, en]) => [[de, de], [en, de]]));
// Beide Sprachen gelten immer, egal welche im Menü steht.
export const welcher = (wort) => Object.hasOwn(NAMEN, wort) ? NAMEN[wort] : null;
export const befehle = (rolle, s) => BEFEHLE.filter(([g]) => g === 'alle' || (g === 'stand' ? rolle?.staende?.length : rolle?.kaeufer))
  .map(([, de, en, tde, ten]) => ({ command: s === 'en' ? en : de, description: s === 'en' ? ten : tde }));
export const hilfe = (rolle, s) => `${MENUE[s].fuer}\n\n${befehle(rolle, s).map((b) => `/${b.command}: ${b.description}`).join('\n')}`;

const uhr = (t) => new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }).format(new Date(t));
const tagVon = (t) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Berlin' }).format(new Date(t));
const plus = (tag, n) => new Date(Date.parse(`${tag}T12:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);

// b: Antwort von streetfood_bot_stand. Die Knöpfe nennen den Zielzustand, dadurch schadet ein alter Knopf nicht.
// „demo-stand“ wird zu „Demo Stand“.
export const standTitel = (id) => id.replace(/-/g, ' ').replace(/(^| )[a-z]/g, (x) => x.toUpperCase());
export function standMenue(was, b, stand, s, mitName = false) {
  const t = MENUE[s];
  const kopf = mitName ? `${standTitel(stand)}\n` : '';
  const knopf = (text, tat, wert) => ({ text, callback_data: `m:${tat}:${wert}:${stand}` });
  if (was === 'pause') {
    return { text: kopf + (b.pauseBis ? t.pauseAn(uhr(b.pauseBis)) : t.pauseFrage),
      reply_markup: { inline_keyboard: [[15, 30, 60].map((n) => knopf(t.minuten(n), 'pause', n)), ...(b.pauseBis ? [[knopf(t.pauseEnde, 'pause', 0)]] : [])] } };
  }
  if (was === 'ausverkauft') {
    if (!b.menue.length) return { text: kopf + t.ohneMenue };
    return { text: kopf + t.aus, reply_markup: { inline_keyboard: b.menue.slice(0, 90).map((g) => [knopf(`${g.aus ? '❌ ' : ''}${g.name}`, g.aus ? 'da' : 'aus', g.h)]) } };
  }
  const tage = Array.from({ length: 8 }, (_, i) => plus(b.heute, i));
  const name = (tag, i) => {
    const datum = new Intl.DateTimeFormat(s === 'en' ? 'en-GB' : 'de-DE', { timeZone: 'UTC', weekday: 'short', day: '2-digit', month: '2-digit' }).format(new Date(`${tag}T12:00:00Z`));
    return i < 2 ? `${i ? t.morgen : t.heute}, ${datum}` : datum;
  };
  const reihen = tage.map((tag, i) => { const zu = b.zuTage.includes(tag); return knopf(`${zu ? '❌ ' : ''}${name(tag, i)}`, zu ? 'auf' : 'zu', tag); });
  return { text: kopf + t.zu, reply_markup: { inline_keyboard: [0, 2, 4, 6].map((i) => reihen.slice(i, i + 2)) } };
}
export const MENUE_ZU_TAT = { pause: 'pause', aus: 'ausverkauft', da: 'ausverkauft', zu: 'geschlossen', auf: 'geschlossen' };

export function umsatz(auftraege, s, geld, jetzt = Date.now()) {
  const t = MENUE[s];
  const heute = auftraege.filter((a) => a.abholung_um && tagVon(a.abholung_um) === tagVon(jetzt));
  const gruppen = { abgeholt: [], offen: [], nicht_da: [], problem: [] };
  for (const a of heute) for (const p of a.positionen) gruppen[a.status === 'problem' ? 'problem' : p.status === 'abgeholt' || p.status === 'nicht_da' ? p.status : 'offen'].push(p);
  const summe = (liste) => liste.flatMap((p) => p.gerichte).reduce((n, g) => n + g.anzahl * (g.cent ?? 0), 0);
  const zaehlt = [...gruppen.abgeholt, ...gruppen.offen];
  return [`${heute.some((a) => a.test) ? 'TEST: ' : ''}${t.umsatz}`,
    [`${t.gesamt}: ${zaehlt.length}, ${geld(summe(zaehlt), s)}`, ...Object.entries(gruppen).filter(([, l]) => l.length).map(([g, l]) => `${l.length} ${t.davon[g]}, ${geld(summe(l), s)}`)].join('\n'),
    zaehlt.some((p) => p.gerichte.some((g) => g.cent == null)) && t.ohnePreis, t.keinBeleg].filter(Boolean).join('\n\n');
}

export function kaeuferStatus(d, s) {
  const t = MENUE[s];
  return [`${d.test ? 'TEST, ' : ''}${s === 'en' ? 'No.' : 'Nr.'} ${d.nummer}`,
    ...d.teile.map((x) => `${x.stand_name ?? x.stand}: ${t.stufe[x.status === 'problem' ? 'problem' : x.stufe ?? x.status]}${x.problem ? ` (${x.problem})` : ''}. ${t.abholung(x.abholung)}`),
    seite(s, `bestellung/${d.code}`)].join('\n');
}
export const spaeterKnoepfe = (d, s) => ({ inline_keyboard: [[5, 10].map((n) => ({ text: MENUE[s].spaeterKnopf(n), callback_data: `s:${n}:${d.id}` }))] });
export const spaeterText = (a, nummer, s) => {
  const p = a.positionen.find((x) => String(x.nummer) === String(nummer));
  return p?.spaeter ? MENUE[s].spaeterStand(p, a, uhr(Date.parse(a.abholung_um) + p.spaeter * 60_000)) : null;
};
