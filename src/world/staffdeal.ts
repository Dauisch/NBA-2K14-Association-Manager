// Staff-Verträge: Trainer und Staff haben Laufzeiten. Läuft ein Vertrag aus und du verlängerst nicht, geht er in der Offseason.
// Gute Leute (ab 70) wollen zur Verlängerung etwas mehr als den Marktwert.
import type { Coach } from '../engine/types';
import type { GameState } from './state';
import { fmtMoney } from './state';
import { Rng } from '../engine/rng';
import { coachSalary } from './manage';
import { addMessage } from './season';
import { logTx } from './txlog';

const ROLE: Record<Coach['role'], string> = { head: 'Head Coach', assistant: 'Co-Trainer', dev: 'Development-Coach', scout: 'Chefscout', medical: 'Physio / Arzt' };

/** Letzte Saison des Vertrags, bei alten Spielständen (nie gepflegte Laufzeit) mindestens die laufende Saison + 1. */
export function staffUntil(s: GameState, c: Coach): number {
  return c.expires < s.season ? s.season + 1 : c.expires;
}
export function staffExpiring(s: GameState, c: Coach): boolean { return staffUntil(s, c) <= s.season; }

export function staffAsk(s: GameState, c: Coach): number {
  const lg = s.teams[s.userTeamId].leagueId;
  return Math.round(coachSalary(c, lg) * (c.rating >= 70 ? 1.15 : 1.05) / 10000) * 10000;
}

export function extendStaff(s: GameState, c: Coach, years = 2): string {
  if (c.noExt === s.season) return `${c.name} will nach dem abgelehnten Angebot diese Saison nicht verlängern.`;
  const ask = staffAsk(s, c);
  c.salary = ask;
  c.expires = Math.max(staffUntil(s, c), s.season) + years;
  const cur = s.leagues[s.teams[s.userTeamId].leagueId].currency;
  logTx(s, '🧑‍💼', `${ROLE[c.role]} ${c.name} verlängert bis ${c.expires - 1}/${String(c.expires).slice(2)} (${fmtMoney(ask, cur)} pro Saison)`);
  return `${c.name} verlängert um ${years} Jahre.`;
}

/** Laufzeit beim Einstellen: 2 Spielzeiten. */
export function hireTerm(s: GameState): number { return (s.phase === 'offseason' ? s.season + 1 : s.season) + 1; }

/** In processExpiring: eigene auslaufende Verträge enden, KI verlängert stillschweigend. */
export function processStaffExpiry(s: GameState) {
  const rng = new Rng(s.seed + s.season * 17);
  for (const c of Object.values(s.coaches)) {
    if (!c.teamId) continue;
    if (c.teamId !== s.userTeamId) { if (c.expires <= s.season) c.expires = s.season + rng.int(1, 3); continue; }
    if (c.expires < s.season) { c.expires = s.season + 1; continue; } // alter Spielstand
    if (c.expires > s.season) continue;
    c.teamId = null;
    addMessage(s, { from: 'Staff', subject: `${c.name} verlässt den Klub`, body: `Der Vertrag von ${ROLE[c.role]} ${c.name} ist ausgelaufen. Die Stelle ist frei, neue Leute findest du auf der Staff-Seite.`, kind: 'staff', action: { label: 'Zum Staff', route: '#/staff' } });
    logTx(s, '👋', `${ROLE[c.role]} ${c.name}: Vertrag ausgelaufen`);
  }
}
