import { teamName } from './state';
// Nationale Pokale der neuen Ligen (vereinfacht als „Final Eight“ wie die Copa del Rey):
// die besten acht der Tabelle zum Stichtag (Ende Januar) spielen Mitte Februar an einem Ort
// Viertelfinale, Halbfinale und Finale. Pokalspiele zählen nicht für Tabelle und Statistik.
import type { GameState, Game } from './state';
import { dayOfDate, fmtDate } from './state';
import type { LeagueId } from '../engine/types';
import type { Rng } from '../engine/rng';
import { NATIONAL_IDS } from '../data/national';
import { addMessage, addNews, standings } from './season';
import { unlock } from './achievements';

export const NAT_CUP_NAME: Partial<Record<LeagueId, string>> = {
  ACB: 'Copa del Rey', BSL: 'Türkischer Pokal', GBL: 'Griechischer Pokal', ABA: 'ABA-Supercup', LKL: 'Litauischer Pokal', LBA: 'Coppa Italia', LNB: 'Französischer Pokal', ISR: 'Israelischer Pokal',
};
const ROUNDS = ['Viertelfinale', 'Halbfinale', 'Finale'];
const PRIZE = [0.01, 0.02, 0.035, 0.05]; // ausgeschieden im VF/HF/F, Sieger

export interface NatCup { league: LeagueId; season: number; teams: string[]; alive: string[]; rounds: { label: string; day: number; games: string[] }[]; winner?: string; runnerUp?: string }

import { gameId } from './schedule';
const gid = (s: GameState, lg: string) => gameId(s, 'ncup-' + lg);

function freeDay(s: GameState, from: number, teams: string[]) {
  const busy = (d: number) => s.games.some(g => g.day === d && (teams.includes(g.home) || teams.includes(g.away)));
  for (let d = from; d < from + 14; d++) if (!busy(d)) return d;
  return from;
}

function drawRound(s: GameState, c: NatCup, i: number, pairs: [string, string][], after: number) {
  const name = NAT_CUP_NAME[c.league]!;
  const day = freeDay(s, after, pairs.flat());
  const games: Game[] = pairs.map(([h, a]) => ({ id: gid(s, c.league), league: c.league, day, home: h, away: a, played: false, cup: `${name} · Final Eight · ${ROUNDS[i]}` }));
  s.games.push(...games); s.games.sort((a, b) => a.day - b.day);
  c.rounds.push({ label: ROUNDS[i], day, games: games.map(g => g.id) });
  const mine = games.find(g => g.home === s.userTeamId || g.away === s.userTeamId);
  if (mine) { const o = s.teams[mine.home === s.userTeamId ? mine.away : mine.home]; addMessage(s, { from: name, subject: `${name}: ${ROUNDS[i]} gegen ${teamName(o)}`, kind: 'info', body: `${ROUNDS[i]} am ${fmtDate(s, day)} beim Final Eight (neutraler Ort). Ein Spiel, der Sieger kommt weiter.` }); }
}

/** Täglich: zum Stichtag die Teilnehmer bestimmen, danach Runden auswerten und weiter auslosen. */
export function natCupTick(s: GameState, rng: Rng) {
  const cut = dayOfDate(s, s.season, 1, 31);
  const event = dayOfDate(s, s.season, 2, 12);
  const cups = (s.natCups ??= {});
  for (const id of NATIONAL_IDS) {
    const lg = s.leagues[id]; if (!lg || !NAT_CUP_NAME[id]) continue;
    let c = cups[id];
    if ((!c || c.season !== s.season) && s.day === cut) {
      const top = standings(s, id).slice(0, 8).map(r => r.team.id);
      if (top.length < 8) continue;
      c = cups[id] = { league: id, season: s.season, teams: top, alive: top, rounds: [] };
      drawRound(s, c, 0, [[top[0], top[7]], [top[3], top[4]], [top[1], top[6]], [top[2], top[5]]], event);
      const u = s.teams[s.userTeamId];
      if (u.leagueId === id || u.domestic === id) addMessage(s, { from: NAT_CUP_NAME[id]!, subject: top.includes(u.id) ? `Qualifiziert für die ${NAT_CUP_NAME[id]}` : `Nicht für die ${NAT_CUP_NAME[id]} qualifiziert`, kind: 'info', body: top.includes(u.id) ? `Als ${top.indexOf(u.id) + 1}. der Tabelle zum Stichtag seid ihr beim Final Eight Mitte Februar dabei.` : 'Beim Final Eight spielen die besten acht der Tabelle zum Stichtag Ende Januar.' });
      continue;
    }
    if (!c || c.season !== s.season || c.winner) continue;
    const r = c.rounds[c.rounds.length - 1];
    const games = r.games.map(x => s.games.find(g => g.id === x)).filter((g): g is Game => !!g);
    if (!games.length || games.some(g => !g.played)) continue;
    const i = c.rounds.length - 1;
    const winners = games.map(g => (g.score![0] > g.score![1] ? g.home : g.away));
    for (const g of games) { const loser = g.score![0] > g.score![1] ? g.away : g.home; prize(s, loser, PRIZE[i]); }
    c.alive = winners;
    if (winners.length === 1) {
      const w = winners[0], g = games[0]; c.winner = w; c.runnerUp = g.home === w ? g.away : g.home; prize(s, w, PRIZE[3]);
      const t = s.teams[w];
      (s.natCupHistory ??= []).push({ league: id, season: s.season, winner: w, runnerUp: c.runnerUp, score: g.home === w ? `${g.score![0]}:${g.score![1]}` : `${g.score![1]}:${g.score![0]}` });
      addNews(s, { league: id, icon: '🏆', text: `${teamName(t)} gewinnt die ${NAT_CUP_NAME[id]}!`, teamId: w });
      if (w === s.userTeamId) { s.board.confidence = Math.min(100, s.board.confidence + 5); unlock(s, 'cup'); addMessage(s, { from: NAT_CUP_NAME[id]!, subject: `${NAT_CUP_NAME[id]} gewonnen!`, kind: 'game', body: `Dein Team gewinnt das Finale gegen ${teamName(s.teams[c.runnerUp])}. Der Vorstand ist begeistert.` }); }
      continue;
    }
    const pairs: [string, string][] = []; for (let k = 0; k + 1 < winners.length; k += 2) pairs.push([winners[k], winners[k + 1]]);
    drawRound(s, c, i + 1, pairs, r.day + 1);
    void rng;
  }
}

function prize(s: GameState, teamId: string, share: number) {
  const t = s.teams[teamId]; if (!t) return;
  const amt = Math.round(t.finances.budget * share); t.finances.cash += amt; t.finances.revenue += amt;
}

/** Stand im nationalen Pokal (für die Übersicht) */
export function natCupStatus(s: GameState, teamId: string): string | null {
  const t = s.teams[teamId]; const id = t?.leagueId && NATIONAL_IDS.includes(t.leagueId) ? t.leagueId : t?.domestic;
  const c = id ? s.natCups?.[id] : undefined;
  if (!c || c.season !== s.season || !c.teams.includes(teamId)) return null;
  const name = NAT_CUP_NAME[c.league];
  if (c.winner === teamId) return `${name}-Sieger`;
  for (const r of c.rounds) {
    const g = r.games.map(x => s.games.find(y => y.id === x)).find(x => x && (x.home === teamId || x.away === teamId));
    if (!g) continue;
    if (!g.played) return `${name}: ${r.label} am ${fmtDate(s, g.day, { day: 'numeric', month: 'short' })}`;
    if ((g.home === teamId) !== (g.score![0] > g.score![1])) return `${name}: Aus im ${r.label}`;
  }
  return `${name}: im Final Eight`;
}
