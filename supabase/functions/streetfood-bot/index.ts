// Ohne JWT-Prüfung veröffentlichen: Telegram weist sich über den Webhook-Header aus, alles andere arbeitet nur die Warteschlange ab.
// Secrets: STREETFOOD_TELEGRAM_TOKEN, für E-Mail zusätzlich STREETFOOD_RESEND_KEY.
import { baueBot } from './bot.js';

const basis = Deno.env.get('SUPABASE_URL')!;
const schluessel = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
async function rpc(name: string, daten: unknown) {
  const r = await fetch(`${basis}/rest/v1/rpc/streetfood_${name}`, {
    method: 'POST', headers: { apikey: schluessel, Authorization: `Bearer ${schluessel}`, 'Content-Type': 'application/json' }, body: JSON.stringify(daten),
  });
  if (!r.ok) throw new Error(`${name}: ${r.status}`);
  const text = await r.text();
  return text ? JSON.parse(text) : null;
}
const bot = baueBot({
  token: Deno.env.get('STREETFOOD_TELEGRAM_TOKEN')?.trim(), mailKey: Deno.env.get('STREETFOOD_RESEND_KEY')?.trim(),
  mailVon: 'Ostbahnhof Streetfood <bestellung@ostbahnhofstreetfood.de>', url: `${basis}/functions/v1/streetfood-bot`, rpc,
});
Deno.serve(bot.anfrage);
