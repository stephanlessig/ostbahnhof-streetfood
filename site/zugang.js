// Stand-Zugang: Stände ändern Preise, Tagesgericht und „heute geschlossen“ selbst.
import { DEMO_ID } from './demo.js';
import { baueKanaele } from './kanaele.js';
import { berlinTag, leseCent, PREIS_HOECHSTENS, zettelKey } from './modell.js';
import { rufe } from './server.js';
import { L } from './sprache.js';

const uhrzeit = (t) => new Date(t).toLocaleTimeString('de-DE', { timeZone: 'Europe/Berlin', hour: '2-digit', minute: '2-digit' });
const alsEingabe = (cent) => cent == null ? '' : (cent / 100).toFixed(2).replace('.', L(',', '.'));

export function baueZugang(k) {
  const { app, esc, speicher } = k;
  let code = speicher.lies('stand');
  let ungespeichert = false;
  const kanaele = baueKanaele(k);
  addEventListener('beforeunload', (e) => { if (ungespeichert && location.hash.startsWith('#/zugang')) e.preventDefault(); });

  async function seite(ausLink) {
    ungespeichert = false;
    if (ausLink) {
      // Der Code soll nicht in Adresszeile und Verlauf stehen bleiben.
      history.replaceState(null, '', '#/zugang');
      await anmelden(ausLink, true);
      return;
    }
    if (code) await anmelden(code, null); else formular();
  }

  function formular(fehler = '') {
    app.innerHTML = `${k.kopf(L('Stand-Zugang', 'Stall login'), L('Für alle, die hier kochen', 'For everyone who cooks here'))}${k.nav(null)}
      <main class="breite schmal"><p class="vorspann">${L('Preise, Tagesgericht und „heute geschlossen“ selbst ändern, direkt am Handy.', 'Change prices, the dish of the day and “closed today” yourself, right on your phone.')}</p>
        <form id="anmelden" class="formular"><label>${L('Zugangscode', 'Access code')}<input name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" required></label>
          <label class="merken"><input type="checkbox" name="merken" checked> <span>${L('Auf diesem Gerät angemeldet bleiben', 'Stay logged in on this device')}</span></label>
          <button class="knopf">${L('Anmelden', 'Log in')}</button><p class="meldung" role="alert">${fehler}</p></form>
        ${k.zugang().demo ? `<h2>${L('Erst ausprobieren', 'Try it first')}</h2><p>${L('Der Demo-Stand ist erfunden. Alles lässt sich ändern, nach 24 Stunden setzt er sich zurück.', 'The demo stall is made up. Change anything you like, it resets after 24 hours.')}</p><p><button type="button" class="knopf hell" data-tun="demo">${L('Demo öffnen', 'Open demo')}</button></p><p><a href="#/bestellen">${L('So bestellen Gäste: Testbestellung aufgeben', 'How guests order: place a test order')}</a></p>` : ''}
      </main>${k.fuss()}`;
    app.querySelector('#anmelden').addEventListener('submit', (e) => {
      const f = new FormData(e.target);
      anmelden(f.get('code').trim().toUpperCase(), f.has('merken'));
    });
  }

  // merken: true/false nach einer Anmeldung, null bei einem schon gemerkten Code.
  async function anmelden(neu, merken) {
    let r;
    try { r = await rufe('stand_laden', { p_code: neu }); } catch {
      if (location.hash.startsWith('#/zugang')) formular(L('Keine Verbindung. Bitte später noch einmal versuchen.', 'No connection. Please try again later.'));
      return;
    }
    if (!location.hash.startsWith('#/zugang')) return;
    const s = r && k.standVon(r.stand);
    if (!s) {
      code = null;
      speicher.setze('stand', null);
      formular(L('Dieser Code stimmt nicht.', 'That code is not correct.'));
      return;
    }
    code = neu;
    if (merken !== null) speicher.setze('stand', merken ? neu : null);
    k.setzeLive(r.stand, r.daten && { daten: r.daten, geaendert: r.geaendert });
    maske(k.standVon(r.stand));
  }

  function maske(s) {
    const roh = s.live?.roh ?? { preise: {}, heute: { zu: false, hinweis: '', tagesgericht: null, aus: [] } };
    const h = roh.heute;
    const zeile = (g) => {
      const preise = g.preise.length ? g.preise : [{ name: null, variante: null, cent: null, grundCent: null }];
      return `<li><div class="was">${esc(g.original ?? g.name)}</div>
        <div class="eingaben">${preise.map((p) => `<label>${p.variante ? `<small>${esc(p.variante)}</small>` : ''}<span class="euro"><input inputmode="decimal" name="preis" data-key="${esc(zettelKey(g, p))}" data-grund="${p.grundCent ?? ''}" data-live="${p.live ? 1 : ''}" value="${alsEingabe(p.cent)}" aria-label="${esc(`${L('Preis', 'Price')} ${g.original ?? g.name} ${p.variante ?? ''}`)}"> €</span></label>`).join('')}</div>
        <label class="chip"><input type="checkbox" name="aus" value="${esc(g.id)}" ${g.aus ? 'checked' : ''}><span>${L('Ausverkauft', 'Sold out')}</span></label></li>`;
    };
    app.innerHTML = `${k.kopf(esc(s.anzeigename), L('Stand-Zugang', 'Stall login'))}${k.nav(null)}
      <main class="breite schmal"><form id="stand" novalidate>
        ${s.id === DEMO_ID ? `<p class="achtung">${L('Das ist der Demo-Stand. Ändere etwas, speichere und sieh dir das Ergebnis an.', 'This is the demo stall. Change something, save it and look at the result.')}</p>` : ''}
        ${Date.parse(roh.pauseBis) > Date.now() ? `<p class="achtung">${L(`Pause bis ${uhrzeit(roh.pauseBis)} Uhr, bis dahin kommen keine neuen Bestellungen. Im Telegram-Chat mit /pause beenden.`, `Paused until ${uhrzeit(roh.pauseBis)}, no new orders until then. End it with /pause in the Telegram chat.`)}</p>` : ''}
        <h2>${L('Heute', 'Today')}</h2><p class="klein">${L('Gilt nur heute und verschwindet um Mitternacht von selbst.', 'Applies today only and disappears at midnight.')}</p>
        <div class="formular">
          <label class="chip gross-chip"><input type="checkbox" name="zu" ${h.zu ? 'checked' : ''}><span>${L('Heute geschlossen', 'Closed today')}</span></label>
          <div class="zweier"><label>${L('Tagesgericht', 'Dish of the day')}<input name="tg" maxlength="80" value="${esc(h.tagesgericht?.name)}"></label>
            <label>${L('Preis', 'Price')}<span class="euro"><input inputmode="decimal" name="tgpreis" value="${alsEingabe(h.tagesgericht?.cent)}"> €</span></label></div>
          <label>${L('Hinweis für Gäste', 'Note for guests')}<input name="hinweis" maxlength="200" value="${esc(h.hinweis)}" placeholder="${L('zum Beispiel: Heute nur bis 15 Uhr', 'for example: Open until 3 pm today')}"></label>
        </div>
        <h2>${L('Preise', 'Prices')}</h2>
        ${s.kategorien.length ? `<p class="klein">${L('Preise gelten, bis du sie wieder änderst. „Ausverkauft“ gilt nur heute.', 'Prices stay until you change them again. “Sold out” applies today only.')}</p>
        ${s.kategorien.map((x) => `<h3>${esc(x.name)}</h3><ul class="preisliste">${x.gerichte.map(zeile).join('')}</ul>`).join('')}
        <label class="merken"><input type="checkbox" name="stimmt"> <span>${L('Ich habe alle Preise geprüft, sie stimmen so', 'I have checked all prices and they are correct')}</span></label>`
        : `<p>${L('Für deinen Stand gibt es hier noch keine Speisekarte. Schick uns gern ein Foto deiner Tafel.', 'There is no menu for your stall here yet. Feel free to send us a photo of your board.')}</p>`}
        <div class="speichern"><button class="knopf">${L('Speichern', 'Save')}</button><a class="knopf hell" href="#/stand/${esc(s.id)}">${L('So sehen es Gäste', 'What guests see')}</a><span class="meldung" role="status"></span></div>
      </form>
      <section id="kanaele"></section>
      <p class="taten">${s.id === DEMO_ID ? `<button type="button" class="textknopf" data-tun="demo-leeren">${L('Demo zurücksetzen', 'Reset demo')}</button>` : ''}<button type="button" class="textknopf" data-tun="stand-abmelden">${L('Abmelden', 'Log out')}</button></p>
      </main>${k.fuss()}`;
    const form = app.querySelector('#stand');
    form.addEventListener('input', () => { ungespeichert = true; form.querySelector('.meldung').textContent = L('Noch nicht gespeichert', 'Not saved yet'); });
    form.addEventListener('submit', () => speichere(form, s));
    kanaele.oeffne(code, s);
    // Damit „ausverkauft“ auch im Telegram-Bot geht, kennt er die Gerichte so, wie sie am Stand heißen.
    rufe('stand_menue', { p_code: code, p_menue: s.kategorien.flatMap((x) => x.gerichte).map((g) => ({ id: g.id, name: g.original ?? g.name })) }).catch(() => {});
  }

  function lies(form) {
    const falsch = [];
    const preis = (feld) => {
      const cent = feld.value.trim() ? leseCent(feld.value) : null;
      const schlecht = Boolean(feld.value.trim()) && (cent == null || cent > PREIS_HOECHSTENS);
      feld.toggleAttribute('aria-invalid', schlecht);
      if (schlecht) { feld.setAttribute('aria-invalid', 'true'); falsch.push(feld); }
      return cent;
    };
    const preise = {};
    for (const feld of form.querySelectorAll('[name=preis]')) {
      const cent = preis(feld);
      // Unveränderte Preise aus der Recherche gelten erst als bestätigt, wenn der Stand es sagt.
      if (cent != null && (form.elements.stimmt?.checked || feld.dataset.live || String(cent) !== feld.dataset.grund)) preise[feld.dataset.key] = cent;
    }
    const name = form.elements.tg.value.trim();
    const cent = preis(form.elements.tgpreis);
    return { falsch, daten: { preise, heute: {
      tag: berlinTag(), zu: form.elements.zu.checked, hinweis: form.elements.hinweis.value.trim(),
      tagesgericht: name ? { name, cent } : null, aus: [...form.querySelectorAll('[name=aus]:checked')].map((x) => x.value),
    } } };
  }

  async function speichere(form, s) {
    const meldung = form.querySelector('.meldung');
    const knopf = form.querySelector('.speichern button');
    const { falsch, daten } = lies(form);
    if (falsch.length) {
      meldung.textContent = L('Bitte den markierten Preis prüfen, zum Beispiel 8,50', 'Please check the marked price, for example 8.50');
      falsch[0].focus();
      return;
    }
    knopf.disabled = true;
    try {
      const zeit = await rufe('stand_speichern', { p_code: code, p_daten: daten });
      if (!zeit) throw new Error('abgelehnt');
      ungespeichert = false;
      k.setzeLive(s.id, { daten, geaendert: zeit });
      for (const feld of form.querySelectorAll('[name=preis]')) feld.dataset.live = Object.hasOwn(daten.preise, feld.dataset.key) ? 1 : '';
      meldung.textContent = L('Gespeichert, für Gäste sichtbar', 'Saved and visible to guests');
    } catch { meldung.textContent = L('Nicht gespeichert. Bitte noch einmal versuchen.', 'Not saved. Please try again.'); }
    knopf.disabled = false;
  }

  const aktionen = {
    ...kanaele.aktionen,
    demo: () => anmelden(k.zugang().demo, false),
    async 'demo-leeren'() {
      try { await rufe('stand_speichern', { p_code: code, p_daten: {} }); await anmelden(code, null); } catch { k.hinweis(L('Keine Verbindung', 'No connection')); }
    },
    'stand-abmelden'() { code = null; ungespeichert = false; speicher.setze('stand', null); formular(); },
  };
  return { seite, aktionen };
}
