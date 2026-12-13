import type { GameState } from './state';
import type { Player } from '../engine/types';
import { addMessage } from './season';
import { askingSalary, freeJersey, rosterLimits } from './manage';
import { teamPlayers } from './state';
import { Rng } from '../engine/rng';
import { logTx } from './txlog';

/** Two-Way-Verträge (nur NBA): bis zu 3 Plätze, zählen nicht zum Kader und nicht zum Salary Cap,
 *  höchstens 50 Spiele pro Saison im NBA-Kader, keine Playoffs. Sonst spielt der Spieler in der G League. */
export const TWO_WAY_SLOTS = 3;
export const TWO_WAY_GAMES = 50;

export const twoWaySalary = (s: GameState) => Math.round(s.leagues.NBA.minSalary * 0.5 / 10000) * 10000;

export function twoWayPlayers(s: GameState, teamId: string): Player[] {
  return Object.values(s.players).filter(p => p.teamId === teamId && p.twoWay);
}
/** Gehälter der Two-Way-Spieler (zählen nicht zum Cap, kosten aber Geld). */
export function twoWayPay(s: GameState, teamId: string) {
  return twoWayPlayers(s, teamId).reduce((x, p) => x + (p.contract?.salary ?? 0), 0);
}
/** NBA-Saisons, die der Spieler schon gespielt hat (Two-Way nur bis 3). */
export function nbaSeasons(p: Player) {
  return new Set(p.stats.filter(x => x.league === 'NBA' && !x.playoffs && x.s.gp > 0).map(x => x.season)).size;
}

/** Grund, warum der Spieler keinen Two-Way-Vertrag bekommen kann, sonst null. */
export function twoWayBlock(s: GameState, p: Player): string | null {
  const t = s.teams[s.userTeamId];
  if (t.leagueId !== 'NBA') return 'Two-Way-Verträge gibt es nur in der NBA';
  if (p.teamId || p.draftYear || p.retired || p.fpool) return 'Nur vereinslose Spieler';
  if (p.waiver) return 'Steht noch auf der Waiver-Liste';
  if (twoWayPlayers(s, t.id).length >= TWO_WAY_SLOTS) return `Alle ${TWO_WAY_SLOTS} Two-Way-Plätze sind belegt`;
  if (s.season - p.born > 25) return 'Nur für Spieler bis 25';
  if (nbaSeasons(p) > 3) return 'Zu viel NBA-Erfahrung (höchstens 3 Saisons)';
  if (askingSalary(s, p, 'NBA') > s.leagues.NBA.minSalary * 1.25) return 'Will einen normalen NBA-Vertrag';
  return null;
}

export function signTwoWay(s: GameState, p: Player): string | null {
  const why = twoWayBlock(s, p);
  if (why) return why;
  const rng = new Rng(s.rng ^ p.born);
  p.teamId = s.userTeamId;
  p.contract = { salary: twoWaySalary(s), expires: s.season + (s.phase === 'offseason' ? 2 : 1) };
  p.twoWay = { gp: 0 };
  p.jersey = freeJersey(s, s.userTeamId, rng);
  p.morale = Math.max(p.morale, 60);
  logTx(s, '🏟️', `${p.firstName} ${p.lastName}: Two-Way-Vertrag`, p.id);
  addMessage(s, { from: 'Verträge', subject: `${p.firstName} ${p.lastName}: Two-Way-Vertrag`, kind: 'contract', playerId: p.id,
    body: `${p.lastName} unterschreibt einen Two-Way-Vertrag. Er trainiert und spielt in der G League und kann bis zu ${TWO_WAY_GAMES} Spiele pro Saison im NBA-Kader stehen. Im Kader auf „Hochziehen“ tippen, damit er für NBA-Spiele zur Verfügung steht.` });
  return null;
}

/** Für NBA-Spiele bereitstellen oder zurück in die G League schicken. */
export function toggleCallUp(s: GameState, p: Player) {
  if (!p.twoWay) return;
  p.twoWay.up = !p.twoWay.up;
}

/** Spieler, die heute zusätzlich zum Kader für das Spiel in Frage kommen. */
export function calledUp(s: GameState, teamId: string, playoff: boolean): Player[] {
  if (playoff || teamId !== s.userTeamId) return [];
  return twoWayPlayers(s, teamId).filter(p => p.twoWay!.up && p.twoWay!.gp < TWO_WAY_GAMES && !(p.injury && p.injury.daysOut > 0));
}

/** Nach einem Spiel: Einsätze zählen, am Limit zurück in die G League. */
export function countTwoWayGames(s: GameState, ids: string[]) {
  for (const id of ids) {
    const p = s.players[id];
    if (!p?.twoWay || p.teamId !== s.userTeamId) continue;
    p.twoWay.gp++;
    if (p.twoWay.gp === TWO_WAY_GAMES - 5) addMessage(s, { from: 'Verträge', subject: `${p.lastName}: noch 5 NBA-Spiele`, kind: 'contract', playerId: p.id, body: `${p.firstName} ${p.lastName} hat ${p.twoWay.gp} von ${TWO_WAY_GAMES} erlaubten NBA-Spielen. Danach geht es nur mit einem normalen Vertrag weiter.`, action: { label: 'Zum Kader', route: '#/roster' } });
    if (p.twoWay.gp >= TWO_WAY_GAMES) { p.twoWay.up = false; addMessage(s, { from: 'Verträge', subject: `${p.lastName} hat das Two-Way-Limit erreicht`, kind: 'contract', playerId: p.id, body: `${p.firstName} ${p.lastName} darf in dieser Saison nicht mehr für die NBA auflaufen. Mit einem normalen Vertrag (Umwandeln im Kader) bleibt er dabei.`, action: { label: 'Zum Kader', route: '#/roster' } }); }
  }
}

export function convertBlock(s: GameState, p: Player): string | null {
  if (!p.twoWay) return 'Kein Two-Way-Spieler';
  const lim = rosterLimits('NBA');
  if (teamPlayers(s, s.userTeamId).filter(x => !x.youth).length >= lim.max) return `Kader ist voll (max. ${lim.max})`;
  return null;
}
/** In einen normalen Vertrag umwandeln: Minimum-Gehalt bis Saisonende plus ein Jahr. */
export function convertTwoWay(s: GameState, p: Player): string | null {
  const why = convertBlock(s, p);
  if (why) return why;
  p.twoWay = undefined;
  p.contract = { salary: s.leagues.NBA.minSalary, expires: s.season + 1 };
  p.morale = Math.min(100, p.morale + 12);
  logTx(s, '⬆️', `${p.firstName} ${p.lastName}: Two-Way in NBA-Vertrag umgewandelt`, p.id);
  addMessage(s, { from: 'Verträge', subject: `${p.lastName} bekommt einen NBA-Vertrag`, kind: 'contract', playerId: p.id, body: `Der Two-Way-Vertrag von ${p.firstName} ${p.lastName} wurde in einen normalen Vertrag umgewandelt (Minimum bis ${s.season + 1}). Er zählt jetzt zum Kader und zum Salary Cap.` });
  return null;
}
/** Two-Way-Spieler entlassen kostet nur das restliche Gehalt dieser Saison. */
export function releaseTwoWay(s: GameState, p: Player) {
  if (!p.twoWay) return;
  const t = s.teams[s.userTeamId];
  if (s.phase !== 'offseason' && p.contract) { const c = Math.round(p.contract.salary * 0.5); t.finances.cash -= c; }
  logTx(s, '✂️', `${p.firstName} ${p.lastName}: Two-Way-Vertrag aufgelöst`, p.id);
  p.twoWay = undefined; p.teamId = null; p.contract = null; p.morale = 40; p.role = undefined;
}
/** Saisonwechsel: Spielzähler zurücksetzen. */
export function resetTwoWay(s: GameState) {
  for (const p of Object.values(s.players)) if (p.twoWay) { p.twoWay.gp = 0; p.twoWay.up = false; }
}
