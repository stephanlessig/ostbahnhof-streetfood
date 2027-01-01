// site/index.html -> site/en/index.html und site/app.webmanifest -> site/app.en.webmanifest.
// Beide Ergebnisse sind eingecheckt, npm test prüft, ob sie aktuell sind.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';

export const englischeSeite = (html) => html
  .replace('<html lang="de">', '<html lang="en">')
  .replace('aria-label="Sprache"', 'aria-label="Language"')
  .replace('app.webmanifest', 'app.en.webmanifest')
  .replace(/ data-en="([^"]*)">([^<]*)</g, ' data-en="$1" data-de="$2">$1<')
  .replace(/href="(impressum|datenschutz)\.html"/g, 'href="$1.en.html"')
  .replace(/(src|href)="(?![a-z]+:|#)/g, '$1="../');

// Gleiche id wie die deutsche App, sonst ließen sich beide nebeneinander installieren.
export const englischesManifest = (json) => `${JSON.stringify({ ...JSON.parse(json),
  description: 'Stalls, menus and prices at Berlin Ostbahnhof', lang: 'en', id: '/', start_url: './en/' }, null, 2)}\n`;

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  await mkdir('site/en', { recursive: true });
  await writeFile('site/en/index.html', englischeSeite(await readFile('site/index.html', 'utf8')));
  await writeFile('site/app.en.webmanifest', englischesManifest(await readFile('site/app.webmanifest', 'utf8')));
}
