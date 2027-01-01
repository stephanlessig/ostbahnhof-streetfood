// Bestätigung für den Käufer als Text und HTML.
import { geld, summe } from './bot.js';
import { LOGO, SYMBOLE } from './logo.js';
import { SCHRIFTEN } from './schriften.js';
import { seite } from './menue.js';

const T = {
  de: {
    hallo: (n) => (n ? `Hallo ${n},` : 'Hallo,'), test: 'Das ist eine Testbestellung mit erfundenen Angaben.', betreff: (n) => `Deine Bestellung, Nr. ${n}`,
    nummer: (n) => `Deine Nummer ist ${n}. Nenne sie an jedem Stand.`, um: (z) => `Abholung um ${z} Uhr`, zahlen: 'Am Stand zu zahlen', status: 'Aktueller Status', knopf: 'Status ansehen',
    gruss: 'Leckere Grüße vom\nOstbahnhof Streetfood Markt',
    fuss: 'Zu dieser Bestellung kommt keine weitere E-Mail. Falls du nichts bestellt hast, hat sich jemand bei der Adresse vertippt. Dann kannst du diese E-Mail ignorieren.',
    datenschutz: 'Datenschutz', datenschutzUrl: 'https://ostbahnhofstreetfood.de/datenschutz.html',
  },
  en: {
    hallo: (n) => (n ? `Hello ${n},` : 'Hello,'), test: 'This is a test order with made-up details.', betreff: (n) => `Your order, no. ${n}`,
    nummer: (n) => `Your number is ${n}. Give it at every stall.`, um: (z) => `Pick-up at ${z}`, zahlen: 'To pay at the stall', status: 'Current status', knopf: 'View status',
    gruss: 'Tasty greetings from\nOstbahnhof Streetfood Markt',
    fuss: 'This is the only email about this order. If you did not order anything, someone mistyped their address. You can ignore this email.',
    datenschutz: 'Privacy', datenschutzUrl: 'https://ostbahnhofstreetfood.de/datenschutz.en.html',
  },
};

// Die Adresse ist ungeprüft und der Name frei wählbar. Nur Buchstaben, Leerzeichen, Bindestrich, Apostroph und ein Punkt am Wortende kommen deshalb in die E-Mail.
export const anrede = (name) => (/^[\p{L}\p{M} .'’-]{1,30}$/u.test(name ?? '') && !/\.[\p{L}\p{M}]/u.test(name) ? name.trim() : '');

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function bestaetigung(d) {
  const s = d.sprache === 'en' ? 'en' : 'de', t = T[s];
  const hallo = t.hallo(anrede(d.name)), url = seite(s, `bestellung/${d.code}`);
  const teile = d.teile.map((x) => ({
    stand: x.stand_name ?? x.stand, symbol: Object.hasOwn(SYMBOLE, x.stand) ? x.stand : 'stand', um: t.um(x.abholung), cent: summe(x.gerichte),
    gerichte: x.gerichte.map((g) => ({
      was: `${g.anzahl} × ${(s === 'en' && g.name_en) || g.name}`,
      preis: g.cent == null ? '' : `${g.anzahl > 1 ? `${g.anzahl} × ${geld(g.cent, s)} = ` : ''}${geld(g.anzahl * g.cent, s)}`,
    })),
  }));
  const text = [hallo, d.test && t.test, t.nummer(d.nummer),
    ...teile.map((x) => [`${x.stand}, ${x.um}`, ...x.gerichte.map((g) => g.was + (g.preis && `: ${g.preis}`)), x.cent !== null && `${t.zahlen}: ${geld(x.cent, s)}`].filter(Boolean).join('\n')),
    `${t.status}: ${url}`, t.gruss, `${t.fuss}\n${t.datenschutz}: ${t.datenschutzUrl}`].filter(Boolean).join('\n\n');

  // Name und Preis stehen in getrennten Zellen, sonst hält Gmail „…gericht B, 3“ für eine Anschrift und verlinkt sie.
  const zelle = 'padding:4px 0;vertical-align:top;';
  const fett = "font-family:'Bagel Fat One','Arial Rounded MT Bold','Google Sans',Arial,sans-serif;font-weight:bold;font-variant-ligatures:none;";
  // Zwei Textzeilen links, Bild rechts daneben: 48 Pixel sind genau zwei Zeilen hoch.
  const mitBild = (zeilen, cid, alt, rund) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td style="vertical-align:middle;">${zeilen}</td><td width="60" align="right" style="vertical-align:middle;"><img src="cid:${cid}" width="48" height="48" alt="${alt}" style="display:block;border-radius:${rund};"></td></tr></table>`;
  const html = `<!doctype html><html lang="${s}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta name="format-detection" content="telephone=no,date=no,address=no,email=no">${SCHRIFTEN}</head>
<body style="margin:0;padding:0;background:#fff3dc;"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#fff3dc;"><tr><td align="center" style="padding:24px 12px;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;font-family:Figtree,'Google Sans',Arial,sans-serif;font-size:16px;line-height:1.5;color:#2b1512;"><tr><td style="padding:24px;">
<p style="margin:0 0 12px;">${esc(hallo)}</p>${d.test ? `<p style="margin:0 0 12px;color:#6d544d;">${t.test}</p>` : ''}
<p style="margin:0 0 20px;font-size:22px;line-height:1.25;${fett}">${esc(t.nummer(d.nummer))}</p>
${teile.map((x) => `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin:0 0 20px;border-top:2px solid #ecdccb;">
<tr><td colspan="2" style="padding:12px 0 4px;">${mitBild(`<span style="font-size:18px;${fett}">${esc(x.stand)}</span><br>${esc(x.um)}`, x.symbol, '', '24px')}</td></tr>
${x.gerichte.map((g) => `<tr><td style="${zelle}">${esc(g.was)}</td><td align="right" style="${zelle}padding-left:12px;white-space:nowrap;">${esc(g.preis)}</td></tr>`).join('\n')}
${x.cent === null ? '' : `<tr><td style="${zelle}"><b>${t.zahlen}</b></td><td align="right" style="${zelle}padding-left:12px;white-space:nowrap;"><b>${geld(x.cent, s)}</b></td></tr>`}</table>`).join('\n')}
<p style="margin:0 0 24px;"><a href="${esc(url)}" style="display:inline-block;padding:12px 22px;border-radius:24px;background:#2b1512;color:#ffffff;text-decoration:none;font-weight:bold;">${t.knopf}</a></p>
${mitBild(t.gruss.replace('\n', '<br>'), 'logo', 'Ostbahnhof Streetfood', '10px')}
<p style="margin:24px 0 0;font-size:13px;color:#6d544d;">${t.fuss} <a href="${t.datenschutzUrl}" style="color:#6d544d;">${t.datenschutz}</a></p>
</td></tr></table></td></tr></table></body></html>`;
  return { betreff: `${d.test ? 'TEST: ' : ''}${t.betreff(d.nummer)}`, text, html, bilder: { logo: LOGO, ...Object.fromEntries(teile.map((x) => [x.symbol, SYMBOLE[x.symbol]])) } };
}
