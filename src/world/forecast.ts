// Experten-Prognose vor der Saison (Tabelle und MVP-Tipp) und der Abgleich am Saisonende.
import { leagueTeams, type GameState } from './state';
import { teamStrength } from './create';

export interface Forecast { season: number; league: string; order: string[]; mvp?: string }

export function makeForecast(s: GameState) {
  const lg = s.teams[s.userTeamId].leagueId;
  const teams = leagueTeams(s, lg); // inkl. Doppelstarter (z. B. Bayern in der BBL)
  const str = new Map(teams.map(t => [t.id, teamStrength(s, t.id)]));
  // Experten sind nicht perfekt: kleine, feste Abweichung je Team
  const h = (id: string) => { let x = s.season; for (const ch of id) x = (x * 31 + ch.charCodeAt(0)) >>> 0; return ((x % 1000) / 1000 - 0.5) * 2.4; };
  const order = teams.map(t => t.id).sort((a, b) => (str.get(b)! + h(b)) - (str.get(a)! + h(a)));
  const top = new Set(order.slice(0, Math.max(4, Math.round(order.length / 4))));
  const mvp = Object.values(s.players).filter(p => p.teamId && top.has(p.teamId)).sort((a, b) => b.ovr - a.ovr)[0];
  s.forecast = { season: s.season, league: lg, order, mvp: mvp?.id };
}

/** Prognostizierter Platz eines Teams (1 = bester), sonst 0. */
export function forecastRank(s: GameState, teamId: string): number {
  const f = s.forecast; if (!f || f.season !== s.season) return 0;
  return f.order.indexOf(teamId) + 1;
}
