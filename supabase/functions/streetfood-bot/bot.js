// Telegram-Bot und E-Mail-Kopie für die Stände. Netz und Datenbank kommen von außen, damit sich alles testen lässt.
import { meldungFragen, problemZeile, PROBLEM } from './problem.js';
import { befehle, hilfe, kaeuferStatus, MENUE, MENUE_ZU_TAT, spaeterKnoepfe, spaeterText, standMenue, standTitel, umsatz, welcher } from './menue.js';
import { neuesPaar, sendePush } from './push.js';

const SEITE = 'https://ostbahnhofstreetfood.de/#/zugang';
const T = {
  de: {
    datenschutz: 'Datenschutz: https://ostbahnhofstreetfood.de/datenschutz.html',
    titel: (n, z) => `Abholung um ${z} Uhr: ${n} ${n === 1 ? 'Bestellung' : 'Bestellungen'}`, test: 'TEST, bitte nichts kochen', erinnerung: '⏰ ERINNERUNG: Bestellung noch nicht bestätigt', erinnert: (z) => `⏰ Erinnerung kam um ${z} Uhr`,
    gesamt: 'Insgesamt', zusammen: 'Zusammen', vorab: '⏰ Gleich wird abgeholt', heute: 'Übersicht für heute', nichts: 'Heute liegen keine Bestellungen vor.', zuKochen: 'Noch zu kochen',
    stand: { fertig: '🍽 fertig', abgeholt: '✅ abgeholt', nicht_da: '❌ nicht erschienen' }, kurz: { offen: 'noch nicht angenommen', problem: '⚠️ Problem gemeldet' },
    fortschritt: (n, von) => `angenommen, ${n} von ${von} fertig`,
    knopf: { alle: 'Alle fertig zubereitet', fertig: 'fertig', abgeholt: 'abgeholt', nicht_da: 'nicht erschienen', zurueck: '↩ Letzten Schritt zurück' },
    okStand: 'Gespeichert', spaeter: (n) => `kommt ${n} Minuten später`,
    kaeufer: {
      angenommen: (x) => `${x.stand} hat deine Bestellung angenommen. Abholung um ${x.abholung} Uhr.`,
      fertig: (x) => `Dein Essen bei ${x.stand} ist fertig. Nenne dort deine Nummer.`,
      problem: (x) => `Bei ${x.stand} gibt es ein Problem mit deiner Bestellung${x.text ? `: „${x.text}“` : '.'} Bitte frag am Stand nach.`,
      verbunden: 'Verbunden. Du bekommst hier Bescheid, wenn ein Stand annimmt, dein Essen fertig ist oder es ein Problem gibt. Mit /stop schaltest du das aus.',
    }, nummer: 'Nr.', lang: 'Die Aufteilung nach Nummern steht im Stand-Zugang:',
    angenommen: (z) => `✅ Angenommen um ${z} Uhr`, problem: (z) => `⚠️ Problem gemeldet um ${z} Uhr`, ja: '✅ Annehmen', nein: '⚠️ Problem',
    verbunden: 'Verbunden. Neue Bestellungen kommen ab jetzt hier an. Tippe dann auf „Annehmen“. /heute zeigt alle Bestellungen des Tages. Mit /stop trennst du die Verbindung.',
    leitung: 'Verbunden. Du bekommst hier eine Warnung, wenn ein Stand nicht antwortet oder ein Problem meldet. Mit /stop trennst du die Verbindung.',
    abgelaufen: 'Dieser Link ist abgelaufen oder schon benutzt. Öffne im Stand-Zugang einen neuen:', voll: 'Mit diesem Stand sind schon zehn Chats verbunden. Trenne sie zuerst im Stand-Zugang.',
    getrennt: 'Getrennt. Hier kommen keine Nachrichten mehr an.', hilfe: 'Dieser Bot meldet Ständen am Ostbahnhof neue Bestellungen. Zum Verbinden öffne den Stand-Zugang:',
    weg: 'Diese Bestellung gibt es nicht mehr.', okJa: 'Angenommen', okNein: 'Problem gemeldet',
  },
  en: {
    datenschutz: 'Privacy: https://ostbahnhofstreetfood.de/datenschutz.en.html',
    titel: (n, z) => `Pick-up at ${z}: ${n} ${n === 1 ? 'order' : 'orders'}`, test: 'TEST, please do not cook anything', erinnerung: '⏰ REMINDER: order not confirmed yet', erinnert: (z) => `⏰ Reminder sent at ${z}`,
    gesamt: 'In total', zusammen: 'Total', vorab: '⏰ Pick-up coming up', heute: 'Overview for today', nichts: 'There are no orders today.', zuKochen: 'Still to cook',
    stand: { fertig: '🍽 ready', abgeholt: '✅ picked up', nicht_da: '❌ no-show' }, kurz: { offen: 'not accepted yet', problem: '⚠️ problem reported' },
    fortschritt: (n, von) => `accepted, ${n} of ${von} ready`,
    knopf: { alle: 'All ready', fertig: 'ready', abgeholt: 'picked up', nicht_da: 'no-show', zurueck: '↩ Undo last step' },
    okStand: 'Saved', spaeter: (n) => `${n} minutes late`,
    kaeufer: {
      angenommen: (x) => `${x.stand} has accepted your order. Pick-up at ${x.abholung}.`,
      fertig: (x) => `Your food at ${x.stand} is ready. Give your number there.`,
      problem: (x) => `There is a problem with your order at ${x.stand}${x.text ? `: “${x.text}”` : '.'} Please ask at the stall.`,
      verbunden: 'Connected. You will hear from us here when a stall accepts, your food is ready or there is a problem. Send /stop to switch this off.',
    }, nummer: 'No.', lang: 'The split by number is in the stall login:',
    angenommen: (z) => `✅ Accepted at ${z}`, problem: (z) => `⚠️ Problem reported at ${z}`, ja: '✅ Accept', nein: '⚠️ Problem',
    verbunden: 'Connected. New orders will arrive here from now on. Then tap “Accept”. /heute shows all orders of the day. Send /stop to disconnect.',
    leitung: 'Connected. You will get a warning here when a stall does not answer or reports a problem. Send /stop to disconnect.',
    abgelaufen: 'This link has expired or was already used. Open a new one in the stall login:', voll: 'Ten chats are already connected to this stall. Disconnect them in the stall login first.',
    getrennt: 'Disconnected. No more messages will arrive here.', hilfe: 'This bot tells stalls at Ostbahnhof about new orders. To connect, open the stall login:',
    weg: 'This order no longer exists.', okJa: 'Accepted', okNein: 'Problem reported',
  },
};
const uhr = (t) => new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }).format(new Date(t));

const geld = (cent, s) => s === 'en' ? `€${(cent / 100).toFixed(2)}` : `${(cent / 100).toFixed(2).replace('.', ',')} €`;
// null, wenn zu einem Gericht der Preis fehlt. Lieber keine Summe als eine falsche.
const summe = (gerichte) => gerichte.some((g) => g.cent == null) ? null : gerichte.reduce((n, g) => n + g.anzahl * g.cent, 0);
const zaehle = (positionen) => {
  const m = new Map();
  for (const p of positionen) for (const g of p.gerichte) m.set(g.name, (m.get(g.name) ?? 0) + g.anzahl);
  return [...m].map(([n, z]) => `${z} × ${n}`).join('\n');
};
const titel = (a, s) => {
  const cent = summe(a.positionen.flatMap((p) => p.gerichte));
  return `${T[s].titel(a.positionen.length, a.abholung)}${cent === null ? '' : `, ${geld(cent, s)}`}`;
};

// art: neu, erinnerung (noch nicht bestätigt) oder vorab (gleich wird abgeholt)
export function bestelltext(a, s = 'de', art = 'neu') {
  const t = T[s];
  // Der Anlass steht zuerst, sonst sieht die Erinnerung in der Vorschau aus wie die Bestellung selbst.
  const kopf = [art === 'erinnerung' && a.status === 'offen' && t.erinnerung, art === 'vorab' && t.vorab, a.test && t.test + (a.stand_name ? ` (${a.stand_name})` : ''), titel(a, s)].filter(Boolean).join('\n');
  // Bei einer einzigen Bestellung stünde unter „Insgesamt“ dasselbe noch einmal.
  const gesamt = a.positionen.length > 1 ? `${t.gesamt}:\n${zaehle(a.positionen)}\n\n` : '';
  const einzeln = a.positionen.map((p) => {
    const cent = summe(p.gerichte);
    return [`${t.nummer} ${p.nummer}${p.name ? `, ${p.name}` : ''}${p.status ? `: ${t.stand[p.status]}` : ''}${p.spaeter && (!p.status || p.status === 'fertig') ? `, ⏱ ${t.spaeter(p.spaeter)}` : ''}`,
      ...p.gerichte.map((g) => `${g.anzahl} × ${g.name}${g.cent == null ? '' : `, ${geld(g.anzahl * g.cent, s)}`}`),
      cent !== null && `${t.zusammen}: ${geld(cent, s)}`].filter(Boolean).join('\n');
  }).join('\n\n');
  // Nach der Antwort werden beide Nachrichten gleich, diese Zeile hält fest, dass erinnert wurde.
  const ende = a.status === 'offen' ? '' : `\n\n${a.erinnert ? `${t.erinnert(uhr(a.erinnert))}\n` : ''}${t[a.status](uhr(a.beantwortet))}${problemZeile(a, s)}`;
  const text = `${kopf}\n\n${gesamt}${einzeln}${ende}`;
  // Telegram nimmt höchstens 4096 Zeichen.
  return text.length <= 4000 ? text : `${`${kopf}\n\n${gesamt}`.trim().slice(0, 3700)}\n\n${t.lang} ${SEITE}${ende}`;
}

// Bestätigung für den Käufer. Ohne Namen, weil die Adresse ungeprüft ist.
export function bestaetigung(d) {
  const en = d.sprache === 'en', s = d.sprache;
  const teile = d.teile.map((x) => {
    const cent = summe(x.gerichte);
    return [`${x.stand_name ?? x.stand}, ${en ? `pick-up at ${x.abholung}` : `Abholung um ${x.abholung} Uhr`}`,
      ...x.gerichte.map((g) => `${g.anzahl} × ${g.name}${g.cent == null ? '' : `, ${geld(g.anzahl * g.cent, s)}`}`),
      cent !== null && `${en ? 'To pay at the stall' : 'Am Stand zu zahlen'}: ${geld(cent, s)}`].filter(Boolean).join('\n');
  }).join('\n\n');
  return {
    betreff: `${d.test ? 'TEST: ' : ''}${en ? `Your order, no. ${d.nummer}` : `Deine Bestellung, Nr. ${d.nummer}`}`,
    text: [d.test && (en ? 'This is a test order with made-up details.' : 'Das ist eine Testbestellung mit erfundenen Angaben.'),
      en ? `Your number is ${d.nummer}. Give it at every stall.` : `Deine Nummer ist ${d.nummer}. Nenne sie an jedem Stand.`, teile,
      `${en ? 'Current status' : 'Aktueller Status'}: https://ostbahnhofstreetfood.de/#/bestellung/${d.code}`,
      en ? 'This is the only email about this order. If you did not order anything, someone mistyped their address. You can ignore this email.\nPrivacy: https://ostbahnhofstreetfood.de/datenschutz.en.html'
        : 'Zu dieser Bestellung kommt keine weitere E-Mail. Falls du nichts bestellt hast, hat sich jemand bei der Adresse vertippt. Dann kannst du diese E-Mail ignorieren.\nDatenschutz: https://ostbahnhofstreetfood.de/datenschutz.html'].filter(Boolean).join('\n\n'),
  };
}

export function uebersicht(auftraege, s = 'de') {
  const t = T[s];
  if (!auftraege.length) return t.nichts;
  const zeilen = auftraege.map((a) => {
    const fertig = a.positionen.filter((p) => p.status).length;
    return `${titel(a, s)}\n${a.status === 'angenommen' ? t.fortschritt(fertig, a.positionen.length) : t.kurz[a.status]}`;
  });
  const offen = zaehle(auftraege.filter((a) => a.status !== 'problem').flatMap((a) => a.positionen.filter((p) => !p.status)));
  const text = [auftraege.some((a) => a.test) && t.test, t.heute, ...zeilen, offen && `${t.zuKochen}:\n${offen}`].filter(Boolean).join('\n\n');
  return text.length <= 4000 ? text : `${text.slice(0, 3700)}…\n\n${t.lang} ${SEITE}`;
}

export function knoepfe(a, s = 'de') {
  const t = T[s];
  const ja = { text: t.ja, callback_data: `a:${a.id}` }, nein = { text: t.nein, callback_data: `p:${a.id}` };
  if (a.status === 'offen') return { inline_keyboard: [[ja, nein]] };
  if (a.status === 'problem') return { inline_keyboard: [[ja]] };
  const knopf = (p, tat, text) => ({ text, callback_data: `${tat}:${a.id}:${p.nummer}` });
  const offen = a.positionen.filter((p) => !p.status);
  // Telegram erlaubt höchstens 100 Knöpfe je Nachricht.
  const reihen = a.positionen.slice(0, 45).flatMap((p) => {
    const wer = `${p.nummer}${p.name ? ` ${p.name.slice(0, 15)}` : ''}`;
    if (!p.status) return [[knopf(p, 'f', `${wer}: ${t.knopf.fertig}`)]];
    return p.status === 'fertig' ? [[knopf(p, 'h', `${wer}: ${t.knopf.abgeholt}`), knopf(p, 'n', `${p.nummer}: ${t.knopf.nicht_da}`)]] : [];
  });
  if (offen.length > 1) reihen.unshift([{ text: t.knopf.alle, callback_data: `f:${a.id}` }]);
  reihen.push([a.zuletzt && { text: t.knopf.zurueck, callback_data: `z:${a.id}` }, offen.length > 0 && nein].filter(Boolean));
  return { inline_keyboard: reihen.filter((r) => r.length) };
}
const TATEN = { f: 'fertig', h: 'abgeholt', n: 'nicht_da', z: 'zurueck' };

export const webhookGeheimnis = async (token) =>
  [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`webhook:${token}`)))].map((b) => b.toString(16).padStart(2, '0')).join('');

export function baueBot({ token, mailKey, mailVon, url, rpc, hole = fetch }) {
  async function telegram(methode, daten) {
    const r = await hole(`https://api.telegram.org/bot${token}/${methode}`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(daten), signal: AbortSignal.timeout(10_000),
    });
    return r.json();
  }
  const schreibe = (chat, text, extra) => telegram('sendMessage', { chat_id: chat, text, link_preview_options: { is_disabled: true }, ...extra });

  async function sendeMail(id, an, betreff, text) {
    const r = await hole('https://api.resend.com/emails', {
      method: 'POST', signal: AbortSignal.timeout(10_000),
      headers: { Authorization: `Bearer ${mailKey}`, 'Content-Type': 'application/json', 'Idempotency-Key': `streetfood-${id}` },
      body: JSON.stringify({ from: mailVon, to: [an], subject: betreff, text }),
    });
    return r.ok ? 'ok' : r.status === 422 ? 'nie' : null;
  }

  // Ergebnis: [ok | weg | nie | null, Nachrichten-ID]. null = später noch einmal.
  async function sende(x) {
    const a = x.auftrag;
    if (x.art === 'kaeufer') {
      const i = JSON.parse(x.inhalt);
      const t = T[i.sprache].kaeufer[i.was](i);
      const nr = `${i.test ? 'TEST, ' : ''}${T[i.sprache].nummer} ${i.nummer}`;
      if (x.kanal === 'push') {
        const paar = await rpc('bot_push', {});
        return [paar ? await sendePush(x.ziel, i.schluessel, JSON.stringify({ titel: nr, text: t, code: i.code, tag: `${i.code}-${i.stand}` }), paar, hole) : 'nie'];
      }
      if (!token) return [null];
      const r = await schreibe(x.ziel, `${nr}: ${t}\n\nhttps://ostbahnhofstreetfood.de/#/bestellung/${i.code}`);
      return [r.ok ? 'ok' : r.error_code === 403 ? 'weg' : r.error_code === 400 ? 'nie' : null];
    }
    if (x.kanal === 'mail') {
      if (!mailKey) return [null];
      if (x.art === 'mailcode') {
        return [await sendeMail(x.id, x.ziel, `${x.inhalt} ist dein Code / is your code`,
          `Dein Code für die E-Mail-Kopie deiner Bestellungen: ${x.inhalt}\nGib ihn im Stand-Zugang ein. Er gilt eine Stunde.\nWenn du das nicht warst, ignoriere diese E-Mail.\n\nYour code for email copies of your orders: ${x.inhalt}\nEnter it in the stall login. It is valid for one hour.\nIf this was not you, ignore this email.`)];
      }
      if (x.art === 'kaeufermail') {
        const { betreff, text } = bestaetigung(JSON.parse(x.inhalt));
        return [await sendeMail(x.id, x.ziel, betreff, text)];
      }
      return [await sendeMail(x.id, x.ziel, `${a.test ? 'TEST: ' : ''}${titel(a, 'de')}`,
        `${bestelltext(a, 'de', x.art)}\n\nAnnehmen oder Problem melden: ${SEITE}`)];
    }
    if (!token) return [null];
    const s = x.sprache ?? 'de';
    let r;
    if (x.art === 'uebersicht') {
      r = await schreibe(x.ziel, uebersicht(x.auftraege, s));
    } else if (x.art === 'aktualisieren') {
      r = await telegram('editMessageText', { chat_id: x.ziel, message_id: +x.inhalt, text: bestelltext(a, s), reply_markup: knoepfe(a, s) });
      if (!r.ok && r.error_code === 400) return ['nie'];
    } else if (x.art === 'spaeter') {
      const text = spaeterText(a, x.inhalt, s);
      if (!text) return ['nie'];
      r = await schreibe(x.ziel, `${a.test ? 'TEST: ' : ''}${text}`);
    } else if (x.art === 'warnung' || x.art === 'problem') {
      const was = s === 'en' ? (x.art === 'warnung' ? 'has not answered for 10 minutes' : 'reports a problem') : (x.art === 'warnung' ? 'antwortet seit 10 Minuten nicht' : 'meldet ein Problem');
      r = await schreibe(x.ziel, `⚠️ ${a.test ? 'TEST: ' : ''}${s === 'en' ? 'Stall' : 'Stand'} „${a.stand_name ?? standTitel(a.stand)}“ ${was}.\n${titel(a, s)}${x.art === 'problem' && a.problem_text ? `\n\n${s === 'en' ? `“${a.problem_text}”` : `„${a.problem_text}“`}` : ''}`);
    } else {
      r = await schreibe(x.ziel, bestelltext(a, s, x.art), { reply_markup: knoepfe(a, s) });
    }
    if (r.ok) return ['ok', r.result?.message_id];
    if (r.error_code === 403 || /chat not found/i.test(r.description ?? '')) return ['weg'];
    return [r.error_code === 400 ? 'nie' : null];
  }

  async function verteile() {
    const liste = await rpc('bot_holen', {});
    const einzeln = async (x) => {
      try {
        const [ergebnis, nachricht] = await sende(x);
        if (ergebnis) await rpc('bot_fertig', { p_id: x.id, p_ergebnis: ergebnis, p_nachricht: nachricht ?? null });
        else console.error('nicht verschickt', x.id, x.art, x.kanal);
      } catch (f) { console.error('nicht verschickt', x.id, x.art, x.kanal, f.name); }
    };
    // Je Empfänger der Reihe nach, damit die Übersicht vor den einzelnen Abholzeiten ankommt.
    await Promise.all([...new Set(liste.map((x) => x.ziel))].map(async (ziel) => { for (const x of liste.filter((y) => y.ziel === ziel)) await einzeln(x); }));
    return liste.length;
  }

  // Jeder Chat sieht im Menü nur, was zu ihm passt.
  const zeigeBefehle = (chat, rolle, s) => telegram('setMyCommands', { commands: befehle(rolle, s), scope: { type: 'chat', chat_id: chat } });

  // Knöpfe aus dem Menü: m = Stand, s = Käufer kommt später, l = Sprache. false, wenn es keiner davon ist.
  async function menueKnopf(q) {
    const chat = q.message?.chat.id;
    const teile = /^(?:m:(pause|aus|da|zu|auf):([0-9a-f-]{1,10}):([a-z0-9-]{1,40})|s:(5|10):(\d{1,15})|l:(de|en))$/.exec(q.data ?? '');
    if (!teile || !chat) return false;
    const [, tat, wert, stand, minuten, kaeufer, sprache] = teile;
    const rolle = await rpc('bot_rolle', { p_chat: chat });
    const s = sprache ?? rolle?.sprache ?? 'de';
    const antworte = (text) => telegram('answerCallbackQuery', { callback_query_id: q.id, text });
    if (sprache) {
      await rpc('bot_sprache', { p_chat: chat, p_sprache: sprache });
      await antworte(rolle?.sprache ? MENUE[s].spracheOk : MENUE[s].nichtVerbunden);
      if (rolle?.sprache) { await zeigeBefehle(chat, rolle, s); await telegram('editMessageText', { chat_id: chat, message_id: q.message.message_id, text: MENUE[s].spracheOk }); }
    } else if (tat) {
      const b = await rpc('bot_stand', { p_chat: chat, p_stand: stand, p_tat: tat, p_wert: wert });
      await antworte(b ? T[s].okStand : MENUE[s].nurStand);
      if (b) await telegram('editMessageText', { chat_id: chat, message_id: q.message.message_id, ...standMenue(MENUE_ZU_TAT[tat], b, stand, s, rolle.staende.length > 1) });
    } else {
      const n = await rpc('bot_spaeter', { p_chat: chat, p_kaeufer: +kaeufer, p_minuten: +minuten });
      const text = n === null ? MENUE[s].spaeterNein : n ? MENUE[s].spaeterOk(minuten) : MENUE[s].spaeterTeils;
      await antworte(text);
      await telegram('editMessageText', { chat_id: chat, message_id: q.message.message_id, text });
      if (n) await verteile();
    }
    return true;
  }

  // Problem melden: erst der Text, dann die Empfänger. Erst mit dem Absenden ändert sich die Bestellung.
  async function problemKnopf(q, chat, id, tat, s) {
    const t = PROBLEM[s];
    const antworte = (text) => telegram('answerCallbackQuery', { callback_query_id: q.id, ...(text ? { text } : {}) });
    const ersetze = (text, extra) => telegram('editMessageText', { chat_id: chat, message_id: q.message.message_id, text, ...extra });
    if (tat === 'p') {
      const r = await rpc('bot_problem', { p_chat: chat, p_tat: 'start', p_auftrag: id });
      await antworte(r ? '' : T[s].weg);
      if (r) await schreibe(chat, `${titel(r.auftrag, s)}\n\n${t.frage}${q.message.chat.type === 'private' ? '' : ` ${t.gruppe}`}`, meldungFragen('text', id, s));
      return;
    }
    const an = { k: 'kaeufer', l: 'leitung', b: 'beide' }[tat];
    if (tat === 'x') { await rpc('bot_problem', { p_chat: chat, p_tat: 'weg', p_auftrag: id }); await antworte(t.abgebrochen); await ersetze(t.abgebrochen); return; }
    if (tat === 'o') {
      const da = await rpc('bot_problem', { p_chat: chat, p_tat: 'text', p_auftrag: id, p_wert: '' });
      await antworte();
      await ersetze(da ? t.ohne : t.zuSpaet, da ? meldungFragen('wer', id, s, da.kaeufer) : {});
      return;
    }
    const r = await rpc('bot_problem', { p_chat: chat, p_tat: 'senden', p_auftrag: id, p_wert: an });
    await antworte(r ? T[s].okNein : t.zuSpaet);
    await ersetze(r ? t.fertig(an, r) : t.zuSpaet);
    if (r) await verteile();
  }

  async function befehl(name, chat, rolle, s) {
    const m = MENUE[s];
    if (name === 'sprache') return schreibe(chat, m.sprache, { reply_markup: { inline_keyboard: [[{ text: 'Deutsch', callback_data: 'l:de' }, { text: 'English', callback_data: 'l:en' }]] } });
    if (name === 'status' || name === 'verspaetet') {
      const meine = await rpc('bot_kaeufer', { p_chat: chat }) ?? [];
      if (!meine.length) return schreibe(chat, m.keineBestellung);
      if (name === 'status') return schreibe(chat, meine.map((d) => kaeuferStatus(d, s)).join('\n\n').slice(0, 4000));
      for (const d of meine.slice(0, 5)) await schreibe(chat, m.spaeterFrage(d.nummer), { reply_markup: spaeterKnoepfe(d, s) });
      return null;
    }
    const staende = rolle?.staende ?? [];
    if (!staende.length) return schreibe(chat, `${m.nurStand} ${SEITE}`);
    const viele = staende.length > 1;
    if (['pause', 'ausverkauft', 'geschlossen'].includes(name)) {
      for (const stand of staende) {
        const b = await rpc('bot_stand', { p_chat: chat, p_stand: stand });
        if (b) { const { text, ...extra } = standMenue(name, b, stand, s, viele); await schreibe(chat, text, extra); }
      }
      return null;
    }
    for (const { stand, auftraege } of await rpc('bot_heute', { p_chat: chat }) ?? []) {
      const kopf = viele ? `${standTitel(stand)}\n` : '';
      if (name === 'heute') await schreibe(chat, kopf + uebersicht(auftraege, s));
      else if (name === 'umsatz') await schreibe(chat, kopf + umsatz(auftraege, s, geld));
      else {
        const offen = auftraege.filter((a) => a.status !== 'problem' && a.positionen.some((p) => !p.status));
        if (!offen.length) await schreibe(chat, kopf + m.nichtsOffen);
        for (const a of offen.slice(0, 10)) {
          const r = await schreibe(chat, kopf + bestelltext(a, s), { reply_markup: knoepfe(a, s) });
          if (r.ok) await rpc('bot_merken', { p_chat: chat, p_auftrag: a.id, p_nachricht: r.result.message_id });
        }
        if (offen.length > 10) await schreibe(chat, kopf + m.weitere(offen.length - 10));
      }
    }
    return null;
  }

  async function update(u) {
    if (u.callback_query) {
      const q = u.callback_query;
      if (await menueKnopf(q)) return;
      const s = q.from.language_code?.startsWith('de') === false ? 'en' : 'de';
      const [, tat, id, nummer] = /^([apfhnz]):([0-9a-f]{32})(?::(\d{1,6}))?$/.exec(q.data ?? '') ?? [];
      const chat = q.message?.chat.id;
      if (id && chat && TATEN[tat]) {
        const ok = await rpc('bot_status', { p_chat: chat, p_auftrag: id, p_nummer: nummer ? +nummer : null, p_tat: TATEN[tat] });
        await telegram('answerCallbackQuery', { callback_query_id: q.id, text: ok ? T[s].okStand : T[s].weg });
        if (ok) await verteile();
        return;
      }
      const [, schritt, auftrag] = /^q:([klbox]):([0-9a-f]{32})$/.exec(q.data ?? '') ?? [];
      if (chat && (tat === 'p' || auftrag)) { await problemKnopf(q, chat, id ?? auftrag, schritt ?? 'p', (await rpc('bot_rolle', { p_chat: chat }))?.sprache ?? s); return; }
      const a = id && chat ? await rpc('bot_antwort', { p_chat: chat, p_auftrag: id, p_status: 'angenommen' }) : null;
      await telegram('answerCallbackQuery', { callback_query_id: q.id, text: a ? T[s].okJa : T[s].weg });
      if (a) await verteile(); // aktualisiert die Nachricht auf allen Handys
      return;
    }
    if (u.my_chat_member) {
      if (['kicked', 'left'].includes(u.my_chat_member.new_chat_member?.status)) await rpc('bot_trennen', { p_chat: u.my_chat_member.chat.id });
      return;
    }
    const m = u.message;
    if (!m?.text) return;
    const chat = m.chat.id;
    const [, wort, rest] = /^\/(\w+)(?:@\w+)?(?:\s+(\S+))?/.exec(m.text) ?? [];
    const vomHandy = m.from?.language_code?.startsWith('de') === false ? 'en' : 'de';
    if (wort === 'start' && rest) {
      const stand = await rpc('bot_verbinden', { p_start: rest, p_chat: chat, p_sprache: vomHandy });
      const t = T[vomHandy];
      await schreibe(chat, stand === null ? `${t.abgelaufen} ${SEITE}` : stand === 'voll' ? t.voll : `${stand === '_leitung' ? t.leitung : stand === '_kaeufer' ? t.kaeufer.verbunden : t.verbunden}\n\n${t.datenschutz}`);
      if (stand !== null && stand !== 'voll') await zeigeBefehle(chat, await rpc('bot_rolle', { p_chat: chat }), vomHandy);
      return;
    }
    const name = welcher(wort?.toLowerCase());
    if (name === 'stop') {
      await rpc('bot_trennen', { p_chat: chat });
      await schreibe(chat, T[vomHandy].getrennt);
      await telegram('deleteMyCommands', { scope: { type: 'chat', chat_id: chat } });
      return;
    }
    if (!wort) {
      const r = await rpc('bot_problem', { p_chat: chat, p_tat: 'text', p_wert: m.text.slice(0, 2000) });
      if (r) {
        const sprache = (await rpc('bot_rolle', { p_chat: chat }))?.sprache ?? vomHandy;
        if (r.verboten) await schreibe(chat, PROBLEM[sprache].verboten);
        else await schreibe(chat, PROBLEM[sprache].wer(r, m.text), meldungFragen('wer', r.auftrag.id, sprache, r.kaeufer));
        return;
      }
      if (m.chat.type !== 'private') return;
    }
    const rolle = await rpc('bot_rolle', { p_chat: chat });
    const s = rolle?.sprache ?? vomHandy;
    if (name && name !== 'hilfe') { await befehl(name, chat, rolle, s); return; }
    const verbunden = rolle && (rolle.staende.length || rolle.kaeufer || rolle.leitung);
    await schreibe(chat, `${verbunden ? '' : `${T[s].hilfe} ${SEITE}\n\n`}${hilfe(rolle, s)}\n\n${T[s].datenschutz}`);
    if (verbunden) await zeigeBefehle(chat, rolle, s);
  }

  // Beliebig oft aufrufbar: meldet den Webhook an und merkt sich den Namen des Bots für die Links.
  async function einrichten() {
    if (!token) return { bot: null };
    const ich = await telegram('getMe', {});
    if (!ich.ok) return { bot: null, fehler: 'Telegram lehnt den Token ab' };
    const w = await telegram('setWebhook', { url, secret_token: await webhookGeheimnis(token), allowed_updates: ['message', 'callback_query', 'my_chat_member'] });
    for (const s of ['de', 'en']) await telegram('setMyCommands', { commands: befehle(null, s), ...(s === 'en' ? { language_code: 'en' } : {}) });
    for (const [sprache, kurz, lang] of [
      ['', 'Bestellungen für die Stände am Ostbahnhof', 'Dieser Bot meldet Ständen am Ostbahnhof neue Bestellungen. Zum Verbinden im Stand-Zugang auf „Einwilligen und verbinden“ tippen: ' + SEITE],
      ['en', 'Orders for the stalls at Ostbahnhof', 'This bot tells stalls at Ostbahnhof about new orders. To connect, tap “Agree and connect” in the stall login: ' + SEITE],
    ]) {
      await telegram('setMyShortDescription', { short_description: kurz, language_code: sprache });
      await telegram('setMyDescription', { description: lang, language_code: sprache });
    }
    if (!await rpc('bot_push', {})) { const p = await neuesPaar(); await rpc('bot_push', { p_oeffentlich: p.oeffentlich, p_geheim: p.geheim }); }
    if (w.ok) await rpc('bot_eingerichtet', { p_name: ich.result.username, p_mail: Boolean(mailKey) });
    return { bot: ich.result.username, webhook: w.ok, mail: Boolean(mailKey) };
  }

  async function anfrage(req) {
    if (req.method !== 'POST') return new Response('ok');
    const geheim = req.headers.get('x-telegram-bot-api-secret-token');
    if (geheim !== null) {
      if (!token || geheim !== await webhookGeheimnis(token)) return new Response('nein', { status: 401 });
      await update(await req.json());
      return new Response('ok');
    }
    const daten = await req.json().catch(() => ({}));
    return Response.json(daten?.tat === 'einrichten' ? await einrichten() : { verschickt: await verteile() });
  }
  return { anfrage };
}
