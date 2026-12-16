// Playoffs und Finals (Backlog): Feier nach gewonnenen Serien, Conference-Titel, Meisterpokal und Finals-MVP.
import type { GameState, Series, LeagueState } from './state';
import { addMessage, addNews } from './season';
import { teamName } from './state';

export interface Celebration {
  kind: 'series' | 'conf' | 'title';
  season: number; league: string; team: string; opp: string;
  label: string; score: string; mvp?: { id: string; line: string };
}

/** Bester Spieler der Serie für eine Seite (aus den kompakten Box Scores). */
export function seriesMvp(s: GameState, se: Series, teamId: string): { id: string; line: string } | undefined {
  const sum: Record<string, number[]> = {};
  let gp = 0;
  for (const gid of se.games) {
    const g = s.games.find(x => x.id === gid);
    if (!g?.mini || !g.played) continue;
    const side = g.home === teamId ? 0 : g.away === teamId ? 1 : -1;
    if (side < 0) continue;
    gp++;
    for (const l of g.mini[side as 0 | 1]) {
      const v = (sum[l[0]] ??= Array(20).fill(0));
      for (let i = 3; i < l.length; i++) v[i] += (l[i] as number) || 0;
    }
  }
  let best = '', bv = -1;
  for (const [id, v] of Object.entries(sum)) {
    const val = v[4] + 1.2 * (v[11] + v[12]) + 1.5 * v[13] + 2 * (v[14] + v[15]) - v[16];
    if (val > bv) { bv = val; best = id; }
  }
  if (!best || !gp) {
    // ohne Box Scores: bester Spieler des Teams
    const p = Object.values(s.players).filter(p => p.teamId === teamId).sort((a, b) => b.ovr - a.ovr)[0];
    return p ? { id: p.id, line: '' } : undefined;
  }
  const v = sum[best];
  const f = (x: number) => (x / gp).toFixed(1).replace('.', ',');
  return { id: best, line: `${f(v[4])} Punkte, ${f(v[11] + v[12])} Rebounds, ${f(v[13])} Assists in ${gp} Spielen` };
}

/** Nach jedem Spieltag: neu entschiedene Serien des eigenen Teams feiern. Aufruf vor advancePlayoffs. */
export function checkSeriesWins(s: GameState, lg: LeagueState, nRounds: number) {
  const po = lg.playoffs;
  if (!po) return;
  const u = s.userTeamId;
  const seen = (s.seriesSeen ??= []);
  for (const se of po.series) {
    if (!se.winner || seen.includes(se.id) || se.round < 1) continue;
    seen.push(se.id);
    if (seen.length > 60) seen.splice(0, seen.length - 60);
    // Conference-Titel für alle Teams merken (NBA: Runde 3 = Conference Finals)
    if (lg.id === 'NBA' && se.round === nRounds - 1) {
      (s.confTitles ??= []).push({ season: s.season, team: se.winner, conf: se.conf ?? '' });
      addNews(s, { league: lg.id, icon: '🏆', text: `${teamName(s.teams[se.winner])} gewinnt die ${se.conf === 'East' ? 'Eastern' : 'Western'} Conference.`, teamId: se.winner });
    }
    if (se.winner !== u || (se.a !== u && se.b !== u)) continue;
    if (se.round >= nRounds) continue; // Finals: eigene Feier in finalsWon
    const opp = se.a === u ? se.b : se.a;
    const w = Math.max(se.winsA, se.winsB), l = Math.min(se.winsA, se.winsB);
    const conf = lg.id === 'NBA' && se.round === nRounds - 1;
    s.celebrate = { kind: conf ? 'conf' : 'series', season: s.season, league: lg.id, team: u, opp, label: conf ? `${se.conf === 'East' ? 'Eastern' : 'Western'} Conference Champion` : `${se.label} gewonnen`, score: `${w}–${l}`, mvp: conf ? seriesMvp(s, se, u) : undefined };
  }
}

/** Finals entschieden: Finals-MVP für alle, Feier nur für das eigene Team. */
export function finalsWon(s: GameState, lg: LeagueState, fin: Series) {
  const champ = fin.winner!;
  const mvp = seriesMvp(s, fin, champ);
  const p = mvp ? s.players[mvp.id] : undefined;
  if (p) {
    s.awards ??= [];
    if (!s.awards.some(a => a.season === s.season && a.league === lg.id && a.award === 'Finals MVP'))
      s.awards.push({ season: s.season, league: lg.id, award: 'Finals MVP', playerId: p.id, name: `${p.firstName} ${p.lastName}`, teamId: champ, line: mvp!.line });
    addNews(s, { league: lg.id, icon: '🏆', text: `Finals-MVP: ${p.firstName} ${p.lastName} (${mvp!.line}).`, playerId: p.id, teamId: champ });
  }
  (s.seriesSeen ??= []).push(fin.id);
  if (champ !== s.userTeamId) return;
  const opp = fin.a === champ ? fin.b : fin.a;
  s.celebrate = { kind: 'title', season: s.season, league: lg.id, team: champ, opp, label: `${lg.name}-Champion ${s.season}`, score: `${Math.max(fin.winsA, fin.winsB)}–${Math.min(fin.winsA, fin.winsB)}`, mvp };
  if (p) addMessage(s, { from: lg.name, subject: `Finals-MVP: ${p.firstName} ${p.lastName}`, body: `${p.firstName} ${p.lastName} ist der wertvollste Spieler der Finals: ${mvp!.line}.`, kind: 'info', playerId: p.id });
}
