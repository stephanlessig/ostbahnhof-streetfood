// „Problem melden“ im Chat: Der Stand schreibt, was los ist, und wählt, wer es erfährt.
const DE_AN = { kaeufer: 'an Besteller', leitung: 'an den Website-Betreiber', beide: 'an Besteller und Website-Betreiber' };
const EN_AN = { kaeufer: 'to customers', leitung: 'to the website operator', beide: 'to customers and the website operator' };

export const PROBLEM = {
  de: {
    frage: 'Was ist los? Schreib höchstens 300 Zeichen. Der Text kann an alle gehen, die zu dieser Abholzeit bestellt haben. Bitte keine Namen, Telefonnummern, Links oder Angaben zur Gesundheit, zum Beispiel Allergien. Danach wählst du, wer ihn bekommt. Vorher wird nichts verschickt.',
    gruppe: 'In einer Gruppe antworte bitte direkt auf diese Nachricht.',
    ohneText: 'Ohne Text weiter', abbruch: 'Abbrechen', knopf: { k: (n) => `An ${n} Besteller`, l: () => 'An Website-Betreiber', b: () => 'An beide' },
    verboten: 'Links, E-Mail-Adressen und Telefonnummern können wir nicht verschicken. Bitte schreib den Text ohne sie noch einmal.',
    abgebrochen: 'Abgebrochen, es wurde nichts gemeldet.', zuSpaet: 'Das geht nicht mehr. Tippe bei der Bestellung noch einmal auf „Problem“.',
    ohne: 'Wer soll erfahren, dass es ein Problem gibt?',
    wer: (r, text) => `${r.text ? `„${r.text}“` : 'Ohne Text'}${r.demo ? '\n(Am Demo-Stand verschicken wir keinen eigenen Text, sondern dieses Beispiel.)' : text.trim().length > 300 ? '\n(Gekürzt auf 300 Zeichen.)' : ''}\n\nWer soll das bekommen? Eine neue Nachricht ersetzt den Text.`,
    fertig: (an, r) => `⚠️ Problem gemeldet ${DE_AN[an]}${r.text ? `: „${r.text}“` : '.'}${an === 'leitung' ? '\n\nBesteller sehen auf ihrer Statusseite nur, dass es ein Problem gibt.'
      : `\n\nAlle Besteller dieser Abholzeit sehen es auf ihrer Statusseite. Eine Mitteilung bekommen ${r.erreicht} von ${r.kaeufer}.`}`,
    zeile: (an, text) => ` ${DE_AN[an]}${text ? `: „${text}“` : ''}`,
  },
  en: {
    frage: 'What is wrong? Write up to 300 characters. The text can go to everyone who ordered for this pick-up time. Please do not include names, phone numbers, links or health details such as allergies. You then choose who gets it. Nothing is sent before that.',
    gruppe: 'In a group, please reply directly to this message.',
    ohneText: 'Continue without text', abbruch: 'Cancel', knopf: { k: (n) => `To ${n} ${n === 1 ? 'customer' : 'customers'}`, l: () => 'To website operator', b: () => 'To both' },
    verboten: 'We cannot send links, email addresses or phone numbers. Please write the text again without them.',
    abgebrochen: 'Cancelled, nothing was reported.', zuSpaet: 'That is no longer possible. Tap “Problem” on the order again.',
    ohne: 'Who should know that there is a problem?',
    wer: (r, text) => `${r.text ? `“${r.text}”` : 'Without text'}${r.demo ? '\n(The demo stall does not send your own text, but this example.)' : text.trim().length > 300 ? '\n(Shortened to 300 characters.)' : ''}\n\nWho should get this? A new message replaces the text.`,
    fertig: (an, r) => `⚠️ Problem reported ${EN_AN[an]}${r.text ? `: “${r.text}”` : '.'}${an === 'leitung' ? '\n\nCustomers only see on their status page that there is a problem.'
      : `\n\nAll customers with this pick-up time see it on their status page. ${r.erreicht} of ${r.kaeufer} get a notification.`}`,
    zeile: (an, text) => ` ${EN_AN[an]}${text ? `: “${text}”` : ''}`,
  },
};

export function meldungFragen(schritt, id, s, n) {
  const t = PROBLEM[s];
  const knopf = (text, tat) => ({ text, callback_data: `q:${tat}:${id}` });
  return { reply_markup: { inline_keyboard: schritt === 'text' ? [[knopf(t.ohneText, 'o'), knopf(t.abbruch, 'x')]]
    : [...(n ? [[knopf(t.knopf.k(n), 'k')]] : []), [knopf(t.knopf.l(), 'l')], [...(n ? [knopf(t.knopf.b(), 'b')] : []), knopf(t.abbruch, 'x')]] } };
}
// Steht nach „Problem gemeldet um … Uhr“ in der Bestellung.
export const problemZeile = (a, s) => a.status === 'problem' && a.problem_an ? PROBLEM[s].zeile(a.problem_an, a.problem_text) : '';
