// Testspiele in der Saisonvorbereitung: Eingespieltheit sammeln, Gegner frei wählen, Heimspiele bringen etwas Geld.
import type { GameState, Game } from './state';
import { BASE_TICKET } from './manage';
import { gameId } from './schedule';

export const MAX_FRIENDLIES = 3;

const busy = (s: GameState, teamId: string, day: number) => s.games.some(g => (g.home === teamId || g.away === teamId) && Math.abs(g.day - day) <= 1);

/** Erstes Pflichtspiel des Nutzers (Liga oder Pokal). */
export function firstOfficial(s: GameState): number {
  const days = s.games.filter(g => !g.friendly && (g.home === s.userTeamId || g.away === s.userTeamId)).map(g => g.day);
  return days.length ? Math.min(...days) : s.day;
}

export const friendlies = (s: GameState) => s.games.filter(g => g.friendly && (g.home === s.userTeamId || g.away === s.userTeamId));

/** Freie Termine für ein Testspiel gegen diesen Gegner (vor dem ersten Pflichtspiel, beide Teams frei). */
export function friendlyDays(s: GameState, oppId: string): number[] {
  if (s.phase === 'offseason') return [];
  const end = firstOfficial(s) - 2;
  const out: number[] = [];
  for (let d = s.day + 1; d <= end; d++) if (!busy(s, s.userTeamId, d) && !busy(s, oppId, d)) out.push(d);
  return out;
}

export function canScheduleFriendly(s: GameState): string {
  if (s.phase === 'offseason') return 'Testspiele gibt es in der Saisonvorbereitung';
  if (friendlies(s).filter(g => g.day >= firstOfficial(s) - 30).length >= MAX_FRIENDLIES) return `Höchstens ${MAX_FRIENDLIES} Testspiele`;
  if (firstOfficial(s) - 2 <= s.day) return 'Die Saison hat schon begonnen';
  return '';
}

export function scheduleFriendly(s: GameState, oppId: string, day: number, home: boolean): { ok: boolean; text: string } {
  const why = canScheduleFriendly(s); if (why) return { ok: false, text: why };
  if (!friendlyDays(s, oppId).includes(day)) return { ok: false, text: 'An diesem Tag geht es nicht' };
  const me = s.teams[s.userTeamId];
  const g: Game = { id: gameId(s, me.leagueId), league: me.leagueId, day, home: home ? me.id : oppId, away: home ? oppId : me.id, played: false, cup: 'Testspiel', friendly: true };
  s.games.push(g); s.games.sort((a, b) => a.day - b.day);
  return { ok: true, text: `Testspiel gegen ${s.teams[oppId].name} vereinbart.` };
}

/** Einnahmen eines Testspiels zu Hause (halber Ticketpreis). */
export function friendlyGate(s: GameState, g: Game): number {
  if (!g.friendly || g.home !== s.userTeamId || !g.att) return 0;
  const t = s.teams[g.home];
  return Math.round(g.att * (t.finances.ticketPrice || BASE_TICKET[t.leagueId]) * 0.5);
}
