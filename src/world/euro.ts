import { teamName } from './state';
// Europapokal (angelehnt an den EuroCup, stark vereinfacht): 16 starke Klubs aus BBL und den nationalen Ligen, die nicht in der EuroLeague spielen.
// K.-o.-Runden in einem Spiel unter der Woche: Achtelfinale (November), Viertelfinale (Januar), Halbfinale (März), Finale (April).
// Zählt nicht für Tabelle und Liga-Statistik, bringt aber Prämien und Prestige.
import type { GameState, Game } from './state';
import { dayOfDate, fmtMoney, fmtDate } from './state';
import type { Rng } from '../engine/rng';
import { addMessage, addNews } from './season';
import { teamStrength } from './create';
import { gameId } from './schedule';
import { NATIONAL } from '../data/national';

export const EURO_NAME = 'Europapokal';
export interface EuroRound { label: string; day: number; games: string[] }
export interface EuroState { season: number; teams: string[]; alive: string[]; rounds: EuroRound[]; winner?: string; runnerUp?: string }

const ROUNDS: [string, number, number][] = [['Achtelfinale', 11, 18], ['Viertelfinale', 1, 20], ['Halbfinale', 3, 10], ['Finale', 4, 14]];
const PRIZE = [0.01, 0.02, 0.035, 0.05, 0.08]; // Anteil am Budget je erreichter Runde, Sieger = letzter Wert
/** Startplätze je Liga (Rest wird mit den stärksten übrigen Klubs aufgefüllt). */
const SLOTS: Record<string, number> = { BBL: 3, ACB: 3, BSL: 2, LBA: 2, LNB: 2, ABA: 2, GBL: 1, ISR: 1 };

export const isEuroGame = (g?: Game) => !!g?.cup?.startsWith(EURO_NAME);

function freeDay(s: GameState, target: number, teams: string[]): number {
  const busy = (d: number) => s.games.some(g => g.day === d && (teams.includes(g.home) || teams.includes(g.away)));
  for (let d = target; d < target + 21; d++) if (!busy(d) && !busy(d - 1)) return d;
  for (let d = target; d < target + 21; d++) if (!busy(d)) return d;
  return target;
}

function target(s: GameState, i: number): number {
  const [, m, d] = ROUNDS[i];
  return dayOfDate(s, m >= 8 ? s.season - 1 : s.season, m, d);
}

function draw(s: GameState, rng: Rng, i: number) {
  const e = s.euro!;
  const pool = rng.shuffle([...e.alive]);
  let day = freeDay(s, target(s, i), pool);
  if (i > 0) day = Math.max(day, (e.rounds[i - 1]?.day ?? day) + 2);
  const games: Game[] = [];
  for (let k = 0; k + 1 < pool.length; k += 2) {
    const home = pool[k], away = pool[k + 1];
    games.push({ id: gameId(s, 'euro'), league: s.teams[home].leagueId, day, home, away, played: false, cup: `${EURO_NAME} · ${ROUNDS[i][0]}` });
  }
  s.games.push(...games);
  s.games.sort((a, b) => a.day - b.day);
  e.rounds.push({ label: ROUNDS[i][0], day, games: games.map(g => g.id) });
  const mine = games.find(g => g.home === s.userTeamId || g.away === s.userTeamId);
  if (mine) {
    const opp = s.teams[mine.home === s.userTeamId ? mine.away : mine.home];
    addMessage(s, { from: EURO_NAME, subject: `Auslosung: ${ROUNDS[i][0]} gegen ${teamName(opp)}`, kind: 'info',
      body: `${ROUNDS[i][0]} am ${fmtDate(s, day)}: ${mine.home === s.userTeamId ? 'Heimspiel' : 'Auswärtsspiel'} gegen ${teamName(opp)} (${s.leagues[opp.leagueId].name}). Ein Spiel, der Sieger kommt weiter.` });
  }
}

/** Zum Saisonstart: Teilnehmer bestimmen, Achtelfinale auslosen. */
export function setupEuro(s: GameState, rng: Rng) {
  const elIds = new Set(Object.values(s.teams).filter(t => t.leagueId === 'EL').map(t => t.id));
  const str = new Map<string, number>();
  const S = (id: string) => { let v = str.get(id); if (v === undefined) { v = teamStrength(s, id); str.set(id, v); } return v; };
  const byLeague = (lg: string) => Object.values(s.teams).filter(t => t.leagueId === lg && !elIds.has(t.id)).sort((a, b) => S(b.id) - S(a.id));
  const leagues = ['BBL', ...NATIONAL.map(n => n.meta.id)].filter(l => s.leagues[l as 'BBL']);
  const teams: string[] = [];
  for (const l of leagues) teams.push(...byLeague(l).slice(0, SLOTS[l] ?? 1).map(t => t.id));
  const rest = leagues.flatMap(l => byLeague(l)).filter(t => !teams.includes(t.id)).sort((a, b) => S(b.id) - S(a.id));
  while (teams.length < 16 && rest.length) teams.push(rest.shift()!.id);
  if (teams.length < 16) { s.euro = undefined; return; }
  teams.length = 16;
  s.euro = { season: s.season, teams, alive: [...teams], rounds: [] };
  draw(s, rng, 0);
  if (teams.includes(s.userTeamId)) addMessage(s, { from: EURO_NAME, subject: 'Dabei im Europapokal!', kind: 'info', body: `Dein Klub spielt diese Saison im ${EURO_NAME}: 16 Klubs aus ganz Europa, K.-o.-Runden in einem Spiel unter der Woche. Jede Runde bringt eine Prämie, der Titel Prestige und Vorstandsvertrauen.` });
}

function pay(s: GameState, teamId: string, share: number) {
  const t = s.teams[teamId]; if (!t) return;
  const amt = Math.round(t.finances.budget * share);
  t.finances.cash += amt; t.finances.revenue += amt;
}

/** Täglich: abgeschlossene Runde auswerten, nächste auslosen. */
export function euroTick(s: GameState, rng: Rng) {
  const e = s.euro;
  if (!e || e.season !== s.season || e.winner) return;
  const r = e.rounds[e.rounds.length - 1]; if (!r) return;
  const games = r.games.map(id => s.games.find(g => g.id === id)).filter((g): g is Game => !!g);
  if (games.some(g => !g.played)) return;
  const i = e.rounds.length - 1;
  const winners = games.map(g => (g.score![0] > g.score![1] ? g.home : g.away));
  for (const g of games) {
    const loser = g.score![0] > g.score![1] ? g.away : g.home;
    pay(s, loser, PRIZE[i]);
    if (loser === s.userTeamId) addMessage(s, { from: EURO_NAME, subject: `Europapokal-Aus im ${r.label}`, kind: 'game', body: `${s.teams[g.home].name} ${g.score![0]}:${g.score![1]} ${s.teams[g.away].name}. Prämie: ${fmtMoney(Math.round(s.teams[loser].finances.budget * PRIZE[i]), '€')}.` });
  }
  e.alive = winners;
  if (winners.length === 1) {
    const w = winners[0], g = games[0];
    e.winner = w; e.runnerUp = g.home === w ? g.away : g.home;
    pay(s, w, PRIZE[4]);
    const t = s.teams[w];
    t.prestige = Math.min(99, t.prestige + 3);
    (s.euroHistory ??= []).push({ season: s.season, winner: w, runnerUp: e.runnerUp });
    addNews(s, { league: t.leagueId, icon: '🇪🇺', text: `${teamName(t)} gewinnt den ${EURO_NAME}!`, teamId: w });
    if (w === s.userTeamId) {
      s.board.confidence = Math.min(100, s.board.confidence + 8);
      addMessage(s, { from: EURO_NAME, subject: 'Europapokalsieger!', kind: 'game', body: `Dein Team gewinnt das Finale gegen ${teamName(s.teams[e.runnerUp])}. Prämie: ${fmtMoney(Math.round(t.finances.budget * PRIZE[4]), '€')}, mehr Prestige, und der Vorstand ist begeistert.` });
    }
    return;
  }
  draw(s, rng, i + 1);
}

export function euroStatus(s: GameState, teamId: string): string | null {
  const e = s.euro;
  if (!e || e.season !== s.season || !e.teams.includes(teamId)) return null;
  if (e.winner === teamId) return 'Europapokalsieger';
  for (const r of e.rounds) {
    const g = r.games.map(id => s.games.find(x => x.id === id)).find(x => x && (x.home === teamId || x.away === teamId));
    if (!g) continue;
    if (!g.played) return `${r.label} am ${fmtDate(s, g.day, { day: 'numeric', month: 'short' })}`;
    if ((g.home === teamId) !== (g.score![0] > g.score![1])) return `Aus im ${r.label}`;
  }
  return 'Weiter – Auslosung folgt';
}
