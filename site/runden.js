// Büro-Runde: mehrere Personen sammeln Gerichte über einen gemeinsamen Link.
// k stellt app.js bereit: Zustand und Bausteine der Seite.
import { entsiegle, versiegle, zufallsText } from './krypto.js';
import { rundenListe, zettel } from './modell.js';
import { rufe } from './server.js';
import { euro, L } from './sprache.js';

const ID = 16; // Zeichen der Runden-ID im Link, danach folgt der Schlüssel
const TAG = 86_400_000;

export function baueRunden(k) {
  const { app, esc, speicher } = k;
  let daten = null; // zuletzt geladener Stand der offenen Runde
  let ansicht = 'stand';
  let uhr;

  const meine = () => {
    const alle = speicher.lies('runden', {});
    return Object.fromEntries(Object.entries(alle).filter(([, r]) => r.bis > Date.now()));
  };
  const merke = (id, neu) => {
    const alle = meine();
    if (neu) alle[id] = { ...alle[id], ...neu }; else delete alle[id];
    speicher.setze('runden', Object.keys(alle).length ? alle : null);
  };
  merke(null, null); // abgelaufene Runden auch hier vergessen
  const linkVon = (id, r) => k.adresse(`#/runde/${id}${r.key}`);
  const name = (r) => r.titel || L('Büro-Runde', 'Office round');
  // Nur Name und Mengen übernehmen, alles andere aus fremden Beiträgen fällt weg.
  const sauber = (t) => ({
    name: String(t?.name ?? '').trim().slice(0, 40) || L('Ohne Namen', 'No name'),
    eintraege: Object.fromEntries(Object.entries(t?.eintraege ?? {}).filter(([, n]) => Number.isInteger(n) && n > 0 && n <= 99)),
  });

  /* Starten */

  function start() {
    const liste = Object.entries(meine());
    app.innerHTML = `${k.kopf(L('Büro-Runde', 'Office round'), L('Alle suchen aus, eine Person holt ab', 'Everyone picks, one person collects'))}${k.nav('zettel')}
      <main class="breite schmal">
        ${liste.length ? `<h2>${L('Laufende Runden', 'Current rounds')}</h2><ul class="rundenwahl">${liste.map(([id, r]) => `<li><a href="#/runde/${esc(id + r.key)}">${esc(name(r))}</a></li>`).join('')}</ul>` : ''}
        <h2>${L('Neue Runde starten', 'Start a new round')}</h2>
        <form id="neue-runde" class="formular">
          <label>${L('Name der Runde', 'Name of the round')}<input name="titel" maxlength="40" placeholder="${L('Mittag mit dem Team', 'Lunch with the team')}"></label>
          <label>${L('Eintragen bis (Uhrzeit, freiwillig)', 'Add dishes by (time, optional)')}<input name="zeit" type="time"></label>
          <button class="knopf">${L('Runde starten', 'Start round')}</button>
          <p class="meldung" role="alert"></p>
        </form>
        <ol class="schritte"><li>${L('Runde starten und den Link an die Gruppe schicken.', 'Start a round and send the link to your group.')}</li>
          <li>${L('Alle sammeln Gerichte auf ihrem Merkzettel und tragen sie mit Namen ein.', 'Everyone collects dishes on their shortlist and adds them with their name.')}</li>
          <li>${L('Am Ende gibt es eine Liste je Stand und die Summe je Person.', 'You end up with a list for each stall and a total for each person.')}</li></ol>
        <p class="klein">${L('Die Runde bestellt nichts und bezahlt nichts. Wer den Link hat, sieht alle Namen und Gerichte und kann mitmachen. Ein Kürzel statt des Namens genügt. Die Angaben liegen verschlüsselt auf unserem Server und werden nach drei Tagen gelöscht.', 'The round does not order or pay for anything. Anyone with the link can see all names and dishes and join in, so initials are enough. The details are stored encrypted on our server and deleted after three days.')}</p>
      </main>${k.fuss()}`;
    app.querySelector('#neue-runde').addEventListener('submit', async (e) => {
      const f = new FormData(e.target);
      const knopf = e.target.querySelector('button');
      const meldung = e.target.querySelector('.meldung');
      knopf.disabled = true;
      meldung.textContent = '';
      const id = zufallsText(12);
      const r = { key: zufallsText(16), leiter: zufallsText(18), titel: f.get('titel').trim(), bis: Date.now() + 3 * TAG };
      try {
        if (!await rufe('runde_neu', { p_seite: k.zugang().seite, p_id: id, p_leiter: r.leiter, p_daten: await versiegle(r.key, { titel: r.titel, zeit: f.get('zeit') }) })) throw new Error('abgelehnt');
        merke(id, r);
        speicher.setze('runde', id);
        location.hash = `#/runde/${id}${r.key}`;
      } catch {
        meldung.textContent = L('Die Runde konnte nicht gestartet werden. Bitte später noch einmal versuchen.', 'The round could not be started. Please try again later.');
        knopf.disabled = false;
      }
    });
  }

  /* Mitmachen */

  async function hole(id, key) {
    const r = await rufe('runde', { p_id: id });
    if (!r) return null;
    const kopf = await entsiegle(key, r.daten);
    const teile = (await Promise.all(r.teile.map(async (t) => {
      try { return { teil: t.teil, ...sauber(await entsiegle(key, t.daten)) }; } catch { return null; }
    }))).filter(Boolean);
    return { id, key, zu: r.zu, bis: Date.parse(r.bis), titel: String(kopf.titel ?? '').slice(0, 40), zeit: /^\d\d:\d\d$/.test(kopf.zeit) ? kopf.zeit : '', teile };
  }

  const hier = (id) => location.hash.startsWith(`#/runde/${id}`);
  const ich = () => meine()[daten.id] ?? {};
  const meinTeil = () => daten.teile.find((t) => t.teil === ich().teil);
  const gleich = (a, b) => JSON.stringify(Object.entries(a).sort()) === JSON.stringify(Object.entries(b).sort());

  async function seite(token) {
    clearInterval(uhr);
    if (!token) { start(); return; }
    const id = token.slice(0, ID);
    const key = token.slice(ID);
    daten = null;
    app.innerHTML = `${k.kopf(L('Büro-Runde', 'Office round'), L('Wird geladen …', 'Loading …'))}${k.nav('zettel')}<main class="breite schmal"></main>${k.fuss()}`;
    try {
      const neu = await hole(id, key);
      if (!hier(id)) return;
      if (!neu) { merke(id, null); weg(L('Diese Runde gibt es nicht mehr.', 'This round no longer exists.')); return; }
      daten = neu;
    } catch (e) {
      if (hier(id)) weg(e.name === 'OperationError' || e.name === 'DataError' || e.name === 'InvalidCharacterError' ? L('Dieser Link ist unvollständig. Bitte noch einmal aus der Nachricht kopieren.', 'This link is incomplete. Please copy it from the message again.') : L('Die Runde konnte nicht geladen werden. Bitte Verbindung prüfen und neu laden.', 'The round could not be loaded. Please check your connection and reload.'));
      return;
    }
    merke(id, { key, titel: daten.titel, bis: daten.bis });
    speicher.setze('runde', id);
    zeige();
    uhr = setInterval(() => { if (!hier(id)) clearInterval(uhr); else if (!document.hidden) frische(); }, 12_000);
  }

  function weg(text) {
    speicher.setze('runde', null);
    app.innerHTML = `${k.kopf(L('Büro-Runde', 'Office round'), '')}${k.nav('zettel')}<main class="breite schmal"><p class="leer">${text}</p><p><a class="knopf" href="#/runde">${L('Neue Runde starten', 'Start a new round')}</a></p></main>${k.fuss()}`;
  }

  async function frische() {
    const { id, key, zu } = daten;
    try {
      const neu = await hole(id, key);
      if (!hier(id)) return;
      if (!neu) { merke(id, null); clearInterval(uhr); weg(L('Diese Runde wurde gelöscht.', 'This round has been deleted.')); return; }
      daten = neu;
      if (neu.zu !== zu) zeige(); else { liste(); stand(); }
    } catch { /* beim nächsten Mal */ }
  }

  function zeige() {
    const leitet = Boolean(ich().leiter);
    app.innerHTML = `${k.kopf(esc(name(daten)), daten.zu ? L('Die Liste ist geschlossen', 'The list is closed') : daten.zeit ? L(`Eintragen bis ${daten.zeit} Uhr`, `Add your dishes by ${daten.zeit}`) : L('Büro-Runde', 'Office round'))}${k.nav('zettel')}
      <main class="breite schmal runde">
        <p class="taten"><button type="button" class="knopf" data-tun="runde-teilen">${k.icon('teilen')}${L('Link teilen', 'Share link')}</button>
          ${leitet ? `<button type="button" class="knopf hell" data-tun="runde-zu">${daten.zu ? L('Wieder öffnen', 'Reopen') : L('Liste schließen', 'Close list')}</button><button type="button" class="knopf hell" data-tun="runde-loeschen">${L('Runde löschen', 'Delete round')}</button>` : ''}</p>
        <p class="klein">${L('Wer den Link hat, sieht alle Namen und Gerichte.', 'Anyone with the link can see all names and dishes.')}</p>
        <section id="runde-ich"></section>
        <section id="runde-liste" aria-live="polite"></section>
      </main>${k.fuss()}`;
    eigenes();
    liste();
  }

  function eigenes() {
    const el = app.querySelector('#runde-ich');
    if (!el) return;
    if (daten.zu) { el.innerHTML = ''; return; }
    const z = zettel(k.modell(), k.eintraege());
    const alt = el.querySelector('input')?.value;
    el.innerHTML = `<h2>${L('Deine Gerichte', 'Your dishes')}</h2>
      ${z.gruppen.length ? `<div class="bons">${k.zettelAnsicht(z, false)}</div>` : `<p>${L('Dein Merkzettel ist leer. Such dir etwas aus und komm dann hierher zurück.', 'Your shortlist is empty. Pick something, then come back here.')}</p>`}
      <p class="taten"><a class="knopf ${z.gruppen.length ? 'hell' : ''}" href="#/gerichte">${z.gruppen.length ? L('Weitere Gerichte', 'More dishes') : L('Gerichte aussuchen', 'Pick dishes')}</a></p>
      <form id="eintragen" class="formular" ${z.gruppen.length || meinTeil() ? '' : 'hidden'}>
        <label>${L('Dein Name oder Kürzel', 'Your name or initials')}<input name="name" maxlength="40" autocomplete="given-name" required value="${esc(alt ?? meinTeil()?.name ?? speicher.lies('name', ''))}"></label>
        <p class="taten"><button class="knopf" ${z.gruppen.length ? '' : 'hidden'}></button><button type="button" class="knopf hell" data-tun="runde-raus">${L('Mich austragen', 'Remove me')}</button></p>
        <p class="meldung" role="status"></p>
      </form>`;
    el.querySelector('form').addEventListener('submit', (e) => eintragen(e.target));
    el.querySelector('input').addEventListener('input', stand);
    stand();
  }

  // Zeigt, ob der eigene Merkzettel schon so in der Runde steht.
  function stand() {
    const form = app.querySelector('#eintragen');
    if (!form) return;
    const teil = meinTeil();
    const fertig = teil && gleich(teil.eintraege, bekannt()) && teil.name === form.elements.name.value.trim();
    const knopf = form.querySelector('.knopf');
    knopf.textContent = teil ? L('Änderung eintragen', 'Save changes') : L('In die Runde eintragen', 'Add to the round');
    knopf.disabled = Boolean(fertig);
    form.querySelector('[data-tun]').hidden = !teil;
    form.querySelector('.meldung').textContent = fertig ? L('Steht in der Runde.', 'Added to the round.') : teil ? L('Deine Änderung ist noch nicht eingetragen.', 'Your changes are not saved yet.') : '';
  }

  // Nur Gerichte, die es auf der aktuellen Karte gibt.
  const bekannt = () => Object.fromEntries(zettel(k.modell(), k.eintraege()).gruppen.flatMap((g) => g.posten).map((p) => [p.key, p.anzahl]));

  async function sende(wert) {
    const { id, key } = daten;
    let r = ich();
    if (!r.teil) { merke(id, { teil: zufallsText(12), token: zufallsText(18) }); r = ich(); }
    return rufe('runde_teil', { p_id: id, p_teil: r.teil, p_token: r.token, p_daten: wert && await versiegle(key, wert) });
  }

  async function eintragen(form) {
    const wer = form.elements.name.value.trim();
    if (!wer) { form.elements.name.focus(); return; }
    speicher.setze('name', wer);
    form.querySelector('.knopf').disabled = true;
    let ergebnis = 'fehler';
    try { ergebnis = await sende({ name: wer, eintraege: bekannt() }); } catch { /* Meldung unten */ }
    await frische();
    const meldung = app.querySelector('#eintragen .meldung');
    if (ergebnis !== 'ok' && meldung) {
      meldung.textContent = ergebnis === 'voll' ? L('Diese Runde ist voll, mehr als 60 Personen gehen nicht.', 'This round is full, 60 people is the limit.') : L('Das hat nicht geklappt. Bitte noch einmal versuchen.', 'That did not work. Please try again.');
    }
  }

  function liste() {
    const el = app.querySelector('#runde-liste');
    if (!el) return;
    const z = rundenListe(k.modell(), daten.teile);
    const radio = (wert, text) => `<label class="chip"><input type="radio" name="ansicht" value="${wert}" ${ansicht === wert ? 'checked' : ''}><span>${text}</span></label>`;
    const fokus = el.contains(document.activeElement) ? document.activeElement.value : null;
    const html = daten.teile.length ? `<h2>${L('Alle zusammen', 'Everyone together')}</h2>
      <fieldset class="ansicht"><legend class="klein">${daten.teile.length} ${daten.teile.length === 1 ? L('Person', 'person') : L('Personen', 'people')}</legend>${radio('stand', L('Je Stand', 'By stall'))}${radio('person', L('Je Person', 'By person'))}</fieldset>
      <div class="bons">${ansicht === 'stand' ? jeStand(z) : jePerson()}</div>
      <div class="gesamt"><p>${z.unvollstaendig ? L('Zusammen mindestens', 'Total at least') : L('Zusammen', 'Total')} <b>${euro(z.summe)}</b></p>
        <p class="taten"><button type="button" class="knopf" data-tun="runde-kopieren">${L('Liste teilen', 'Share list')}</button></p>
        <p class="klein">${L('Das ist noch keine Bestellung. Die Preise sind Richtwerte, am Stand können andere gelten.', 'This is not an order yet. Prices are a guide, the stall may charge differently.')}</p></div>`
      : `<h2>${L('Alle zusammen', 'Everyone together')}</h2><p class="leer">${L('Noch hat sich niemand eingetragen.', 'Nobody has added anything yet.')}</p>`;
    if (el.dataset.html === html) return;
    el.dataset.html = html;
    el.innerHTML = html;
    if (fokus) el.querySelector(`[value="${fokus}"]`)?.focus();
  }
  app.addEventListener('change', (e) => { if (e.target.name === 'ansicht') { ansicht = e.target.value; liste(); } });

  const wer = (p) => p.wer.map((w) => w.anzahl > 1 ? `${w.name} (${w.anzahl})` : w.name).join(', ');
  const jeStand = (z) => z.gruppen.map(({ stand: s, posten, summe }) => `<section class="bon"><h2>${k.punkt(s)}<a href="#/stand/${esc(s.id)}">${esc(s.anzeigename)}</a>${k.statusText(s)}</h2>
    <ul>${posten.map((p) => `<li><b>${p.anzahl}×</b><span class="was">${esc(p.gericht.name)}${p.variante ? `<small>${esc(p.variante)}</small>` : ''}${k.original(p.gericht)}<small>${esc(wer(p))}</small></span><b class="preis">${p.cent == null ? L('offen', 'open') : euro(p.cent * p.anzahl)}</b></li>`).join('')}</ul>
    <p class="summe">${k.anrufen(s)}<b>${euro(summe)}</b></p></section>`).join('');

  function jePerson() {
    const leitet = Boolean(ich().leiter);
    return daten.teile.map((t) => {
      const z = zettel(k.modell(), t.eintraege);
      return `<section class="bon"><h2>${esc(t.name)}</h2><ul>${z.gruppen.flatMap((g) => g.posten.map((p) => `<li><b>${p.anzahl}×</b><span class="was">${esc(p.gericht.name)}${p.variante ? `<small>${esc(p.variante)}</small>` : ''}<small>${esc(g.stand.anzeigename)}</small></span><b class="preis">${p.cent == null ? L('offen', 'open') : euro(p.cent * p.anzahl)}</b></li>`)).join('')}</ul>
        <p class="summe">${leitet && t.teil !== ich().teil ? `<button type="button" class="textknopf" data-tun="runde-entfernen" data-teil="${esc(t.teil)}" aria-label="${esc(L(`${t.name} entfernen`, `Remove ${t.name}`))}">${L('Entfernen', 'Remove')}</button>` : '<span></span>'}<b>${euro(z.summe)}</b></p></section>`;
    }).join('');
  }

  function alsText() {
    const z = rundenListe(k.modell(), daten.teile);
    return `${z.gruppen.map(({ stand: s, posten, summe }) => `${s.anzeigename} (${euro(summe)})\n${posten.map((p) => `${p.anzahl}× ${p.gericht.original ?? p.gericht.name}${p.variante ? `, ${p.variante}` : ''}: ${wer(p)}`).join('\n')}`).join('\n\n')}
\n${L('Je Person', 'By person')}\n${daten.teile.map((t) => `${t.name}: ${euro(zettel(k.modell(), t.eintraege).summe)}`).join('\n')}`;
  }

  async function leite(tat, teil = null) {
    let ok = false;
    try { ok = await rufe('runde_leiten', { p_id: daten.id, p_leiter: ich().leiter, p_tat: tat, p_teil: teil }); } catch { /* Meldung unten */ }
    if (!ok) k.hinweis(L('Das hat nicht geklappt. Bitte noch einmal versuchen.', 'That did not work. Please try again.'));
    return ok;
  }

  const aktionen = {
    'runde-teilen': () => k.teile(name(daten), `${name(daten)}: ${L('Such dir etwas vom Streetfood-Markt am Ostbahnhof aus', 'Pick something from the street food market at Ostbahnhof')}${daten.zeit ? L(`, bis ${daten.zeit} Uhr`, `, by ${daten.zeit}`) : ''}.`, linkVon(daten.id, daten)),
    'runde-kopieren': () => k.teile(name(daten), alsText()),
    async 'runde-zu'() { if (await leite(daten.zu ? 'auf' : 'zu')) frische(); },
    async 'runde-entfernen'(d, el) { if (k.sicher(el) && await leite('entfernen', d.teil)) frische(); },
    async 'runde-loeschen'(d, el) {
      if (!k.sicher(el) || !await leite('loeschen')) return;
      clearInterval(uhr);
      merke(daten.id, null);
      weg(L('Die Runde ist gelöscht.', 'The round has been deleted.'));
    },
    async 'runde-raus'() {
      let ok = false;
      try { ok = await sende(null) === 'ok'; } catch { /* Meldung unten */ }
      if (!ok) k.hinweis(L('Das hat nicht geklappt. Bitte noch einmal versuchen.', 'That did not work. Please try again.'));
      await frische();
    },
    'runde-verlassen'() { speicher.setze('runde', null); app.querySelector('.rundenleiste')?.remove(); },
  };

  // Hinweis auf die laufende Runde, solange man Gerichte aussucht.
  function leiste() {
    const id = speicher.lies('runde');
    const r = id && meine()[id];
    if (!r || location.hash.startsWith('#/runde')) return '';
    return `<div class="rundenleiste"><div class="breite"><span>${L('Du sammelst für', 'Picking for')} <b>${esc(name(r))}</b></span><a href="#/runde/${esc(id + r.key)}">${L('Zur Runde', 'To the round')}</a><button type="button" data-tun="runde-verlassen" aria-label="${L('Hinweis ausblenden', 'Hide this note')}">×</button></div></div>`;
  }

  return { seite, leiste, aktionen, zettelGeaendert: () => { if (daten && hier(daten.id)) eigenes(); } };
}
