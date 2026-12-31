// Ver- und Entschlüsselung, gemeinsam genutzt von Browser und Node-Skripten.
// Dateiformat: 16 Byte Salt | 12 Byte IV | AES-256-GCM-Daten
const ITERATIONEN = 600_000;
const SALT = 16;
const IV = 12;

export async function schluesselAus(passwort, salt) {
  const basis = await crypto.subtle.importKey(
    'raw', new TextEncoder().encode(passwort.trim()), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations: ITERATIONEN },
    basis, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export const saltAus = (datei) => datei.slice(0, SALT);
export const neuesSalt = () => crypto.getRandomValues(new Uint8Array(SALT));

export async function verschluesseln(schluessel, salt, klartext) {
  const iv = crypto.getRandomValues(new Uint8Array(IV));
  const daten = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, schluessel, klartext));
  const datei = new Uint8Array(SALT + IV + daten.length);
  datei.set(salt, 0);
  datei.set(iv, SALT);
  datei.set(daten, SALT + IV);
  return datei;
}

// Wirft einen OperationError, wenn das Passwort falsch oder die Datei beschädigt ist.
export async function entschluesseln(schluessel, datei) {
  const iv = datei.slice(SALT, SALT + IV);
  return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, schluessel, datei.slice(SALT + IV)));
}
