// Testversion des Bestellformulars: Warenkorb über die Demo-Stände, Abholzeit und Kürzel. Echte Stände lassen sich hier nicht bestellen.
// Der Warenkorb bleibt nur im Arbeitsspeicher. Nach dem Absenden geht es auf der Statusseite weiter (bestellung.js).
import { abholzeiten, zettel, zettelKey } from './modell.js';
import { rufe } from './server.js';
import { euro, L } from './sprache.js';

const HOECHSTENS = 9;

export function baueBestellen(k) {
  const { app, esc, datenschutz } = k;
  let korb = {}, zeit = {}, name = '', laeuft = false, fehler = '';

  const ort = () => app.querySelector('#bestellen');
  const nimmtAn = (s) => !s.live?.zu && !(Date.parse(s.live?.roh.pauseBis) > Date.now());

  function zaehler(key, text, aus) {
    const n = korb[key] ?? 0;
    const knopf = (tun, zeichen, wort) => `<button type="button" ${n ? '' : 'class="plus" '}data-tun="${tun}" data-posten="${esc(key)}" aria-label="${esc(`${wort}: ${text}`)}" ${tun === 'korb-mehr' && (aus || n >= HOECHSTENS) ? 'disabled' : ''}>${zeichen}</button>`;
    const mehr = knopf('korb-mehr', '+', L('In den Warenkorb', 'Add to basket'));
    return n ? `<span class="zaehler">${knopf('korb-weniger', '−', L('Weniger', 'Fewer'))}<b>${n}</b>${mehr}</span>` : mehr;
  }

  function karte(s) {
    const an = nimmtAn(s);
    return `<section class="bon"><h2>${k.punkt(s)}${esc(s.anzeigename)}</h2>
      ${an ? '' : `<p class="achtung">${L('Dieser Stand nimmt gerade keine Bestellungen an.', 'This stall is not taking orders right now.')}</p>`}
      <ul>${s.kategorien.flatMap((x) => x.gerichte).flatMap((g) => g.preise.map((p) => {
        const text = g.name + (p.name ? `, ${p.name}` : '');
        return `<li><span class="was">${esc(text)}${g.aus ? `<small>${L('Heute ausverkauft', 'Sold out today')}</small>` : g.hinweis ? `<small>${esc(g.hinweis)}</small>` : ''}</span><b class="preis">${euro(p.cent)}</b>${zaehler(zettelKey(g, p), text, !an || g.aus)}</li>`;
      })).join('')}</ul></section>`;
  }

  function kasse(z) {
    if (!z.gruppen.length) return `<p class="klein">${L('Lege etwas in den Warenkorb, gern von beiden Ständen.', 'Add something to your basket, from both stalls if you like.')}</p>`;
    const zeiten = abholzeiten();
    if (!zeiten.length) return `<p class="achtung">${L('Heute gibt es keine Abholzeit mehr. Nach Mitternacht geht es wieder.', 'There are no pick-up times left today. Try again after midnight.')}</p>`;
    for (const g of z.gruppen) if (!zeiten.includes(zeit[g.stand.id])) zeit[g.stand.id] = zeiten[0];
    return `<form class="formular" id="testbestellung">
      ${z.gruppen.map(({ stand: s, posten, summe }) => `<div class="korb"><h3>${esc(s.anzeigename)}</h3>
        <p>${posten.map((p) => `${p.anzahl} × ${esc(p.gericht.name)}${p.variante ? `, ${esc(p.variante)}` : ''}`).join('<br>')}</p><p>${L('Am Stand zu zahlen', 'To pay at the stall')}: <b>${euro(summe)}</b></p>
        <label>${L('Abholung um', 'Pick-up at')}<select name="zeit" data-stand="${esc(s.id)}">${zeiten.map((t) => `<option ${zeit[s.id] === t ? 'selected' : ''}>${t}</option>`).join('')}</select></label></div>`).join('')}
      ${z.gruppen.length > 1 ? `<p><b>${L('Zusammen', 'Total')}: ${euro(z.summe)}</b><br>${L('Du zahlst an jedem Stand einzeln.', 'You pay at each stall separately.')}</p>` : ''}
      <label>${L('Name oder Kürzel (freiwillig)', 'Name or nickname (optional)')}<input name="name" maxlength="30" autocomplete="off" value="${esc(name)}" placeholder="${L('zum Beispiel Blauer Schal', 'for example Blue scarf')}"></label>
      <p class="klein">${L('Bitte keinen vollen Namen. In der Testversion steht dein Kürzel nur auf deiner Statusseite, die Demo-Stände sehen „Testgast“.', 'Please do not use your full name. In this test version your nickname only appears on your status page, the demo stalls see “Testgast” (test guest).')}</p>
      <p class="klein">${L('Wir speichern die Testbestellung zwei Tage, auf Wunsch schicken wir danach eine Bestätigung per E-Mail oder Mitteilungen. Die Demo-Stände können alle ausprobieren, deine Gerichte und die Nummer sind dort also sichtbar, auch über Telegram.', 'We store the test order for two days; afterwards you can ask for a confirmation by email or for notifications. Anyone can try out the demo stalls, so your dishes and number are visible there, including via Telegram.')}${datenschutz()}</p>
      <button class="knopf" ${laeuft ? 'disabled' : ''}>${L('Testbestellung abschicken', 'Send test order')}</button></form>`;
  }

  function male() {
    if (!ort()) return;
    const demos = k.demos();
    const z = zettel({ staende: demos }, korb);
    const fokus = document.activeElement?.dataset ?? {};
    const y = scrollY;
    ort().innerHTML = `<p class="achtung">${L('Testversion: Beide Stände sind erfunden. Es wird nichts gekocht und nichts bezahlt.', 'Test version: both stalls are made up. Nothing is cooked and nothing is paid.')}</p>
      <div class="bons">${demos.map(karte).join('')}</div>
      <h2 class="warenkorb">${L('Dein Warenkorb', 'Your basket')}${z.anzahl ? ` (${z.anzahl})` : ''}</h2><p class="meldung" role="alert">${fehler}</p>${kasse(z)}`;
    scrollTo(0, y);
    if (fokus.posten) {
      const da = [...ort().querySelectorAll('[data-posten]')].filter((b) => b.dataset.posten === fokus.posten && !b.disabled);
      (da.find((b) => b.dataset.tun === fokus.tun) ?? da[0])?.focus({ preventScroll: true });
    }
    const f = ort().querySelector('#testbestellung');
    f?.addEventListener('submit', senden);
    f?.addEventListener('input', (e) => { if (e.target.name === 'name') name = e.target.value; else zeit[e.target.dataset.stand] = e.target.value; });
  }

  function seite() {
    fehler = ''; laeuft = false;
    app.innerHTML = `${k.kopf(L('Bestellen (Test)', 'Order (test)'), L('Von mehreren Ständen in einer Bestellung', 'From several stalls in one order'))}${k.nav(null)}<main class="breite schmal" id="bestellen"></main>${k.fuss()}`;
    male();
  }

  function grund(text = '') {
    const [art, ...rest] = text.split(':');
    const stand = k.standVon(rest.join(':'));
    if (art === 'pause' || art === 'zu') return esc(L(`${stand?.anzeigename ?? 'Ein Stand'} nimmt gerade keine Bestellungen an. Es wurde nichts bestellt.`, `${stand?.anzeigename ?? 'A stall'} is not taking orders right now. Nothing was ordered.`));
    if (art === 'ausverkauft') return L('Ein Gericht ist inzwischen ausverkauft. Es wurde nichts bestellt.', 'A dish has sold out in the meantime. Nothing was ordered.');
    if (art === 'zeit') return L('Diese Abholzeit ist schon zu knapp. Bitte wähle eine spätere.', 'That pick-up time is too soon. Please choose a later one.');
    if (art === 'voll') return L('Gerade gibt es sehr viele Testbestellungen. Bitte versuche es in einer Stunde noch einmal.', 'There are a lot of test orders right now. Please try again in an hour.');
    return L('Das hat nicht geklappt. Bitte versuche es noch einmal.', 'That did not work. Please try again.');
  }

  async function senden() {
    if (laeuft) return;
    laeuft = true; fehler = ''; male();
    const teile = zettel({ staende: k.demos() }, korb).gruppen.map((g) => ({
      stand: g.stand.id, abholung: zeit[g.stand.id], posten: Object.fromEntries(g.posten.map((p) => [p.key, p.anzahl])),
    }));
    let r;
    try { r = await rufe('testbestellung', { p_seite: k.zugang().seite, p_name: name, p_teile: teile }); } catch { r = null; }
    laeuft = false;
    if (r?.code) { korb = {}; zeit = {}; if (ort()) location.hash = `#/bestellung/${r.code}`; return; }
    fehler = grund(r?.fehler);
    if (r?.fehler) await k.holeLive(true);
    male();
    ort()?.querySelector('.meldung').scrollIntoView({ block: 'center' });
  }

  const aendere = (um) => ({ posten }) => {
    const n = Math.min(HOECHSTENS, (korb[posten] ?? 0) + um);
    if (n > 0) korb[posten] = n; else delete korb[posten];
    fehler = '';
    male();
  };
  return { seite, auffrischen: male, aktionen: { 'korb-mehr': aendere(1), 'korb-weniger': aendere(-1) } };
}
