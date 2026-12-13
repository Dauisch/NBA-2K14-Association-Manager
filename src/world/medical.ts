// Medizinische Abteilung: Verletzungsrisiko je Spieler (wie in der Simulation berechnet) und gezieltes Schonen.
import type { Player } from '../engine/types';
import { clamp } from '../engine/rng';
import type { GameState, Game } from './state';
import { teamPlayers } from './state';
import { staffRating } from './scouting';

export interface Risk { p: Player; min: number; perGame: number; level: 'niedrig' | 'mittel' | 'hoch'; why: string[] }

/** Erwartete Minuten pro Spiel (Saisonschnitt, sonst nach Rang im Kader). */
function expMinutes(s: GameState, p: Player, rank: number): number {
  const st = p.stats.find(x => x.season === s.season && !x.playoffs && x.teamId === p.teamId);
  if (st && st.s.gp >= 3) return st.s.min / st.s.gp;
  return rank < 5 ? 30 : rank < 9 ? 18 : 6;
}

/** Verletzungsrisiko im nächsten Spiel (gleiche Formel wie in der Simulation, Mittelwert über das Spiel). */
export function injuryRisk(s: GameState, teamId = s.userTeamId): Risk[] {
  const ps = teamPlayers(s, teamId).filter(p => !p.youth && !(p.injury && p.injury.daysOut > 0)).sort((a, b) => b.ovr - a.ovr);
  const med = staffRating(s, 'medical');
  return ps.map((p, i) => {
    const min = expMinutes(s, p, i);
    const energy = clamp(0.75 + p.fitness / 400, 0.8, 1) * 0.93; // im Spiel sinkt die Energie
    const prone = 0.5 + p.hidden.injuryProne / 100;
    const perGame = 0.0045 * (min * 60 / 1800) * prone * (1.6 - energy * 0.6) * (1 + (100 - p.fitness) / 80);
    const age = s.season - p.born;
    const recent = (p.injuryLog ?? []).filter(x => x.season === s.season).length;
    const why: string[] = [];
    if (p.fitness < 85) why.push(`Fitness ${Math.round(p.fitness)} %`);
    if (min >= 32) why.push(`${Math.round(min)} Minuten im Schnitt`);
    if (med >= 55 && p.hidden.injuryProne >= 65) why.push('verletzungsanfällig');
    if (age >= 32) why.push(`${age} Jahre`);
    if (recent >= 2) why.push(`${recent} Verletzungen in dieser Saison`);
    const r = perGame * (age >= 32 ? 1.1 : 1) * (recent >= 2 ? 1.1 : 1);
    const level: Risk['level'] = r >= 0.009 ? 'hoch' : r >= 0.005 ? 'mittel' : 'niedrig';
    return { p, min, perGame: r, level, why };
  }).sort((a, b) => b.perGame - a.perGame);
}

/** Spieler fürs nächste eigene Spiel schonen (an/aus). */
export function toggleRestNext(s: GameState, pid: string) {
  const l = (s.restNext ??= []);
  const i = l.indexOf(pid);
  if (i >= 0) l.splice(i, 1); else l.push(pid);
}

/** Vom Nutzer geschonte Spieler für dieses Spiel. */
export function userRested(s: GameState, teamId: string, g?: Game): string[] {
  if (teamId !== s.userTeamId || !g || !s.restNext?.length) return [];
  return s.restNext.filter(id => s.players[id]?.teamId === teamId);
}

/** Nach dem eigenen Spiel: Schon-Liste leeren. */
export function clearRestNext(s: GameState) { s.restNext = []; }

/** Verlorene Tage dieser Saison je Spieler (aus dem Verletzungsprotokoll). */
export function daysLost(s: GameState, teamId = s.userTeamId): { total: number; count: number } {
  let total = 0, count = 0;
  for (const p of teamPlayers(s, teamId)) for (const x of p.injuryLog ?? []) if (x.season === s.season) { total += x.days; count++; }
  return { total, count };
}
