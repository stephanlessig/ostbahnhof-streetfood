// Erfundene Stände zum Ausprobieren: der erste für den Stand-Zugang, beide für das Bestellformular. Sie erscheinen in keiner Liste.
// Namen und Preise stehen auch in supabase/bestellformular.sql, ein Test vergleicht beides.
export const DEMO_ID = 'demo-stand';
export const demo = {
  id: DEMO_ID, name: 'Demo-Stand', motiv: 'burger', status: 'erfunden', zugehoerigkeit_markt: 'sicher',
  kueche: 'Erfundener Stand zum Ausprobieren',
  beschreibung: 'Diesen Stand gibt es nicht. Hier lässt sich testen, wie Änderungen aus dem Stand-Zugang auf der Website aussehen.',
  koordinaten: { lat: 52.5117, lng: 13.4347 }, kontakt: { social: {} }, lieferdienste: {}, quellen: [],
  oeffnungszeiten: { mo: '11:00-20:00', di: '11:00-20:00', mi: '11:00-20:00', do: '11:00-20:00', fr: '11:00-22:00', sa: '12:00-22:00', so: 'geschlossen' },
  speisekarte: {
    preisart: 'Erfundene Preise', stand_der_preise: '2027-01-01',
    kategorien: [
      { kategorie: 'Burger', gerichte: [
        { name: 'Bahnsteig-Burger', hinweis: 'Rind, Cheddar, Gurke', preis_eur: 8.5 },
        { name: 'Gleis-7-Burger', hinweis: 'scharf, mit Jalapeños', preis_eur: 9.5 },
        { name: 'Grüner Umsteiger', hinweis: 'vegan, mit Linsenpatty', preis_eur: 9 },
      ] },
      { kategorie: 'Beilagen', gerichte: [
        { name: 'Pommes', preis_eur: null, varianten_eur: { klein: 3.5, groß: 4.5 } },
        { name: 'Krautsalat', preis_eur: 3 },
      ] },
      { kategorie: 'Getränke', gerichte: [{ name: 'Hausgemachte Limo', preis_eur: 3.5 }] },
    ],
  },
};
export const demo2 = {
  id: 'demo-nudelbar', name: 'Demo-Nudelbar', motiv: 'nudeln', status: 'erfunden', zugehoerigkeit_markt: 'sicher',
  kueche: 'Erfundener Stand zum Ausprobieren',
  beschreibung: 'Diesen Stand gibt es nicht. Er zeigt, wie eine Bestellung bei mehreren Ständen funktioniert.',
  koordinaten: { lat: 52.5115, lng: 13.4351 }, kontakt: { social: {} }, lieferdienste: {}, quellen: [],
  oeffnungszeiten: demo.oeffnungszeiten,
  speisekarte: {
    preisart: 'Erfundene Preise', stand_der_preise: '2027-01-01',
    kategorien: [
      { kategorie: 'Nudeln', gerichte: [
        { name: 'Gleisnudeln', hinweis: 'mit Gemüse, vegan', preis_eur: 8 },
        { name: 'Weichen-Ramen', hinweis: 'mit Huhn und Ei', preis_eur: 10.5 },
      ] },
      { kategorie: 'Getränke', gerichte: [{ name: 'Eistee', preis_eur: 3 }] },
    ],
  },
};
export const demoEnglisch = {
  'Demo-Nudelbar': 'Demo noodle bar', Nudeln: 'Noodles', Gleisnudeln: 'Track noodles', 'Weichen-Ramen': 'Switch ramen', Eistee: 'Iced tea',
  'mit Gemüse, vegan': 'with vegetables, vegan', 'mit Huhn und Ei': 'with chicken and egg',
  'Diesen Stand gibt es nicht. Er zeigt, wie eine Bestellung bei mehreren Ständen funktioniert.': 'This stall does not exist. It shows how an order from several stalls works.',
  'Demo-Stand': 'Demo stall', 'Erfundener Stand zum Ausprobieren': 'Made-up stall for trying things out',
  'Diesen Stand gibt es nicht. Hier lässt sich testen, wie Änderungen aus dem Stand-Zugang auf der Website aussehen.': 'This stall does not exist. Use it to see how changes made in the stall login appear on the website.',
  'Erfundene Preise': 'Made-up prices', Beilagen: 'Sides', Getränke: 'Drinks', klein: 'small', groß: 'large',
  'Bahnsteig-Burger': 'Platform burger', 'Gleis-7-Burger': 'Track 7 burger', 'Grüner Umsteiger': 'Green connection',
  'Rind, Cheddar, Gurke': 'beef, cheddar, pickles', 'scharf, mit Jalapeños': 'spicy, with jalapeños', 'vegan, mit Linsenpatty': 'vegan, with a lentil patty',
  Pommes: 'Fries', Krautsalat: 'Coleslaw', 'Hausgemachte Limo': 'Homemade lemonade', erfunden: 'made up',
};
