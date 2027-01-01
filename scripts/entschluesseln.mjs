// site/inhalt/*.bin -> daten/staende.json und daten/fotos/
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { schluesselAus, saltAus, entschluesseln } from '../site/krypto.js';

const quelle = process.env.ZIEL ?? 'site/inhalt';
const ziel = process.env.DATEN ?? 'daten';
const datei = path.join(ziel, 'staende.json');
if (existsSync(datei) && !process.argv.includes('--ueberschreiben')) {
  console.error(`${datei} existiert schon. Mit --ueberschreiben ersetzen.`);
  process.exit(1);
}
const lies = async (name) => new Uint8Array(await readFile(path.join(quelle, name)));
const roh = await lies('staende.bin');
const schluessel = await schluesselAus(process.env.SEITEN_PASSWORT ?? '', saltAus(roh));
let daten;
try {
  daten = JSON.parse(new TextDecoder().decode(await entschluesseln(schluessel, roh)));
} catch {
  console.error('Entschlüsselung fehlgeschlagen. Stimmt SEITEN_PASSWORT?');
  process.exit(1);
}
await mkdir(ziel, { recursive: true });
const nachweise = {};
for (const stand of [...daten.staende, Object.assign(daten.markt, { id: '_platz' })]) {
  const gerichte = (stand.speisekarte?.kategorien ?? []).flatMap((k) => k.gerichte);
  for (const f of [...(stand.eigene_fotos ?? []), ...gerichte.flatMap((g) => g.foto ?? [])]) {
    if (f.nachweis) nachweise[`${stand.id}/${path.basename(f.original)}`] = f.nachweis;
    const ordner = path.join(ziel, 'fotos', stand.id);
    await mkdir(ordner, { recursive: true });
    await writeFile(path.join(ordner, path.basename(f.original)), await entschluesseln(schluessel, await lies(f.datei)));
  }
  delete stand.eigene_fotos;
  gerichte.forEach((g) => delete g.foto);
}
delete daten.markt.id;
if (Object.keys(nachweise).length) await writeFile(path.join(ziel, 'fotos', 'nachweise.json'), JSON.stringify(nachweise, null, 1) + '\n');
if (daten.en) await writeFile(path.join(ziel, 'en.json'), JSON.stringify(daten.en, null, 1) + '\n');
delete daten.en;
if (daten.zugang) await writeFile(path.join(ziel, 'server.json'), JSON.stringify(daten.zugang, null, 1) + '\n');
delete daten.zugang;
await writeFile(datei, JSON.stringify(daten, null, 1) + '\n');
console.log(`${daten.staende.length} Stände nach ${datei} geschrieben`);
