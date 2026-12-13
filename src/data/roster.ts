import { NATIONAL } from './national';
import type { Player, Pos, Team, Tactics } from '../engine/types';
import { Rng, clamp } from '../engine/rng';
import { generatePlayer } from './generate';

// OVR-Struktur eines 15er-Kaders relativ zum Liga-Grundniveau
const SLOT_OFFSETS = [13, 9, 6, 4, 2, 1, 0, -1, -2, -3, -4, -5, -6, -7, -8];
const SLOT_POS: Pos[] = ['PG', 'SG', 'SF', 'PF', 'C', 'PG', 'SG', 'SF', 'PF', 'C', 'PG', 'SF', 'C', 'SG', 'PF'];
export const LEAGUE_BASE: Record<string, number> = { NBA: 70, EL: 61, BBL: 53, ...Object.fromEntries(NATIONAL.map(n => [n.meta.id, n.base])) };

export function generateRoster(league: string, strength: number, season: number, rng: Rng, size = 15): Player[] {
  const base = LEAGUE_BASE[league] ?? 60;
  const positions = rng.shuffle([...SLOT_POS.slice(0, 5)]).concat(rng.shuffle([...SLOT_POS.slice(5, size)]));
  const out: Player[] = [];
  for (let i = 0; i < size; i++) {
    // Superstar-Ausreißer: manche Teams haben einen echten Franchise-Spieler
    const superstar = i === 0 && rng.chance(0.35) ? rng.range(2, 8) : 0;
    const ovr = Math.round(base + SLOT_OFFSETS[i] + strength + superstar + rng.normal(0, 1.8));
    const age = Math.round(clamp(rng.normal(i < 5 ? 27 : 25.5, 3.8), 19, 37));
    out.push(generatePlayer({ pos: positions[i], ovr, age, league, season }, rng));
  }
  const used = new Set<number>();
  for (const p of out) { let n: number; do { n = rng.int(0, 55); } while (used.has(n)); used.add(n); p.jersey = n; }
  return out;
}

export const defaultTactics = (): Tactics => ({
  pace: 0, threes: 0, defense: 'man', pressure: 0, starters: null, minutes: {}, priority: 'win',
});

export function testTeam(id: string, league: 'NBA' | 'EL' | 'BBL'): Team {
  return {
    id, leagueId: league, city: 'Test', name: id, abbr: id.slice(0, 3).toUpperCase(), colors: ['#f97316', '#111'], arena: '',
    market: 3, prestige: 50, tactics: defaultTactics(),
    finances: { budget: 0, cash: 0, revenue: 0, expenses: 0, ticketPrice: 0 }, fanMood: 50,
  };
}
