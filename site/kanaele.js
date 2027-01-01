// Im Stand-Zugang: wie Bestellungen ankommen (Telegram, E-Mail-Kopie) und welche gerade offen sind.
import { DEMO_ID } from './demo.js';
import { rufe } from './server.js';
import { euro, L } from './sprache.js';

export function baueKanaele({ app, esc, datenschutz }) {
  let code, stand, d;
  let link = null; // geöffneter Telegram-Link, bis die Verbindung steht
  let takt;

  const ort = () => app.querySelector('#kanaele');
  const melde = (t) => { const m = ort()?.querySelector('.meldung'); if (m) m.textContent = t; };

  async function lade() {
    const neu = await rufe('kanaele_laden', { p_code: code });
    if (!neu) throw new Error('abgelehnt');
    if (link && neu.chats > link.vorher) link = null;
    d = neu;
  }

  function oeffne(neuerCode, s) {
    code = neuerCode; stand = s; link = null; d = null;
    clearInterval(takt);
    auffrischen(true);
    // Solange die Seite offen ist, neue Bestellungen und die frische Telegram-Verbindung zeigen.
    takt = setInterval(() => {
      if (!ort()) { clearInterval(takt); return; }
      if (!document.hidden && !ort().contains(document.activeElement?.closest('input:not([type=checkbox])'))) auffrischen(false);
    }, 5000);
  }

  async function auffrischen(erstes) {
    const vorher = JSON.stringify(d);
    try { await lade(); } catch {
      if (erstes && ort()) ort().innerHTML = `<h2>${L('Bestellungen empfangen', 'Receiving orders')}</h2><p>${L('Gerade nicht erreichbar. Bitte später noch einmal versuchen.', 'Not available right now. Please try again later.')}</p>`;
      return;
    }
    if (erstes || JSON.stringify(d) !== vorher) male();
  }

  const knopf = (a, tat, text, nummer = '', hell = true) => `<button type="button" class="knopf ${hell ? 'hell' : ''}" data-tun="status" data-id="${esc(a.id)}" data-tat="${tat}" data-nummer="${esc(nummer)}">${text}</button>`;
  const summe = (gerichte) => gerichte.some((g) => g.cent == null) ? null : gerichte.reduce((n, g) => n + g.anzahl * g.cent, 0);
  const preis = (gerichte) => { const c = summe(gerichte); return c === null ? '' : euro(c); };

  const position = (a, p) => `<li><p><b>${L('Nr.', 'No.')} ${esc(p.nummer)}${p.name ? `, ${esc(p.name)}` : ''}</b> ${{ fertig: L('fertig', 'ready'), abgeholt: L('abgeholt', 'picked up'), nicht_da: L('nicht erschienen', 'no-show') }[p.status] ?? ''}${p.spaeter ? ` ${L(`kommt ${esc(p.spaeter)} Minuten später`, `${esc(p.spaeter)} minutes late`)}` : ''}</p>
    ${a.links?.[p.kaeufer] ? `<p><a href="#/bestellung/${esc(a.links[p.kaeufer])}" target="_blank">${L('So sieht es der Käufer', 'What the customer sees')}</a></p>` : ''}
    <p class="klein">${p.gerichte.map((g) => `${esc(g.anzahl)} × ${esc(g.name)} ${preis([g])}`).join('<br>')}${p.gerichte.length > 1 && preis(p.gerichte) ? `<br>${L('Zusammen', 'Total')} ${preis(p.gerichte)}` : ''}</p>
    ${a.status === 'angenommen' && (!p.status || p.status === 'fertig') ? `<p class="taten">${p.status ? knopf(a, 'abgeholt', L('Abgeholt', 'Picked up'), p.nummer) + knopf(a, 'nicht_da', L('Nicht erschienen', 'No-show'), p.nummer) : knopf(a, 'fertig', L('Fertig zubereitet', 'Ready'), p.nummer)}</p>` : ''}</li>`;

  const auftrag = (a) => {
    const offen = a.positionen.filter((p) => !p.status).length;
    return `<li><p><b>${a.test ? 'TEST, ' : ''}${L('Abholung um', 'Pick-up at')} ${esc(a.abholung)}${L(' Uhr', '')}</b><br>${a.positionen.length} ${a.positionen.length === 1 ? L('Bestellung', 'order') : L('Bestellungen', 'orders')} ${preis(a.positionen.flatMap((p) => p.gerichte))},
      ${{ offen: L('wartet auf Antwort', 'waiting for an answer'), angenommen: L('angenommen', 'accepted'), problem: L('Problem gemeldet', 'problem reported') }[a.status]}</p>
    <ul>${a.positionen.map((p) => position(a, p)).join('')}</ul>
    <p class="taten">${a.status !== 'angenommen' ? `<button type="button" class="knopf" data-tun="auftrag" data-id="${esc(a.id)}" data-status="angenommen">${L('Annehmen', 'Accept')}</button>` : offen > 1 ? knopf(a, 'fertig', L('Alle fertig', 'All ready'), '', false) : ''}
      ${a.zurueck ? knopf(a, 'zurueck', L('Letzten Schritt zurück', 'Undo last step')) : ''}
      ${a.status !== 'problem' && offen ? `<button type="button" class="knopf hell" data-tun="auftrag" data-id="${esc(a.id)}" data-status="problem">${L('Problem melden', 'Report a problem')}</button>` : ''}</p></li>`;
  };

  function telegram() {
    if (!d.bot) return `<p>${L('Telegram ist noch nicht eingerichtet.', 'Telegram is not set up yet.')}</p>`;
    const verbunden = d.chats > 0;
    return `${verbunden ? `<label class="merken"><input type="checkbox" data-kanal="telegram" ${d.telegramAn ? 'checked' : ''}> <span>${L('Bestellungen per Telegram', 'Orders via Telegram')}</span></label>` : ''}
      <p class="klein">${verbunden ? L(`Verbunden mit ${d.chats} ${d.chats === 1 ? 'Chat' : 'Chats'}.`, `Connected to ${d.chats} ${d.chats === 1 ? 'chat' : 'chats'}.`) : L('Neue Bestellungen kommen als Nachricht aufs Handy, annehmen geht mit einem Tipp. Diese Seite muss dafür nicht offen sein.', 'New orders arrive as a message on your phone, one tap accepts them. This page does not need to stay open.')}</p>
      ${link ? `<p><a class="knopf" href="https://t.me/${esc(d.bot)}?start=${esc(link.code)}" target="_blank" rel="noopener">${L('Telegram öffnen', 'Open Telegram')}</a></p>
        <p class="klein">${L('In Telegram auf „Starten“ tippen. Der Link gilt 15 Minuten und für ein Handy.', 'Tap “Start” in Telegram. The link is valid for 15 minutes and for one phone.')}</p>`
      : `<p class="klein">${L('Freiwillig: Wenn du verbindest, speichern wir deine Chat-Kennung und schicken Bestellungen über Telegram. Telegram kann Daten auch in Länder außerhalb der EU weitergeben, zum Beispiel nach Dubai. Dort gibt es möglicherweise keine unabhängige Datenschutzaufsicht, Behörden können leichter zugreifen und deine Rechte sind schwerer durchzusetzen. Mit deinem Klick willigst du in beides ein. Du kannst das jederzeit mit /stop im Chat oder hier widerrufen.', 'Optional: if you connect, we store your chat ID and send orders via Telegram. Telegram may also pass data to countries outside the EU, for example Dubai. There may be no independent data protection authority there, public authorities may access data more easily, and your rights are harder to enforce. By clicking you consent to both. You can withdraw at any time by sending /stop in the chat or here.')}${datenschutz()}</p>
        <p class="taten"><button type="button" class="knopf ${verbunden ? 'hell' : ''}" data-tun="tg-link">${verbunden ? L('Einwilligen und weiteres Handy verbinden', 'Agree and connect another phone') : L('Einwilligen und verbinden', 'Agree and connect')}</button>
        ${verbunden ? `<button type="button" class="textknopf" data-tun="tg-trennen">${L('Alle trennen', 'Disconnect all')}</button>` : ''}</p>`}`;
  }

  function mail() {
    if (stand.id === DEMO_ID) return `<p>${L('Am Demo-Stand ausgeschaltet.', 'Switched off for the demo stall.')}</p>`;
    if (!d.mailMoeglich && !d.mail) return `<p>${L('Die E-Mail-Kopie ist noch nicht eingerichtet.', 'Email copies are not set up yet.')}</p>`;
    if (!d.mail) return `<form id="mail-neu" class="formular"><label>${L('E-Mail-Adresse', 'Email address')}<input type="email" name="mail" maxlength="200" autocomplete="email" required></label>
      <p class="klein">${L('Mit dem Anfordern willigst du ein, dass wir die Adresse speichern und dir Bestellungen per E-Mail schicken. Den Versand übernimmt Resend in den USA. Du kannst die Adresse jederzeit hier löschen.', 'By requesting a code you agree that we store the address and send you orders by email. Emails are sent by Resend in the USA. You can delete the address here at any time.')}${datenschutz()}</p>
      <button class="knopf hell">${L('Code anfordern', 'Request code')}</button></form>`;
    const weg = `<button type="button" class="textknopf" data-tun="mail-weg">${L('Adresse löschen', 'Delete address')}</button>`;
    if (!d.mailOk) return `<form id="mail-code" class="formular"><p>${L('Wir haben einen Code geschickt an', 'We sent a code to')} ${esc(d.mail)}.</p>
      <label>${L('Code aus der E-Mail', 'Code from the email')}<input name="zahl" inputmode="numeric" autocomplete="one-time-code" maxlength="6" required></label>
      <p class="taten"><button class="knopf hell">${L('Bestätigen', 'Confirm')}</button>${weg}</p></form>`;
    return `<label class="merken"><input type="checkbox" data-kanal="mail" ${d.mailAn ? 'checked' : ''}> <span>${L('Kopie jeder Bestellung an', 'Copy of every order to')} ${esc(d.mail)}</span></label><p class="taten">${weg}</p>`;
  }

  function male() {
    if (!ort()) return;
    const aktiv = (d.telegramAn && d.chats > 0) || (d.mailAn && d.mailOk);
    ort().innerHTML = `<h2>${L('Bestellungen empfangen', 'Receiving orders')}</h2>
      <p class="klein">${L('Gäste können hier noch nicht bestellen. Du kannst die Wege aber schon wählen und testen.', 'Guests cannot order here yet, but you can already choose and test how orders reach you.')}</p>
      <h3>Telegram</h3>${telegram()}<h3>${L('E-Mail als Sicherheitskopie', 'Email as a backup copy')}</h3>${mail()}
      <p class="taten"><button type="button" class="knopf hell" data-tun="testbestellung" ${aktiv ? '' : 'disabled'}>${L('Testbestellung schicken', 'Send a test order')}</button><span class="meldung" role="status"></span></p>
      ${d.auftraege.length ? `<h3>${L('Letzte Bestellungen', 'Latest orders')}</h3><ul class="auftraege">${d.auftraege.map(auftrag).join('')}</ul>` : ''}`;
    for (const feld of ort().querySelectorAll('[data-kanal]')) feld.addEventListener('change', waehle);
    ort().querySelector('#mail-neu')?.addEventListener('submit', (e) => tue(async () => {
      const r = await rufe('mail_setzen', { p_code: code, p_mail: new FormData(e.target).get('mail').trim() });
      return { ok: '', warten: L('Bitte warte kurz und versuche es dann noch einmal', 'Please wait a moment, then try again'), ungueltig: L('Diese Adresse stimmt nicht', 'That address is not valid') }[r] ?? L('Das geht gerade nicht', 'Not possible right now');
    }));
    ort().querySelector('#mail-code')?.addEventListener('submit', (e) => tue(async () => await rufe('mail_bestaetigen', { p_code: code, p_zahl: new FormData(e.target).get('zahl').trim() })
      ? L('E-Mail-Kopie ist an', 'Email copy is on') : L('Der Code stimmt nicht oder ist abgelaufen', 'The code is wrong or has expired')));
  }

  // Führt eine Änderung aus, zeigt den neuen Stand und danach die Meldung.
  async function tue(was) {
    try {
      const text = await was();
      await lade(); male(); melde(text ?? '');
    } catch { male(); melde(L('Keine Verbindung. Bitte noch einmal versuchen.', 'No connection. Please try again.')); }
  }
  const waehle = () => {
    const an = (n, sonst) => ort().querySelector(`[data-kanal=${n}]`)?.checked ?? sonst;
    const daten = { p_code: code, p_telegram: an('telegram', d.telegramAn), p_mail: an('mail', d.mailAn) };
    return tue(async () => {
      if (!await rufe('kanaele_waehlen', daten)) throw new Error('abgelehnt');
      return L('Gespeichert', 'Saved');
    });
  };

  const aktionen = {
    'tg-link': () => tue(async () => {
      const c = await rufe('telegram_link', { p_code: code });
      if (!c) return L('Gerade nicht möglich. Bitte in 15 Minuten noch einmal versuchen.', 'Not possible right now. Please try again in 15 minutes.');
      link = { code: c, vorher: d.chats };
    }),
    'tg-trennen': () => tue(async () => { await rufe('telegram_trennen', { p_code: code }); link = null; return L('Telegram getrennt', 'Telegram disconnected'); }),
    'mail-weg': () => tue(async () => { await rufe('mail_setzen', { p_code: code, p_mail: '' }); return L('Adresse gelöscht', 'Address deleted'); }),
    testbestellung: () => tue(async () => ({ ok: L('Testbestellung ist unterwegs', 'Test order is on its way'), warten: L('Bitte warte 30 Sekunden', 'Please wait 30 seconds'),
      pause: L('Dein Stand macht gerade Pause. Beende sie im Chat mit /pause.', 'Your stall is paused. End the pause with /pause in the chat.'), zu: L('Dein Stand ist heute als geschlossen eingetragen.', 'Your stall is marked as closed today.') }[await rufe('stand_test', { p_code: code })]
      ?? L('Bitte zuerst einen Weg einschalten', 'Please switch on a channel first'))),
    status: (k) => tue(async () => await rufe('stand_status', { p_code: code, p_auftrag: k.id, p_nummer: k.nummer ? +k.nummer : null, p_tat: k.tat }) ? L('Gespeichert', 'Saved') : L('Diese Bestellung gibt es nicht mehr', 'This order no longer exists')),
    auftrag: (k) => tue(async () => await rufe('stand_antwort', { p_code: code, p_auftrag: k.id, p_status: k.status }) ? L('Gespeichert', 'Saved') : L('Diese Bestellung gibt es nicht mehr', 'This order no longer exists')),
  };
  return { oeffne, aktionen };
}
