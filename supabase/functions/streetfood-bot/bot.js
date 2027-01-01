// Telegram-Bot und E-Mail-Kopie für die Stände. Netz und Datenbank kommen von außen, damit sich alles testen lässt.
const SEITE = 'https://ostbahnhofstreetfood.de/#/zugang';
const T = {
  de: {
    datenschutz: 'Datenschutz: https://ostbahnhofstreetfood.de/datenschutz.html',
    titel: (n, z) => `${n} ${n === 1 ? 'Bestellung' : 'Bestellungen'} für ${z} Uhr`, test: 'TEST, bitte nichts kochen', erinnerung: 'Erinnerung: noch nicht bestätigt',
    gesamt: 'Insgesamt', nummer: 'Nr.', lang: 'Die Aufteilung nach Nummern steht im Stand-Zugang:',
    angenommen: (z) => `✅ Angenommen um ${z} Uhr`, problem: (z) => `⚠️ Problem gemeldet um ${z} Uhr`, ja: '✅ Annehmen', nein: '⚠️ Problem',
    verbunden: 'Verbunden. Neue Bestellungen kommen ab jetzt hier an. Tippe dann auf „Annehmen“. Mit /stop trennst du die Verbindung.',
    leitung: 'Verbunden. Du bekommst hier eine Warnung, wenn ein Stand nicht antwortet oder ein Problem meldet. Mit /stop trennst du die Verbindung.',
    abgelaufen: 'Dieser Link ist abgelaufen oder schon benutzt. Öffne im Stand-Zugang einen neuen:', voll: 'Mit diesem Stand sind schon zehn Chats verbunden. Trenne sie zuerst im Stand-Zugang.',
    getrennt: 'Getrennt. Hier kommen keine Bestellungen mehr an.', hilfe: 'Dieser Bot meldet Ständen am Ostbahnhof neue Bestellungen. Zum Verbinden öffne den Stand-Zugang:',
    weg: 'Diese Bestellung gibt es nicht mehr.', okJa: 'Angenommen', okNein: 'Problem gemeldet',
  },
  en: {
    datenschutz: 'Privacy: https://ostbahnhofstreetfood.de/datenschutz.en.html',
    titel: (n, z) => `${n} ${n === 1 ? 'order' : 'orders'} for ${z}`, test: 'TEST, please do not cook anything', erinnerung: 'Reminder: not confirmed yet',
    gesamt: 'In total', nummer: 'No.', lang: 'The split by number is in the stall login:',
    angenommen: (z) => `✅ Accepted at ${z}`, problem: (z) => `⚠️ Problem reported at ${z}`, ja: '✅ Accept', nein: '⚠️ Problem',
    verbunden: 'Connected. New orders will arrive here from now on. Then tap “Accept”. Send /stop to disconnect.',
    leitung: 'Connected. You will get a warning here when a stall does not answer or reports a problem. Send /stop to disconnect.',
    abgelaufen: 'This link has expired or was already used. Open a new one in the stall login:', voll: 'Ten chats are already connected to this stall. Disconnect them in the stall login first.',
    getrennt: 'Disconnected. No more orders will arrive here.', hilfe: 'This bot tells stalls at Ostbahnhof about new orders. To connect, open the stall login:',
    weg: 'This order no longer exists.', okJa: 'Accepted', okNein: 'Problem reported',
  },
};
const uhr = (t) => new Intl.DateTimeFormat('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' }).format(new Date(t));

export function bestelltext(a, sprache, erinnerung = false) {
  const t = T[sprache] ?? T.de;
  const summe = new Map();
  for (const p of a.positionen) for (const g of p.gerichte) summe.set(g.name, (summe.get(g.name) ?? 0) + g.anzahl);
  const kopf = [a.test && t.test, erinnerung && a.status === 'offen' && t.erinnerung, t.titel(a.positionen.length, a.abholung)].filter(Boolean).join('\n');
  const gesamt = `${t.gesamt}:\n${[...summe].map(([n, z]) => `${z} × ${n}`).join('\n')}`;
  const einzeln = a.positionen.map((p) => `${t.nummer} ${p.nummer}: ${p.gerichte.map((g) => `${g.anzahl} × ${g.name}`).join(', ')}`).join('\n');
  const ende = a.status === 'offen' ? '' : `\n\n${t[a.status](uhr(a.beantwortet))}`;
  const text = `${kopf}\n\n${gesamt}\n\n${einzeln}${ende}`;
  // Telegram nimmt höchstens 4096 Zeichen.
  return text.length <= 4000 ? text : `${`${kopf}\n\n${gesamt}`.slice(0, 3700)}\n\n${t.lang} ${SEITE}${ende}`;
}
const knoepfe = (a, sprache) => {
  const t = T[sprache] ?? T.de;
  return { inline_keyboard: [[a.status !== 'angenommen' && { text: t.ja, callback_data: `a:${a.id}` }, a.status !== 'problem' && { text: t.nein, callback_data: `p:${a.id}` }].filter(Boolean)] };
};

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
    if (x.kanal === 'mail') {
      if (!mailKey) return [null];
      if (x.art === 'mailcode') {
        return [await sendeMail(x.id, x.ziel, `${x.inhalt} ist dein Code / is your code`,
          `Dein Code für die E-Mail-Kopie deiner Bestellungen: ${x.inhalt}\nGib ihn im Stand-Zugang ein. Er gilt eine Stunde.\nWenn du das nicht warst, ignoriere diese E-Mail.\n\nYour code for email copies of your orders: ${x.inhalt}\nEnter it in the stall login. It is valid for one hour.\nIf this was not you, ignore this email.`)];
      }
      return [await sendeMail(x.id, x.ziel, `${a.test ? 'TEST: ' : ''}${T.de.titel(a.positionen.length, a.abholung)}`,
        `${bestelltext(a, 'de', x.art === 'erinnerung')}\n\nAnnehmen oder Problem melden: ${SEITE}`)];
    }
    if (!token) return [null];
    const s = x.sprache ?? 'de';
    let r;
    if (x.art === 'aktualisieren') {
      r = await telegram('editMessageText', { chat_id: x.ziel, message_id: +x.inhalt, text: bestelltext(a, s), reply_markup: knoepfe(a, s) });
      if (!r.ok && r.error_code === 400) return ['nie'];
    } else if (x.art === 'warnung' || x.art === 'problem') {
      const was = s === 'en' ? (x.art === 'warnung' ? 'has not answered for 10 minutes' : 'reports a problem') : (x.art === 'warnung' ? 'antwortet seit 10 Minuten nicht' : 'meldet ein Problem');
      r = await schreibe(x.ziel, `⚠️ ${a.test ? 'TEST: ' : ''}${s === 'en' ? 'Stall' : 'Stand'} „${a.stand}“ ${was}.\n${T[s].titel(a.positionen.length, a.abholung)}`);
    } else {
      r = await schreibe(x.ziel, bestelltext(a, s, x.art === 'erinnerung'), { reply_markup: knoepfe(a, s) });
    }
    if (r.ok) return ['ok', r.result?.message_id];
    if (r.error_code === 403 || /chat not found/i.test(r.description ?? '')) return ['weg'];
    return [r.error_code === 400 ? 'nie' : null];
  }

  async function verteile() {
    const liste = await rpc('bot_holen', {});
    await Promise.all(liste.map(async (x) => {
      try {
        const [ergebnis, nachricht] = await sende(x);
        if (ergebnis) await rpc('bot_fertig', { p_id: x.id, p_ergebnis: ergebnis, p_nachricht: nachricht ?? null });
        else console.error('nicht verschickt', x.id, x.art, x.kanal);
      } catch (f) { console.error('nicht verschickt', x.id, x.art, x.kanal, f.name); }
    }));
    return liste.length;
  }

  async function update(u) {
    if (u.callback_query) {
      const q = u.callback_query;
      const s = q.from.language_code?.startsWith('de') === false ? 'en' : 'de';
      const [, tat, id] = /^([ap]):([0-9a-f]{32})$/.exec(q.data ?? '') ?? [];
      const chat = q.message?.chat.id;
      const a = id && chat ? await rpc('bot_antwort', { p_chat: chat, p_auftrag: id, p_status: tat === 'a' ? 'angenommen' : 'problem' }) : null;
      await telegram('answerCallbackQuery', { callback_query_id: q.id, text: a ? (tat === 'a' ? T[s].okJa : T[s].okNein) : T[s].weg });
      if (a) await verteile(); // aktualisiert die Nachricht auf allen Handys
      return;
    }
    if (u.my_chat_member) {
      if (['kicked', 'left'].includes(u.my_chat_member.new_chat_member?.status)) await rpc('bot_trennen', { p_chat: u.my_chat_member.chat.id });
      return;
    }
    const m = u.message;
    if (!m?.text) return;
    const t = T[m.from?.language_code?.startsWith('de') === false ? 'en' : 'de'];
    const [, befehl, rest] = /^\/(\w+)(?:@\w+)?(?:\s+(\S+))?/.exec(m.text) ?? [];
    if (befehl === 'start' && rest) {
      const stand = await rpc('bot_verbinden', { p_start: rest, p_chat: m.chat.id, p_sprache: t === T.en ? 'en' : 'de' });
      await schreibe(m.chat.id, stand === null ? `${t.abgelaufen} ${SEITE}` : stand === 'voll' ? t.voll : `${stand === '_leitung' ? t.leitung : t.verbunden}\n\n${t.datenschutz}`);
    } else if (befehl === 'stop') {
      await rpc('bot_trennen', { p_chat: m.chat.id });
      await schreibe(m.chat.id, t.getrennt);
    } else if (befehl || m.chat.type === 'private') await schreibe(m.chat.id, `${t.hilfe} ${SEITE}\n\n${t.datenschutz}`);
  }

  // Beliebig oft aufrufbar: meldet den Webhook an und merkt sich den Namen des Bots für die Links.
  async function einrichten() {
    if (!token) return { bot: null };
    const ich = await telegram('getMe', {});
    if (!ich.ok) return { bot: null, fehler: 'Telegram lehnt den Token ab' };
    const w = await telegram('setWebhook', { url, secret_token: await webhookGeheimnis(token), allowed_updates: ['message', 'callback_query', 'my_chat_member'] });
    await telegram('setMyCommands', { commands: [{ command: 'stop', description: 'Verbindung trennen / disconnect' }] });
    for (const [sprache, kurz, lang] of [
      ['', 'Bestellungen für die Stände am Ostbahnhof', 'Dieser Bot meldet Ständen am Ostbahnhof neue Bestellungen. Zum Verbinden im Stand-Zugang auf „Einwilligen und verbinden“ tippen: ' + SEITE],
      ['en', 'Orders for the stalls at Ostbahnhof', 'This bot tells stalls at Ostbahnhof about new orders. To connect, tap “Agree and connect” in the stall login: ' + SEITE],
    ]) {
      await telegram('setMyShortDescription', { short_description: kurz, language_code: sprache });
      await telegram('setMyDescription', { description: lang, language_code: sprache });
    }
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
