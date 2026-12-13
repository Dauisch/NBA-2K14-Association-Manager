// Konkurrenz in der Free Agency: Andere Klubs der eigenen Liga bieten für gute Free Agents mit und treiben den Preis.
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { teamPlayers, leagueTeams } from './state';
import { askingSalary, payroll, rosterLimits, apron1 } from './manage';

export interface RivalOffer { teamId: string; amount: number }

const hash = (str: string) => { let h = 2166136261; for (let i = 0; i < str.length; i++) h = Math.imul(h ^ str.charCodeAt(i), 16777619); return ((h >>> 0) % 1000) / 1000; };

/** Wettbieten gibt es in der Offseason (Free-Agency-Phase) und in der Saisonvorbereitung, nur für Spieler über dem Minimum. */
export function biddingOpen(s: GameState) {
  return (s.phase === 'offseason' && s.offseasonStep === 'freeagency') || s.phase === 'preseason';
}

const roomCache = new WeakMap<GameState, { key: string; room: Map<string, number>; thin: Map<string, Set<string>> }>();
function teamInfo(s: GameState, league: string) {
  const key = `${s.day}|${s.phase}|${s.offseasonStep}|${league}|${Object.keys(s.players).length}`;
  let c = roomCache.get(s);
  if (c && c.key === key) return c;
  c = { key, room: new Map(), thin: new Map() };
  const lg = s.leagues[league as 'NBA'];
  for (const t of leagueTeams(s, league)) {
    if (t.id === s.userTeamId) continue;
    const ps = teamPlayers(s, t.id).filter(p => !p.youth);
    if (ps.length >= rosterLimits(t.leagueId).max) continue;
    const pay = payroll(s, t.id);
    const room = t.leagueId === 'NBA' ? Math.max(lg.salaryCap - pay, pay < apron1(s) ? 14_100_000 : 0) : t.finances.budget * 0.97 - pay;
    c.room.set(t.id, room);
    const thin = new Set<string>();
    for (const pos of ['PG', 'SG', 'SF', 'PF', 'C']) if (ps.filter(p => p.pos === pos).length < 2) thin.add(pos);
    c.thin.set(t.id, thin);
  }
  roomCache.set(s, c);
  return c;
}

/** Bis zu 2 Konkurrenzangebote (höchstes zuerst). */
export function rivalOffers(s: GameState, p: Player, sheet = false): RivalOffer[] {
  if (!biddingOpen(s) || p.teamId || (p.rfa && !sheet)) return []; // Restricted FA: Rechte liegen beim alten Klub
  const league = s.teams[s.userTeamId].leagueId;
  const lg = s.leagues[league];
  const ask = askingSalary(s, p, league);
  if (ask < lg.minSalary * 1.6) return [];
  const info = teamInfo(s, league);
  const out: RivalOffer[] = [];
  for (const [teamId, room] of info.room) {
    if (room < ask * 0.85) continue;
    const need = info.thin.get(teamId)!.has(p.pos);
    const r = hash(`${p.id}|${teamId}|${s.season}`);
    if (!need && r < 0.75) continue; // ohne Bedarf bietet nur gelegentlich jemand
    const amount = Math.round(Math.min(room, ask * (need ? 1.06 : 0.95) * (0.94 + r * 0.12)) / 10000) * 10000;
    out.push({ teamId, amount });
  }
  return out.sort((a, b) => b.amount - a.amount).slice(0, 2);
}
