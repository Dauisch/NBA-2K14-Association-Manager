// Analyse der eigenen Spiele: Fünfer-Aufstellungen (Ratings je 100 Angriffe) und Wurfzonen (Team, Gegner, Spieler).
import type { GameResult, Zone } from '../engine/sim';
import type { GameState, Game } from './state';

export type ZoneLine = Partial<Record<Zone, [number, number]>>; // [Versuche, Treffer]
export interface LineupLine { sec: number; pf: number; pa: number; of: number; oa: number }
export interface Analytics { season: number; games: number; lineups: Record<string, LineupLine>; team: ZoneLine; opp: ZoneLine; players: Record<string, ZoneLine> }

export const ZONE_LABEL: Record<Zone, string> = { rim: 'Am Korb', paint: 'Zone', mid: 'Mitteldistanz', c3: 'Ecken-Dreier', ab3: 'Dreier (oben)' };

const addZ = (z: ZoneLine, zone: Zone, made: boolean) => { const v = (z[zone] ??= [0, 0]); v[0]++; if (made) v[1]++; };

/** Nach jedem eigenen Spiel (nicht Nationalteam): Ballbesitze und Würfe aufsummieren. */
export function trackGame(s: GameState, g: Game, res: GameResult) {
  if (g.home !== s.userTeamId && g.away !== s.userTeamId) return;
  const me: 0 | 1 = g.home === s.userTeamId ? 0 : 1;
  if (!s.analytics || s.analytics.season !== s.season) s.analytics = { season: s.season, games: 0, lineups: {}, team: {}, opp: {}, players: {} };
  const a = s.analytics;
  a.games++;
  for (const v of res.viz ?? []) {
    if (!v.on) continue;
    const key = [...v.on[me]].sort().join('|');
    const l = (a.lineups[key] ??= { sec: 0, pf: 0, pa: 0, of: 0, oa: 0 });
    l.sec += v.dur;
    if (v.side === me) { l.pf += v.pts; l.of++; } else { l.pa += v.pts; l.oa++; }
  }
  for (const sh of res.shots) {
    if (sh.side === me) { addZ(a.team, sh.zone, sh.made); addZ((a.players[sh.pid] ??= {}), sh.zone, sh.made); }
    else addZ(a.opp, sh.zone, sh.made);
  }
  // Spielstand klein halten: nur die 120 meistgespielten Aufstellungen behalten
  const keys = Object.keys(a.lineups);
  if (keys.length > 200) for (const k of keys.sort((x, y) => a.lineups[y].sec - a.lineups[x].sec).slice(120)) delete a.lineups[k];
}

export interface LineupRow { ids: string[]; min: number; ortg: number; drtg: number; net: number; pm: number }
export function lineupRows(s: GameState, minMinutes = 5): LineupRow[] {
  const a = s.analytics; if (!a || a.season !== s.season) return [];
  return Object.entries(a.lineups).filter(([, l]) => l.sec >= minMinutes * 60).map(([k, l]) => {
    const ortg = l.of ? l.pf / l.of * 100 : 0, drtg = l.oa ? l.pa / l.oa * 100 : 0;
    return { ids: k.split('|'), min: l.sec / 60, ortg, drtg, net: ortg - drtg, pm: l.pf - l.pa };
  });
}

/** Anteil und Quote je Zone; pts = Punkte pro Wurf. */
export function zoneProfile(z: ZoneLine): { zone: Zone; att: number; share: number; pct: number; pps: number }[] {
  const zones: Zone[] = ['rim', 'paint', 'mid', 'c3', 'ab3'];
  const tot = zones.reduce((x, k) => x + (z[k]?.[0] ?? 0), 0) || 1;
  return zones.map(zone => {
    const [att, made] = z[zone] ?? [0, 0];
    const pct = att ? made / att * 100 : 0;
    return { zone, att, share: att / tot * 100, pct, pps: pct / 100 * (zone === 'c3' || zone === 'ab3' ? 3 : 2) };
  });
}
