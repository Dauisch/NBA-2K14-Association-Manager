// Deutsche Zahlendarstellung: Dezimalkomma statt Punkt (Luis 11.12.: auf Deutsch überall Komma).
// Englische Oberfläche: Dezimalpunkt und englisches Datum (setLang beim Start aus i18n.ts).
export type Lang = 'de' | 'en';
let LANG: Lang = 'de';
export function setLang(l: Lang) { LANG = l; }
export function lang(): Lang { return LANG; }
export function locale() { return LANG === 'en' ? 'en-US' : 'de-DE'; }
export function dec(v: number | null | undefined, digits = 0): string {
  return v === null || v === undefined ? '–' : LANG === 'en' ? v.toFixed(digits) : v.toFixed(digits).replace('.', ',');
}
