import { teamName } from './state';
// No-Trade-Klausel: erfahrene Spieler (ab 28) lassen sich bei Vertragsabschluss ein Vetorecht gegen Trades geben.
// Dafür verlangen sie etwas weniger Gehalt. Wird der Spieler mit seiner Zustimmung getradet, erlischt die Klausel (wie in der NBA).
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { rankInLeague } from './create';

export const NTC_FACTOR = 0.95; // Forderung sinkt um ca. 5 %
export const NTC_AGE = 28;

export function ntcEligible(s: GameState, p: Player): boolean {
  return s.season - p.born >= NTC_AGE;
}

export function hasNtc(p: Player): boolean {
  return !!p.contract?.noTrade;
}

/** Stimmt der Spieler einem Wechsel zu toTeamId zu? Unzufriedene oder abgeschobene Spieler stimmen zu, ehrgeizige gehen zu einem Titelkandidaten. */
export function ntcConsent(s: GameState, p: Player, toTeamId: string): { ok: boolean; reason: string } {
  if (!hasNtc(p)) return { ok: true, reason: '' };
  const to = s.teams[toTeamId];
  const name = `${p.firstName} ${p.lastName}`;
  if (p.transferListed || p.morale < 45) return { ok: true, reason: `${name} verzichtet auf sein Veto, er will ohnehin weg.` };
  const rTo = rankInLeague(s, toTeamId);
  const rFrom = p.teamId ? rankInLeague(s, p.teamId) : 99;
  if (rTo <= 4 && rTo < rFrom && p.hidden.ambition >= 55) return { ok: true, reason: `${name} stimmt zu: ${teamName(to)} spielt um den Titel.` };
  return { ok: false, reason: `${name} hat eine No-Trade-Klausel und legt sein Veto gegen den Wechsel zu ${teamName(to)} ein.` };
}
