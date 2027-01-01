// Nur erfundene Stände: Dieses Repository ist öffentlich.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtemp, mkdir, writeFile, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { entschluesseln, saltAus, schluesselAus } from '../site/krypto.js';
import { baueModell, berlinJetzt, entpacke, lageplan, oeffnung, packe, suche, texte, zeitraeume, zettel, zettelKey } from '../site/modell.js';
import { fuelle, html } from '../scripts/recht.mjs';
import { datum, euro, setzeSprache } from '../site/sprache.js';

const stand = (id, extra = {}) => ({
  id, name: id, status: 'aktiv', zugehoerigkeit_markt: 'sicher', kueche: 'Test', beschreibung: '',
  koordinaten: { lat: 52.5, lng: 13.4 }, oeffnungszeiten: null,
  speisekarte: { kategorien: [{ kategorie: 'Süßes', gerichte: [
    { name: 'Käse-Törtchen', preis_eur: 8.7 },
    { name: 'Käse-Törtchen', preis_eur: null },
    { name: 'C.3 Tee', preis_eur: null, varianten_eur: { klein: 1.1, groß: 2.3 } },
  ] }] }, ...extra,
});
const roh = (...staende) => ({ meta: { abgerufen_am: '2026-01-01' }, markt: {}, staende });
const taeglich = (z) => Object.fromEntries(['mo', 'di', 'mi', 'do', 'fr', 'sa', 'so'].map((t) => [t, z]));

test('Gerichte bekommen eindeutige IDs und Cent-Preise', () => {
  const [s] = baueModell(roh(stand('a'))).staende;
  const g = s.kategorien[0].gerichte;
  assert.deepEqual(g.map((x) => x.id), ['a/suesses/kaese-toertchen', 'a/suesses/kaese-toertchen-2', 'a/suesses/c-3-tee']);
  assert.deepEqual(g.map((x) => x.preise.map((p) => p.cent)), [[870], [], [110, 230]]);
});

test('Ungeklärte Stände stehen am Ende', () => {
  const m = baueModell(roh(
    stand('x', { zugehoerigkeit_markt: 'unklar' }), stand('w', { zugehoerigkeit_markt: 'wahrscheinlich nicht mehr vor Ort' }),
    stand('y'), stand('z', { zugehoerigkeit_markt: 'wahrscheinlich (am Rand)' })));
  assert.deepEqual(m.staende.map((s) => [s.nummer, s.id, s.zuPruefen, s.vermutlichWeg]),
    [[1, 'y', false, false], [2, 'z', false, false], [3, 'x', true, false], [4, 'w', true, true]]);
});

test('Öffnungsstatus: offen, später, morgen, nach Mitternacht, Pause', () => {
  const s = (z, extra) => ({ oeffnungszeiten: taeglich(z), ...extra });
  assert.deepEqual(zeitraeume('geschlossen'), []);
  assert.equal(oeffnung(s('11:00-22:00'), { tag: 0, minute: 660 }).text, 'bis 22:00');
  assert.equal(oeffnung(s('11:00-22:00'), { tag: 0, minute: 659 }).text, 'ab 11:00');
  assert.equal(oeffnung(s('11:00-22:00'), { tag: 6, minute: 1320 }).text, 'morgen 11:00');
  assert.equal(oeffnung(s('15:00-24:00'), { tag: 0, minute: 1439 }).text, 'bis 24:00');
  assert.equal(oeffnung(s('18:00-02:00'), { tag: 0, minute: 60 }).text, 'bis 02:00');
  assert.equal(oeffnung(s('00:00-24:00', { pause: true }), { tag: 0, minute: 60 }).art, 'pause');
  assert.equal(oeffnung({ oeffnungszeiten: { mo: '10:00-12:00' } }, { tag: 0, minute: 800 }).text, 'Mo 10:00');
  assert.deepEqual(berlinJetzt(new Date('2026-07-05T22:30:00Z')), { tag: 0, minute: 30 });
});

test('Suche findet Gerichte ohne Rücksicht auf Umlaute und Bindestriche', () => {
  const { staende } = baueModell(roh(stand('a'), stand('b', { speisekarte: { kategorien: [] } })));
  const t = suche(staende, 'KÄSE törtchen');
  assert.deepEqual(t.map((x) => [x.stand.id, x.gerichte.length]), [['a', 2]]);
  assert.equal(suche(staende, ' ').length, 2);
});

test('Ernährung und Beiwerk werden nur aus dem Wortlaut erkannt', () => {
  const karte = (kategorie, name) => stand('a', { speisekarte: { kategorien: [{ kategorie, gerichte: [{ name, preis_eur: 1 }] }] } });
  const g = (k, n) => baueModell(roh(karte(k, n))).staende[0].kategorien[0].gerichte[0];
  assert.deepEqual(['Suppe vegan', 'Vegetarische Suppe', 'Tofu'].map((n) => g('Suppen', n).ernaehrung), ['vegan', 'vegetarisch', null]);
  assert.deepEqual([g('Getränke', 'Cola'), g('Dips', 'Mayo'), g('Suppen', 'Tomate')].map((x) => x.nebenbei), [true, true, false]);
});

test('Merkzettel rechnet über Stände hinweg und lässt sich teilen', () => {
  const m = baueModell(roh(stand('a'), stand('b')));
  const [torte, offen, tee] = m.staende[0].kategorien[0].gerichte;
  const e = { [zettelKey(torte, torte.preise[0])]: 2, [zettelKey(tee, tee.preise[1])]: 1, 'b/suesses/c-3-tee|klein': 1, 'gibt/es/nicht|': 5 };
  const z = zettel(m, e);
  assert.deepEqual([z.anzahl, z.summe, z.gruppen.map((g) => g.summe), z.unvollstaendig], [4, 2080, [1970, 110], false]);
  assert.equal(zettel(m, { [zettelKey(offen)]: 1 }).unvollstaendig, true);
  assert.deepEqual(entpacke(packe(e)), e);
  assert.deepEqual(entpacke(packe({ a: -1, b: 1e9, c: '<b>', d: 3 })), { d: 3 });
  assert.deepEqual(entpacke('%%%'), {});
});

test('Englisch: übersetzte Texte, gleiche IDs und Merkzettel, Suche in beiden Sprachen', (t) => {
  t.after(() => setzeSprache('de'));
  const r = { ...roh(stand('a', { oeffnungszeiten: taeglich('11:00-22:00') })), en: { 'Käse-Törtchen': 'Cheese tart', groß: 'large', Süßes: 'Sweets' } };
  const de = baueModell(r).staende[0];
  assert.equal(euro(550) + datum(' 2026-07-05'), '5,50\u00a0€ 05.07.2026');
  setzeSprache('en');
  const en = baueModell(r).staende[0];
  const [torte, , tee] = en.kategorien[0].gerichte;
  assert.deepEqual([en.kategorien[0].name, torte.name, torte.original, tee.preise[1].name, tee.original], ['Sweets', 'Cheese tart', 'Käse-Törtchen', 'large', null]);
  const keys = (s) => s.kategorien[0].gerichte.flatMap((g) => g.preise.map((p) => zettelKey(g, p)));
  assert.deepEqual(keys(en), keys(de));
  for (const s of [de, en]) for (const w of ['törtchen', 'tart']) assert.equal(suche([s], w)[0].gerichte.length, 2);
  assert.equal(oeffnung(en, { tag: 0, minute: 660 }).text, 'until 22:00');
  assert.equal(euro(550) + datum(' 2026-07-05, 2026-07'), '€5.50 5 Jul 2026, Jul 2026');
  assert.deepEqual(texte(r).filter((x) => !r.en[x]), ['Test', 'aktiv', 'C.3 Tee', 'klein']);
});

test('Marker am selben Ort werden getrennt', () => {
  const [a, b] = lageplan([stand('a'), stand('b')], 5);
  assert.ok(Math.hypot(a.x - b.x, a.y - b.y) > 4.9);
});

test('Verschlüsseln und Entschlüsseln erhält Daten und Fotos', async () => {
  const tmp = await mkdtemp(path.join(tmpdir(), 'markt-'));
  const env = (d) => ({ ...process.env, SEITEN_PASSWORT: 'nur-ein-test-passwort', DATEN: path.join(tmp, d), ZIEL: path.join(tmp, 'bin') });
  await mkdir(path.join(tmp, 'ein/fotos/a'), { recursive: true });
  await writeFile(path.join(tmp, 'ein/staende.json'), JSON.stringify(roh(stand('a'))));
  await writeFile(path.join(tmp, 'ein/fotos/a/tee.jpg'), 'bild-eins');
  await writeFile(path.join(tmp, 'ein/fotos/a/wagen.jpg'), 'bild-zwei');
  const nachweise = { 'a/tee.jpg': { text: 'Foto: Test', url: 'https://example.org' }, '_platz/platz.png': { text: 'Foto: Platz' } };
  await mkdir(path.join(tmp, 'ein/fotos/_platz'));
  await writeFile(path.join(tmp, 'ein/fotos/_platz/platz.png'), 'bild-drei');
  await writeFile(path.join(tmp, 'ein/fotos/nachweise.json'), JSON.stringify(nachweise));
  await writeFile(path.join(tmp, 'ein/en.json'), JSON.stringify({ Süßes: 'Sweets' }));
  const lauf = (skript, e) => execFileSync('node', [`scripts/${skript}.mjs`], { env: e, stdio: 'pipe' });
  lauf('verschluesseln', env('ein'));
  const bin = await readFile(path.join(tmp, 'bin/staende.bin'));
  const inhalt = JSON.parse(Buffer.from(await entschluesseln(await schluesselAus('nur-ein-test-passwort', saltAus(bin)), bin)));
  assert.equal(inhalt.staende[0].speisekarte.kategorien[0].gerichte[2].foto.original, 'tee.jpg');
  assert.deepEqual(inhalt.staende[0].eigene_fotos.map((f) => f.original), ['wagen.jpg']);
  assert.ok(!bin.includes('speisekarte'));
  assert.throws(() => lauf('entschluesseln', { ...env('falsch'), SEITEN_PASSWORT: 'falsches-passwort' }));
  lauf('entschluesseln', env('aus'));
  assert.deepEqual(JSON.parse(await readFile(path.join(tmp, 'aus/staende.json'))), roh(stand('a')));
  assert.deepEqual(JSON.parse(await readFile(path.join(tmp, 'aus/en.json'))), { Süßes: 'Sweets' });
  assert.deepEqual(JSON.parse(await readFile(path.join(tmp, 'aus/fotos/nachweise.json'))), nachweise);
  assert.equal(await readFile(path.join(tmp, 'aus/fotos/a/tee.jpg'), 'utf8'), 'bild-eins');
  assert.equal(await readFile(path.join(tmp, 'aus/fotos/_platz/platz.png'), 'utf8'), 'bild-drei');
  assert.equal(await readFile(path.join(tmp, 'aus/fotos/a/wagen.jpg'), 'utf8'), 'bild-zwei');
});

test('Rechtstexte werden vollständig gefüllt und sicher ausgegeben', async () => {
  assert.equal(html('# A <b>\n\nX  \nY [z](https://example.org) **w**\n\n- a\n- b\n\n| k |\n| --- |\n| v |'),
    '<h1>A &#60;b&#62;</h1>\n<p>X<br>Y <a href="https://example.org">z</a> <b>w</b></p>\n<ul><li>a</li><li>b</li></ul>\n<div class="tabelle"><table><tr><th scope="col">k</th></tr><tr><td>v</td></tr></table></div>');
  assert.throws(() => fuelle('{{NAME}} {{PLZ}}', { NAME: 'x' }), /PLZ fehlt/);
  const angaben = { NAME: 'Test', STRASSE: 'Weg 1', PLZ: '00000', EMAIL: 'a@example.org', TELEFON: '0', DATUM: '2026-01-31' };
  for (const n of ['impressum.de', 'impressum.en', 'datenschutz.de', 'datenschutz.en']) {
    const t = html(fuelle(await readFile(`recht/${n}.md`, 'utf8'), angaben));
    assert.doesNotMatch(t, /\{\{|\[[^\]]*\]|\*\*|\|/, n);
  }
});

test('Keine Klartext-Daten sind eingecheckt, Seite sperrt Suchmaschinen', async () => {
  assert.equal(execFileSync('git', ['ls-files', 'daten'], { encoding: 'utf8' }), '');
  assert.match(await readFile('site/index.html', 'utf8'), /<meta name="robots" content="noindex/);
});
