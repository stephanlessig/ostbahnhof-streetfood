// Statusseite für Käufer: Nummer, Stand der Bestellung je Stand und Mitteilungen per Telegram oder Browser.
import { rufe } from './server.js';
import { euro, L, sprache } from './sprache.js';

const ORT = './mitteilung/';
const pushMoeglich = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const bytes = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

export function baueBestellung(k) {
  const { app, esc, datenschutz } = k;
  let code, d, abo, link, takt;

  const ort = () => app.querySelector('#bestellung');
  const melde = (t) => { const m = ort()?.querySelector('.meldung'); if (m) m.textContent = t; };
  const aboHolen = async () => pushMoeglich ? await (await navigator.serviceWorker.getRegistration(ORT))?.pushManager.getSubscription() : null;

  // Entfernt Zustelladresse und Hintergrundprogramm von diesem Gerät.
  async function abmelden() {
    await abo?.unsubscribe();
    await (await navigator.serviceWorker.getRegistration(ORT))?.unregister();
    abo = null;
  }

  async function seite(c) {
    code = c; d = null; link = null;
    clearInterval(takt);
    app.innerHTML = `${k.kopf(L('Deine Bestellung', 'Your order'), '')}${k.nav(null)}<main class="breite schmal" id="bestellung"><p>${L('Lädt …', 'Loading …')}</p></main>${k.fuss()}`;
    abo = await aboHolen().catch(() => null);
    await auffrischen(true);
    takt = setInterval(() => {
      if (!ort()) clearInterval(takt); else if (!document.hidden) auffrischen(false);
    }, 10_000);
  }

  async function auffrischen(erstes) {
    const gefragt = code;
    let neu;
    try { neu = await rufe('bestellung', { p_code: code, p_ziel: abo?.endpoint ?? null }); } catch {
      if (erstes && ort()) ort().innerHTML = `<p>${L('Gerade nicht erreichbar. Bitte lade die Seite neu.', 'Not available right now. Please reload the page.')}</p>`;
      return;
    }
    if (!ort() || gefragt !== code) return;
    if (!neu) {
      clearInterval(takt);
      if (abo) rufe('kaeufer_push_an', { p_ziel: abo.endpoint }).then((an) => an === false && abmelden()).catch(() => {});
      ort().innerHTML = `<p>${L('Diese Bestellung gibt es nicht. Bestellungen werden nach zwei Tagen gelöscht.', 'This order does not exist. Orders are deleted after two days.')}</p>`;
      return;
    }
    if (neu.telegram && !d?.telegram) link = null;
    const anders = JSON.stringify(neu) !== JSON.stringify(d);
    d = neu;
    if (anders) male();
  }

  const stufe = (t) => t.stufe === 'abgeholt' ? L('Abgeholt', 'Picked up') : t.stufe === 'nicht_da' ? L('Nicht abgeholt', 'Not picked up')
    : t.status === 'problem' ? L('Es gibt ein Problem, bitte frag am Stand nach', 'There is a problem, please ask at the stall')
      : t.stufe === 'fertig' ? L('Fertig, du kannst es abholen', 'Ready, you can pick it up')
        : t.status === 'angenommen' ? L('Angenommen, wird zubereitet', 'Accepted, being prepared') : L('Wartet auf den Stand', 'Waiting for the stall');
  const summe = (g) => g.some((x) => x.cent == null) ? null : g.reduce((n, x) => n + x.anzahl * x.cent, 0);

  function teil(t) {
    const s = k.standVon(t.stand);
    const cent = summe(t.gerichte);
    return `<li class="${t.stufe === 'fertig' ? 'fertig' : ''}"><h2>${esc(s?.anzeigename ?? t.stand_name ?? t.stand)}</h2><p><b>${stufe(t)}</b></p>
      <p>${L(`Abholung um ${esc(t.abholung)} Uhr`, `Pick-up at ${esc(t.abholung)}`)}</p>
      <p class="klein">${t.gerichte.map((g) => `${esc(g.anzahl)} × ${esc(g.name)}${g.cent == null ? '' : ` ${euro(g.anzahl * g.cent)}`}`).join('<br>')}${cent === null ? '' : `<br>${L('Am Stand zu zahlen', 'To pay at the stall')}: ${euro(cent)}`}</p></li>`;
  }

  function telegram() {
    if (!d.bot) return '';
    if (d.telegram) return `<h3>Telegram</h3><p>${L('Du bekommst Nachrichten per Telegram.', 'You will get messages via Telegram.')}</p><p class="taten"><button type="button" class="textknopf" data-tun="kaeufer-tg-aus">${L('Ausschalten', 'Switch off')}</button></p>`;
    if (link) return `<h3>Telegram</h3><p><a class="knopf" href="https://t.me/${esc(d.bot)}?start=${esc(link)}" target="_blank" rel="noopener">${L('Telegram öffnen', 'Open Telegram')}</a></p><p class="klein">${L('In Telegram auf „Starten“ tippen. Der Link gilt 15 Minuten.', 'Tap “Start” in Telegram. The link is valid for 15 minutes.')}</p>`;
    return `<h3>Telegram</h3><p class="klein">${L('Freiwillig: Wenn du verbindest, speichern wir deine Chat-Kennung bis zu zwei Tage und schicken dir den Status über Telegram. Telegram kann Daten auch in Länder außerhalb der EU weitergeben, zum Beispiel nach Dubai. Dort gibt es möglicherweise keine unabhängige Datenschutzaufsicht, Behörden können leichter zugreifen und deine Rechte sind schwerer durchzusetzen. Mit deinem Klick willigst du in beides ein. Du kannst das jederzeit mit /stop im Chat oder hier widerrufen.', 'Optional: if you connect, we store your chat ID for up to two days and send you the status via Telegram. Telegram may also pass data to countries outside the EU, for example Dubai. There may be no independent data protection authority there, public authorities may access data more easily, and your rights are harder to enforce. By clicking you consent to both. You can withdraw at any time by sending /stop in the chat or here.')}${datenschutz()}</p>
      <p><button type="button" class="knopf hell" data-tun="kaeufer-tg">${L('Einwilligen und verbinden', 'Agree and connect')}</button></p>`;
  }

  function browser() {
    if (!d.push) return '';
    const kopf = `<h3>${L('Mitteilung auf diesem Gerät', 'Notification on this device')}</h3>`;
    if (!pushMoeglich) return `${kopf}<p class="klein">${L('Dieser Browser kann das nicht. Auf dem iPhone geht es nur, wenn du die Seite zum Home-Bildschirm hinzufügst und dort öffnest.', 'This browser cannot do that. On an iPhone it only works if you add the site to your home screen and open it there.')}</p>`;
    if (d.pushAn) return `${kopf}<p>${L('Eingeschaltet. Du kannst die Seite schließen.', 'Switched on. You can close this page.')}</p><p class="taten"><button type="button" class="textknopf" data-tun="kaeufer-push-aus">${L('Ausschalten', 'Switch off')}</button></p>`;
    return `${kopf}<p class="klein">${L('Freiwillig: Dein Gerät meldet sich, auch wenn diese Seite geschlossen ist. Dafür richtet dein Browser ein kleines Hintergrundprogramm ein, und wir speichern bis zu zwei Tage seine Zustelladresse. Die Nachricht läuft verschlüsselt über den Dienst des Browser-Herstellers, zum Beispiel Google, Apple, Mozilla oder Microsoft. Er kann Daten wie die Zustelladresse und den Zeitpunkt in den USA verarbeiten. Dort können Behörden leichter darauf zugreifen und deine Rechte sind schwerer durchzusetzen. Mit deinem Klick willigst du in all das ein. Ausschalten kannst du es jederzeit hier.', 'Optional: your device alerts you even when this page is closed. For this, your browser sets up a small background program and we store its delivery address for up to two days. The message travels encrypted through the browser maker’s service, for example Google, Apple, Mozilla or Microsoft. It may process data such as the delivery address and the time in the USA. Public authorities there may access it more easily, and your rights are harder to enforce. By clicking you consent to all of this. You can switch it off here at any time.')}${datenschutz()}</p>
      <p><button type="button" class="knopf hell" data-tun="kaeufer-push">${L('Einwilligen und einschalten', 'Agree and switch on')}</button></p>`;
  }

  function male() {
    ort().innerHTML = `<p class="nummer"><small>${L('Deine Nummer', 'Your number')}</small> <b>${esc(d.nummer)}</b>${d.name ? ` ${esc(d.name)}` : ''}</p>
      ${d.test ? `<p class="achtung">${L('Das ist eine Testbestellung mit erfundenen Angaben.', 'This is a test order with made-up details.')}</p>` : ''}
      <p>${L('Nenne diese Nummer am Stand. Diese Seite aktualisiert sich von selbst, du findest sie jederzeit über denselben Link.', 'Give this number at the stall. This page updates itself, and you can return to it with the same link at any time.')}</p>
      <ul class="auftraege">${d.teile.map(teil).join('')}</ul>
      <h2>${L('Bescheid bekommen', 'Get notified')}</h2><p>${L('Wir melden uns, wenn ein Stand annimmt, dein Essen fertig ist oder es ein Problem gibt.', 'We will let you know when a stall accepts, your food is ready or there is a problem.')}</p>
      <p class="meldung" role="status"></p>${telegram()}${browser()}`;
  }

  async function tue(was) {
    try { const t = await was(); await auffrischen(false); if (ort()) { male(); melde(t ?? ''); } } catch { melde(L('Das hat nicht geklappt. Bitte noch einmal versuchen.', 'That did not work. Please try again.')); }
  }
  async function einschalten() {
    if (await Notification.requestPermission() !== 'granted') return L('Dein Browser erlaubt keine Mitteilungen. Du kannst das in seinen Einstellungen ändern.', 'Your browser does not allow notifications. You can change this in its settings.');
    const reg = await navigator.serviceWorker.register('push.js', { scope: ORT });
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
    'kaeufer-tg': () => tue(async () => { link = await rufe('kaeufer_telegram', { p_code: code }); if (!link) return L('Bitte in 15 Minuten noch einmal versuchen', 'Please try again in 15 minutes'); }),
    'kaeufer-tg-aus': () => tue(async () => { await rufe('kaeufer_aus', { p_code: code, p_kanal: 'telegram' }); return L('Telegram ist aus', 'Telegram is off'); }),
    'kaeufer-push': () => tue(einschalten),
    'kaeufer-push-aus': () => tue(async () => { await rufe('kaeufer_aus', { p_code: code, p_kanal: 'push', p_ziel: abo.endpoint }); await abmelden(); return L('Mitteilungen sind aus', 'Notifications are off'); }),
  };
  return { seite, aktionen };
}
