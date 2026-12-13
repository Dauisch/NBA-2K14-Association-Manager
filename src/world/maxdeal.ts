// NBA-Maximalgehalt nach Dienstjahren: bis 6 Jahre 25 % des Caps, 7–9 Jahre 30 %, ab 10 Jahren 35 %.
// Supermax (35 % schon ab 7 Jahren): bei Verlängerung mit dem eigenen Klub nach MVP/DPOY (letzte 3 Saisons) oder All-Star (letzte Saison).
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { nbaSeasons } from './twoway';

/** Dienstjahre in der NBA; generierte Spieler ohne Statistik werden nach Alter geschätzt. */
export function nbaYears(s: GameState, p: Player): number {
  const n = nbaSeasons(p);
  const hasHistory = p.stats.some(x => x.league === 'NBA');
  return hasHistory ? n : Math.max(n, s.season - p.born - 21);
}

export function supermaxEligible(s: GameState, p: Player): boolean {
  if (nbaYears(s, p) < 7) return false;
  return (s.awards ?? []).some(a => a.playerId === p.id && a.league === 'NBA' && ((['MVP', 'Defensive Player of the Year'].includes(a.award) && a.season >= s.season - 2) || ((a.award === 'All-Star' || a.award.startsWith('All-NBA')) && a.season >= s.season - 1)));
}

/** Höchstes erlaubtes Jahresgehalt (NBA). own = Verlängerung beim eigenen Klub (Supermax möglich). */
export function maxSalary(s: GameState, p: Player, own = false): { amount: number; pct: number; label: string } {
  const cap = s.leagues.NBA.salaryCap;
  const y = nbaYears(s, p);
  let pct = y >= 10 ? 0.35 : y >= 7 ? 0.3 : 0.25;
  let label = y >= 10 ? 'Max (35 %, 10+ Jahre)' : y >= 7 ? 'Max (30 %, 7–9 Jahre)' : 'Max (25 %, bis 6 Jahre)';
  if (own && pct < 0.35 && supermaxEligible(s, p)) { pct = 0.35; label = 'Supermax (35 %)'; }
  return { amount: Math.round(cap * pct / 10000) * 10000, pct, label };
}
