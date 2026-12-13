// Erweiterte Statistiken (Basketball-Reference-Formeln, vereinfacht).
import { emptyStats, type Player, type StatLine } from '../engine/types';
import type { GameState } from './state';

export function addLines(a: StatLine, b: StatLine): StatLine {
  const o = { ...a };
  for (const k in b) (o as any)[k] = ((o as any)[k] ?? 0) + (b as any)[k];
  return o;
}

/** Summe der Statistiken eines Spielers (Filter: Saison/Liga/Playoffs/Team). */
export function playerTotals(p: Player, f: { season?: number; league?: string; playoffs?: boolean; teamId?: string }): StatLine {
  let t = emptyStats();
  for (const x of p.stats) {
    if (f.season !== undefined && x.season !== f.season) continue;
    if (f.league !== undefined && x.league !== f.league) continue;
    if (f.playoffs !== undefined && x.playoffs !== f.playoffs) continue;
    if (f.teamId !== undefined && x.teamId !== f.teamId) continue;
    t = addLines(t, x.s);
  }
  return t;
}

/** Team-Summen einer Saison (alle Spieler, die für das Team gespielt haben). */
const teamCache = new WeakMap<GameState, { day: number; m: Map<string, StatLine> }>();
export function teamTotals(s: GameState, teamId: string, season: number, playoffs: boolean): StatLine {
  let c = teamCache.get(s);
  if (!c || c.day !== s.day) { c = { day: s.day, m: new Map() }; teamCache.set(s, c); }
  const m = c.m;
  const key = `${teamId}|${season}|${playoffs}`;
  const hit = m.get(key);
  if (hit) return hit;
  let t = emptyStats();
  for (const p of Object.values(s.players)) for (const x of p.stats) if (x.teamId === teamId && x.season === season && x.playoffs === playoffs) t = addLines(t, x.s);
  m.set(key, t);
  return t;
}

export interface Adv {
  ts: number; efg: number; tpar: number; ftr: number; usg: number; astTo: number; astPct: number;
  orbPct: number; drbPct: number; stlPct: number; blkPct: number; tovPct: number; eff: number; gmsc: number; per36: number; pm: number;
}

const div = (a: number, b: number) => (b > 0 ? a / b : 0);

/** t = Spieler, tm = Team (gleicher Zeitraum). Team-Minuten = 5 × Spielminuten. */
export function advanced(t: StatLine, tm?: StatLine): Adv {
  const g = Math.max(1, t.gp);
  const tsa = t.fga + 0.44 * t.fta;
  const eff = t.pts + t.orb + t.drb + t.ast + t.stl + t.blk - (t.fga - t.fgm) - (t.fta - t.ftm) - t.tov;
  const gmsc = t.pts + 0.4 * t.fgm - 0.7 * t.fga - 0.4 * (t.fta - t.ftm) + 0.7 * t.orb + 0.3 * t.drb + t.stl + 0.7 * t.ast + 0.7 * t.blk - 0.4 * t.pf - t.tov;
  const a: Adv = {
    ts: div(t.pts, 2 * tsa) * 100, efg: div(t.fgm + 0.5 * t.tpm, t.fga) * 100,
    tpar: div(t.tpa, t.fga) * 100, ftr: div(t.fta, t.fga) * 100,
    astTo: div(t.ast, t.tov), usg: 0, astPct: 0, orbPct: 0, drbPct: 0, stlPct: 0, blkPct: 0,
    tovPct: div(t.tov, t.fga + 0.44 * t.fta + t.tov) * 100,
    eff: eff / g, gmsc: gmsc / g, per36: div(gmsc, t.min) * 36, pm: t.pm / g,
  };
  if (tm && t.min > 0 && tm.min > 0) {
    const r = tm.min / 5 / t.min; // Anteil Team-Minuten
    a.usg = div((t.fga + 0.44 * t.fta + t.tov) * r, tm.fga + 0.44 * tm.fta + tm.tov) * 100;
    a.astPct = div(t.ast, (1 / r) * tm.fgm - t.fgm) * 100;
    // Ohne Gegner-Rebounds: Näherung über ligaübliche Anteile (OREB ≈ 28 %)
    const oppDrbEst = tm.orb / 0.28 * 0.72, oppOrbEst = tm.drb / 0.72 * 0.28;
    a.orbPct = div(t.orb * r, tm.orb + oppDrbEst) * 100;
    a.drbPct = div(t.drb * r, tm.drb + oppOrbEst) * 100;
    const poss = tm.fga - tm.orb + tm.tov + 0.44 * tm.fta;
    a.stlPct = div(t.stl * r, poss) * 100;
    a.blkPct = div(t.blk * r, poss * 0.85) * 100;
  }
  return a;
}

/** Team-Wertungen der laufenden Hauptrunde: Offensiv-/Defensiv-/Netto-Rating pro 100 Ballbesitze, Pace. */
export function teamRatings(s: GameState, teamId: string) {
  let pts = 0, opp = 0, games = 0;
  for (const gm of s.games) {
    if (!gm.played || !gm.score || gm.playoff || gm.cup || (gm.home !== teamId && gm.away !== teamId)) continue;
    const h = gm.home === teamId;
    pts += h ? gm.score[0] : gm.score[1];
    opp += h ? gm.score[1] : gm.score[0];
    games++;
  }
  const tm = teamTotals(s, teamId, s.season, false);
  const poss = tm.fga - tm.orb + tm.tov + 0.44 * tm.fta;
  return { games, ortg: div(pts, poss) * 100, drtg: div(opp, poss) * 100, net: div(pts - opp, poss) * 100, pace: div(poss, games) };
}
