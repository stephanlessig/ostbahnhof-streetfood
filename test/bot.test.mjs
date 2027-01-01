// Telegram-Bot ohne Netz und Datenbank.
import test from 'node:test';
import assert from 'node:assert/strict';
import { baueBot, bestelltext, webhookGeheimnis } from '../supabase/functions/streetfood-bot/bot.js';

const id = 'a'.repeat(32);
const auftrag = { id, stand: 'a', abholung: '12:15', test: false, status: 'offen', positionen: [
  { nummer: 27, gerichte: [{ name: 'Tee', anzahl: 2 }, { name: 'Brot', anzahl: 1 }] }, { nummer: 28, gerichte: [{ name: 'Tee', anzahl: 1 }] }] };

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

test('Bestelltext: Gesamtmengen zuerst, dann Nummern, nie zu lang für Telegram', () => {
  assert.equal(bestelltext(auftrag, 'de'), '2 Bestellungen für 12:15 Uhr\n\nInsgesamt:\n3 × Tee\n1 × Brot\n\nNr. 27: 2 × Tee, 1 × Brot\nNr. 28: 1 × Tee');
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
