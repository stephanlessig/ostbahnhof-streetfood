// daten/staende.json und daten/fotos/ -> site/inhalt/*.bin
// Fotos: daten/fotos/<stand-id>/<name>.jpg|png|webp. Entspricht <name> einem
// Gericht (z. B. butter-chicken.jpg), hängt das Foto am Gericht, sonst am Stand.
import { readFile, writeFile, readdir, mkdir, rm } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { schluesselAus, neuesSalt, verschluesseln } from '../site/krypto.js';
import { slug, texte } from '../site/modell.js';

const passwort = process.env.SEITEN_PASSWORT;
// KURZES_PASSWORT=1 schaltet nur die Längenprüfung ab.
if (!passwort?.trim() || (passwort.trim().length < 12 && process.env.KURZES_PASSWORT !== '1')) {
  console.error('SEITEN_PASSWORT fehlt oder ist kürzer als 12 Zeichen. Die verschlüsselte Datei ist öffentlich, kurze Passwörter lassen sich durchprobieren.');
  process.exit(1);
}
const quelle = process.env.DATEN ?? 'daten';
const ziel = process.env.ZIEL ?? 'site/inhalt';
const typen = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

// „D.2 Butter Chicken“ passt zu butter-chicken.jpg und d-2-butter-chicken.jpg.
const fotoNamen = (g) => [slug(g.name), slug(g.name.replace(/^([A-Z]\.)?\d+\s+/, ''))];

const daten = JSON.parse(await readFile(path.join(quelle, 'staende.json'), 'utf8'));
const salt = neuesSalt();
const schluessel = await schluesselAus(passwort, salt);
await rm(ziel, { recursive: true, force: true });
await mkdir(ziel, { recursive: true });

// daten/fotos/nachweise.json: { "<stand-id>/<datei>": { "text": "Foto: …", "url": "https://…" } }
const nachweisDatei = path.join(quelle, 'fotos', 'nachweise.json');
const nachweise = existsSync(nachweisDatei) ? JSON.parse(await readFile(nachweisDatei, 'utf8')) : {};
let anzahl = 0;
// Fotos vom Ort selbst liegen in daten/fotos/_platz/.
for (const stand of [...daten.staende, Object.assign(daten.markt, { id: '_platz' })]) {
  const gerichte = (stand.speisekarte?.kategorien ?? []).flatMap((k) => k.gerichte);
  delete stand.eigene_fotos;
  gerichte.forEach((g) => delete g.foto);
  const ordner = path.join(quelle, 'fotos', stand.id);
  if (!existsSync(ordner)) continue;
  for (const name of (await readdir(ordner)).sort()) {
    const typ = typen[path.extname(name).toLowerCase()];
    if (!typ) { console.warn(`Übersprungen (kein Bildformat): ${stand.id}/${name}`); continue; }
    const datei = `foto-${++anzahl}.bin`;
    await writeFile(path.join(ziel, datei), await verschluesseln(schluessel, salt, await readFile(path.join(ordner, name))));
    const foto = { datei, typ, original: name, nachweis: nachweise[`${stand.id}/${name}`] ?? null };
    if (!foto.nachweis) console.warn(`Ohne Bildnachweis: ${stand.id}/${name}`);
    const treffer = gerichte.filter((g) => fotoNamen(g).includes(slug(path.parse(name).name)));
    if (treffer.length) treffer.forEach((g) => { g.foto = foto; });
    else (stand.eigene_fotos ??= []).push(foto);
  }
}
delete daten.markt.id;
// daten/en.json: { "<deutscher Text>": "<englischer Text>" }
const enDatei = path.join(quelle, 'en.json');
if (existsSync(enDatei)) daten.en = JSON.parse(await readFile(enDatei, 'utf8'));
// daten/server.json: Codes für die Datenbank und die Adresse für Preishinweise. Stehen nur verschlüsselt auf der Website.
const serverDatei = path.join(quelle, 'server.json');
if (existsSync(serverDatei)) daten.zugang = JSON.parse(await readFile(serverDatei, 'utf8'));
const fehlt = texte(daten).filter((t) => !Object.hasOwn(daten.en ?? {}, t));
if (fehlt.length) console.warn(`Ohne englische Übersetzung (${fehlt.length}):\n  ${fehlt.join('\n  ')}`);
await writeFile(path.join(ziel, 'staende.bin'),
  await verschluesseln(schluessel, salt, new TextEncoder().encode(JSON.stringify(daten))));
console.log(`${daten.staende.length} Stände und ${anzahl} Fotos verschlüsselt nach ${ziel}/`);
