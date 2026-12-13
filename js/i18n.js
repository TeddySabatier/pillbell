// Language: English or French. Every visible text is written as L('English', 'Français'), so the two
// versions sit side by side in the code. The choice is read once at start-up; changing it in Settings
// reloads the page. The service worker has no localStorage: it calls setLang() with the language the
// page copied into IndexedDB.
const KEY = 'pillbell.v2';
function pick(pref) {
  const p = pref === 'en' || pref === 'fr' ? pref : (globalThis.navigator?.languages?.[0] || globalThis.navigator?.language || 'en');
  return /^fr/i.test(p) ? 'fr' : 'en';
}
let pref = 'auto';
try { pref = JSON.parse(globalThis.localStorage?.getItem(KEY) || 'null')?.settings?.lang || 'auto'; } catch (e) { /* default */ }
export let lang = pick(pref);
export const setLang = p => { lang = pick(p); };
export const L = (en, fr) => (lang === 'fr' ? fr : en);
export const locale = () => (lang === 'fr' ? 'fr-FR' : 'en-GB');
// Language choices for the Settings picker: 'auto' follows the phone.
export const LANGS = [['auto', () => L('Phone language', 'Langue du téléphone')], ['en', () => 'English'], ['fr', () => 'Français']];
