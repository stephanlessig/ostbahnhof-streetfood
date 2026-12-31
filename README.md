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

Fotos kommen nach `daten/fotos/<stand-id>/`. Heißt die Datei wie ein Gericht (`butter-chicken.jpg`), erscheint sie dort, sonst oben auf der Seite des Standes. Bitte nur eigene oder freigegebene Fotos verwenden und vorher auf etwa 1600 Pixel Breite verkleinern.

Ob ein Stand in der Hauptliste steht, entscheidet `zugehoerigkeit_markt`: `sicher` und `wahrscheinlich` stehen oben, alles andere unter „Noch zu klären“.

## Aufbau

| Pfad | Aufgabe |
| --- | --- |
| `site/` | Die fertige Website, ohne Build-Schritt |
| `site/modell.js` | Datenmodell, Öffnungszeiten, Suche, Lageplan |
| `site/krypto.js` | Verschlüsselung für Browser und Skripte |
| `scripts/` | Ver- und Entschlüsseln der Inhalte |

Jedes Gericht hat im Datenmodell eine eindeutige ID und Preise in Cent. Darauf kann später ein Warenkorb über mehrere Stände aufsetzen. Bestellungen brauchen zusätzlich einen Server, GitHub Pages liefert nur statische Dateien.

## Veröffentlichung

`.github/workflows/seite.yml` testet jede Änderung und veröffentlicht `main` auf GitHub Pages. Dafür muss unter Settings > Pages als Quelle „GitHub Actions“ gewählt sein. Die eigene Domain wird ebenfalls dort eingetragen.

Die Schrift Barlow steht unter der SIL Open Font License (`site/fonts/LICENSE`).
