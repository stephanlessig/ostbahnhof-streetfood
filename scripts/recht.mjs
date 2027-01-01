// recht/*.md -> site/impressum.html, site/datenschutz.html und englische Fassungen.
// Die persönlichen Angaben stehen nicht im Repository, sondern kommen aus RECHT_ANGABEN:
// {"NAME": "…", "STRASSE": "…", "PLZ": "…", "EMAIL": "…", "TELEFON": "…"}
// Das Datum steht in recht/datenschutz.*.md und wird bei jeder inhaltlichen Änderung angepasst.
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const esc = (t) => t.replace(/[&<>"]/g, (c) => `&#${c.charCodeAt(0)};`);
const zeile = (t) => esc(t)
  .replace(/\[([^\]]+)\]\(((?:https:\/\/|mailto:|#)[^)\s]+)\)/g, (_, text, url) => `<a href="${url.startsWith('#') ? `./${url}` : url}">${text}</a>`)
  .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>').replace(/ {2}\n/g, '<br>');

// Nur das Markdown, das die Rechtstexte verwenden.
export function html(md) {
  return md.trim().split(/\n{2,}/).map((block) => {
    const titel = block.match(/^(#{1,3}) (.+)$/);
    if (titel) return `<h${titel[1].length}>${zeile(titel[2])}</h${titel[1].length}>`;
    const zeilen = block.split('\n');
    if (zeilen.every((z) => z.startsWith('- '))) return `<ul>${zeilen.map((z) => `<li>${zeile(z.slice(2))}</li>`).join('')}</ul>`;
    if (zeilen.every((z) => z.startsWith('|'))) {
      const [kopf, , ...rest] = zeilen.map((z) => z.slice(1, -1).split('|').map((x) => zeile(x.trim())));
      return `<div class="tabelle"><table><tr>${kopf.map((x) => `<th scope="col">${x}</th>`).join('')}</tr>${rest.map((r) => `<tr>${r.map((x) => `<td>${x}</td>`).join('')}</tr>`).join('')}</table></div>`;
    }
    return `<p>${zeile(block.trimEnd())}</p>`;
  }).join('\n');
}

export function fuelle(md, angaben) {
  return md.replace(/\{\{([A-Z]+)\}\}/g, (_, k) => {
    if (!String(angaben[k] ?? '').trim()) throw new Error(`RECHT_ANGABEN: ${k} fehlt`);
    return String(angaben[k]).trim();
  });
}

const seite = (s, name, inhalt) => `<!DOCTYPE html>
<html lang="${s}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow, noarchive">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'self'; font-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'">
<title>${inhalt.match(/<h1>(.*?)<\/h1>/)[1]} · Ostbahnhof Streetfood</title>
<link rel="icon" href="logo/symbol.svg" type="image/svg+xml">
<link rel="stylesheet" href="style.css">
</head>
<body class="recht">
<main class="breite schmal">
<p class="rechtkopf"><a href="${s === 'de' ? './' : 'en/'}">Ostbahnhof Streetfood</a> <a href="${name}${s === 'de' ? '.en' : ''}.html" lang="${s === 'de' ? 'en' : 'de'}">${s === 'de' ? 'English' : 'Deutsch'}</a></p>
${inhalt}
</main>
</body>
</html>
`;

async function baue(angaben, ziel) {
  for (const name of ['impressum', 'datenschutz']) for (const s of ['de', 'en']) {
    const md = fuelle(await readFile(new URL(`../recht/${name}.${s}.md`, import.meta.url), 'utf8'), angaben);
    await writeFile(path.join(ziel, `${name}${s === 'en' ? '.en' : ''}.html`), seite(s, name, html(md)));
  }
  // Erst jetzt gibt es die Seiten, also die Links darauf einblenden.
  for (const datei of ['index.html', 'en/index.html']) {
    const index = path.join(ziel, datei);
    const alt = await readFile(index, 'utf8');
    if (!alt.includes('id="recht"')) throw new Error(`${datei} ohne id="recht"`);
    await writeFile(index, alt.replace('id="recht" hidden', 'id="recht"'));
  }
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) {
  const roh = process.env.RECHT_ANGABEN?.trim();
  if (!roh) console.log('RECHT_ANGABEN fehlt: Seite erscheint ohne Impressum und Datenschutzerklärung.');
  else {
    let angaben;
    // Die Fehlermeldung von JSON.parse würde die Angaben ins öffentliche Protokoll schreiben.
    try { angaben = JSON.parse(roh); } catch { throw new Error('RECHT_ANGABEN ist kein gültiges JSON'); }
    await baue(angaben, process.env.ZIEL ?? 'site');
    console.log('Impressum und Datenschutzerklärung erzeugt.');
  }
}
