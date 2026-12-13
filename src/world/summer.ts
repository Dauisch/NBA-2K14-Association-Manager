import { dec } from './format';
// Summer League (NBA, nach dem Draft): Rookies, junge Spieler und eingeladene Free Agents spielen 5 Spiele.
// Ergebnis: Statistiken, genauere Einschätzung des Potenzials, Moral und Hinweise auf Free Agents, die überzeugt haben.
import type { Player, Team } from '../engine/types';
import type { GameState } from './state';
import { teamPlayers, leagueTeams } from './state';
import { Rng, clamp } from '../engine/rng';
import { RULES } from '../engine/rules';
import { simulateGame, STYLE_NBA } from '../engine/sim';
import { addMessage } from './season';
import { freeAgents } from './manage';
import { twoWayPlayers, twoWayBlock, nbaSeasons } from './twoway';

export interface SummerRow { id: string; gp: number; min: number; pts: number; reb: number; ast: number; gs: number; invite?: boolean }
export interface SummerLeague { season: number; games: { opp: string; score: [number, number] }[]; rows: SummerRow[]; mvp?: string }

export const SUMMER_GAMES = 5;

export function summerOpen(s: GameState): string {
  if (s.teams[s.userTeamId].leagueId !== 'NBA') return 'Die Summer League gibt es nur für NBA-Teams';
  if (s.phase !== 'offseason') return 'Die Summer League findet nach dem Draft statt';
  if ((s.offseasonStep ?? 'draft') === 'draft') return 'Erst nach dem Draft';
  if (s.summer?.season === s.season) return 'Die Summer League ist schon gespielt';
  return '';
}

const young = (s: GameState, p: Player) => (s.season - p.born <= 23 && nbaSeasons(p) <= 1) || (!!p.contract?.rookie && nbaSeasons(p) <= 2);

/** Summer-League-Kader: junge Spieler des Teams + Two-Way-Spieler, aufgefüllt mit eingeladenen Free Agents bis 23. */
export function summerRoster(s: GameState, teamId: string, used = new Set<string>()): { players: Player[]; invites: Set<string> } {
  // Leistungsträger (die besten 5 des Kaders) spielen keine Summer League
  const top5 = new Set(teamPlayers(s, teamId).filter(p => !p.youth).sort((a, b) => b.ovr - a.ovr).slice(0, 5).map(p => p.id));
  const own = [...teamPlayers(s, teamId).filter(p => !p.youth && !top5.has(p.id) && young(s, p)), ...(teamId === s.userTeamId ? twoWayPlayers(s, teamId) : [])]
    .filter(p => !(p.injury && p.injury.daysOut > 0)).sort((a, b) => b.ovr - a.ovr).slice(0, 10);
  const invites = new Set<string>();
  const need = Math.max(0, 12 - own.length);
  const fas = freeAgents(s).filter(p => s.season - p.born <= 23 && !used.has(p.id) && !(p.injury && p.injury.daysOut > 0)).sort((a, b) => b.ovr - a.ovr);
  // Nicht die allerbesten FAs: die warten auf Verträge. Eingeladen werden Kandidaten aus dem Mittelfeld.
  const pool = fas.slice(Math.min(fas.length - 1, 4));
  for (const p of pool.slice(0, need)) { invites.add(p.id); used.add(p.id); }
  return { players: [...own, ...pool.filter(p => invites.has(p.id))], invites };
}

const gameScore = (b: { pts: number; fgm: number; fga: number; fta: number; ftm: number; orb: number; drb: number; stl: number; ast: number; blk: number; pf: number; tov: number }) =>
  b.pts + 0.4 * b.fgm - 0.7 * b.fga - 0.4 * (b.fta - b.ftm) + 0.7 * b.orb + 0.3 * b.drb + b.stl + 0.7 * b.ast + 0.7 * b.blk - 0.4 * b.pf - b.tov;

export function playSummerLeague(s: GameState): string {
  const why = summerOpen(s); if (why) return why;
  const rng = new Rng(s.rng ^ 0x5ea5);
  const me = s.teams[s.userTeamId];
  const used = new Set<string>();
  const mine = summerRoster(s, me.id, used);
  if (mine.players.length < 8) return 'Zu wenige junge Spieler für die Summer League';
  const opps = leagueTeams(s, 'NBA').filter(t => t.id !== me.id).map(t => ({ t, k: rng.next() })).sort((a, b) => a.k - b.k).slice(0, SUMMER_GAMES).map(x => x.t);
  const lg = s.leagues.NBA;
  const plain = (t: Team): Team => ({ ...t, tactics: { ...t.tactics, starters: null } });
  const rows = new Map<string, SummerRow>();
  const games: SummerLeague['games'] = [];
  for (const o of opps) {
    const their = summerRoster(s, o.id, used);
    if (their.players.length < 8) continue;
    const r = simulateGame({ team: plain(me), players: mine.players, coach: null, chem: 60 }, { team: plain(o), players: their.players, coach: null, chem: 60 },
      { rules: RULES[lg.ruleset], style: STYLE_NBA, ctx: lg.ctx, rng, record: false, neutral: true });
    games.push({ opp: o.id, score: [r.score[0], r.score[1]] });
    for (const b of r.box[0]) {
      const row = rows.get(b.id) ?? { id: b.id, gp: 0, min: 0, pts: 0, reb: 0, ast: 0, gs: 0, invite: mine.invites.has(b.id) || undefined };
      if (b.sec > 0) { row.gp++; row.min += b.sec / 60; row.pts += b.pts; row.reb += b.orb + b.drb; row.ast += b.ast; row.gs += gameScore(b); }
      rows.set(b.id, row);
    }
  }
  const list = [...rows.values()].filter(r => r.gp > 0).sort((a, b) => b.gs / b.gp - a.gs / a.gp);
  const mvp = list[0];
  s.summer = { season: s.season, games, rows: list, mvp: mvp?.id };
  // Wirkung: Scouts sehen die Talente genauer, gute Auftritte heben die Moral
  for (const r of list) {
    const p = s.players[r.id]; if (!p) continue;
    const avg = r.gs / r.gp;
    const rep = s.scouting.reports[p.id];
    if (!rep || rep.accuracy < 80) s.scouting.reports[p.id] = { day: s.day + 300, accuracy: 80, pot: [clamp(p.hidden.potential - 2, 30, 99), clamp(p.hidden.potential + 2, 30, 99)] };
    if (!r.invite) p.morale = clamp(p.morale + (avg >= 12 ? 6 : avg >= 7 ? 2 : -3), 0, 100);
  }
  const w = games.filter(g => g.score[0] > g.score[1]).length;
  const name = (id: string) => { const p = s.players[id]; return `${p.firstName} ${p.lastName}`; };
  const stars = list.slice(0, 3).map(r => `${name(r.id)}${r.invite ? ' (eingeladen)' : ''}: ${dec((r.pts / r.gp), 1)} Pkt, ${dec((r.reb / r.gp), 1)} Reb, ${dec((r.ast / r.gp), 1)} Ast`);
  const hot = list.filter(r => r.invite && r.gs / r.gp >= 8 && s.players[r.id] && !s.players[r.id].teamId).slice(0, 2);
  addMessage(s, { from: 'Summer League', subject: `Summer League: ${w}–${games.length - w}${mvp ? `, bester Mann ${s.players[mvp.id].lastName}` : ''}`, kind: 'info', playerId: mvp?.id,
    body: `Las Vegas ist vorbei. Bilanz ${w} ${w === 1 ? 'Sieg' : 'Siege'}, ${games.length - w} ${games.length - w === 1 ? 'Niederlage' : 'Niederlagen'}.\n\n${stars.join('\n')}\n\nDie Scouts kennen das Potenzial der Teilnehmer jetzt deutlich genauer.${hot.length ? `\n\nAufgefallen: ${hot.map(r => name(r.id)).join(' und ')} (vereinslos). ${hot.some(r => !twoWayBlock(s, s.players[r.id])) ? 'Ein Kandidat für einen Two-Way-Vertrag.' : ''}` : ''}`,
    action: { label: 'Ergebnisse', route: '#/offseason' } });
  return '';
}
