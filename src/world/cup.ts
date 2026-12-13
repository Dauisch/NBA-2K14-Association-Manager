import { teamName } from './state';
import type { GameState, Game } from './state';
import { dayOfDate, fmtMoney, fmtDate, leagueTeams } from './state';
import type { Rng } from '../engine/rng';
import { addMessage, addNews } from './season';
import { teamStrength } from './create';
import { unlock } from './achievements';

/**
 * BBL-Pokal (Annahme, nach dem echten Modus vereinfacht): die 16 stärksten BBL-Teams,
 * K.-o.-Runden in einem Spiel. Achtelfinale Ende Oktober, Viertelfinale Ende November,
 * Top Four (Halbfinale + Finale an einem Wochenende, neutraler Ort) Mitte Februar.
 * Pokalspiele zählen nicht für Tabelle und Liga-Statistik.
 */
export interface CupRound { label: string; day: number; games: string[] }
export interface CupState { season: number; teams: string[]; alive: string[]; rounds: CupRound[]; winner?: string; runnerUp?: string }

export const CUP_NAME = 'BBL-Pokal';
const ROUNDS: [string, number, number][] = [['Achtelfinale', 10, 28], ['Viertelfinale', 11, 25], ['Top Four · Halbfinale', 2, 13], ['Top Four · Finale', 2, 15]];
const PRIZE = [0, 0.01, 0.02, 0.035, 0.06]; // Anteil am Budget: ausgeschieden in Runde i (0 = Achtelfinale), Sieger = letzter Wert

import { gameId } from './schedule';
const cupGameId = (s: GameState) => gameId(s, 'cup');

/** Zieltag einer Runde: erster Tag ab Wunschdatum, an dem keines der Teams (und möglichst auch nicht am Vortag) spielt. */
function freeDay(s: GameState, target: number, teams: string[]): number {
  const busy = (d: number) => s.games.some(g => g.day === d && (teams.includes(g.home) || teams.includes(g.away)));
  for (let d = target; d < target + 21; d++) if (!busy(d) && !busy(d - 1)) return d;
  for (let d = target; d < target + 21; d++) if (!busy(d)) return d;
  return target;
}

export function roundTarget(s: GameState, i: number): number {
  const [, m, d] = ROUNDS[i];
  return dayOfDate(s, m >= 8 ? s.season - 1 : s.season, m, d);
}

function draw(s: GameState, rng: Rng, i: number) {
  const cup = s.cup!;
  const pool = rng.shuffle([...cup.alive]);
  let day = freeDay(s, roundTarget(s, i), pool);
  if (i === 3) day = Math.max(day, (cup.rounds[2]?.day ?? day) + 1);
  const games: Game[] = [];
  for (let k = 0; k + 1 < pool.length; k += 2) {
    games.push({ id: cupGameId(s), league: 'BBL', day, home: pool[k], away: pool[k + 1], played: false, cup: `${CUP_NAME} · ${ROUNDS[i][0]}` });
  }
  s.games.push(...games);
  s.games.sort((a, b) => a.day - b.day);
  cup.rounds.push({ label: ROUNDS[i][0], day, games: games.map(g => g.id) });
  const mine = games.find(g => g.home === s.userTeamId || g.away === s.userTeamId);
  if (mine) {
    const opp = s.teams[mine.home === s.userTeamId ? mine.away : mine.home];
    addMessage(s, { from: CUP_NAME, subject: `Pokal-Auslosung: ${ROUNDS[i][0]} gegen ${teamName(opp)}`, kind: 'info',
      body: `${ROUNDS[i][0]} am ${fmtDate(s, day)}: ${mine.home === s.userTeamId ? 'Heimspiel' : i >= 2 ? 'Spiel am neutralen Ort' : 'Auswärtsspiel'} gegen ${teamName(opp)}. Ein Spiel, der Sieger kommt weiter.` });
  }
}

/** Zum Saisonstart: Teilnehmer bestimmen und Achtelfinale auslosen. */
export function setupCup(s: GameState, rng: Rng) {
  const bbl = leagueTeams(s, 'BBL');
  if (bbl.length < 16) { s.cup = undefined; return; }
  const teams = bbl.sort((a, b) => teamStrength(s, b.id) - teamStrength(s, a.id)).slice(0, 16).map(t => t.id);
  s.cup = { season: s.season, teams, alive: [...teams], rounds: [] };
  draw(s, rng, 0);
  const u = s.teams[s.userTeamId];
  if ((u.leagueId === 'BBL' || u.domestic === 'BBL') && !teams.includes(u.id)) addMessage(s, { from: CUP_NAME, subject: 'Nicht für den Pokal qualifiziert', kind: 'info', body: `Am ${CUP_NAME} nehmen die 16 stärksten Kader der Liga teil. Diesmal ist ${teamName(u)} nicht dabei.` });
}

/** Nach jedem Spieltag: abgeschlossene Runde auswerten, nächste auslosen, Sieger ehren. */
export function cupTick(s: GameState, rng: Rng) {
  const cup = s.cup;
  if (!cup || cup.season !== s.season || cup.winner) return;
  const r = cup.rounds[cup.rounds.length - 1];
  if (!r) return;
  const games = r.games.map(id => s.games.find(g => g.id === id)).filter((g): g is Game => !!g);
  if (games.some(g => !g.played)) return;
  const i = cup.rounds.length - 1;
  const winners = games.map(g => (g.score![0] > g.score![1] ? g.home : g.away));
  for (const g of games) {
    const loser = g.score![0] > g.score![1] ? g.away : g.home;
    payPrize(s, loser, PRIZE[i]);
    if (loser === s.userTeamId) addMessage(s, { from: CUP_NAME, subject: `Pokal-Aus im ${r.label}`, kind: 'game', body: `${s.teams[g.home].name} ${g.score![0]}:${g.score![1]} ${s.teams[g.away].name}. Damit ist der Pokal für diese Saison vorbei.` });
  }
  cup.alive = winners;
  if (winners.length === 1) {
    const w = winners[0], g = games[0];
    cup.winner = w; cup.runnerUp = g.home === w ? g.away : g.home;
    payPrize(s, w, PRIZE[4]);
    const t = s.teams[w];
    (s.cupHistory ??= []).push({ season: s.season, winner: w, runnerUp: cup.runnerUp, score: g.home === w ? `${g.score![0]}:${g.score![1]}` : `${g.score![1]}:${g.score![0]}` });
    addNews(s, { league: 'BBL', icon: '🏆', text: `${teamName(t)} gewinnt den ${CUP_NAME}!`, teamId: w });
    if (w === s.userTeamId) {
      s.board.confidence = Math.min(100, s.board.confidence + 6);
      unlock(s, 'cup');
      addMessage(s, { from: CUP_NAME, subject: 'Pokalsieger!', kind: 'game', body: `Dein Team gewinnt das Finale gegen ${teamName(s.teams[cup.runnerUp])} und holt den ${CUP_NAME}. Prämie: ${fmtMoney(Math.round(t.finances.budget * PRIZE[4]), '€')}. Der Vorstand ist begeistert.` });
    }
    return;
  }
  draw(s, rng, i + 1);
}

function payPrize(s: GameState, teamId: string, share: number) {
  const t = s.teams[teamId];
  if (!t || !share) return;
  const amt = Math.round(t.finances.budget * share);
  t.finances.cash += amt; t.finances.revenue += amt;
}

/** Runde, in der ein Team steht bzw. ausgeschieden ist (für Anzeige). */
export function cupStatus(s: GameState, teamId: string): string | null {
  const cup = s.cup;
  if (!cup || cup.season !== s.season || !cup.teams.includes(teamId)) return null;
  if (cup.winner === teamId) return 'Pokalsieger';
  for (const r of cup.rounds) {
    const g = r.games.map(id => s.games.find(x => x.id === id)).find(x => x && (x.home === teamId || x.away === teamId));
    if (!g) continue;
    if (!g.played) return `${r.label} am ${fmtDate(s, g.day, { day: 'numeric', month: 'short' })}`;
    const won = (g.home === teamId) === (g.score![0] > g.score![1]);
    if (!won) return `Aus im ${r.label}`;
  }
  return 'Weiter – Auslosung folgt';
}
