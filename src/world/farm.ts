// Farmteam: NBA-Klubs schicken junge Spieler in die G League (fehlen dann im NBA-Kader, bekommen aber Spielzeit).
// BBL-Klubs geben U22-Spielern eine Doppellizenz für die ProA: Sie bleiben im BBL-Kader und sammeln zusätzlich Spielzeit (kostet etwas Frische).
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { teamPlayers } from './state';
import { nbaSeasons } from './twoway';
import { logTx } from './txlog';
import { Rng, clamp } from '../engine/rng';

/** G-League-Statistik je Spieler und Saison (simuliert, 2 Spiele pro Woche). */
export interface GLine { season: number; gp: number; min: number; pts: number; reb: number; ast: number; best: number }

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
  const inSeason = Object.values(s.leagues).some(l => l.phase === 'regular');
  for (const p of Object.values(s.players)) {
    const gl = !!p.teamId && s.teams[p.teamId]?.leagueId === 'NBA' && p.teamId === s.userTeamId && (p.farm || (p.twoWay && !p.twoWay.up));
    if (gl && inSeason && !p.injury) glWeek(s, p);
    if (!p.farm) continue;
    if (!p.teamId || p.teamId !== s.userTeamId || s.phase === 'offseason') { p.farm = undefined; continue; }
    if (s.teams[p.teamId].leagueId === 'BBL') p.fitness = Math.max(60, p.fitness - 4);
  }
}

/** Eine G-League-Woche: drei Spiele, Werte aus OVR und Position (wer zu gut ist, dominiert). */
function glWeek(s: GameState, p: Player) {
  const rng = new Rng((s.day * 7919 + p.id.split('').reduce((n, c) => n * 31 + c.charCodeAt(0), 7)) >>> 0);
  const all = (s.gleague ??= {});
  let l = all[p.id];
  if (!l || l.season !== s.season) l = all[p.id] = { season: s.season, gp: 0, min: 0, pts: 0, reb: 0, ast: 0, best: 0 };
  const dom = clamp((p.ovr - 50) / 15, 0, 1.6);
  const big = p.pos === 'C' || p.pos === 'PF', guard = p.pos === 'PG';
  for (let i = 0; i < 2; i++) {
    const min = Math.round(clamp(rng.normal(24 + 8 * dom, 4), 12, 42));
    const f = min / 32;
    const pts = Math.max(0, Math.round(rng.normal((7 + 13 * dom) * f * (0.7 + p.ratings.three / 300 + p.ratings.close / 300), 4)));
    const reb = Math.max(0, Math.round(rng.normal((big ? 7 : 3.5) * (0.8 + dom * 0.4) * f, 2)));
    const ast = Math.max(0, Math.round(rng.normal((guard ? 5.5 : 2) * (0.8 + dom * 0.4) * f * (0.6 + p.ratings.pass / 160), 1.5)));
    l.gp++; l.min += min; l.pts += pts; l.reb += reb; l.ast += ast; l.best = Math.max(l.best, pts);
  }
  p.fitness = Math.max(70, p.fitness - 2);
}

export function glLine(s: GameState, p: Player): GLine | undefined {
  const l = s.gleague?.[p.id];
  return l && l.season === s.season && l.gp ? l : undefined;
}

export function farmPlayers(s: GameState): Player[] { return teamPlayers(s, s.userTeamId).filter(p => p.farm); }
