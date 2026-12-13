// Saison-Rückblick: wird zum Saisonende festgehalten (Spiele werden später gelöscht) und in der Offseason gezeigt.
import type { GameState } from './state';
import { teamPlayers } from './state';

export interface Recap {
  season: number; teamId: string; league: string; wins: number; losses: number; result: string;
  leaders: { cat: string; pid: string; name: string; v: number }[];
  bestWin?: { opp: string; score: string; diff: number }; worstLoss?: { opp: string; score: string; diff: number };
  streak: number; homeRec: string; awayRec: string; awards: string[]; confidence: number; attendance?: number;
}

export function makeRecap(s: GameState): Recap {
  const me = s.userTeamId, t = s.teams[me];
  const h = s.history[s.history.length - 1];
  const games = s.games.filter(g => g.played && g.score && !g.friendly && !g.cup && (g.home === me || g.away === me)).sort((a, b) => a.day - b.day);
  let bestWin: Recap['bestWin'], worstLoss: Recap['worstLoss'], streak = 0, cur = 0; let hw = 0, hl = 0, aw = 0, al = 0, att = 0, attN = 0;
  for (const g of games) {
    const home = g.home === me; const [a, b] = home ? g.score! : [g.score![1], g.score![0]]; const d = a - b;
    const opp = s.teams[home ? g.away : g.home]?.abbr ?? '?'; const score = `${a}:${b}`;
    if (d > 0) { cur++; streak = Math.max(streak, cur); if (!bestWin || d > bestWin.diff) bestWin = { opp, score, diff: d }; } else { cur = 0; if (!worstLoss || -d > worstLoss.diff) worstLoss = { opp, score, diff: -d }; }
    if (!g.playoff) { if (home) { d > 0 ? hw++ : hl++; } else { d > 0 ? aw++ : al++; } }
    if (home && g.att) { att += g.att; attN++; }
  }
  const leaders: Recap['leaders'] = [];
  const rows = teamPlayers(s, me).map(p => ({ p, st: p.stats.find(x => x.season === s.season && x.teamId === me && !x.playoffs && x.league === t.leagueId)?.s })).filter(x => x.st && x.st.gp >= 5);
  for (const [cat, f] of [['Punkte', (x: NonNullable<typeof rows[0]['st']>) => x.pts / x.gp], ['Rebounds', (x: NonNullable<typeof rows[0]['st']>) => (x.orb + x.drb) / x.gp], ['Assists', (x: NonNullable<typeof rows[0]['st']>) => x.ast / x.gp]] as const) {
    const b = rows.sort((a, c) => f(c.st!) - f(a.st!))[0];
    if (b) leaders.push({ cat, pid: b.p.id, name: `${b.p.firstName} ${b.p.lastName}`, v: Math.round(f(b.st!) * 10) / 10 });
  }
  const awards = (s.awards ?? []).filter(a => a.season === s.season && a.teamId === me).map(a => `${a.award}: ${a.name}`);
  return { season: s.season, teamId: me, league: t.leagueId, wins: h?.wins ?? 0, losses: h?.losses ?? 0, result: h?.result ?? '', leaders, bestWin, worstLoss, streak, homeRec: `${hw}–${hl}`, awayRec: `${aw}–${al}`, awards, confidence: s.board.confidence, attendance: attN ? Math.round(att / attN) : undefined };
}

export function saveRecap(s: GameState) {
  const r = makeRecap(s);
  s.recaps = [...(s.recaps ?? []).filter(x => x.season !== r.season), r].slice(-15);
}
