// Deutsch und Englisch. Beide Fassungen stehen im Code nebeneinander: L('Stände', 'Stalls').
export let sprache = 'de';
export const setzeSprache = (s) => { sprache = s === 'en' ? 'en' : 'de'; };
export const L = (de, en) => sprache === 'en' ? en : de;

// Deutsch liegt unter /, Englisch unter /en/. Dateien werden deshalb immer von der Wurzel aus geladen, nicht relativ zur Seite.
export const WURZEL = new URL('./', import.meta.url).href;
export const startSprache = (url, wurzel, gewaehlt, browser) =>
  url.startsWith(`${wurzel}en/`) ? 'en' : gewaehlt ?? (/^de/i.test(browser) ? 'de' : 'en');
export const sprachAdresse = (url, wurzel, s) => {
  const { search, hash } = new URL(url);
  return wurzel + (s === 'en' ? 'en/' : '') + search + hash;
};

const MONATE = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
// Wandelt ISO-Daten in beliebigem Text um: 2026-12-31 wird 31.12.2026 oder 31 Dec 2026.
export const datum = (t) => String(t ?? '')
  .replace(/(\d{4})-(\d{2})-(\d{2})/g, (_, j, m, d) => L(`${d}.${m}.${j}`, `${+d} ${MONATE[m - 1]} ${j}`))
  .replace(/(\d{4})-(0[1-9]|1[0-2])(?!\d)/g, (_, j, m) => L(`${m}/${j}`, `${MONATE[m - 1]} ${j}`));
export const euro = (cent) => {
  const n = (cent / 100).toFixed(2);
  return L(`${n.replace('.', ',')}\u00a0€`, `€${n}`);
};

const FLAGGEN = {
  de: '<path d="M0 0h24v5.4H0z"/><path fill="#d00" d="M0 5.3h24v5.4H0z"/><path fill="#ffce00" d="M0 10.6h24V16H0z"/>',
  en: `<path fill="#fff" d="M0 0h24v16H0z"/><path stroke="#b22234" stroke-width="1.23" d="${[0, 1, 2, 3, 4, 5, 6].map((i) => `M0 ${(0.62 + i * 2.46).toFixed(2)}h24`).join('')}"/><path fill="#3c3b6e" d="M0 0h10.500v8.600H0z"/><path stroke="#fff" stroke-linecap="round" d="${[1.7, 4.3, 6.9].flatMap((y) => [1.7, 4.1, 6.5, 8.9].map((x) => `M${x} ${y}h0`)).join('')}"/>`,
};
export const flaggen = () => [['de', 'Deutsch'], ['en', 'English']].map(([k, name]) =>
  `<button type="button" data-sprache="${k}" lang="${k}" aria-label="${name}" title="${name}" aria-pressed="${k === sprache}"><svg viewBox="0 0 24 16" aria-hidden="true">${FLAGGEN[k]}</svg></button>`).join('');
