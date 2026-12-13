// Deutsche Zahlendarstellung: Dezimalkomma statt Punkt (Luis 11.12.: auf Deutsch überall Komma).
export function dec(v: number | null | undefined, digits = 0): string {
  return v === null || v === undefined ? '–' : v.toFixed(digits).replace('.', ',');
}
