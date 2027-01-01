// Browser-Mitteilungen ohne Fremdbibliothek: Verschlüsselung nach RFC 8291, Ausweis (VAPID) nach RFC 8292.
const text = (s) => new TextEncoder().encode(s);
export const b64 = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export const ausB64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const verbinde = (...teile) => new Uint8Array(teile.flatMap((t) => [...t]));
const KURVE = { namedCurve: 'P-256' };

export async function neuesPaar() {
  const p = await crypto.subtle.generateKey({ name: 'ECDSA', ...KURVE }, true, ['sign', 'verify']);
  return { oeffentlich: b64(await crypto.subtle.exportKey('raw', p.publicKey)), geheim: await crypto.subtle.exportKey('jwk', p.privateKey) };
}

async function hkdf(salt, material, info, laenge) {
  const k = await crypto.subtle.importKey('raw', material, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, k, laenge * 8));
}

export async function verschluessele(nachricht, { p256dh, auth }) {
  const empfaenger = ausB64(p256dh);
  const paar = await crypto.subtle.generateKey({ name: 'ECDH', ...KURVE }, true, ['deriveBits']);
  const eigener = new Uint8Array(await crypto.subtle.exportKey('raw', paar.publicKey));
  const geheim = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', empfaenger, { name: 'ECDH', ...KURVE }, false, []) }, paar.privateKey, 256));
  const material = await hkdf(ausB64(auth), geheim, verbinde(text('WebPush: info\0'), empfaenger, eigener), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const schluessel = await crypto.subtle.importKey('raw', await hkdf(salt, material, text('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await hkdf(salt, material, text('Content-Encoding: nonce\0'), 12);
  const inhalt = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, schluessel, verbinde(text(nachricht), [2])));
  return verbinde(salt, [0, 0, 16, 0], [eigener.length], eigener, inhalt);
}

export async function sendePush(ziel, schluessel, nachricht, paar, hole) {
  const kopf = b64(text(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const daten = b64(text(JSON.stringify({ aud: new URL(ziel).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: 'https://ostbahnhofstreetfood.de' })));
  const key = await crypto.subtle.importKey('jwk', paar.geheim, { name: 'ECDSA', ...KURVE }, false, ['sign']);
  const unterschrift = b64(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text(`${kopf}.${daten}`)));
  const r = await hole(ziel, {
    method: 'POST', body: await verschluessele(nachricht, schluessel), signal: AbortSignal.timeout(10_000), redirect: 'error',
    headers: { Authorization: `vapid t=${kopf}.${daten}.${unterschrift}, k=${paar.oeffentlich}`, 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '3600', Urgency: 'high' },
  });
  if (r.ok) return 'ok';
  return [404, 410].includes(r.status) ? 'weg' : [400, 401, 403, 413].includes(r.status) ? 'nie' : null;
}
