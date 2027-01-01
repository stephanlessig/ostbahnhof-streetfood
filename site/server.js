// Aufrufe der Datenbankfunktionen aus supabase/runden-und-staende.sql.
import { config } from './config.js';

export async function rufe(funktion, daten, frist = 8000) {
  const antwort = await fetch(`${config.serverUrl}/streetfood_${funktion}`, {
    method: 'POST',
    headers: { apikey: config.zaehlerKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(daten),
    signal: AbortSignal.timeout(frist),
  });
  if (!antwort.ok) throw new Error(`${funktion}: ${antwort.status}`);
  return antwort.json();
}
