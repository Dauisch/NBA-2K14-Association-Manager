import type { Team } from '../engine/types';
import { Rng } from '../engine/rng';
import type { Game, GameState, LeagueState } from './state';
import { dayOfDate } from './state';
import { nationalDef } from '../data/national';

/** Deterministische Spiel-ID: fortlaufender Zähler im Spielstand (gleicher Seed = gleiche Saison) */
export const gameId = (s: GameState, league: string) => `${league}-${s.season}-n${(s.gidSeq = (s.gidSeq ?? 0) + 1).toString(36)}`;

/** Doppelrunde nach Kreismethode: jede Paarung einmal heim, einmal auswärts. */
export function roundRobin(ids: string[], rng: Rng): [string, string][][] {
  const t = [...ids];
  rng.shuffle(t);
  if (t.length % 2) t.push('BYE');
  const n = t.length, rounds: [string, string][][] = [];
  for (let r = 0; r < n - 1; r++) {
    const round: [string, string][] = [];
    for (let i = 0; i < n / 2; i++) {
      const a = t[i], b = t[n - 1 - i];
      if (a === 'BYE' || b === 'BYE') continue;
      round.push(r % 2 === 0 ? [a, b] : [b, a]);
    }
    rounds.push(round);
    t.splice(1, 0, t.pop()!);
  }
  const second = rounds.map(r => r.map(([a, b]) => [b, a] as [string, string]));
  return [...rounds, ...second];
}

export function buildRegularSeason(s: GameState, lg: LeagueState, teams: Team[], rng: Rng): Game[] {
  const year = s.season - 1;
  const start = dayOfDate(s, year, lg.startMonth, lg.startDay);
  const games: Game[] = [];
  if (lg.id === 'NBA') {
    const pairs: [string, string][] = [];
    for (let i = 0; i < teams.length; i++) for (let j = i + 1; j < teams.length; j++) {
      pairs.push([teams[i].id, teams[j].id], [teams[j].id, teams[i].id]);
    }
    for (const conf of ['East', 'West']) {
      const ct = rng.shuffle(teams.filter(t => t.conf === conf).map(t => t.id));
      const n = ct.length;
      for (let i = 0; i < n; i++) for (let k = 1; k <= 6; k++) pairs.push([ct[i], ct[(i + k) % n]], [ct[(i + k) % n], ct[i]]);
    }
    rng.shuffle(pairs);
    const lastPlayed: Record<string, number[]> = {};
    for (const t of teams) lastPlayed[t.id] = [];
    let remaining = pairs;
    let day = start;
    while (remaining.length && day < start + 400) {
      const cap = rng.int(4, 11);
      const busy = new Set<string>();
      const rest: [string, string][] = [];
      let placed = 0;
      for (const p of remaining) {
        const ok = placed < cap && !busy.has(p[0]) && !busy.has(p[1]) && p.every(t => {
          const lp = lastPlayed[t];
          const n = lp.length;
          // keine 3 Spiele in 3 Tagen, höchstens 4 in 6 Tagen
          if (n >= 2 && lp[n - 1] === day - 1 && lp[n - 2] === day - 2) return false;
          if (n >= 4 && lp[n - 4] >= day - 5) return false;
          return true;
        });
        if (ok) {
          busy.add(p[0]); busy.add(p[1]); lastPlayed[p[0]].push(day); lastPlayed[p[1]].push(day); placed++;
          games.push({ id: gameId(s, 'NBA'), league: 'NBA', day, home: p[0], away: p[1], played: false });
        } else rest.push(p);
      }
      remaining = rest;
      day++;
      if (day === dayOfDate(s, year, 12, 24) || day === dayOfDate(s, year + 1, 2, 14)) day++; // kleine Pausen
    }
  } else if (nationalDef(lg.id)) {
    // Nationale Liga: Spieltage am Wochenende (Sa/So), bei vielen Runden gelegentlich ein Mittwoch
    const def = nationalDef(lg.id)!;
    let rounds: [string, string][][] = [];
    for (let c = 0; c < (def.cycles ?? 2) / 2; c++) rounds = rounds.concat(roundRobin(teams.map(t => t.id), rng));
    let day = start; while ((2 + day) % 7 !== 6) day++;
    const every = rounds.length > 30 ? 4 : rounds.length > 26 ? 6 : 0;
    rounds.forEach((r, i) => {
      for (const [h, a] of r) games.push({ id: gameId(s, lg.id), league: lg.id, day: day + (rng.chance(0.45) ? 1 : 0), home: h, away: a, played: false });
      if (every && i % every === every - 2) day += 4; else if (every && i % every === every - 1) day += 3; else day += 7;
      if (day >= dayOfDate(s, year, 12, 22) && day <= dayOfDate(s, year, 12, 27)) day += 7; // Weihnachtspause
    });
  } else {
    const rounds = roundRobin(teams.map(t => t.id), rng);
    // Rundentermine: EuroLeague mit Doppelspieltagen, BBL meist am Wochenende
    let day = start;
    rounds.forEach((r, i) => {
      for (const [h, a] of r) games.push({ id: gameId(s, lg.id), league: lg.id, day: day + (rng.chance(0.4) ? 1 : 0), home: h, away: a, played: false });
      if (lg.id === 'EL') day += [2, 5, 7, 7][i % 4];
      else day += i % 4 === 1 ? 3 : 7;
    });
  }
  return games;
}

/** Doppelbelastung: Spiele eines Teams in zwei Wettbewerben dürfen nicht am selben Tag liegen.
 *  Die nationale Liga weicht aus (wie in echt: EuroLeague unter der Woche, Liga am Wochenende). */
export function resolveDualConflicts(s: GameState) {
  const duals = Object.values(s.teams).filter(t => t.domestic).map(t => t.id);
  if (!duals.length) return;
  const byTeam = (id: string) => s.games.filter(g => g.home === id || g.away === id);
  for (const id of duals) {
    const dom = s.teams[id].domestic!;
    for (const g of byTeam(id).filter(g => g.league === dom && !g.played).sort((a, b) => a.day - b.day)) {
      const busy = (d: number, team: string, except: Game) => s.games.some(x => x !== except && x.day === d && (x.home === team || x.away === team));
      const clash = (d: number) => busy(d, g.home, g) || busy(d, g.away, g);
      const tight = (d: number) => busy(d - 1, id, g) || busy(d + 1, id, g);
      if (!clash(g.day) && !tight(g.day)) continue;
      // nächster freier Tag (erst ohne Back-to-Back, dann notfalls mit)
      const offs = [1, -1, 2, -2, 3, -3, 4, 5, 6];
      let nd = offs.map(o => g.day + o).find(d => d > 0 && !clash(d) && !tight(d));
      if (nd === undefined) nd = offs.map(o => g.day + o).find(d => d > 0 && !clash(d));
      if (nd !== undefined) g.day = nd;
    }
  }
}
