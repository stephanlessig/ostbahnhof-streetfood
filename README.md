# Ostbahnhof Streetfood

Website für die Essensstände auf dem Hermann-Stöhr-Platz am Berliner Ostbahnhof.

## Zugang

Dieses Repository ist öffentlich, die Inhalte sind es noch nicht. Standdaten und Fotos liegen deshalb nur verschlüsselt unter `site/inhalt/` (AES-256-GCM, Schlüssel per PBKDF2 aus dem Passwort). Der Browser entschlüsselt sie nach Eingabe des Passworts. `noindex` hält die Seite aus Suchmaschinen heraus.

- Der Ordner `daten/` enthält den Klartext und steht in `.gitignore`. Bitte nie einchecken.
- Standnamen, Preise und Kontakte gehören auch nicht in Issues, Pull Requests oder Commit-Texte.
- Wer das Passwort kennt, kann auch ältere Stände aus der Git-Historie entschlüsseln. Ein neues Passwort schützt nur neue Inhalte.

## Inhalte ändern

Voraussetzung ist Node.js ab Version 22, weitere Pakete sind nicht nötig.

```sh
export SEITEN_PASSWORT='…'
npm run entschluesseln     # schreibt daten/staende.json und daten/fotos/
# daten/staende.json bearbeiten, Fotos ablegen
npm run verschluesseln     # schreibt site/inhalt/ neu, danach einchecken
npm start                  # Vorschau auf http://localhost:8080
npm test
```

Fotos kommen nach `daten/fotos/<stand-id>/`. Heißt die Datei wie ein Gericht (`butter-chicken.jpg`), erscheint sie dort, sonst oben auf der Seite des Standes. Bitte nur eigene oder freigegebene Fotos verwenden und vorher auf etwa 1600 Pixel Breite verkleinern. Bildnachweise stehen in `daten/fotos/nachweise.json`: `{"<stand-id>/<datei>": {"text": "Foto: …", "url": "https://…", "lizenz": "CC BY 4.0", "lizenz_url": "https://…", "alt": "…", "symbolbild": true}}`. Fotos vom Platz liegen in `daten/fotos/_platz/`. Alle Nachweise erscheinen auf der Seite unter „Bildnachweise“.

Ohne Foto zeigt die Seite eine Zeichnung. Welche, bestimmt das Feld `motiv` des Standes, die Auswahl steht in `site/bilder.js`.

Ob ein Stand in der Hauptliste steht, entscheidet `zugehoerigkeit_markt`: `sicher` und `wahrscheinlich` stehen oben, alles andere unter „Noch zu klären“.

## Deutsch und Englisch

Deutsch liegt unter `/`, Englisch unter `/en/`. Die Flaggen oben rechts wechseln die Adresse ohne Neuladen, die Ansicht hinter dem `#` bleibt. Ein Link mit `/en/` öffnet immer Englisch. Ein Link ohne `/en/` öffnet die zuletzt gewählte Sprache, beim ersten Besuch die des Browsers.

- **Nach Änderungen** an `site/index.html` oder `site/app.webmanifest`: `npm run englisch` erzeugt `site/en/index.html` und `site/app.en.webmanifest` neu. `npm test` meldet, wenn das fehlt.
- **Pfade im Code** beginnen mit `WURZEL` aus `site/sprache.js`, sonst suchen sie unter `/en/` vergeblich.
- **Vor der Freigabe für Suchmaschinen:** `hreflang`-Verweise ergänzen und prüfen, ob die automatische Sprachwahl unter `/` die deutsche Fassung verdeckt.


- **Oberfläche:** Beide Fassungen stehen im Code nebeneinander, etwa `L('Stände', 'Stalls')`.
- **Inhalte:** `daten/en.json` ordnet jedem deutschen Text aus `daten/staende.json` die englische Fassung zu. `npm run verschluesseln` listet Texte ohne Übersetzung auf, sie erscheinen sonst auch auf Englisch deutsch.

## Logo

`site/logo/` enthält `hell.svg` (dunkle Schrift, für Tag und Abend), `dunkel.svg` (helle Schrift, für die Nacht), `symbol.svg` und `symbol-180.png` (Symbole für Browser und Handy). Zum Austauschen die Dateien unter gleichem Namen ersetzen. `width` und `height` in `site/index.html` und `site/app.js` geben das Seitenverhältnis an.

## Impressum und Datenschutz

Die Texte stehen mit Platzhaltern in `recht/`. Name, Anschrift und Kontakt kommen beim Veröffentlichen aus dem Actions-Secret `RECHT_ANGABEN` (Format in `scripts/recht.mjs`). Solange es fehlt, erscheint die Seite ohne diese Texte und ohne Links darauf. Neue Dienste oder gespeicherte Daten gehören auch in die Datenschutzerklärung, auf Deutsch und Englisch und mit neuem Datum. `npm test` schlägt fehl, wenn die Seite etwas im Browser speichert oder einen Dienst einbindet, den die Datenschutzerklärung nicht nennt.

## Aufbau

| Pfad | Aufgabe |
| --- | --- |
| `site/` | Die fertige Website, ohne Build-Schritt |
| `site/modell.js` | Datenmodell, Öffnungszeiten, Suche, Lageplan |
| `site/sprache.js` | Sprachwahl, Datum und Preise je Sprache |
| `site/karte.js` | Karte mit OpenStreetMap oder Google Maps |
| `site/bilder.js` | Gezeichnete Platzhalter und Marktszene |
| `site/config.js` | Öffentliche Einstellungen, etwa für Google Maps |
| `site/krypto.js` | Verschlüsselung für Browser und Skripte |
| `site/runden.js`, `site/zugang.js` | Büro-Runde und Stand-Zugang |
| `site/server.js` | Aufrufe der Datenbank |
| `site/demo.js` | Erfundener Demo-Stand |
| `site/sw.js` | Nutzung ohne Netz |
| `scripts/` | Ver- und Entschlüsseln der Inhalte |

## Karte

Die Karte lädt erst nach Zustimmung. Ohne Eintrag in `site/config.js` nutzt sie OpenStreetMap. Mit Google-Schlüssel fragt sie vor jeder Google-Karte einen Zähler (`zaehlerUrl`, antwortet `true` oder `false`) und wechselt zu OpenStreetMap, wenn das Kontingent verbraucht ist, der Zähler nicht antwortet oder Google einen Fehler meldet. Das Gratis-Kontingent gilt je Google-Rechnungskonto, also für alle Websites desselben Kontos zusammen. Der Zähler liegt deshalb in der Supabase-Datenbank des Berlin Apartment Finder (`supabase/karten-zaehler.sql`) und erlaubt 20 Google-Karten am Tag.

## Merkzettel und Bestellungen

Jedes Gericht hat im Datenmodell eine eindeutige ID und Preise in Cent. Der Merkzettel rechnet damit über mehrere Stände hinweg und liegt nur im Browser, Favoriten ebenso. Bestellen und bezahlen kann man auf der Seite nicht.

## Datenbank für Büro-Runde und Stand-Zugang

Beides nutzt die Supabase-Datenbank des Berlin Apartment Finder, mit eigenen Tabellen (`supabase/runden-und-staende.sql`). Die Tabellen sind gesperrt, der Browser erreicht nur die Funktionen daraus. Fällt die Datenbank aus, läuft der Rest der Seite weiter.

- **Büro-Runde:** Der Browser verschlüsselt Titel, Namen und Gerichte. Der Schlüssel steht nur im geteilten Link hinter dem `#` und erreicht den Server nie. Unverschlüsselt liegen dort nur Zeitpunkte, ob die Runde geschlossen ist, und gehashte Codes. Nach drei Tagen löscht ein stündlicher Auftrag die Runde.
- **Stand-Zugang** (`#/zugang`): Ein Stand ändert Preise, Tagesgericht, Ausverkauftes, Hinweis und „heute geschlossen“. Preise gelten, bis der Stand sie wieder ändert, alles andere bis Mitternacht. Der Demo-Stand ist erfunden, steht in keiner Liste und setzt sich nach 24 Stunden zurück.
- **Codes:** `daten/server.json` enthält `seite` (Lesecode der Website), `demo` (Code des Demo-Stands) und `mail` (Adresse für „Preis stimmt nicht?“). Die Datei wird mit den Inhalten verschlüsselt. Codes echter Stände gehören nicht hinein.

Neuer Code für einen Stand, auszuführen im SQL-Editor von Supabase:

```sh
CODE=$(node -p "crypto.randomBytes(12).toString('base64url')"); echo "$CODE"
printf %s "$CODE" | sha256sum   # diesen Hash eintragen, den Code nur dem Stand geben
```

```sql
insert into streetfood_zugaenge (hash, stand) values ('<hash>', '<stand-id>');
-- Zugang und alle Angaben eines Standes löschen:
delete from streetfood_zugaenge where stand = '<stand-id>';
delete from streetfood_staende where stand = '<stand-id>';
delete from streetfood_kanaele where stand = '<stand-id>';
delete from streetfood_chats where stand = '<stand-id>';
delete from streetfood_auftraege where stand = '<stand-id>';
delete from streetfood_betrieb where stand = '<stand-id>';
```

## Bestellungen an die Stände: Telegram und E-Mail

Im Stand-Zugang wählt jeder Stand, wie Bestellungen ankommen. Echte Bestellungen gibt es noch nicht, nur den Testknopf und die Testversion des Bestellformulars. `supabase/bestellwege.sql` enthält Auswahl, Warteschlange und Regeln, `supabase/functions/streetfood-bot/` den Versand und die Antworten.

- Der Stand öffnet einen Einmal-Link (15 Minuten gültig) und tippt in Telegram auf „Starten“. Gespeichert wird nur die Chat-Kennung.
- Antwortet niemand, folgt nach 5 Minuten eine Erinnerung und nach weiteren 5 eine Warnung an alle Chats von `_leitung`.
- Alle Bestellungen zu einer Abholzeit stehen in einer Nachricht. Bei mehreren Abholzeiten kommt zuerst eine Übersicht, `/heute` zeigt sie jederzeit. 10 Minuten vor der Abholung erinnert der Bot, wenn noch etwas offen ist.
- Nach dem Annehmen gibt es je Bestellung Knöpfe für „fertig“, „abgeholt“ und „nicht erschienen“ (`supabase/bestellstatus.sql`).
- Käufer bekommen eine Nummer, die an allen Ständen gilt, und eine Statusseite (`#/bestellung/<code>`). Auf Wunsch gibt es Mitteilungen per Telegram oder im Browser (`supabase/kaeufer.sql`, `site/push.js`). Die Schlüssel für Browser-Mitteilungen legt „einrichten“ selbst an.
- Die Statusseite ist zugleich die Bestellbestätigung: nach dem Bestellen auf `#/bestellung/<code>` weiterleiten. Auf Wunsch geht eine einzige E-Mail an den Käufer (`supabase/bestaetigung.sql`), die Adresse wird danach gelöscht.
- Befehle im Chat (`supabase/botmenue.sql`, `menue.js`): Stände haben `/heute`, `/offen`, `/pause`, `/ausverkauft`, `/geschlossen` und `/umsatz`, Käufer `/status` und `/verspaetet`, alle `/hilfe`, `/sprache` und `/stop`. Englische Namen gelten immer mit. Die Gerichte für `/ausverkauft` kommen beim Öffnen des Stand-Zugangs in die Datenbank.
- Bei Pause, freiem Tag oder ausverkauftem Gericht bricht `streetfood_bestellen` mit `pause:`, `zu:` oder `ausverkauft:` ab. Gerichte brauchen dafür ihre `id`.
- „Problem“ im Chat (`supabase/problemtext.sql`, `problem.js`): Der Stand schreibt bis zu 300 Zeichen ohne Links und Telefonnummern und wählt, ob Besteller, Website-Betreiber oder beide den Text bekommen. An den Demo-Ständen geht ein Beispieltext hinaus, außer aus dem Chat der Leitung. Im Stand-Zugang meldet der Knopf weiterhin ohne Text an beide.
- Testversion des Bestellformulars (`#/bestellen`, `site/bestellen.js`, `supabase/bestellformular.sql`): (Abholung nach Mitternacht und englische Namen: `supabase/testbestellung-nachts.sql`) bestellt nur bei den zwei erfundenen Ständen aus `site/demo.js`. Gerichte und Preise stehen zusätzlich in der Datenbank (`streetfood_testkarte`). Die Demo-Stände sehen statt des Kürzels immer „Testgast“.
- Ein Bestellsystem ruft später `streetfood_bestellen(bestellungen)` auf, das Format steht in `kaeufer.sql`. Als Name genügt Vorname oder Kürzel.
- Vor echten Bestellungen offen: Hinweis am Namensfeld, „nicht erschienen“ nicht an Telegram schicken, Nachrichten des Bots binnen 48 Stunden löschen, außer dem Kürzel keine freien Eingaben von Gästen, Regeln für die Problem-Texte mit den Ständen vereinbaren, Kontaktadresse auf der Statusseite für unpassende Texte, anwaltlich klären, welche Bestätigung Gäste in jedem Fall bekommen müssen (§§ 312i, 312f BGB).

Einrichten: Bot bei [@BotFather](https://t.me/BotFather) anlegen, Token als Secret `STREETFOOD_TELEGRAM_TOKEN` in Supabase eintragen (nie ins Repo), Function ohne JWT-Prüfung veröffentlichen, dann einmal im SQL-Editor:

```sql
select net.http_post(url := 'https://jrnkmbkiewbkfcpneirx.supabase.co/functions/v1/streetfood-bot', body := '{"tat":"einrichten"}'::jsonb);
-- Link für die Warnungen, einen Tag gültig: t.me/<bot>?start=<code>
with c as (select replace(gen_random_uuid()::text, '-', '') as code),
  i as (insert into streetfood_startcodes select streetfood_hash(code), '_leitung', now() + interval '1 day' from c)
select code from c;
```

Beim Bot gehört in @BotFather unter „Edit Bot“ die Adresse der Datenschutzerklärung als Privacy Policy hinein. Die Rechtstexte müssen dafür veröffentlicht sein (Secret `RECHT_ANGABEN`).

Für E-Mail zusätzlich das Secret `STREETFOOD_RESEND_KEY`, die Domain bei Resend bestätigen und „einrichten“ noch einmal aufrufen.

## App und Nutzung ohne Netz

`site/app.webmanifest` macht die Seite auf dem Startbildschirm ablegbar. Den Service Worker (`site/sw.js`) schaltet jede Person selbst unter „App fürs Handy“ ein, vorher wird nichts zwischengespeichert. Neue Dateien der Seite gehören in die Liste in `sw.js`, `npm test` prüft das.

## Veröffentlichung

`.github/workflows/seite.yml` testet jede Änderung und veröffentlicht `main` auf GitHub Pages. Dafür muss unter Settings > Pages als Quelle „GitHub Actions“ gewählt sein. Die eigene Domain wird ebenfalls dort eingetragen.

Die Schriften Bagel Fat One und Figtree stehen unter der SIL Open Font License (`site/fonts/LICENSE`), Leaflet unter BSD-2-Clause (`site/vendor/leaflet-LICENSE`).
