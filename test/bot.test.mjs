// Telegram-Bot ohne Netz und Datenbank.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDecipheriv, hkdfSync } from 'node:crypto';
import { baueBot, bestelltext, knoepfe, uebersicht, webhookGeheimnis } from '../supabase/functions/streetfood-bot/bot.js';
import { befehle, standMenue, umsatz } from '../supabase/functions/streetfood-bot/menue.js';
import { ausB64, b64, neuesPaar, sendePush } from '../supabase/functions/streetfood-bot/push.js';

const id = 'a'.repeat(32);
const auftrag = { id, stand: 'a', abholung: '12:15', test: false, status: 'offen', positionen: [
  { nummer: 27, name: 'Lena', gerichte: [{ name: 'Tee', anzahl: 2, cent: 250 }, { name: 'Brot', anzahl: 1, cent: 300 }] }, { nummer: 28, name: 'Jo', gerichte: [{ name: 'Tee', anzahl: 1, cent: 250 }] }] };

function aufbau({ rpc = {}, telegram = {} } = {}) {
  const log = [];
  const bot = baueBot({
    token: 't', mailKey: 'm', mailVon: 'x@example.org', url: 'https://example.org/bot',
    rpc: async (n, d) => { log.push([n, d]); return rpc[n] ?? null; },
    hole: async (url, { body }) => { const n = url.split('/').pop(); log.push([n, JSON.parse(body)]); return Response.json(telegram[n] ?? { ok: true, result: { message_id: 5, username: 'testbot' } }); },
  });
  const post = async (daten, geheim) => bot.anfrage(new Request('https://example.org', { method: 'POST', body: JSON.stringify(daten), headers: geheim ? { 'X-Telegram-Bot-Api-Secret-Token': geheim } : {} }));
  return { log, post, webhook: async (u) => post(u, await webhookGeheimnis('t')) };
}

import { anrede, bestaetigung } from '../supabase/functions/streetfood-bot/mail.js';

test('Bestelltext: Gesamtmengen zuerst, dann Nummern, nie zu lang für Telegram', () => {
  assert.equal(bestelltext(auftrag, 'de'), 'Abholung um 12:15 Uhr: 2 Bestellungen, 10,50 €\n\nInsgesamt:\n3 × Tee\n1 × Brot\n\nNr. 27, Lena\n2 × Tee, 5,00 €\n1 × Brot, 3,00 €\nZusammen: 8,00 €\n\nNr. 28, Jo\n1 × Tee, 2,50 €\nZusammen: 2,50 €');
  // Fehlt ein Preis, steht keine Summe da.
  assert.doesNotMatch(bestelltext({ ...auftrag, positionen: [{ nummer: 1, gerichte: [{ name: 'Tee', anzahl: 1 }] }] }, 'de'), /€|Zusammen/);
  assert.match(bestelltext({ ...auftrag, status: 'angenommen', beantwortet: '2026-07-05T10:00:00Z' }, 'en'), /Accepted at 12:00$/);
  const viel = { ...auftrag, positionen: Array.from({ length: 900 }, (_, i) => ({ nummer: i, gerichte: [{ name: `Gericht ${i % 300}`, anzahl: 1 }] })) };
  assert.ok(bestelltext(viel, 'de').length < 4096);
});

test('Webhook ohne richtiges Geheimnis wird abgelehnt', async () => {
  const { log, post } = aufbau();
  assert.equal((await post({ message: { text: '/start x', chat: { id: 1 } } }, 'falsch')).status, 401);
  assert.equal(log.length, 0);
});

test('Startlink verbindet, Knopf nimmt an, Blockieren trennt', async () => {
  const { log, webhook } = aufbau({ rpc: { bot_verbinden: 'a', bot_antwort: auftrag, bot_holen: [] } });
  await webhook({ message: { text: '/start abc', from: { language_code: 'de' }, chat: { id: 7, type: 'private' } } });
  assert.deepEqual(log[0], ['bot_verbinden', { p_start: 'abc', p_chat: 7, p_sprache: 'de' }]);
  assert.match(log[1][1].text, /^Verbunden/);
  log.length = 0;
  await webhook({ callback_query: { id: 'q', from: {}, data: `a:${id}`, message: { chat: { id: 7 } } } });
  assert.deepEqual(log[0], ['bot_antwort', { p_chat: 7, p_auftrag: id, p_status: 'angenommen' }]);
  assert.equal(log[1][0], 'answerCallbackQuery');
  log.length = 0;
  await webhook({ my_chat_member: { chat: { id: 7 }, new_chat_member: { status: 'kicked' } } });
  assert.deepEqual(log, [['bot_trennen', { p_chat: 7 }]]);
});

test('Verteiler meldet Erfolg, blockierte Chats und lässt Störungen für später liegen', async () => {
  const zeile = { id: 1, art: 'neu', kanal: 'telegram', ziel: '7', sprache: 'de', auftrag };
  const fertig = async (antwort) => {
    const { log, post } = aufbau({ rpc: { bot_holen: [zeile] }, telegram: { sendMessage: antwort } });
    await post({});
    return log.find(([n]) => n === 'bot_fertig')?.[1];
  };
  assert.deepEqual(await fertig({ ok: true, result: { message_id: 5 } }), { p_id: 1, p_ergebnis: 'ok', p_nachricht: 5 });
  assert.equal((await fertig({ ok: false, error_code: 403 })).p_ergebnis, 'weg');
  assert.equal(await fertig({ ok: false, error_code: 429 }), undefined);
});

test('Knöpfe folgen dem Bearbeitungsstand, Übersicht zählt nur Offenes', async () => {
  const a = { ...auftrag, status: 'angenommen', beantwortet: '2026-07-05T10:00:00Z', zuletzt: [], positionen: [{ ...auftrag.positionen[0], status: 'fertig' }, auftrag.positionen[1]] };
  assert.deepEqual(knoepfe(a).inline_keyboard.map((r) => r.map((k) => k.callback_data.replace(id, ''))), [['h::27', 'n::27'], ['f::28'], ['z:', 'p:']]);
  assert.match(uebersicht([a]), /1 von 2 fertig\n\nNoch zu kochen:\n1 × Tee$/);
  const { log, webhook } = aufbau({ rpc: { bot_status: true, bot_holen: [] } });
  await webhook({ callback_query: { id: 'q', from: {}, data: `h:${id}:27`, message: { chat: { id: 7 } } } });
  assert.deepEqual(log[0], ['bot_status', { p_chat: 7, p_auftrag: id, p_nummer: 27, p_tat: 'abgeholt' }]);
});

test('Browser-Mitteilung: nur der Empfänger kann sie lesen, abgelaufene Adressen fallen weg', async () => {
  const { subtle } = crypto;
  const text = (s) => new TextEncoder().encode(s);
  const empf = await subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const oeffentlich = new Uint8Array(await subtle.exportKey('raw', empf.publicKey));
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const paar = await neuesPaar();
  let anfrage;
  const sende = (status) => sendePush('https://fcm.googleapis.com/x', { p256dh: b64(oeffentlich), auth: b64(auth) }, 'Nr. 41 ist fertig', paar, async (url, o) => { anfrage = o; return new Response(null, { status }); });
  assert.deepEqual([await sende(410), await sende(503), await sende(201)], ['weg', null, 'ok']);
  const [, kopf, daten, unterschrift, k] = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(anfrage.headers.Authorization);
  const pruef = await subtle.importKey('raw', ausB64(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify']);
  assert.ok(await subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pruef, ausB64(unterschrift), text(`${kopf}.${daten}`)));
  // Gegenseite nach RFC 8291 mit node:crypto nachgebaut.
  const b = anfrage.body, salt = b.slice(0, 16), absender = b.slice(21, 86);
  const geheim = new Uint8Array(await subtle.deriveBits({ name: 'ECDH', public: await subtle.importKey('raw', absender, { name: 'ECDH', namedCurve: 'P-256' }, false, []) }, empf.privateKey, 256));
  const ikm = hkdfSync('sha256', geheim, auth, Buffer.concat([text('WebPush: info\0'), oeffentlich, absender]), 32);
  const cek = hkdfSync('sha256', ikm, salt, text('Content-Encoding: aes128gcm\0'), 16), iv = hkdfSync('sha256', ikm, salt, text('Content-Encoding: nonce\0'), 12);
  const d = createDecipheriv('aes-128-gcm', Buffer.from(cek), Buffer.from(iv));
  d.setAuthTag(b.slice(-16));
  assert.equal(Buffer.concat([d.update(b.slice(86, -16)), d.final()]).toString(), 'Nr. 41 ist fertig\x02');
});

test('Erinnerung ist sofort als solche erkennbar und bleibt nach der Antwort vermerkt', () => {
  const a = { id: 'x', abholung: '12:15', test: true, status: 'offen', erinnert: '2027-01-01T11:00:00Z', positionen: [{ nummer: 1, gerichte: [{ name: 'A', anzahl: 1 }] }] };
  assert.match(bestelltext(a, 'de', 'erinnerung'), /^⏰ ERINNERUNG/);
  assert.match(bestelltext({ ...a, status: 'angenommen', beantwortet: '2027-01-01T11:03:00Z' }), /⏰ Erinnerung kam um 12:00 Uhr\n✅ Angenommen um 12:03 Uhr$/);
});

test('Bei nur einer Bestellung entfällt „Insgesamt“', () => {
  const p = (nummer) => ({ nummer, gerichte: [{ name: 'A', anzahl: 2, cent: 350 }] });
  const a = { id: 'x', abholung: '12:15', status: 'offen', positionen: [p(1)] };
  assert.doesNotMatch(bestelltext(a), /Insgesamt/);
  assert.match(bestelltext({ ...a, positionen: [p(1), p(2)] }), /Insgesamt:\n4 × A/);
});

test('Bestätigung per E-Mail: Anrede, Einzelpreise, Sprache und Gruß', () => {
  const d = { nummer: 41, name: 'Lena', code: 'c0de', teile: [{ stand: 'b', stand_name: 'Stand <B>', abholung: '12:15', gerichte: [{ name: 'Tee', name_en: 'Tea', anzahl: 2, cent: 250 }, { name: 'Brot', anzahl: 1, cent: 300 }] }] };
  const de = bestaetigung({ ...d, sprache: 'de' }), en = bestaetigung({ ...d, sprache: 'en' });
  assert.equal(de.betreff, 'Deine Bestellung, Nr. 41');
  assert.match(de.text, /^Hallo Lena,\n/);
  assert.match(de.text, /2 × Tee: 2 × 2,50 € = 5,00 €\n1 × Brot: 3,00 €\nAm Stand zu zahlen: 8,00 €/);
  assert.match(de.text, /Leckere Grüße vom\nOstbahnhof Streetfood Markt/);
  assert.match(de.html, /Stand &lt;B&gt;/);
  assert.match(en.text, /^Hello Lena,\n/);
  assert.match(en.text, /2 × Tea: 2 × /);
  assert.doesNotMatch(en.text + en.html, /Hallo|Abholung|Grüße/);
  assert.deepEqual(Object.keys(de.bilder), ['logo', 'stand']);
  for (const [, cid] of de.html.matchAll(/src="cid:([^"]+)"/g)) assert.ok(de.bilder[cid], cid);
  assert.ok(de.html.length < 80000, 'Gmail kürzt E-Mails ab etwa 102 KB');
  assert.doesNotMatch(de.html, /url\((?!data:)/);
  assert.ok(de.html.indexOf('cid:logo') > de.html.indexOf('Streetfood Markt'));
  assert.match(de.html, /\.de\/#\/bestellung\/c0de"/);
  assert.match(en.html, /\.de\/en\/#\/bestellung\/c0de"/);
});

test('Namen mit Link, Ziffern oder Sonderzeichen kommen nicht in die E-Mail', () => {
  for (const n of ['Lena', 'Blauer Schal', 'Anna-Lena K.', 'O’Neil']) assert.equal(anrede(n), n);
  for (const n of [null, '', 'evil.com', 'a@b.de', '0157 3926', 'A\nB', '<b>x</b>', 'http://x', 'x'.repeat(31)]) assert.equal(anrede(n), '');
});

test('Jede Rolle sieht nur ihre Befehle', () => {
  const namen = (r, s = 'de') => befehle(r, s).map((b) => b.command);
  assert.deepEqual(namen(null), ['hilfe', 'sprache', 'stop']);
  assert.deepEqual(namen({ staende: [], kaeufer: true }), ['status', 'verspaetet', 'hilfe', 'sprache', 'stop']);
  assert.ok(namen({ staende: ['a'] }, 'en').includes('soldout') && !namen({ staende: ['a'] }).includes('status'));
  for (const s of ['de', 'en']) for (const b of befehle({ staende: ['a'], kaeufer: true }, s)) assert.match(b.command, /^[a-z0-9_]{1,32}$/);
});

test('Menüknöpfe nennen den Zielzustand und passen in Telegrams 64 Byte', () => {
  const stand = 'x'.repeat(40);
  const b = { heute: '2026-12-31', pauseBis: null, zuTage: ['2027-01-01'], menue: [{ h: 'a'.repeat(10), name: 'Tee', aus: true }, { h: 'b'.repeat(10), name: 'Brot', aus: false }] };
  const daten = (was) => standMenue(was, b, stand, 'de').reply_markup.inline_keyboard.flat();
  assert.deepEqual(daten('ausverkauft').map((k) => [k.text, k.callback_data.split(':')[1]]), [['❌ Tee', 'da'], ['Brot', 'aus']]);
  assert.deepEqual(daten('geschlossen').slice(0, 3).map((k) => k.callback_data.split(':').slice(1, 3).join()), ['zu,2026-12-31', 'auf,2027-01-01', 'zu,2027-01-02']);
  for (const was of ['pause', 'ausverkauft', 'geschlossen']) for (const k of daten(was)) assert.ok(k.callback_data.length <= 64);
});

test('Umsatz zählt nur heute, ohne Nichterschienene und Probleme', () => {
  const p = (cent, status) => ({ nummer: 1, status, gerichte: [{ name: 'A', anzahl: 2, cent }] });
  const um = '2026-07-05T10:00:00Z';
  const text = umsatz([{ status: 'angenommen', abholung_um: um, positionen: [p(100, 'abgeholt'), p(200), p(400, 'nicht_da')] }, { status: 'problem', abholung_um: um, positionen: [p(800)] },
    { status: 'offen', abholung_um: '2026-07-06T10:00:00Z', positionen: [p(1600)] }], 'de', (c) => `${c}`, Date.parse('2026-07-05T20:00:00Z'));
  assert.match(text, /Zusammen: 2, 600\n1 abgeholt, 200\n1 noch nicht abgeholt, 400\n1 nicht erschienen, nicht mitgezählt, 800\n1 mit Problem gemeldet, nicht mitgezählt, 1600/);
});

test('Problem melden: erst Text, dann Empfänger mit Anzahl, Links werden abgelehnt', async () => {
  const id = 'b'.repeat(32);
  const auftrag = { id, status: 'offen', abholung: '12:15', positionen: [{ nummer: 1, gerichte: [{ name: 'A', anzahl: 1, cent: 100 }] }] };
  const rufe = [], raus = [];
  const bot = baueBot({
    token: 'T', url: 'u',
    rpc: async (n, d) => {
      rufe.push([n, d.p_tat, d.p_wert]);
      return n === 'bot_problem' ? (/http/.test(d.p_wert) ? { verboten: true } : { auftrag, text: d.p_wert ?? null, kaeufer: 4, erreicht: 2 }) : n === 'bot_rolle' ? { staende: ['a'], sprache: 'de' } : [];
    },
    hole: async (u, o) => { raus.push(JSON.parse(o.body)); return Response.json({ ok: true, result: { message_id: 1 } }); },
  });
  const sende = async (d) => bot.anfrage(new Request('https://f', { method: 'POST', body: JSON.stringify(d), headers: { 'x-telegram-bot-api-secret-token': await webhookGeheimnis('T') } }));
  const tipp = (data) => sende({ callback_query: { id: 'q', from: {}, data, message: { message_id: 1, chat: { id: 9, type: 'private' } } } });
  const sag = (text) => sende({ message: { text, chat: { id: 9, type: 'private' } } });
  await tipp(`p:${id}`);
  assert.match(raus.at(-1).text, /Was ist los\?/);
  await sag('Siehe http://x.de');
  assert.match(raus.at(-1).text, /Links/);
  await sag('Grill kaputt');
  assert.deepEqual(raus.at(-1).reply_markup.inline_keyboard.flat().map((k) => k.text), ['An 4 Besteller', 'An Website-Betreiber', 'An beide', 'Abbrechen']);
  assert.ok(raus.at(-1).reply_markup.inline_keyboard.flat().every((k) => k.callback_data.length <= 64));
  await tipp(`q:b:${id}`);
  assert.ok(rufe.some(([n, t, w]) => n === 'bot_problem' && t === 'senden' && w === 'beide'));
  assert.ok(!rufe.some(([n]) => n === 'bot_antwort'));
});

test('Beim Trennen des Chats wird auch eine angefangene Problemmeldung gelöscht', async () => {
  const { readFile } = await import('node:fs/promises');
  assert.match(await readFile('supabase/problemtext.sql', 'utf8'), /function public\.streetfood_chat_weg[\s\S]*?delete from public\.streetfood_meldungen m[\s\S]*?end \$\$;/);
});

test('Links im Chat folgen der Sprache, auch bei abgelaufenem Startlink', async () => {
  for (const [sprache, link] of [['de', '.de/#/zugang'], ['en', '.de/en/#/zugang']]) {
    const gesendet = [];
    const bot = baueBot({ token: 't', url: 'u', rpc: async () => null, hole: async (u, o) => { gesendet.push(JSON.parse(o.body).text); return Response.json({ ok: true, result: {} }); } });
    await bot.anfrage(new Request('https://f', { method: 'POST', headers: { 'x-telegram-bot-api-secret-token': await webhookGeheimnis('t') },
      body: JSON.stringify({ message: { text: '/start abc', from: { language_code: sprache }, chat: { id: 1, type: 'private' } } }) }));
    assert.ok(gesendet.some((x) => x?.includes(link)), sprache);
  }
});
