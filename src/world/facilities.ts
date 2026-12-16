import type { Team } from '../engine/types';
import type { GameState } from './state';
import { addMessage } from './season';

export type FacilityKey = 'training' | 'medical' | 'youth' | 'arena' | 'scouting' | 'fanzone' | 'housing';
export const FACILITIES: Record<FacilityKey, { name: string; icon: string; effect: string }> = {
  training: { name: 'Trainingszentrum', icon: '🏋️', effect: 'Schnellere Entwicklung aller Spieler' },
  medical: { name: 'Medizin & Reha', icon: '🩺', effect: 'Verletzte Spieler kehren schneller zurück' },
  youth: { name: 'Jugendakademie', icon: '🌱', effect: 'Bessere Jugendspieler (nur Europa)' },
  arena: { name: 'Arena & Fan-Erlebnis', icon: '🏟️', effect: 'Mehr Zuschauer und bessere Fan-Stimmung' },
  scouting: { name: 'Rekrutierungszentrum', icon: '🔭', effect: 'Genauere Einschätzung fremder Spieler und Talente (Potenzial-Spanne enger)' },
  fanzone: { name: 'Fanzone', icon: '📣', effect: 'Mehr Fanartikel-Umsatz und bessere Stimmung' },
  housing: { name: 'Spielerunterkunft', icon: '🏠', effect: 'Spieler fühlen sich wohler (Moral) und Free Agents kommen lieber' },
};
/** Neue Einrichtungen starten auf Stufe 1 bzw. nach Prestige. */
const NEW_KEYS: FacilityKey[] = ['scouting', 'fanzone', 'housing'];
export const MAX_LEVEL = 5;

/** Startstufen nach Prestige (1–5). */
export function defaultFacilities(t: Team): Record<FacilityKey, number> {
  const l = Math.max(1, Math.min(4, Math.round(1 + t.prestige / 30)));
  return { training: l, medical: l, youth: l, arena: Math.max(1, Math.min(4, l + (t.market >= 4 ? 1 : 0))), scouting: Math.max(1, l - 1), fanzone: Math.max(1, l - 1), housing: l };
}
export function facilities(t: Team): Record<FacilityKey, number> {
  const f = (t.facilities ??= defaultFacilities(t)) as Record<FacilityKey, number>;
  if (f.housing === undefined) { const d = defaultFacilities(t); for (const k of NEW_KEYS) f[k] ??= d[k]; } // ältere Spielstände
  return f;
}
/** Abweichung vom Ligastandard (Stufe 2,5): −1,5 … +2,5 */
export function facBonus(t: Team | undefined, k: FacilityKey) { return t ? facilities(t)[k] - 2.5 : 0; }

export function upgradeCost(t: Team, k: FacilityKey) {
  const lvl = facilities(t)[k];
  return Math.round(t.finances.budget * 0.035 * lvl / 10000) * 10000;
}
/** Zusätzliche laufende Kosten pro Monat für Ausbauten über das Ausgangsniveau des Klubs hinaus (mindestens Ligastandard, Summe 10).
 *  Die Start-Einrichtungen sind in den Einnahmen schon eingepreist. */
export function facilityUpkeep(t: Team) {
  const f = facilities(t);
  const d = defaultFacilities(t);
  t.facBase ??= d.training + d.medical + d.youth + d.arena;
  const extra = NEW_KEYS.reduce((a, k) => a + Math.max(0, f[k] - d[k]), 0);
  return t.finances.budget * 0.002 * (Math.max(0, f.training + f.medical + f.youth + f.arena - Math.max(10, t.facBase)) + extra);
}

export function upgradeFacility(s: GameState, k: FacilityKey): string | null {
  const t = s.teams[s.userTeamId];
  const f = facilities(t);
  if (f[k] >= MAX_LEVEL) return 'Höchste Stufe erreicht.';
  const cost = upgradeCost(t, k);
  if (t.finances.cash < cost) return 'Nicht genug Geld auf dem Konto.';
  t.finances.cash -= cost; t.finances.expenses += cost;
  f[k]++;
  addMessage(s, { from: 'Geschäftsführung', subject: `${FACILITIES[k].name} ausgebaut`, body: `${FACILITIES[k].name} ist jetzt auf Stufe ${f[k]}. ${FACILITIES[k].effect}.`, kind: 'board' });
  return null;
}

/** KI-Klubs mit viel Geld auf dem Konto bauen einmal pro Saison ihre schwächste Einrichtung aus. */
export function aiFacilityInvest(s: GameState) {
  for (const t of Object.values(s.teams)) {
    if (t.id === s.userTeamId || t.finances.cash < t.finances.budget * 0.45) continue;
    const f = facilities(t);
    const k = (Object.keys(f) as FacilityKey[]).filter(x => f[x] < MAX_LEVEL && !(x === 'youth' && t.leagueId === 'NBA')).sort((a, b) => f[a] - f[b])[0];
    if (!k) continue;
    const cost = upgradeCost(t, k);
    if (t.finances.cash - cost < t.finances.budget * 0.25) continue;
    t.finances.cash -= cost; t.finances.expenses += cost; f[k]++;
  }
}
