// Öffentliche Einstellungen. Hier gehören keine Geheimnisse hinein.
// Ohne googleMapsKey läuft die Karte nur mit OpenStreetMap.
export const config = {
  googleMapsKey: '',
  // Zähler für Google-Karten: liefert true, solange das Tageskontingent reicht.
  zaehlerUrl: 'https://jrnkmbkiewbkfcpneirx.supabase.co/rest/v1/rpc/claim_streetfood_map_load',
  zaehlerKey: 'sb_publishable_BVSyCKVVQbh7chZ1Qiacgg_UKgx0rAC', // öffentlicher Schlüssel, darf jeder sehen
};
