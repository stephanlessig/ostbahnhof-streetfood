// Bestätigung und Status für Käufer unter einem Link: Nummer, Ablauf je Stand, Kalender, E-Mail und Mitteilungen.
import { rufe } from './server.js';
import { euro, L, sprache, WURZEL } from './sprache.js';

const ORT = `${WURZEL}mitteilung/`;
const pushMoeglich = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export function baueBestellung(k) {
  const { app, esc, datenschutz } = k;
  let code, d, abo, link, takt, stand = null, gestartet = 0, offen = 0;

  const ort = () => app.querySelector('#bestellung');
  const melde = (t) => { const m = (fenster()?.open ? fenster() : ort())?.querySelector('.meldung'); if (m) m.textContent = t; };
  const aboHolen = async () => pushMoeglich ? await (await navigator.serviceWorker.getRegistration(ORT))?.pushManager.getSubscription() : null;

  // Zeigt, von wann die Angaben sind. So fällt auf, wenn die Verbindung fehlt.
  function zeigeStand(geklappt) {
    if (geklappt) stand = new Date().toLocaleTimeString(L('de-DE', 'en-GB'));
    const z = ort()?.querySelector('.stand-zeit');
    if (z) z.textContent = geklappt ? L(`Aktualisiert um ${stand} Uhr`, `Updated at ${stand}`) : L(`Keine Verbindung. Stand von ${stand} Uhr, wir versuchen es weiter.`, `No connection. Last updated at ${stand}, we keep trying.`);
  }

  // Handys halten Seiten im Hintergrund an. Wer aus Telegram zurückkommt, soll sofort den neuen Status sehen.
  const sofort = () => { if (ort() && d && !document.hidden) auffrischen(false); };
  document.addEventListener('visibilitychange', sofort);
  for (const ereignis of ['pageshow', 'focus', 'online']) addEventListener(ereignis, sofort);

  // Entfernt Zustelladresse und Hintergrundprogramm von diesem Gerät.
  async function abmelden() {
    await abo?.unsubscribe();
    await (await navigator.serviceWorker.getRegistration(ORT))?.unregister();
    abo = null;
  }

  async function seite(c) {
    code = c; d = null; link = null;
    clearInterval(takt);
    app.innerHTML = `${k.kopf(L('Deine Bestellung', 'Your order'), '')}${k.nav(null)}<main class="breite schmal" id="bestellung"><p>${L('Lädt …', 'Loading …')}</p></main><dialog id="weg-fenster"></dialog>${k.fuss()}`;
    fenster().addEventListener('click', (e) => { if (e.target === fenster()) fenster().close(); });
    abo = await aboHolen().catch(() => null);
    await auffrischen(true);
    clearInterval(takt);
    takt = setInterval(() => {
      if (!ort()) clearInterval(takt); else if (!document.hidden && !offen) auffrischen(false);
    }, 5000);
  }

  // Nur die zuletzt gestartete Abfrage zählt: Eine ältere kann im Hintergrund eingefroren gewesen sein.
  async function auffrischen(erstes) {
    const n = ++gestartet;
    offen = n;
    try { await hole(erstes, n); } finally { if (offen === n) offen = 0; }
  }

  async function hole(erstes, n) {
    let neu;
    try { neu = await rufe('bestellung', { p_code: code, p_ziel: abo?.endpoint ?? null }); } catch {
      if (n !== gestartet) return;
      if (erstes && ort()) ort().innerHTML = `<p>${L('Gerade nicht erreichbar. Bitte lade die Seite neu.', 'Not available right now. Please reload the page.')}</p>`;
      else zeigeStand(false);
      return;
    }
    if (!ort() || n !== gestartet) return;
    if (!neu) {
      clearInterval(takt);
      if (abo) rufe('kaeufer_push_an', { p_ziel: abo.endpoint }).then((an) => an === false && abmelden()).catch(() => {});
      ort().innerHTML = `<p>${L('Diese Bestellung gibt es nicht. Bestellungen werden nach zwei Tagen gelöscht.', 'This order does not exist. Orders are deleted after two days.')}</p>`;
      return;
    }
    // In Telegram verbunden, während das Fenster noch offen ist.
    if (neu.telegram && !d?.telegram) { link = null; if (fenster()?.dataset.weg === 'telegram') fenster().close(); }
    const anders = JSON.stringify(neu) !== JSON.stringify(d);
    d = neu;
    if (anders) male();
    zeigeStand(true);
  }

  const stufe = (t) => t.stufe === 'abgeholt' ? L('Abgeholt', 'Picked up') : t.stufe === 'nicht_da' ? L('Nicht abgeholt', 'Not picked up')
    : t.status === 'problem' ? L('Es gibt ein Problem, bitte frag am Stand nach', 'There is a problem, please ask at the stall')
      : t.stufe === 'fertig' ? L('Fertig, du kannst es abholen', 'Ready, you can pick it up')
        : t.status === 'angenommen' ? L('Angenommen, wird zubereitet', 'Accepted, being prepared') : L('Wartet auf den Stand', 'Waiting for the stall');
  const summe = (g) => g.some((x) => x.cent == null) ? null : g.reduce((n, x) => n + x.anzahl * x.cent, 0);

  const schritte = () => [L('Bestellt', 'Ordered'), L('Angenommen', 'Accepted'), L('Fertig', 'Ready'), L('Abgeholt', 'Picked up')];
  function ablauf(t) {
    if (t.status === 'problem' || t.stufe === 'nicht_da') return '';
    const weit = t.stufe === 'abgeholt' ? 3 : t.stufe === 'fertig' ? 2 : t.status === 'angenommen' ? 1 : 0;
    return `<ol class="ablauf">${schritte().map((n, i) => `<li class="${i <= weit ? 'war' : ''}" ${i === weit ? 'aria-current="step"' : ''}>${n}</li>`).join('')}</ol>`;
  }

  // Ein Termin je Abholzeit, mit Erinnerung 10 Minuten vorher.
  function kalender() {
    const z = (t) => new Date(t).toISOString().replace(/[-:]|\.\d+/g, '');
    const text = (s) => String(s).replace(/([\\;,])/g, '\\$1').replace(/\s+/g, ' ');
    const zeilen = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Ostbahnhof Streetfood//DE', ...[...new Set(d.teile.map((t) => t.um))].flatMap((um, i) => {
      const hier = d.teile.filter((t) => t.um === um);
      return ['BEGIN:VEVENT', `UID:${code.slice(0, 8)}-${i}@ostbahnhofstreetfood.de`, `DTSTAMP:${z(Date.now())}`, `DTSTART:${z(um)}`, `DTEND:${z(Date.parse(um) + 15 * 60_000)}`,
        `SUMMARY:${text(`${L('Essen abholen', 'Pick up food')}, ${L('Nr.', 'no.')} ${d.nummer}: ${hier.map(nameVon).join(' + ')}`)}`,
        `LOCATION:${text('Hermann-Stöhr-Platz, 10243 Berlin')}`, `URL:${k.adresse(`#/bestellung/${code}`)}`,
        'BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${text(L('Essen abholen', 'Pick up food'))}`, 'TRIGGER:-PT10M', 'END:VALARM', 'END:VEVENT'];
    }), 'END:VCALENDAR'];
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([`${zeilen.join('\r\n')}\r\n`], { type: 'text/calendar' }));
    a.download = `bestellung-${d.nummer}.ics`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
  }

  const nameVon = (t) => k.standVon(t.stand)?.anzeigename ?? t.stand_name ?? t.stand;
  function teil(t) {
    const s = k.standVon(t.stand);
    const cent = summe(t.gerichte);
    return `<li class="${t.stufe === 'fertig' ? 'fertig' : ''}"><h2>${esc(nameVon(t))}</h2><p><b>${stufe(t)}</b></p>${t.status === 'problem' && t.problem ? `<p>${L('Nachricht vom Stand', 'Message from the stall')}: ${esc(t.problem)}</p>` : ''}${ablauf(t)}
      <p>${L(`Abholung um ${esc(t.abholung)} Uhr`, `Pick-up at ${esc(t.abholung)}`)}</p>
      <p class="klein">${t.gerichte.map((g) => `${esc(g.anzahl)} × ${esc(L(g.name, g.name_en ?? g.name))}${g.cent == null ? '' : `: ${g.anzahl > 1 ? `${esc(g.anzahl)} × ${euro(g.cent)} = ` : ''}${euro(g.anzahl * g.cent)}`}`).join('<br>')}${cent === null ? '' : `<br>${L('Am Stand zu zahlen', 'To pay at the stall')}: ${euro(cent)}`}</p>${s ? `<p class="klein"><a href="#/stand/${esc(s.id)}">${L('Zum Stand und zur Karte', 'Stall details and map')}</a></p>` : ''}</li>`;
  }

  // Ein Weg je Zeile. Eingeschaltet wird erst im Fenster, dort steht der Datenschutzhinweis immer direkt über dem Knopf.
  function wege() {
    return [
      d.bot && { id: 'telegram', name: 'Telegram', an: d.telegram, aus: 'kaeufer-tg-aus', stand: d.telegram ? L('Eingeschaltet', 'Switched on') : L('Nachricht im Chat', 'Message in the chat'), knopf: L('Einschalten', 'Switch on') },
      d.push && { id: 'glocke', name: L('Dieses Gerät', 'This device'), an: d.pushAn, aus: 'kaeufer-push-aus', fehlt: !pushMoeglich, stand: d.pushAn ? L('Eingeschaltet', 'Switched on') : pushMoeglich ? L('Mitteilung vom Browser', 'Browser notification') : L('In diesem Browser nicht möglich', 'Not available in this browser'), knopf: L('Einschalten', 'Switch on') },
      (d.mailMoeglich || d.mailWeg || d.test) && { id: 'mail', name: 'E-Mail', fertig: d.mailWeg, fehlt: !d.mailMoeglich, stand: d.mailWeg ? L('Angefordert, sieh auch im Spam nach', 'Requested, check your spam folder too') : d.mailMoeglich ? L('Einmalige Bestätigung', 'One confirmation') : L('Noch nicht eingerichtet', 'Not set up yet'), knopf: L('Eintragen', 'Enter') },
    ].filter(Boolean);
  }
  const zeile = (w) => `<li class="${w.an || w.fertig ? 'an' : ''}"><span class="wegbild ${w.id}">${k.icon(w.id)}</span><span class="was"><b>${w.name}</b><small>${w.stand}</small></span>
    ${w.an ? `<button type="button" class="knopf hell" data-tun="${w.aus}" aria-label="${w.name}: ${L('ausschalten', 'switch off')}">${L('Ausschalten', 'Switch off')}</button>` : w.fehlt || w.fertig ? '' : `<button type="button" class="knopf" data-tun="weg" data-weg="${w.id}" aria-label="${w.name}: ${w.knopf}">${w.knopf}</button>`}
    <button type="button" class="info" data-tun="weg" data-weg="${w.id}" aria-label="${w.name}: ${L('Infos und Datenschutz', 'details and privacy')}">i</button></li>`;

  const TEXTE = {
    telegram: () => `<p>${L('Freiwillig: Wenn du verbindest, speichern wir deine Chat-Kennung bis zu zwei Tage und schicken dir den Status über Telegram. Du kannst dort auch melden, dass du später kommst. Telegram kann Daten auch in Länder außerhalb der EU weitergeben, zum Beispiel nach Dubai. Dort gibt es möglicherweise keine unabhängige Datenschutzaufsicht, Behörden können leichter zugreifen und deine Rechte sind schwerer durchzusetzen. Mit deinem Klick willigst du in beides ein. Du kannst das jederzeit mit /stop im Chat oder hier widerrufen.', 'Optional: if you connect, we store your chat ID for up to two days and send you the status via Telegram. You can also use it to say that you are running late. Telegram may also pass data to countries outside the EU, for example Dubai. There may be no independent data protection authority there, public authorities may access data more easily, and your rights are harder to enforce. By clicking you consent to both. You can withdraw at any time by sending /stop in the chat or here.')}${datenschutz()}</p>`,
    glocke: () => pushMoeglich ? `<p>${L('Freiwillig: Dein Gerät meldet sich, auch wenn diese Seite geschlossen ist. Dafür richtet dein Browser ein kleines Hintergrundprogramm ein, und wir speichern bis zu zwei Tage seine Zustelladresse. Die Nachricht läuft verschlüsselt über den Dienst des Browser-Herstellers, zum Beispiel Google, Apple, Mozilla oder Microsoft. Er kann Daten wie die Zustelladresse und den Zeitpunkt in den USA verarbeiten. Dort können Behörden leichter darauf zugreifen und deine Rechte sind schwerer durchzusetzen. Mit deinem Klick willigst du in all das ein. Ausschalten kannst du es jederzeit hier.', 'Optional: your device alerts you even when this page is closed. For this, your browser sets up a small background program and we store its delivery address for up to two days. The message travels encrypted through the browser maker’s service, for example Google, Apple, Mozilla or Microsoft. It may process data such as the delivery address and the time in the USA. Public authorities there may access it more easily, and your rights are harder to enforce. By clicking you consent to all of this. You can switch it off here at any time.')}${datenschutz()}</p>` : `<p>${L('Dieser Browser kann das nicht. Auf dem iPhone geht es nur, wenn du die Seite zum Home-Bildschirm hinzufügst und dort öffnest.', 'This browser cannot do that. On an iPhone it only works if you add the site to your home screen and open it there.')}</p>`,
    mail: () => `<p>${L('Du bekommst genau eine E-Mail mit Nummer, Name oder Kürzel, Bestellung und Link. Prüfe die Adresse: Wer die E-Mail bekommt, sieht über den Link deine Bestellung. Den Versand übernimmt Resend in den USA und speichert die E-Mail 30 Tage. Wir löschen die Adresse nach dem Versand, spätestens nach einer Stunde. Mit dem Absenden willigst du darin ein.', 'You will get exactly one email with your number, name or nickname, order and link. Check the address: anyone who gets the email can see your order through the link. It is sent by Resend in the USA, which keeps the email for 30 days. We delete the address after sending, at the latest after one hour. By sending this form you consent to this.')}${datenschutz()}</p>`,
  };
  function fensterInhalt(w) {
    const knopf = (tun, text) => `<p><button type="button" class="knopf" data-tun="${tun}">${text}</button></p>`;
    if (w.id === 'telegram' && link && !w.an) return `<p>${L('Tippe in Telegram auf „Starten“. Der Link gilt 15 Minuten.', 'Tap “Start” in Telegram. The link is valid for 15 minutes.')}</p><p><a class="knopf" href="https://t.me/${esc(d.bot)}?start=${esc(link)}" target="_blank" rel="noopener">${k.icon('telegram')}${L('Telegram öffnen', 'Open Telegram')}</a></p>`;
    const text = TEXTE[w.id]();
    if (w.an || w.fehlt || w.fertig) return `<p><b>${w.stand}</b></p>${text}`;
    if (w.id === 'telegram') return text + knopf('kaeufer-tg', L('Einwilligen und verbinden', 'Agree and connect'));
    if (w.id === 'glocke') return text + knopf('kaeufer-push', L('Einwilligen und einschalten', 'Agree and switch on'));
    return `<form class="formular" id="kaeufer-mail"><label>${L('E-Mail-Adresse (freiwillig)', 'Email address (optional)')}<input type="email" name="mail" maxlength="200" autocomplete="email" required></label>${text}<button class="knopf">${L('Bestätigung schicken', 'Send confirmation')}</button></form>`;
  }
  const fenster = () => app.querySelector('#weg-fenster');
  function oeffneFenster(id) {
    const w = wege().find((x) => x.id === id);
    const f = fenster();
    f.dataset.weg = id;
    f.innerHTML = `<div><h2 tabindex="-1" autofocus><span class="wegbild ${id}">${k.icon(id)}</span>${w.name}</h2>${fensterInhalt(w)}<p class="meldung" role="status"></p><p><button type="button" class="textknopf" data-tun="weg-zu">${L('Schließen', 'Close')}</button></p></div>`;
    if (!f.open) f.showModal();
    f.scrollTop = 0;
    f.querySelector('#kaeufer-mail')?.addEventListener('submit', (e) => tue(async () => {
      const r = await rufe('kaeufer_mail', { p_code: code, p_mail: new FormData(e.target).get('mail').trim(), p_sprache: sprache });
      return r === 'ok' ? L('Die E-Mail ist unterwegs', 'The email is on its way') : r === 'falsch' ? L('Bitte prüfe die Adresse', 'Please check the address')
        : r === 'schon' ? L('Die E-Mail wurde schon angefordert', 'The email was already requested') : L('Heute können wir keine weiteren E-Mails schicken', 'We cannot send any more emails today');
    }));
  }

  function male() {
    const frisch = d.teile.every((t) => t.status === 'offen' && !t.stufe);
    const cent = summe(d.teile.flatMap((t) => t.gerichte));
    ort().innerHTML = `${frisch ? `<h2>${L('Danke, deine Bestellung ist angekommen', 'Thank you, we have received your order')}</h2>` : ''}<p class="nummer"><small>${L('Deine Nummer', 'Your number')}</small> <b>${esc(d.nummer)}</b>${d.name ? ` ${esc(d.name)}` : ''}</p>
      ${d.test ? `<p class="achtung">${L('Das ist eine Testbestellung mit erfundenen Angaben.', 'This is a test order with made-up details.')}</p>` : ''}
      <p>${L('Nenne diese Nummer am Stand. Diese Seite aktualisiert sich von selbst, du findest sie jederzeit über denselben Link.', 'Give this number at the stall. This page updates itself, and you can return to it with the same link at any time.')}</p>
      <p class="taten"><button type="button" class="knopf hell" data-tun="bestellung-kalender">${L('In den Kalender', 'Add to calendar')}</button><button type="button" class="knopf hell" data-tun="bestellung-teilen">${L('Link teilen', 'Share link')}</button></p>
      <p class="klein">${L('Wer den Link hat, sieht deine Bestellung.', 'Anyone who has the link can see your order.')}</p>
      <p class="klein stand-zeit"></p>
      <ul class="auftraege">${d.teile.map(teil).join('')}</ul>
      ${d.teile.length > 1 && cent !== null ? `<p class="gesamt"><b>${L('Zusammen', 'Total')}: ${euro(cent)}</b><br>${L('Du zahlst an jedem Stand einzeln.', 'You pay at each stall separately.')}</p>` : ''}
      <p class="klein">${L('Du möchtest etwas ändern oder kannst nicht kommen? Sag bitte direkt am Stand Bescheid.', 'Want to change something or cannot make it? Please tell the stall directly.')}</p>
      <h2>${L('Bescheid bekommen', 'Get notified')}</h2><p>${L('Freiwillig: wenn ein Stand annimmt, dein Essen fertig ist oder es ein Problem gibt.', 'Optional: when a stall accepts, your food is ready or there is a problem.')}</p>
      <ul class="wege">${wege().map(zeile).join('')}</ul><p class="meldung" role="status"></p>`;
  }

  // Hat es geklappt, geht das Fenster zu. Sonst bleibt es mit der Meldung offen.
  async function tue(was) {
    const f = fenster(), weg = f?.open ? f.dataset.weg : null;
    const knoepfe = weg ? [...f.querySelectorAll('.knopf')] : [];
    for (const b of knoepfe) b.disabled = true;
    try {
      const t = await was();
      await auffrischen(false);
      if (weg && f.open) {
        const w = wege().find((x) => x.id === weg);
        if (w?.an || w?.fertig) f.close(); else if (weg === 'telegram' && link) oeffneFenster(weg);
      }
      if (ort()) { const z = ort().querySelector('.stand-zeit')?.textContent; male(); if (z) ort().querySelector('.stand-zeit').textContent = z; melde(t ?? ''); }
    } catch { melde(L('Das hat nicht geklappt. Bitte noch einmal versuchen.', 'That did not work. Please try again.')); }
    for (const b of knoepfe) b.disabled = false;
  }
  async function einschalten() {
    if (await Notification.requestPermission() !== 'granted') return L('Dein Browser erlaubt keine Mitteilungen. Du kannst das in seinen Einstellungen ändern.', 'Your browser does not allow notifications. You can change this in its settings.');
    const reg = await navigator.serviceWorker.register(`${WURZEL}push.js`, { scope: ORT });
    for (let i = 0; !reg.active && i < 50; i++) await new Promise((r) => { setTimeout(r, 100); });
    let a;
    try {
      a = await reg.pushManager.getSubscription() ?? await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(d.push) });
    } catch { return L('Der Push-Dienst deines Browsers ist aus. In Brave: Einstellungen, Datenschutz und Sicherheit, „Google-Dienste für Push-Nachrichten verwenden“.', 'Your browser’s push service is off. In Brave: Settings, Privacy and security, “Use Google services for push messaging”.'); }
    const { endpoint, keys } = a.toJSON();
    if (!await rufe('kaeufer_push', { p_code: code, p_ziel: endpoint, p_schluessel: keys, p_sprache: sprache })) return L('Dein Browser nutzt einen Zustelldienst, den wir nicht kennen.', 'Your browser uses a delivery service we do not know.');
    abo = a;
    return L('Mitteilungen sind an', 'Notifications are on');
  }

  const aktionen = {
    'bestellung-kalender': kalender,
    'bestellung-teilen': () => k.teile(L('Meine Bestellung', 'My order'), `${L('Bestellung Nr.', 'Order no.')} ${d.nummer}`, k.adresse(`#/bestellung/${code}`)),
    weg: ({ weg }) => oeffneFenster(weg),
    'weg-zu': () => fenster().close(),
    'kaeufer-tg': () => tue(async () => { link = await rufe('kaeufer_telegram', { p_code: code }); if (!link) return L('Bitte in 15 Minuten noch einmal versuchen', 'Please try again in 15 minutes'); }),
    'kaeufer-tg-aus': () => tue(async () => { await rufe('kaeufer_aus', { p_code: code, p_kanal: 'telegram' }); return L('Telegram ist aus', 'Telegram is off'); }),
    'kaeufer-push': () => tue(einschalten),
    'kaeufer-push-aus': () => tue(async () => { await rufe('kaeufer_aus', { p_code: code, p_kanal: 'push', p_ziel: abo.endpoint }); await abmelden(); return L('Mitteilungen sind aus', 'Notifications are off'); }),
  };
  return { seite, aktionen };
}
