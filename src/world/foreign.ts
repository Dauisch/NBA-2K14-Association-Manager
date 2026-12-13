// Ausländerregeln: BBL "6+6" (mindestens 6 deutsche Spieler im 12er-Spieltagskader, also höchstens 6 andere).
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { teamPlayers } from './state';
import { Rng } from '../engine/rng';
import { generatePlayer } from '../data/generate';
import { nameIndex, uniqueName } from './names';
import { askingSalary, freeAgents, freeJersey, rosterLimits } from './manage';

export interface ForeignRule { nat: string; max: number; size: number; name: string }
const RULES: Record<string, ForeignRule> = { BBL: { nat: 'GER', max: 6, size: 12, name: '6+6-Regel' } };

export function foreignLimit(league: string): ForeignRule | null { return RULES[league] ?? null; }

/** Stand im Kader: wie viele Einheimische (gesund) und Ausländer. */
export function foreignStatus(s: GameState, teamId: string, league = s.teams[teamId].leagueId) {
  const r = foreignLimit(league); if (!r) return null;
  const ps = teamPlayers(s, teamId).filter(p => !p.youth);
  const healthy = (p: Player) => !p.injury || p.injury.daysOut <= 0;
  const home = ps.filter(p => p.nat === r.nat), away = ps.filter(p => p.nat !== r.nat);
  return { rule: r, home: home.length, homeFit: home.filter(healthy).length, away: away.length, awayFit: away.filter(healthy).length, short: Math.max(0, (r.size - r.max) - home.filter(healthy).length) };
}

/** Neuer Spielstand: generierte BBL-Kader bekommen genug Einheimische (schwächste Ausländer werden durch gleich starke Deutsche ersetzt). */
export function fixGeneratedRoster(roster: Player[], league: string, season: number, rng: Rng): Player[] {
  const r = foreignLimit(league); if (!r) return roster;
  const need = r.size - r.max + 1; // ein Einheimischer Puffer für Verletzungen
  let home = roster.filter(p => p.nat === r.nat).length;
  const away = roster.filter(p => p.nat !== r.nat).sort((a, b) => a.ovr - b.ovr);
  const out = roster.slice();
  for (const p of away) {
    if (home >= need) break;
    const g = generatePlayer({ pos: p.pos, ovr: p.ovr, age: season - p.born, nat: r.nat, league, season }, rng);
    g.jersey = p.jersey; out[out.indexOf(p)] = g; home++;
  }
  return out;
}

/** Saisonwechsel: KI-Klubs mit zu wenigen Einheimischen holen Einheimische (notfalls aus dem Nachwuchs des Landes) und geben dafür den schwächsten Ausländer ab. */
export function ensureHomegrown(s: GameState, rng: Rng) {
  for (const t of Object.values(s.teams)) {
    const r = foreignLimit(t.leagueId);
    if (!r || t.id === s.userTeamId) continue;
    const need = r.size - r.max + 1;
    for (let guard = 0; guard < 6; guard++) {
      const ps = teamPlayers(s, t.id).filter(p => !p.youth);
      if (ps.filter(p => p.nat === r.nat).length >= need) break;
      const lim = rosterLimits(t.leagueId);
      if (ps.length >= lim.max) {
        const cut = ps.filter(p => p.nat !== r.nat && !p.loan).sort((a, b) => a.ovr - b.ovr)[0];
        if (!cut) break;
        cut.teamId = null; cut.contract = null; cut.role = undefined;
      }
      const avg = ps.reduce((a, p) => a + p.ovr, 0) / Math.max(1, ps.length);
      let fa = freeAgents(s).filter(p => p.nat === r.nat && !p.rfa && !p.waiver).sort((a, b) => b.ovr - a.ovr)[0];
      if (!fa || fa.ovr < avg - 10) {
        fa = generatePlayer({ ovr: Math.round(avg - 4 + rng.int(-3, 3)), age: rng.int(20, 30), nat: r.nat, league: t.leagueId, season: s.season }, rng);
        uniqueName(fa, nameIndex(s), rng);
        s.players[fa.id] = fa;
      }
      fa.teamId = t.id;
      fa.contract = { salary: Math.max(s.leagues[t.leagueId].minSalary, Math.round(askingSalary(s, fa, t.leagueId) / 10000) * 10000), expires: s.season + rng.int(1, 2) };
      fa.jersey = freeJersey(s, t.id, rng); fa.morale = 70;
      if (t.tactics.starters) t.tactics.starters = null;
    }
  }
}
