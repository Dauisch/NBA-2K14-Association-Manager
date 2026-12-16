// Training mit Gewicht (Backlog 14): Intensität kostet Frische und erhöht das Verletzungsrisiko,
// Development-Coach, Arzt und Einrichtungen wirken spürbar. Werte hier, damit Training, Staff und Medizin dieselben Zahlen zeigen.
import { clamp } from '../engine/rng';
import type { Player } from '../engine/types';
import type { GameState } from './state';
import { facBonus } from './facilities';

/** drain = langsamere Erholung pro Tag, cap = höchste Frische, die bei dieser Belastung erreicht wird */
export const INTENSITY: Record<number, { name: string; growth: number; drain: number; risk: number; cap: number }> = {
  1: { name: 'Locker', growth: 0.85, drain: -1.5, risk: 0, cap: 100 },
  2: { name: 'Normal', growth: 1, drain: 0, risk: 0.5, cap: 100 },
  3: { name: 'Hart', growth: 1.15, drain: 1.6, risk: 1.6, cap: 92 },
  4: { name: 'Sehr hart', growth: 1.3, drain: 3.2, risk: 3.2, cap: 84 },
};

function coach(s: GameState, teamId: string, role: string) {
  return Object.values(s.coaches).find(c => c.teamId === teamId && c.role === role);
}

/** Gewählte Intensität (KI-Teams trainieren normal). */
export function intensityOf(s: GameState, p: Player): number {
  if (p.teamId !== s.userTeamId) return 2;
  return s.training[p.id]?.intensity ?? s.teamTraining.intensity;
}

/** Faktor des Arztes und der Medizin-Einrichtung auf das Trainings-Verletzungsrisiko (0,45 … 1,5). */
export function medRiskFactor(s: GameState, teamId: string): number {
  const med = coach(s, teamId, 'medical')?.rating ?? 40;
  return clamp(1.25 - (med - 50) / 90 - facBonus(s.teams[teamId], 'medical') * 0.08, 0.45, 1.5);
}

/** Faktor des Development-Coaches und des Trainingszentrums auf die Entwicklung. */
export function devFactor(s: GameState, teamId: string): number {
  // wie in weeklyTraining: bester Wert aus Development-Coach und 0,8 × Head Coach, plus Trainingszentrum
  const d = coach(s, teamId, 'dev'), h = coach(s, teamId, 'head');
  const cd = Math.max(d?.development ?? 0, (h?.development ?? 0) * 0.8) || 45;
  return (0.85 + (cd + facBonus(s.teams[teamId], 'training') * 4) / 330) / (0.85 + 50 / 330);
}

/** Wochen-Chance auf eine Trainingsverletzung. */
export function trainInjuryChance(s: GameState, p: Player, intensity = intensityOf(s, p)): number {
  const base = INTENSITY[intensity]?.risk ?? 0.5;
  if (!base || !p.teamId) return 0;
  const tired = p.fitness < 80 ? 1 + (80 - p.fitness) / 25 : 1;
  const age = s.season - p.born;
  return 0.004 * base * (0.5 + p.hidden.injuryProne / 100) * tired * (age >= 31 ? 1.25 : 1) * medRiskFactor(s, p.teamId);
}

/** Täglicher Frische-Abzug durch Training (nur eigene Spieler, in der Saison; negativ = Erholung). */
export function trainingDrain(s: GameState, p: Player): number {
  if (p.teamId !== s.userTeamId || p.injury) return 0;
  return INTENSITY[intensityOf(s, p)]?.drain ?? 0;
}

/** Höchste Frische bei der aktuellen Trainingsbelastung (nur eigene Spieler). */
export function fitnessCap(s: GameState, p: Player): number {
  if (p.teamId !== s.userTeamId || p.injury) return 100;
  return INTENSITY[intensityOf(s, p)]?.cap ?? 100;
}

/** Klartext für Training, Staff und Medizin. */
export function staffEffects(s: GameState, teamId = s.userTeamId) {
  const dev = Math.round((devFactor(s, teamId) - 1) * 100);
  const med = Math.round((medRiskFactor(s, teamId) - 1) * 100);
  const m = coach(s, teamId, 'medical');
  const heal = Math.round(((m ? 1 + (m.rating - 50) / 250 : 1) + facBonus(s.teams[teamId], 'medical') * 0.04 - 1) * 100);
  return { dev, med, heal };
}
