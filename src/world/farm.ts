// Farmteam: NBA-Klubs schicken junge Spieler in die G League (fehlen dann im NBA-Kader, bekommen aber Spielzeit).
// BBL-Klubs geben U22-Spielern eine Doppellizenz für die ProA: Sie bleiben im BBL-Kader und sammeln zusätzlich Spielzeit (kostet etwas Frische).
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { teamPlayers } from './state';
import { nbaSeasons } from './twoway';
import { logTx } from './txlog';

export function farmName(league: string): string | null {
  return league === 'NBA' ? 'G League' : league === 'BBL' ? 'ProA (Doppellizenz)' : null;
}

export function farmBlock(s: GameState, p: Player): string | null {
  const t = s.teams[s.userTeamId];
  if (p.teamId !== t.id || p.youth || p.twoWay || p.loan) return 'Nur für Spieler deines Kaders';
  if (!farmName(t.leagueId)) return 'Gibt es nur in der NBA (G League) und der BBL (ProA-Doppellizenz)';
  if (s.phase === 'offseason') return 'Erst ab der Saisonvorbereitung';
  if (t.leagueId === 'NBA' && (nbaSeasons(p) > 3 || s.season - p.born >= 26)) return 'Nur junge Spieler: höchstens 3 NBA-Jahre und unter 26';
  if (t.leagueId === 'BBL' && s.season - p.born > 22) return 'Doppellizenz nur bis 22 Jahre';
  return null;
}

export function toggleFarm(s: GameState, p: Player): string {
  const name = farmName(s.teams[s.userTeamId].leagueId) ?? 'Farmteam';
  if (p.farm) { p.farm = undefined; logTx(s, '⬆️', `${p.firstName} ${p.lastName} zurück aus der ${name}`, p.id); return `${p.lastName} ist zurück.`; }
  const why = farmBlock(s, p); if (why) return why;
  p.farm = true;
  const t = s.teams[s.userTeamId];
  if (t.leagueId === 'NBA' && t.tactics.starters?.includes(p.id)) t.tactics.starters = null;
  logTx(s, '⬇️', `${p.firstName} ${p.lastName} in die ${name}`, p.id);
  return t.leagueId === 'NBA' ? `${p.lastName} spielt jetzt in der G League.` : `${p.lastName} hat eine Doppellizenz und spielt zusätzlich in der ProA.`;
}

/** NBA: in der G League fehlt er im Spieltagskader. */
export function inFarmOut(s: GameState, p: Player): boolean { return !!p.farm && !!p.teamId && s.teams[p.teamId]?.leagueId === 'NBA'; }

/** Für das Training: Mindest-Spielzeitanteil durch Farmteam-Einsätze. */
export function farmMinShare(p: Player): number { return p.farm ? 0.5 : 0; }

/** Wöchentlich: Doppellizenz kostet Frische; ältere oder vereinswechselnde Spieler verlieren den Status. */
export function weeklyFarm(s: GameState) {
  for (const p of Object.values(s.players)) {
    if (!p.farm) continue;
    if (!p.teamId || p.teamId !== s.userTeamId || s.phase === 'offseason') { p.farm = undefined; continue; }
    if (s.teams[p.teamId].leagueId === 'BBL') p.fitness = Math.max(60, p.fitness - 4);
  }
}

export function farmPlayers(s: GameState): Player[] { return teamPlayers(s, s.userTeamId).filter(p => p.farm); }
