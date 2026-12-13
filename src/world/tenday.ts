// Zehn-Tages-Verträge (NBA): ab 5. Januar bis Ende der regulären Saison. Minimum-Gehalt, zählen zum Kader.
// Pro Spieler höchstens zwei hintereinander beim selben Klub, danach nur noch ein normaler Vertrag.
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { teamPlayers, dayOfDate, fmtMoney } from './state';
import { Rng } from '../engine/rng';
import { freeJersey, rosterLimits } from './manage';
import { addMessage } from './season';
import { logTx } from './txlog';

export const TEN_DAYS = 10;
export const TEN_DAY_MAX = 2;

/** Härtefall-Ausnahme: Fallen mindestens 4 Spieler länger aus (14+ Tage), darf ein 16. Spieler per Zehn-Tages-Vertrag kommen, auch vor Januar. */
export const HARDSHIP_INJURED = 4;
export function hardship(s: GameState): boolean {
  const t = s.teams[s.userTeamId];
  if (t.leagueId !== 'NBA' || s.phase !== 'season' || s.leagues.NBA.phase !== 'regular') return false;
  return teamPlayers(s, t.id).filter(p => !p.youth && p.injury && p.injury.daysOut >= 14).length >= HARDSHIP_INJURED;
}

export function tenDayOpen(s: GameState): boolean {
  const t = s.teams[s.userTeamId];
  if (t.leagueId !== 'NBA' || s.phase !== 'season' || s.leagues.NBA.phase !== 'regular') return false;
  return s.day >= dayOfDate(s, s.season, 1, 5) || hardship(s);
}

/** Wie viele Zehn-Tages-Verträge er diese Saison schon bei dir hatte. */
export function tenDayCount(s: GameState, p: Player): number {
  const l = p.tenDayLog; return l && l.season === s.season && l.team === s.userTeamId ? l.n : 0;
}

export function tenDayBlock(s: GameState, p: Player): string | null {
  if (!tenDayOpen(s)) return s.teams[s.userTeamId].leagueId !== 'NBA' ? 'Nur in der NBA' : 'Erst ab 5. Januar bis zum Ende der regulären Saison (vorher nur mit Härtefall-Ausnahme bei 4 Langzeitverletzten)';
  if (p.teamId || p.draftYear || p.retired || p.fpool || p.waiver) return 'Nur freie Spieler';
  if (tenDayCount(s, p) >= TEN_DAY_MAX) return 'Schon zwei Zehn-Tages-Verträge: jetzt nur noch ein normaler Vertrag';
  if (teamPlayers(s, s.userTeamId).filter(x => !x.youth).length >= rosterLimits('NBA').max + (hardship(s) ? 1 : 0)) return hardship(s) ? 'Auch mit Härtefall-Ausnahme ist der Kader voll (max. 16)' : 'Kader ist voll (max. 15)';
  return null;
}

export function signTenDay(s: GameState, p: Player): string | null {
  const why = tenDayBlock(s, p); if (why) return why;
  const n = tenDayCount(s, p) + 1;
  p.tenDayLog = { season: s.season, team: s.userTeamId, n };
  p.tenDay = { until: s.day + TEN_DAYS, n };
  p.teamId = s.userTeamId;
  p.contract = { salary: s.leagues.NBA.minSalary, expires: s.season };
  p.jersey = freeJersey(s, s.userTeamId, new Rng(s.day + p.born));
  p.morale = Math.max(p.morale, 65); p.mood = 'Will sich empfehlen';
  logTx(s, '⏱️', `${p.firstName} ${p.lastName}: ${n}. Zehn-Tages-Vertrag`, p.id);
  return null;
}

/** Fest übernehmen: Minimum-Vertrag bis Saisonende (optional ein Jahr mehr). */
export function convertTenDay(s: GameState, p: Player, extraYear = false): string {
  if (!p.tenDay) return '';
  p.tenDay = undefined;
  p.contract = { salary: s.leagues.NBA.minSalary, expires: s.season + (extraYear ? 1 : 0) };
  p.morale = Math.min(100, p.morale + 10); p.mood = 'Hat sich einen Vertrag erspielt';
  logTx(s, '✍️', `${p.firstName} ${p.lastName} fest übernommen: Minimum bis ${p.contract.expires}`, p.id);
  return `${p.lastName} bleibt bis Saisonende${extraYear ? ' plus ein Jahr' : ''}.`;
}

function endTenDay(s: GameState, p: Player) {
  const n = p.tenDay?.n ?? 1;
  p.tenDay = undefined; p.teamId = null; p.contract = null; p.role = undefined;
  const t = s.teams[s.userTeamId];
  t.tactics.starters = t.tactics.starters?.includes(p.id) ? null : t.tactics.starters;
  addMessage(s, { from: 'Verträge', subject: `Zehn-Tages-Vertrag von ${p.lastName} ausgelaufen`, kind: 'contract', playerId: p.id,
    body: n < TEN_DAY_MAX ? `${p.firstName} ${p.lastName} ist wieder Free Agent. Du kannst ihm noch einen zweiten Zehn-Tages-Vertrag geben (${fmtMoney(s.leagues.NBA.minSalary, '$')}).` : `${p.firstName} ${p.lastName} ist wieder Free Agent. Nach zwei Zehn-Tages-Verträgen geht es nur noch mit einem normalen Vertrag.` });
}

/** Täglich: abgelaufene Verträge beenden; zum Ende der regulären Saison laufen alle aus. */
export function tenDayTick(s: GameState) {
  const over = s.leagues.NBA.phase !== 'regular';
  for (const p of Object.values(s.players)) if (p.tenDay && (over || s.day >= p.tenDay.until)) endTenDay(s, p);
}

export function releaseTenDay(s: GameState, p: Player) { if (p.tenDay) endTenDay(s, p); }
