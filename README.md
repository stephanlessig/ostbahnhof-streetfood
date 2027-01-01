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

Die Flaggen oben rechts schalten die Sprache um. Beim ersten Besuch entscheidet die Sprache des Browsers.

- **Oberfläche:** Beide Fassungen stehen im Code nebeneinander, etwa `L('Stände', 'Stalls')`.
- **Inhalte:** `daten/en.json` ordnet jedem deutschen Text aus `daten/staende.json` die englische Fassung zu. `npm run verschluesseln` listet Texte ohne Übersetzung auf, sie erscheinen sonst auch auf Englisch deutsch.

## Logo

`site/logo/` enthält `hell.svg` (dunkle Schrift, für Tag und Abend), `dunkel.svg` (helle Schrift, für die Nacht), `symbol.svg` und `symbol-180.png` (Symbole für Browser und Handy). Zum Austauschen die Dateien unter gleichem Namen ersetzen. `width` und `height` in `site/index.html` und `site/app.js` geben das Seitenverhältnis an.

## Impressum und Datenschutz

Die Texte stehen mit Platzhaltern in `recht/`. Name, Anschrift und Kontakt kommen beim Veröffentlichen aus dem Actions-Secret `RECHT_ANGABEN` (Format in `scripts/recht.mjs`). Solange es fehlt, erscheint die Seite ohne diese Texte und ohne Links darauf. Neue Dienste oder gespeicherte Daten gehören auch in die Datenschutzerklärung.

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
| `scripts/` | Ver- und Entschlüsseln der Inhalte |

## Karte

Die Karte lädt erst nach Zustimmung. Ohne Eintrag in `site/config.js` nutzt sie OpenStreetMap. Mit Google-Schlüssel fragt sie vor jeder Google-Karte einen Zähler (`zaehlerUrl`, antwortet `true` oder `false`) und wechselt zu OpenStreetMap, wenn das Kontingent verbraucht ist, der Zähler nicht antwortet oder Google einen Fehler meldet. Das Gratis-Kontingent gilt je Google-Rechnungskonto, also für alle Websites desselben Kontos zusammen. Der Zähler liegt deshalb in der Supabase-Datenbank des Berlin Apartment Finder (`supabase/karten-zaehler.sql`) und erlaubt 20 Google-Karten am Tag.

## Merkzettel und Bestellungen

Jedes Gericht hat im Datenmodell eine eindeutige ID und Preise in Cent. Der Merkzettel rechnet damit über mehrere Stände hinweg und liegt nur im Browser. Favoriten ebenso. Bestellungen brauchen zusätzlich einen Server, GitHub Pages liefert nur statische Dateien.

## Veröffentlichung

`.github/workflows/seite.yml` testet jede Änderung und veröffentlicht `main` auf GitHub Pages. Dafür muss unter Settings > Pages als Quelle „GitHub Actions“ gewählt sein. Die eigene Domain wird ebenfalls dort eingetragen.

Die Schriften Bagel Fat One und Figtree stehen unter der SIL Open Font License (`site/fonts/LICENSE`), Leaflet unter BSD-2-Clause (`site/vendor/leaflet-LICENSE`).
