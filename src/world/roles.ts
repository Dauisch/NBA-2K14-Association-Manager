// Kaderrollen (wie im FM): legen fest, wie viel Spielzeit ein Spieler erwartet.
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { teamPlayers } from './state';

export type Role = 'star' | 'starter' | 'rotation' | 'bench' | 'prospect';
export const ROLE_NAMES: Record<Role, string> = { star: 'Star', starter: 'Starter', rotation: 'Rotation', bench: 'Bank', prospect: 'Talent' };
export const ROLE_MIN: Record<Role, number> = { star: 32, starter: 27, rotation: 18, bench: 8, prospect: 10 };
const ORDER: Role[] = ['star', 'starter', 'rotation', 'bench', 'prospect'];

/** Rolle, die der Spieler selbst für angemessen hält (nach Rang im Kader). */
export function expectedRole(s: GameState, p: Player): Role {
  if (!p.teamId) return 'rotation';
  const ps = teamPlayers(s, p.teamId).filter(x => !x.youth).sort((a, b) => b.ovr - a.ovr);
  const i = ps.indexOf(p);
  if (s.season - p.born <= 21 && i >= 5) return 'prospect';
  return i === 0 && p.ovr >= ps[1]?.ovr + 3 ? 'star' : i < 5 ? 'starter' : i < 9 ? 'rotation' : 'bench';
}

export function roleOf(s: GameState, p: Player): Role { return (p.role as Role | undefined) ?? expectedRole(s, p); }

/** Rolle setzen. Eine Herabstufung unter die eigene Erwartung kostet Moral, eine Aufwertung freut. Rückgabe: Hinweistext. */
export function setRole(s: GameState, p: Player, r: Role): string {
  const exp = expectedRole(s, p);
  const d = ORDER.indexOf(r) - ORDER.indexOf(exp);
  p.role = r;
  if (r === 'prospect' && s.season - p.born > 23) { p.morale = Math.max(0, p.morale - 6); return `${p.lastName} fühlt sich mit ${s.season - p.born} nicht mehr als Talent.`; }
  if (d > 0) { p.morale = Math.max(0, p.morale - 4 * d * (0.6 + p.hidden.ego / 100)); p.mood = `Enttäuscht über die Rolle „${ROLE_NAMES[r]}“`; return `${p.lastName} ist enttäuscht über die neue Rolle.`; }
  if (d < 0) { p.morale = Math.min(100, p.morale + 3 * -d); p.mood = `Stolz auf die Rolle „${ROLE_NAMES[r]}“`; return `${p.lastName} freut sich über das Vertrauen.`; }
  return `${p.lastName}: Rolle „${ROLE_NAMES[r]}“.`;
}
