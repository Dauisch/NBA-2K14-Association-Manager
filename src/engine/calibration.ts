// Kalibrierungs-Suite: simuliert viele Spiele und vergleicht mit Zielwerten aus Development/04.
import { rankSystems, leagueActAdj } from './playbook';
import { Rng } from './rng';
import { RULES } from './rules';
import { simulateGame, STYLE_NBA, STYLE_FIBA, type GameResult } from './sim';
import { contextFromPlayers, skills } from './skills';
import { generateRoster, testTeam } from '../data/roster';
import { generateCoach } from '../data/generate';
import type { Player } from './types';

export interface Target { key: string; label: string; target: number; tol: number }
export const TARGETS: Record<'NBA' | 'EL', Target[]> = {
  NBA: [
    { key: 'pts', label: 'Punkte/Team', target: 114, tol: 3 },
    { key: 'pace', label: 'Pace (Poss./48)', target: 99, tol: 2.5 },
    { key: 'ortg', label: 'Off. Rating', target: 114.5, tol: 3 },
    { key: 'fgPct', label: 'FG%', target: 46.8, tol: 1.3 },
    { key: 'tpa', label: '3PA', target: 37.5, tol: 2.5 },
    { key: 'tpPct', label: '3P%', target: 36, tol: 1.2 },
    { key: 'tpShare', label: 'Dreier-Anteil FGA %', target: 42, tol: 3 },
    { key: 'fta', label: 'FTA', target: 21.5, tol: 2 },
    { key: 'ftPct', label: 'FT%', target: 78, tol: 1.5 },
    { key: 'tov', label: 'Turnovers', target: 14.5, tol: 1.2 },
    { key: 'reb', label: 'Rebounds', target: 43.5, tol: 2 },
    { key: 'orb', label: 'Off. Rebounds', target: 10.8, tol: 1.2 },
    { key: 'ast', label: 'Assists', target: 26.5, tol: 2 },
    { key: 'stl', label: 'Steals', target: 8, tol: 1 },
    { key: 'blk', label: 'Blocks', target: 5, tol: 0.8 },
    { key: 'homeWin', label: 'Heimsieg %', target: 56, tol: 4 },
    { key: 'margin', label: 'Ø Siegmarge', target: 12.5, tol: 2.5 },
  ],
  EL: [
    { key: 'pts', label: 'Punkte/Team', target: 85.5, tol: 3 },
    { key: 'pace40', label: 'Pace (Poss./40)', target: 76, tol: 2.5 },
    { key: 'ortg', label: 'Off. Rating', target: 113.5, tol: 3 },
    { key: 'efg', label: 'eFG%', target: 54, tol: 1.5 },
    { key: 'tpPct', label: '3P%', target: 35.5, tol: 1.2 },
    { key: 'tpShare', label: 'Dreier-Anteil FGA %', target: 42.5, tol: 3 },
    { key: 'ftPct', label: 'FT%', target: 76, tol: 1.5 },
    { key: 'tovPct', label: 'TOV%', target: 15, tol: 1.5 },
    { key: 'astPct', label: 'AST% (assistierte Treffer)', target: 62, tol: 5 },
    { key: 'orbPct', label: 'OREB%', target: 30, tol: 2.5 },
    { key: 'homeWin', label: 'Heimsieg %', target: 60, tol: 5 },
  ],
};

export interface CalibReport { systems?: Record<string, number>; league: 'NBA' | 'EL'; games: number; values: Record<string, number>; rows: { label: string; value: number; target: number; ok: boolean }[]; minutes: number[] }

export function runCalibration(league: 'NBA' | 'EL', games: number, seed = 42, strengthSd = 2.0): CalibReport {
  const rng = new Rng(seed);
  const rules = league === 'NBA' ? RULES.NBA : RULES.FIBA;
  const style = league === 'NBA' ? STYLE_NBA : STYLE_FIBA;
  const nTeams = league === 'NBA' ? 30 : 20;
  const teams = Array.from({ length: nTeams }, (_, i) => {
    const t = testTeam(`T${i}`, league);
    const strength = rng.normal(0, strengthSd);
    return { team: t, players: generateRoster(league, strength, 2027, rng), coach: generateCoach('head', 2027, rng) };
  });
  const all: Player[] = teams.flatMap(t => [...t.players].sort((a, b) => b.ovr - a.ovr).slice(0, 9));
  const ctx = contextFromPlayers(all);
  // Wie in der Welt: jeder Coach spielt das System, das am besten zum Kader passt (eingespielt)
  const systems: Record<string, number> = {};
  const actAdj = leagueActAdj(teams.map(t => t.players), ctx, skills);
  for (const t of teams) { const best = rankSystems(t.players, ctx, skills)[0].id; t.team.tactics.offense = best; t.team.sysFam = { [best]: 90 }; systems[best] = (systems[best] ?? 0) + 1; }
  const acc: Record<string, number> = {};
  const add = (k: string, v: number) => (acc[k] = (acc[k] ?? 0) + v);
  let homeWins = 0, marginSum = 0, close = 0, totalMinutes = 0;
  const minuteRanks: number[] = Array(13).fill(0);
  let mins = 0;
  for (let g = 0; g < games; g++) {
    const a = rng.int(0, nTeams - 1); let b = rng.int(0, nTeams - 2); if (b >= a) b++;
    const r: GameResult = simulateGame(teams[a], teams[b], { rules, style, ctx, rng, actAdj });
    if (r.score[0] > r.score[1]) homeWins++;
    marginSum += Math.abs(r.score[0] - r.score[1]);
    if (Math.abs(r.score[0] - r.score[1]) <= 3) close++;
    const regMin = league === 'NBA' ? 48 : 40;
    const gameMin = regMin + r.ot * 5;
    for (const s of [0, 1] as const) {
      const box = r.box[s];
      const sum = (k: keyof typeof box[0]) => box.reduce((x, l) => x + (l[k] as number), 0);
      add('pts', sum('pts')); add('fgm', sum('fgm')); add('fga', sum('fga')); add('tpm', sum('tpm')); add('tpa', sum('tpa'));
      add('ftm', sum('ftm')); add('fta', sum('fta')); add('tov', sum('tov')); add('orb', sum('orb')); add('drb', sum('drb'));
      add('ast', sum('ast')); add('stl', sum('stl')); add('blk', sum('blk')); add('pf', sum('pf'));
      add('possRaw', r.poss[s] * regMin / gameMin); add('gameMinF', regMin / gameMin);
      add('oppDrb', r.box[1 - s].reduce((x, l) => x + l.drb, 0));
      const sorted = [...box].sort((x, y) => y.sec - x.sec);
      sorted.forEach((l, i) => { if (i < 13) minuteRanks[i] += l.sec / 60 * (regMin / gameMin); });
      mins++;
      totalMinutes += box.reduce((x, l) => x + l.sec, 0);
    }
  }
  const n = games * 2;
  const v: Record<string, number> = {};
  for (const k in acc) v[k] = acc[k] / n;
  // Pace wie Basketball-Reference: FGA − OREB + TOV + 0.44·FTA (auf reguläre Spielzeit normiert)
  v.poss = (v.fga - v.orb + v.tov + 0.44 * v.fta) * v.gameMinF;
  v.pace = v.poss; v.pace40 = v.poss;
  v.ortg = (v.pts / (v.fga - v.orb + v.tov + 0.44 * v.fta)) * 100;
  v.fgPct = (v.fgm / v.fga) * 100; v.tpPct = (v.tpm / v.tpa) * 100; v.ftPct = (v.ftm / v.fta) * 100;
  v.tpShare = (v.tpa / v.fga) * 100; v.reb = v.orb + v.drb;
  v.efg = ((v.fgm + 0.5 * v.tpm) / v.fga) * 100;
  v.tovPct = (v.tov / (v.fga + 0.44 * v.fta + v.tov)) * 100;
  v.astPct = (v.ast / v.fgm) * 100;
  v.orbPct = (v.orb / (v.orb + v.oppDrb)) * 100;
  v.homeWin = (homeWins / games) * 100;
  v.margin = marginSum / games;
  v.close = (close / games) * 100;
  const rows = TARGETS[league].map(t => ({ label: t.label, value: +v[t.key].toFixed(1), target: t.target, ok: Math.abs(v[t.key] - t.target) <= t.tol }));
  return { league, games, values: v, rows, systems, minutes: minuteRanks.map(m => +(m / mins).toFixed(1)) };
}
