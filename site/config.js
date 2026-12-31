// Öffentliche Einstellungen. Hier gehören keine Geheimnisse hinein.
// Ohne googleMapsKey läuft die Karte nur mit OpenStreetMap.
export const config = {
  // Steht zwangsläufig offen im Browser. Google nimmt ihn nur von https://ostbahnhofstreetfood.de und nur für die Maps JavaScript API an.
  googleMapsKey: 'AIzaSyArRLQK-DKhxckX5bNMwW1i8cMju1mGDrI',
  // Zähler für Google-Karten: liefert true, solange das Tageskontingent reicht.
  zaehlerUrl: 'https://jrnkmbkiewbkfcpneirx.supabase.co/rest/v1/rpc/claim_streetfood_map_load',
  zaehlerKey: 'sb_publishable_BVSyCKVVQbh7chZ1Qiacgg_UKgx0rAC', // öffentlicher Schlüssel, darf jeder sehen
};
